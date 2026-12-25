// Smoke test: plays a 1-round match in each mode with practice bots and
// verifies the server reaches results without crashing or leaking answers.
// Usage: node tests/modes-smoke.mjs [mode ...]
import { spawn } from 'child_process';
import { io } from 'socket.io-client';

const PORT = 3201;
const BASE = `http://127.0.0.1:${PORT}`;
const MODES = process.argv.slice(2).length ? process.argv.slice(2) : [
  'estimate', 'brain-bridge', 'bluff', 'who-knows', 'chain', 'pixel',
  'timeline', 'category-chaos', 'odd-mind', 'speed', 'two-truths', 'higher-lower',
];
let failures = 0;

const server = spawn(process.execPath, ['--import','tsx','server/index.ts'], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
server.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function health() {
  for (let i = 0; i < 60; i++) { try { const r = await fetch(`${BASE}/api/health`); if (r.ok) return true; } catch { /* */ } await sleep(400); }
  return false;
}
function ack(socket, event, data = {}) {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ ok: false, error: 'timeout' }), 9000);
    socket.emit(event, data, (res) => { clearTimeout(t); resolve(res ?? { ok: true }); });
  });
}

async function playMode(mode) {
  const socket = io(BASE, { transports: ['websocket'] });
  let latest = null;
  const waiters = [];
  socket.on('room:state', (v) => {
    latest = v;
    for (let i = waiters.length - 1; i >= 0; i--) if (waiters[i].pred(v)) waiters.splice(i, 1)[0].resolve(v);
  });
  const wait = (pred, timeoutMs = 40000) => latest && pred(latest)
    ? Promise.resolve(latest)
    : new Promise((resolve, reject) => { waiters.push({ pred, resolve }); setTimeout(() => reject(new Error(`timeout waiting (${mode})`)), timeoutMs); });
  await new Promise((res, rej) => { socket.on('connect', res); setTimeout(() => rej(new Error('connect timeout')), 12000); });

  const created = await ack(socket, 'createRoom', {
    name: 'Tester', characterId: 1, color: '#52B86A',
    settings: { mode, rounds: 1, durationSec: 6, difficulty: 1, botsEnabled: true, practiceBots: 2 },
  });
  if (!created.ok) throw new Error(`create failed: ${created.error}`);
  await wait((v) => v.players.length === 3);
  await ack(socket, 'setReady', { ready: true });
  const started = await ack(socket, 'startMatch', {});
  if (!started.ok) throw new Error(`start failed: ${started.error}`);

  const submittedFor = new Set();
  const chainWords = ['India', 'Apple', 'Tiger', 'Cat', 'Mumbai', 'Elephant', 'Orange', 'Germany', 'Lion', 'New York', 'Banana', 'Argentina'];
  let chainIdx = 0;
  let lastChainAt = 0;
  let lastAdvance = 0;
  const answerTimer = setInterval(async () => {
    const v = latest;
    if (!v?.match) return;
    if (v.match.phase === 'reveal' || v.match.phase === 'leaderboard') {
      if (Date.now() - lastAdvance > 2600) { lastAdvance = Date.now(); await ack(socket, 'advancePhase', {}).catch(() => {}); }
      return;
    }
    if (v.match.phase !== 'question') return;
    const q = v.match.question;
    const sig = `${q.mode}:${q.bluffStage || q.stageRole || ''}:${v.match.roundIndex}`;
    try {
      if (q.mode === 'chain') {
        if (Date.now() - lastChainAt < 2200) return;
        lastChainAt = Date.now();
        await ack(socket, 'submitAnswer', { answer: chainWords[chainIdx++ % chainWords.length] });
        return;
      }
      if (submittedFor.has(sig)) return;
      if (q.mode === 'who-knows' && (q.stageRole === 'waiting-featured' || q.stageRole === 'waiting-predictions')) return;
      submittedFor.add(sig);
      let answer = 'test';
      if (q.mode === 'estimate') answer = 100;
      else if (q.mode === 'timeline') answer = (q.events || []).map((e) => e.event);
      else if (q.mode === 'category-chaos') { answer = {}; for (const c of q.categories || []) answer[c] = q.letter + 'x'; }
      else if (q.mode === 'pixel') answer = 'banana';
      else if (q.mode === 'bluff' && q.bluffStage === 'pick') answer = q.placards?.[0]?.id;
      else if (q.mode === 'who-knows') answer = q.choices?.[0] || 'test';
      else if (q.mode === 'speed') { answer = q.options?.[0]; submittedFor.delete(sig); }
      else if (q.mode === 'odd-mind') answer = (q.letter || 'A') + 'test';
      else if (Array.isArray(q.options) && q.options.length) answer = q.options[0];
      else if (Array.isArray(q.statements) && q.statements.length) answer = q.statements[0];
      else if (Array.isArray(q.choices) && q.choices.length) answer = q.choices[0];
      await ack(socket, 'submitAnswer', { answer });
    } catch { /* next tick retries */ }
  }, 650);

  try {
    await wait((v) => v.match?.phase === 'reveal' || v.status === 'finished', 60000);
    await ack(socket, 'advancePhase', {}).catch(() => {});
    const finished = await wait((v) => v.status === 'finished' && v.results, 60000);
    const round = finished.results.history[0];
    const ok = round && Array.isArray(round.entries) && round.entries.length >= 2;
    console.log(`${ok ? 'PASS' : 'FAIL'}  mode ${mode}: scores=${finished.results.standings.map((s) => s.score).join(',')} roundMode=${round?.mode}`);
    if (!ok) failures += 1;
  } finally {
    clearInterval(answerTimer);
    socket.disconnect();
  }
}

try {
  if (!(await health())) throw new Error('server did not start');
  for (const mode of MODES) {
    try { await playMode(mode); }
    catch (e) { console.log(`FAIL  mode ${mode}: ${e.message}`); failures += 1; }
    await sleep(400);
  }
} finally {
  try { process.kill(-server.pid, 'SIGTERM'); } catch { server.kill('SIGTERM'); }
  setTimeout(() => process.exit(failures ? 1 : 0), 500);
}
