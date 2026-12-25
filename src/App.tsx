import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import Home from './components/Home';
import Lobby from './components/Lobby';
import GameScreen from './components/GameScreen';
import Results from './components/Results';
import Panels, { type PanelKind } from './components/Panels';
import Character from './components/Characters';
import {
  loadProfile, saveProfile, computeAchievements, ACHIEVEMENTS,
  type Profile,
} from './progression';
import { configureAudio, sfx, buzz } from './audio';

interface Toast { id: number; text: string; kind: string }
interface FloatReaction { id: number; text: string; left: number; characterId: number }

const SESSION_KEY = 'offbeat-session-v1';

export default function App() {
  const [profile, setProfile] = useState<Profile>(() => loadProfile());
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const [view, setView] = useState<any>(null);
  const [connection, setConnection] = useState('connecting');
  const [protectedCode, setProtectedCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<PanelKind | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [reactions, setReactions] = useState<FloatReaction[]>([]);
  const [inviteCode] = useState(() => new URLSearchParams(window.location.search).get('room')?.toUpperCase() || '');
  const [inviteDismissed, setInviteDismissed] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const savedRoom = useRef('');
  const savedMatchRef = useRef('');
  const powerupsUsedRef = useRef<Set<string>>(new Set());

  const notify = useCallback((text: string, kind = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
    if (kind === 'good') { sfx('correct'); }
    if (kind === 'bad') buzz(60);
  }, []);

  const updateProfile = useCallback((p: Profile) => {
    setProfile(p);
    profileRef.current = p;
    saveProfile(p);
    configureAudio({ enabled: p.settings.sound, volume: p.settings.volume });
  }, []);

  // socket lifecycle
  useEffect(() => {
    configureAudio({ enabled: profileRef.current.settings.sound, volume: profileRef.current.settings.volume });
    const socket = io({
      transports: ['polling','websocket'], tryAllTransports: true,
      timeout: 10000, reconnectionDelayMax: 4500, autoConnect: false,
    });
    socket.on('connect_error', () => setConnection('offline'));
    socket.on('disconnect', () => { setBusy(false); setConnection('offline'); });
    socketRef.current = socket;

    socket.on('room:state', (v: any) => { if (v.match) v.match.phaseEndsAt += Date.now() - v.serverTime;
      setView(v); setBusy(false); });
    socket.on('room:toast', (t: any) => {
      notify(t.text, t.kind || 'info');
      if (t.kind === 'power') sfx('power');
    });
    socket.on('room:reaction', (r: any) => {
      const id = Date.now() + Math.random();
      setReactions((x) => [...x.slice(-14), { id, text: r.text, left: 6 + Math.random() * 84, characterId: r.characterId }]);
      setTimeout(() => setReactions((x) => x.filter((y) => y.id !== id)), 2700);
    });
    socket.on('room:removed', (r: any) => {
      notify(r.reason || 'You left the room.', 'bad');
      sessionStorage.removeItem(SESSION_KEY);
      setView(null);
    });
    socket.on('connect', async () => {
      setConnection('online');
      let raw: string | null = null;
      try { raw = sessionStorage.getItem(SESSION_KEY); } catch { return; }
      if (!raw) return;
      let session;
      try { session = JSON.parse(raw); } catch { sessionStorage.removeItem(SESSION_KEY); return; }
      if (inviteCode && inviteCode !== session.code && !savedRoom.current) {
        sessionStorage.removeItem(SESSION_KEY);
        return;
      }
      try {
        const result = await socket.timeout(8500).emitWithAck('resume', session);
        if (!result?.ok && sessionStorage.getItem(SESSION_KEY) === raw) {
          sessionStorage.removeItem(SESSION_KEY);
          setView(null);
          notify(result?.error || 'Room expired. Create a new room.', 'bad');
        }
      } catch {
        if (socket.connected && socket === socketRef.current) socket.disconnect().connect();
      }
    });
    const reconnect = () => { if (!socket.connected) socket.connect(); };
    window.addEventListener('online', reconnect);
    window.addEventListener('pageshow', reconnect);
    socket.connect();
    return () => {
      window.removeEventListener('online', reconnect);
      window.removeEventListener('pageshow', reconnect);
      socket.removeAllListeners(); socket.disconnect(); socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const emitAck = useCallback(async (event: string, data?: any): Promise<any> => {
    const socket = socketRef.current;
    if (!socket?.connected) {
      socket?.connect();
      return { ok:false, error:'Reconnecting to the game server. Try again when online.' };
    }
    try {
      return await socket.timeout(10000).emitWithAck(event, data ?? {});
    } catch {
      return { ok:false, error:socket.connected ? 'No reply from the server. Please retry.' : 'Connection lost. Reconnecting…' };
    }
  }, []);

  const storeSession = (res: any) => {
    if (!res?.ok || !res.code) return;
    savedRoom.current = res.code;
    setInviteDismissed(true);
    if (inviteCode) window.history.replaceState({}, '', location.pathname);
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify({ code: res.code, playerId: res.playerId, token: res.token })); }
    catch { notify('Session storage blocked. Keep this tab open.'); }
  };

  const profOf = (override?: Profile) => override || profileRef.current;
  const identityOf = (p: Profile) => ({
    name: p.name.trim() || 'Player', characterId: p.characterId, color: p.color, accessory: p.accessory,
  });

  const createFlow = async (settings: any, profOverride?: Profile, autoStart = false) => {
    setBusy(true);
    powerupsUsedRef.current = new Set();
    const res = await emitAck('createRoom', { ...identityOf(profOf(profOverride)), settings });
    setBusy(false);
    if (!res?.ok) { notify(res?.error || 'Could not create the room.', 'bad'); return; }
    storeSession(res);
    sfx('join');
    if (autoStart) {
      const ready = await emitAck('setReady', { ready: true });
      if (!ready.ok) return notify(ready.error, 'bad');
      const started = await emitAck('startMatch', {});
      if (!started?.ok) notify(started?.error || 'Could not start.', 'bad');
    }
  };

  const joinFlow = async (code: string, password?: string, profOverride?: Profile) => {
    setBusy(true);
    const res = await emitAck('joinRoom', { ...identityOf(profOf(profOverride)), code: code.toUpperCase(), password });
    setBusy(false);
    if (!res?.ok) { if (res?.error === 'Wrong room password.') setProtectedCode(code); notify(res?.error || 'Could not join that room.', 'bad'); return res; }
    setProtectedCode('');
    storeSession(res);
    sfx('join');
    return res;
  };

  const quickFlow = async (profOverride?: Profile) => {
    setBusy(true);
    const res = await emitAck('quickMatch', { ...identityOf(profOf(profOverride)), settings: { mode: 'mind-wars', rounds: 5 } });
    setBusy(false);
    if (!res?.ok) { notify(res?.error || 'Quick match failed.', 'bad'); return; }
    storeSession(res);
    if (res.matched) notify('Matched into an open room — say hello!', 'good');
    else notify('No open room right now — we started one for you. Share the code!', 'info');
  };

  const leaveFlow = async () => {
    const left = await emitAck('leaveRoom', {});
    if (!left.ok && socketRef.current?.connected) return notify(left.error,'bad');
    sessionStorage.removeItem(SESSION_KEY);
    setView(null);
    savedMatchRef.current = '';
  };

  // ---- save progression once per finished match ----
  useEffect(() => {
    const results = view?.results;
    if (!results || !view) return;
    const signature = [view.code, view.createdAt, view.matchNumber, (results.history || []).length, results.standings.map((s: any) => `${s.id}:${s.score}`).join(',')].join('|');
    if (savedMatchRef.current === signature) return;
    try {
      if (sessionStorage.getItem('offbeat-last-result') === signature) return;
      sessionStorage.setItem('offbeat-last-result', signature);
    } catch { /* use the in-memory guard */ }
    savedMatchRef.current = signature;

    const meId = view.youId;
    const meStanding = results.standings.find((s: any) => s.id === meId);
    if (!meStanding || meStanding.isSpectator) return;
    const p = profileRef.current;
    const history = results.history || [];
    let correct = 0, answers = 0, uniques = 0, bluffFools = 0;
    const flags = new Set<string>();
    const categoryStats = { ...p.categoryStats };
    for (const round of history) {
      const cat = round.category || round.mode;
      for (const e of round.entries || []) {
        if (e.playerId !== meId) continue;
        const answered = e.answer && !String(e.answer).startsWith('(no');
        if (answered) answers += 1;
        if (e.correct) correct += 1;
        if (e.groupSize === 1 && e.correct) uniques += 1;
        if (e.foolingBonus) bluffFools += Math.round(e.foolingBonus / 40);
        if ((e.basePoints || 0) >= 100) flags.add('perfect-like');
        if (e.mode === 'estimate' && (e.basePoints || 0) >= 90) flags.add('estimator');
        if (e.mode === 'pixel' && e.correct && typeof e.elapsedMs === 'number' && e.elapsedMs <= 10000) flags.add('pixel-eye');
        if (e.mode === 'chain' && (e.words?.length || 0) >= 5) flags.add('chain-5');
        if (e.mode === 'timeline' && e.positionsCorrect === 4) flags.add('timeline-perfect');
        if (e.correct && typeof e.elapsedMs === 'number' && e.elapsedMs >= 17000 && !['chain', 'bluff', 'who-knows', 'speed'].includes(e.mode)) flags.add('lastSecondCorrect');
        if (answered || e.correct) {
          const cur = categoryStats[cat] || { a: 0, c: 0 };
          categoryStats[cat] = { a: cur.a + (answered ? 1 : 0), c: cur.c + (e.correct ? 1 : 0) };
        }
      }
    }
    // comeback detection for the winner
    const contenders = results.standings.filter((s: any) => !s.isSpectator);
    const winner = contenders[0];
    const won = (results.winners || []).includes(meId);
    let comeback = false;
    if (won && winner) {
      const cum = new Map<string, number>();
      let maxDeficit = 0;
      for (const round of history) {
        for (const e of round.entries || []) cum.set(e.playerId, (cum.get(e.playerId) || 0) + (e.points || 0));
        const leader = Math.max(...cum.values(), 0);
        maxDeficit = Math.max(maxDeficit, leader - (cum.get(meId) || 0));
      }
      comeback = maxDeficit >= 30;
    }
    const margin = contenders.length > 1 ? contenders[0].score - contenders[1].score : 0;
    const today = new Date().toISOString().slice(0, 10);
    const daily = { ...p.daily };
    if (results.daily) {
      if (!daily.playedDates.includes(today)) daily.playedDates = [...daily.playedDates, today];
      daily.lastDate = today;
      daily.bestScore = Math.max(daily.bestScore || 0, meStanding.score);
      daily.streak = daily.playedDates.length;
    }
    const matchFlags = [...flags].filter((f) => f !== 'perfect-like');
    if (won && powerupsUsedRef.current.size === 0) matchFlags.push('no-power-win');

    const xpGain = 20 + correct * 2 + uniques * 5 + history.length * 2 + (won ? 30 : 5);
    const next: Profile = {
      ...p,
      xp: p.xp + xpGain,
      games: p.games + 1,
      wins: p.wins + (won ? 1 : 0),
      roundsPlayed: p.roundsPlayed + history.length,
      correctAnswers: p.correctAnswers + correct,
      totalAnswers: p.totalAnswers + answers,
      uniqueAnswers: p.uniqueAnswers + uniques,
      categoryStats,
      daily,
      history: [{
        code: view.code, at: Date.now(), mode: results.mode || 'mind-wars',
        rounds: history.length, place: contenders.findIndex((s: any) => s.id === meId) + 1 || 0,
        players: contenders.length, score: meStanding.score, winnerScore: winner?.score ?? 0,
        correct, answers, uniques,
        perfectRound: flags.has('perfect-like'),
        winByOne: won && margin === 1, comeback,
        lastSecondCorrect: flags.has('lastSecondCorrect'),
        daily: !!results.daily, practiceBots: !!results.practiceBots,
        won,
      }, ...p.history].slice(0, 60),
    };
    const before = new Set(p.achievements);
    next.achievements = computeAchievements(next, { bluffFools, flags: matchFlags });
    const fresh = next.achievements.filter((id) => !before.has(id));
    updateProfile(next);
    if (fresh.length) {
      setTimeout(() => {
        notify(`🏆 Achievement unlocked: ${fresh.map((id) => ACHIEVEMENTS.find((a) => a.id === id)?.name || id).join(', ')}`, 'power');
        sfx('win');
      }, 900);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.results]);

  const rootClass = [
    `ts-${profile.settings.textSize}`,
    profile.settings.contrast ? 'contrast' : '',
    profile.settings.reducedMotion ? 'rm' : '',
  ].filter(Boolean).join(' ');

  const inRoom = !!view;
  const showInvite = inviteCode && !inviteDismissed && !inRoom;

  return (
    <div className={`app-shell ${rootClass}`}>
      {connection !== 'online' && <div className="server-status" role="status">
        {connection === 'connecting' ? 'Connecting to game server…' : <>Cannot reach OFFBEAT. Run npm start or check your connection. Retrying… <button className="btn btn-sm" onClick={()=>socketRef.current?.connect()}>Retry</button> <a href="/api/health" target="_blank" rel="noreferrer">Check server</a></>}
      </div>}
      {protectedCode && <div className="password-screen">
        <form className="paper-card" onSubmit={e=>{ e.preventDefault(); void joinFlow(protectedCode,String(new FormData(e.currentTarget).get('password'))); }}>
          <label>Room {protectedCode} password<input className="input" name="password" type="password" required autoFocus /></label>
          <button disabled={busy} className="btn btn-vermilion">Join room</button>
          <button type="button" className="btn" onClick={()=>setProtectedCode('')}>Cancel</button>
        </form>
      </div>}
      {inRoom && (
        <header className="topbar">
          <button type="button" className="logo-mini" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="OFFBEAT home">
            <span className="o-dot">O</span>FFBEAT
          </button>
          <span className="chip mono" aria-label={`Room ${view.code}`}>ROOM {view.code}</span>
          {view.settings.daily && <span className="chip" style={{ background: 'var(--butter)' }}>DAILY</span>}
          <span className="conn-dot chip" style={{ background: connection === 'online' ? 'var(--grass)' : 'var(--butter)' }}>{connection === 'online' ? 'Connected' : 'Reconnecting'}</span>
        </header>
      )}

      {showInvite && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '12px 16px 0' }}>
          <div className="paper-card" style={{ padding: '12px 18px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }} role="status">
            <Character id={13} color="#244BFF" size={44} mood="surprised" />
            <span style={{ fontWeight: 700 }}>You&apos;ve been invited to room <span className="mono">{inviteCode}</span></span>
            <button type="button" className="btn btn-sm btn-vermilion" disabled={busy || connection !== 'online'} onClick={() => void joinFlow(inviteCode)}>Join room</button>
            <button type="button" className="btn btn-sm btn-text" onClick={() => setInviteDismissed(true)}>Dismiss</button>
          </div>
        </div>
      )}

      {!inRoom && (
        <Home
          profile={profile}
          onSaveProfile={updateProfile}
          busy={busy || connection !== 'online'}
          onCreate={(settings, prof) => void createFlow(settings, prof)}
          onJoin={(code, password, prof) => void joinFlow(code, password, prof)}
          onQuick={(prof) => void quickFlow(prof)}
          onDaily={(prof) => void createFlow({ mode: 'mind-wars', rounds: 7, daily: true }, prof, true)}
          onSolo={(prof) => void createFlow({ mode: 'mind-wars', rounds: 5, botsEnabled: true, practiceBots: 3 }, prof, true)}
          onOpenPanel={(kind) => setPanel(kind as PanelKind)}
        />
      )}

      {inRoom && view.status === 'lobby' && (
        <Lobby
          view={view}
          notify={notify}
          onReady={async (ready) => { const r = await emitAck('setReady', { ready }); if (!r.ok) notify(r.error,'bad'); }}
          onSettings={async (settings) => { const r = await emitAck('updateSettings', { settings }); if (r?.ok === false) notify(r.error, 'bad'); }}
          onStart={async () => { powerupsUsedRef.current = new Set(); const r = await emitAck('startMatch', {}); if (r?.ok === false) notify(r.error, 'bad'); }}
          onLeave={() => void leaveFlow()}
          onKick={async (id) => { const r = await emitAck('kick', { playerId: id }); if (r?.ok === false) notify(r.error, 'bad'); }}
          onProfileChange={(patch) => {
            void emitAck('updateProfile', patch);
            const local = { ...profileRef.current };
            if (patch.characterId != null) local.characterId = patch.characterId;
            if (patch.color) local.color = patch.color;
            if (patch.name) local.name = patch.name;
            if (patch.accessory != null) local.accessory = patch.accessory;
            updateProfile(local);
          }}
          onReaction={(preset) => socketRef.current?.emit('reaction', { preset })}
        />
      )}

      {inRoom && view.status === 'playing' && view.match && (
        <GameScreen
          view={view}
          humour={profile.settings.humour}
          notify={notify}
          onSubmit={async (answer) => emitAck('submitAnswer', { answer })}
          onPowerup={async (kind) => { const r = await emitAck('powerup', { kind }); if (r?.ok) powerupsUsedRef.current.add(kind); return r; }}
          onAdvance={() => { void emitAck('advancePhase', {}); }}
          onLeave={() => void leaveFlow()}
        />
      )}

      {inRoom && view.status === 'finished' && (
        <Results
          view={view}
          humour={profile.settings.humour}
          notify={notify}
          onRematch={async () => { const r = await emitAck('rematch', {}); if (r?.ok === false) notify(r.error, 'bad'); }}
          onBackLobby={async () => { const r = await emitAck('backToLobby', {}); if (r?.ok === false) notify(r.error, 'bad'); }}
          onLeave={() => void leaveFlow()}
        />
      )}

      {panel && (
        <Panels
          kind={panel}
          profile={profile}
          onSaveProfile={updateProfile}
          onClose={() => setPanel(null)}
          notify={notify}
          onPlayPack={(pack) => { void createFlow({ mode: 'mind-wars', rounds: Math.min(10, pack.questions.length || 5), customPack: pack }, undefined, false); }}
        />
      )}

      <div className="float-reactions" aria-hidden="true">
        {reactions.map((r) => (
          <span key={r.id} className="float-reaction" style={{ left: `${r.left}%` }}>{r.text}</span>
        ))}
      </div>
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}
      </div>
      {busy && !inRoom && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(247,247,245,.8)', zIndex: 150, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 10 }}>
          <Character id={7} color="#244BFF" size={90} mood="thinking" />
          <strong className="display">Connecting to the game…</strong>
          <span className="hand-note">setting up your room</span>
        </div>
      )}
    </div>
  );
}
