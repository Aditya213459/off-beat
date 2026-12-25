// Real multiplayer integration test: spawns the game server, connects two
// independent Socket.IO clients, creates + joins a room, plays a full round
// to the results screen, and verifies server-authoritative scoring/views.
import { spawn } from 'child_process';
import { io } from 'socket.io-client';

const PORT = 3199;
const BASE = `http://127.0.0.1:${PORT}`;
let failures = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
  if (!cond) failures += 1;
};

const server = spawn(process.execPath, ['--import','tsx','server/index.ts'], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ['ignore', 'pipe', 'pipe'],
  detached: true,
});
server.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));

async function waitForHealth(timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { const r = await fetch(`${BASE}/api/health`); if (r.ok) return true; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

function ack(socket, event, data = {}, timeout = 10000) {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ ok: false, error: 'timeout' }), timeout);
    socket.emit(event, data, (res) => { clearTimeout(t); resolve(res ?? { ok: true }); });
  });
}

function stateWaiter(socket) {
  let latest = null;
  const waiters = [];
  socket.on('room:state', (v) => {
    latest = v;
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].pred(v)) { const w = waiters.splice(i, 1)[0]; w.resolve(v); }
    }
  });
  return {
    get latest() { return latest; },
    wait(pred, timeoutMs = 45000) {
      if (latest && pred(latest)) return Promise.resolve(latest);
      return new Promise((resolve, reject) => {
        const w = { pred, resolve };
        waiters.push(w);
        setTimeout(() => reject(new Error('state wait timeout')), timeoutMs);
      });
    },
  };
}

try {
  check('server starts', await waitForHealth());
  const alice = io(BASE, { transports: ['websocket'] });
  const bob = io(BASE, { transports: ['websocket'] });
  const A = stateWaiter(alice); const B = stateWaiter(bob);
  await Promise.all([
    new Promise((res, rej) => { alice.on('connect', res); setTimeout(() => rej(new Error('alice connect timeout')), 15000); }),
    new Promise((res, rej) => { bob.on('connect', res); setTimeout(() => rej(new Error('bob connect timeout')), 15000); }),
  ]);

  const badJoin = await ack(bob, 'joinRoom', { code: 'ZZZZZZ', name: 'Bob' });
  check('joining a missing room fails cleanly', badJoin.ok === false, badJoin.error || '');

  const created = await ack(alice, 'createRoom', {
    name: 'Alice', characterId: 3, color: '#F33B24',
    settings: { mode: 'odd-one', rounds: 1, durationSec: 8, difficulty: 1, botsEnabled: false, practiceBots: 0 },
  });
  check('Alice creates a room', created.ok === true, `code=${created.code}`);
  const code = created.code;

  const joined = await ack(bob, 'joinRoom', { code, name: 'Bob', characterId: 0, color: '#244BFF' });
  check('Bob joins Alice\u2019s room', joined.ok === true);

  const lobby = await A.wait((v) => v.code === code && v.players.length === 2);
  check('both players see the 2-player lobby', lobby.players.length === 2);
  check('room code is 6 chars', code.length === 6);

  const started = await ack(alice, 'startMatch', {});
  check('host starts the match', started.ok === true, started.error || '');

  const question = await A.wait((v) => v.match?.phase === 'question' && v.match.question?.options?.length === 4);
  check('question phase exposes options', !!question);
  const leaked = ['answer', 'accepted', 'numericAnswer', 'valid'].some((k) => k in (question.match.question || {}));
  check('correct answer is NOT sent to clients during the round', !leaked);
  check('server sends a deadline', typeof question.match.phaseEndsAt === 'number' && question.match.phaseEndsAt > Date.now());

  const firstOption = question.match.question.options[0];
  const r1 = await ack(alice, 'submitAnswer', { answer: firstOption });
  const r2 = await ack(bob, 'submitAnswer', { answer: question.match.question.options[1] });
  check('both answers accepted', r1.ok && r2.ok, `${r1.error || ''} ${r2.error || ''}`);

  const dup = await ack(alice, 'submitAnswer', { answer: firstOption });
  check('duplicate/late resubmission is rejected (idempotent)', dup.ok === false); // may legitimately race the reveal; the key invariant is below

  const finished = await A.wait((v) => v.status === 'finished' && v.results, 40000);
  check('match finishes with authoritative results', !!finished?.results);
  const standings = finished.results.standings;
  check('standings include both players with numeric scores', standings.length === 2 && standings.every((s) => typeof s.score === 'number'));
  const totalPoints = standings.reduce((s, x) => s + x.score, 0);
  const round = finished.results.history[0];
  const entriesByPlayer = Object.fromEntries((round.entries || []).map((e) => [e.playerId, e]));
  const consistent = standings.every((s) => {
    const e = entriesByPlayer[s.id];
    return e && s.score === (e.correct ? 100 : 0);
  });
  check('server scoring is consistent with reveal correctness', consistent, `scores=${standings.map((s) => s.score).join(',')} correctAnswer=${round.correctDisplay}`);
  check('total points are sane (0..200 for two players)', totalPoints >= 0 && totalPoints <= 200);
  check('history has the played round with explanations', finished.results.history.length === 1 && !!finished.results.history[0].explanation);
  const bobFinished = await B.wait((v) => v.status === 'finished' && v.results, 15000).catch(() => null);
  check('results data reaches BOTH clients', !!bobFinished?.results?.history?.length);

  // rematch -> lobby
  const rematch = await ack(alice, 'rematch', {});
  const backLobby = await A.wait((v) => v.status === 'lobby');
  check('host rematch returns everyone to the lobby', rematch.ok === true && backLobby.status === 'lobby');

  alice.disconnect(); bob.disconnect();
} catch (e) {
  console.error('ERROR', e);
  failures += 1;
} finally {
  try { process.kill(-server.pid, 'SIGTERM'); } catch { server.kill('SIGTERM'); }
  setTimeout(() => process.exit(failures ? 1 : 0), 600);
}
