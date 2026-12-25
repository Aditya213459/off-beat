import { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import Character, { type Mood } from './Characters';
import { MODES, modeMeta } from '../../shared/questions';
import { MICROCOPY, pickLine, t } from '../i18n';
import { sfx, buzz } from '../audio';

interface Props {
  view: any;
  humour: boolean;
  onSubmit: (answer: any) => Promise<any>;
  onPowerup: (kind: string) => Promise<any>;
  onAdvance: () => void;
  onLeave: () => void;
  notify: (text: string, kind?: string) => void;
}

const PW = [
  { kind: 'double', label: 'Double Points', icon: '×2' },
  { kind: 'hint', label: 'Hint', icon: '?' },
  { kind: 'extra-time', label: '+5s Time', icon: '+5' },
  { kind: 'shield', label: 'Shield', icon: '⛨' },
  { kind: 'second-chance', label: 'Second Chance', icon: '↺' },
  { kind: 'swap', label: 'Swap', icon: '⇄' },
];

function useCountdown(endsAt: number, durationMs: number) {
  const [left, setLeft] = useState(durationMs);
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, endsAt - Date.now()));
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [endsAt]);
  return left;
}

function RollingNumber({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obj = { v: prev.current };
    const tween = gsap.to(obj, { v: value, duration: 0.7, ease: 'power2.out', onUpdate: () => { el.textContent = String(Math.round(obj.v)); } });
    prev.current = value;
    return () => { tween.kill(); };
  }, [value]);
  return <span ref={ref}>{value}</span>;
}

/* ---------------- pixel panic drawing ---------------- */
function drawShape(ctx: CanvasRenderingContext2D, id: string) {
  const W = 320, H = 240;
  const ink = '#171717';
  ctx.fillStyle = '#F7F7F5'; ctx.fillRect(0, 0, W, H);
  ctx.lineWidth = 5; ctx.strokeStyle = ink; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const R = (fill: string) => { ctx.fillStyle = fill; };
  switch (id) {
    case 'taj':
      R('#fff'); ctx.fillRect(40, 180, 240, 40); ctx.strokeRect(40, 180, 240, 40);
      ctx.beginPath(); ctx.arc(160, 140, 62, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillRect(152, 40, 16, 120); ctx.strokeRect(152, 40, 16, 120);
      ctx.beginPath(); ctx.arc(160, 46, 10, 0, 7); ctx.fill(); ctx.stroke();
      R('#FFDA45'); ctx.fillRect(52, 96, 20, 124); ctx.strokeRect(52, 96, 20, 124);
      ctx.fillRect(248, 96, 20, 124); ctx.strokeRect(248, 96, 20, 124);
      ctx.beginPath(); ctx.arc(70, 92, 14, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(250, 92, 14, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      R('#244BFF'); ctx.beginPath(); ctx.arc(160, 196, 22, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      break;
    case 'mountain':
      R('#B8C7E8'); ctx.beginPath(); ctx.moveTo(20, 210); ctx.lineTo(120, 60); ctx.lineTo(230, 210); ctx.closePath(); ctx.fill(); ctx.stroke();
      R('#fff'); ctx.beginPath(); ctx.moveTo(98, 94); ctx.lineTo(120, 60); ctx.lineTo(144, 94); ctx.lineTo(130, 86); ctx.lineTo(120, 100); ctx.lineTo(110, 86); ctx.closePath(); ctx.fill(); ctx.stroke();
      R('#52B86A'); ctx.beginPath(); ctx.moveTo(150, 210); ctx.lineTo(230, 110); ctx.lineTo(310, 210); ctx.closePath(); ctx.fill(); ctx.stroke();
      R('#FFDA45'); ctx.beginPath(); ctx.arc(268, 52, 22, 0, 7); ctx.fill(); ctx.stroke();
      break;
    case 'boat':
      R('#F33B24'); ctx.beginPath(); ctx.moveTo(70, 170); ctx.lineTo(250, 170); ctx.lineTo(220, 205); ctx.lineTo(100, 205); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(160, 170); ctx.lineTo(160, 50); ctx.stroke();
      R('#FFDA45'); ctx.beginPath(); ctx.moveTo(168, 60); ctx.lineTo(168, 150); ctx.lineTo(235, 150); ctx.closePath(); ctx.fill(); ctx.stroke();
      R('#244BFF'); ctx.beginPath(); ctx.moveTo(152, 70); ctx.lineTo(152, 140); ctx.lineTo(96, 140); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(20, 222); ctx.lineTo(300, 222); ctx.stroke();
      break;
    case 'rocket':
      R('#F33B24'); ctx.beginPath(); ctx.ellipse(160, 100, 42, 78, 0, Math.PI, 0); ctx.fill(); ctx.stroke();
      R('#fff'); ctx.fillRect(118, 100, 84, 70); ctx.strokeRect(118, 100, 84, 70);
      R('#244BFF'); ctx.beginPath(); ctx.arc(160, 118, 20, 0, 7); ctx.fill(); ctx.stroke();
      R('#FFDA45'); ctx.beginPath(); ctx.moveTo(118, 150); ctx.lineTo(84, 196); ctx.lineTo(118, 196); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(202, 150); ctx.lineTo(236, 196); ctx.lineTo(202, 196); ctx.closePath(); ctx.fill(); ctx.stroke();
      R('#F33B24'); ctx.beginPath(); ctx.moveTo(140, 178); ctx.lineTo(160, 222); ctx.lineTo(180, 178); ctx.closePath(); ctx.fill(); ctx.stroke();
      break;
    case 'guitar':
      R('#D9A05B'); ctx.beginPath(); ctx.arc(128, 160, 52, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(180, 140, 40, 0, 7); ctx.fill(); ctx.stroke();
      R('#171717'); ctx.beginPath(); ctx.arc(155, 150, 20, 0, 7); ctx.fill();
      ctx.save(); ctx.translate(205, 105); ctx.rotate(-38 * Math.PI / 180); R('#8A5A2B'); ctx.fillRect(-14, -86, 28, 96); ctx.strokeRect(-14, -86, 28, 96); ctx.restore();
      break;
    case 'elephant':
      R('#9DB4D0'); ctx.beginPath(); ctx.ellipse(150, 130, 86, 52, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(225, 105, 38, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(210, 108, 20, 26, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 16; ctx.beginPath(); ctx.moveTo(252, 122); ctx.quadraticCurveTo(282, 150, 262, 188); ctx.stroke(); ctx.lineWidth = 5;
      R('#fff'); ctx.beginPath(); ctx.moveTo(238, 140); ctx.quadraticCurveTo(252, 158, 240, 168); ctx.quadraticCurveTo(232, 154, 238, 140); ctx.fill(); ctx.stroke();
      R('#9DB4D0'); ctx.fillRect(92, 168, 22, 44); ctx.strokeRect(92, 168, 22, 44); ctx.fillRect(186, 168, 22, 44); ctx.strokeRect(186, 168, 22, 44);
      R('#171717'); ctx.beginPath(); ctx.arc(232, 100, 6, 0, 7); ctx.fill();
      break;
    case 'apple':
      R('#F33B24'); ctx.beginPath(); ctx.arc(128, 140, 62, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(196, 140, 62, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(150, 96); ctx.quadraticCurveTo(162, 52, 196, 44); ctx.stroke();
      R('#52B86A'); ctx.beginPath(); ctx.ellipse(216, 54, 34, 16, -25 * Math.PI / 180, 0, 7); ctx.fill(); ctx.stroke();
      R('#fff'); ctx.beginPath(); ctx.ellipse(124, 120, 13, 22, -18 * Math.PI / 180, 0, 7); ctx.fill();
      break;
    case 'bicycle':
      ctx.beginPath(); ctx.arc(92, 168, 42, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(232, 168, 42, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(92, 168); ctx.lineTo(140, 110); ctx.lineTo(196, 110); ctx.lineTo(232, 168); ctx.lineTo(140, 168); ctx.lineTo(110, 100); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(108, 92); ctx.lineTo(140, 110); ctx.stroke(); ctx.beginPath(); ctx.arc(140, 168, 12, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(190, 96); ctx.lineTo(208, 108); ctx.stroke(); ctx.beginPath(); ctx.moveTo(96, 96); ctx.lineTo(122, 96); ctx.stroke();
      break;
    case 'lighthouse':
      R('#F33B24'); ctx.beginPath(); ctx.moveTo(138, 210); ctx.lineTo(150, 80); ctx.lineTo(182, 80); ctx.lineTo(194, 210); ctx.closePath(); ctx.fill(); ctx.stroke();
      R('#fff'); ctx.fillRect(144, 118, 44, 24); ctx.fillRect(140, 162, 52, 24);
      R('#FFDA45'); ctx.fillRect(146, 44, 40, 36); ctx.strokeRect(146, 44, 40, 36);
      R('#171717'); ctx.beginPath(); ctx.moveTo(140, 46); ctx.lineTo(166, 18); ctx.lineTo(192, 46); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(196, 62); ctx.lineTo(268, 44); ctx.lineTo(268, 80); ctx.closePath(); ctx.globalAlpha = .4; ctx.fillStyle = '#FFDA45'; ctx.fill(); ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.moveTo(16, 222); ctx.quadraticCurveTo(80, 204, 140, 222); ctx.quadraticCurveTo(220, 240, 306, 218); ctx.stroke();
      break;
    case 'balloon':
      R('#F33B24'); ctx.beginPath(); ctx.ellipse(160, 100, 74, 84, 0, 0, 7); ctx.fill(); ctx.stroke();
      R('#FFDA45'); ctx.beginPath(); ctx.ellipse(160, 100, 30, 84, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(122, 178); ctx.lineTo(140, 208); ctx.moveTo(198, 178); ctx.lineTo(180, 208); ctx.stroke();
      R('#D9A05B'); ctx.fillRect(136, 206, 48, 28); ctx.strokeRect(136, 206, 48, 28);
      break;
    case 'owl':
      R('#8A5A2B'); ctx.beginPath(); ctx.ellipse(160, 140, 62, 76, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(112, 92); ctx.lineTo(100, 48); ctx.lineTo(140, 76); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(208, 92); ctx.lineTo(220, 48); ctx.lineTo(180, 76); ctx.closePath(); ctx.fill(); ctx.stroke();
      R('#FFE9B8'); ctx.beginPath(); ctx.ellipse(160, 168, 36, 42, 0, 0, 7); ctx.fill(); ctx.stroke();
      R('#fff'); ctx.beginPath(); ctx.arc(136, 116, 20, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(184, 116, 20, 0, 7); ctx.fill(); ctx.stroke();
      R('#171717'); ctx.beginPath(); ctx.arc(136, 116, 9, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(184, 116, 9, 0, 7); ctx.fill();
      R('#FFDA45'); ctx.beginPath(); ctx.moveTo(148, 136); ctx.lineTo(172, 136); ctx.lineTo(160, 154); ctx.closePath(); ctx.fill(); ctx.stroke();
      break;
    case 'car':
      R('#244BFF'); ctx.beginPath(); ctx.moveTo(36, 168); ctx.lineTo(52, 124); ctx.lineTo(108, 124); ctx.lineTo(140, 88); ctx.lineTo(210, 88); ctx.lineTo(244, 124); ctx.lineTo(284, 132); ctx.lineTo(284, 168); ctx.closePath(); ctx.fill(); ctx.stroke();
      R('#BFE3FF'); ctx.fillRect(146, 98, 56, 24); ctx.strokeRect(146, 98, 56, 24);
      R('#171717'); ctx.beginPath(); ctx.arc(92, 172, 24, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(232, 172, 24, 0, 7); ctx.fill();
      R('#fff'); ctx.beginPath(); ctx.arc(92, 172, 9, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(232, 172, 9, 0, 7); ctx.fill();
      break;
    case 'umbrella':
      R('#FF91B8'); ctx.beginPath(); ctx.arc(160, 150, 110, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(160, 40); ctx.lineTo(160, 196); ctx.stroke();
      ctx.beginPath(); ctx.arc(160, 210, 18, 0, Math.PI); ctx.stroke();
      R('#FFDA45'); ctx.beginPath(); ctx.arc(104, 150, 16, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(216, 150, 16, 0, 7); ctx.fill(); ctx.stroke();
      break;
    case 'key':
      R('#FFDA45'); ctx.beginPath(); ctx.arc(112, 120, 44, 0, 7); ctx.fill(); ctx.stroke();
      R('#F7F7F5'); ctx.beginPath(); ctx.arc(112, 120, 20, 0, 7); ctx.fill(); ctx.stroke();
      R('#FFDA45'); ctx.fillRect(148, 104, 118, 30); ctx.strokeRect(148, 104, 118, 30);
      ctx.fillRect(226, 132, 18, 34); ctx.strokeRect(226, 132, 18, 34);
      ctx.fillRect(196, 132, 18, 26); ctx.strokeRect(196, 132, 18, 26);
      break;
    case 'camera':
      R('#171717'); ctx.fillRect(52, 84, 216, 118); ctx.strokeRect(52, 84, 216, 118);
      R('#F33B24'); ctx.fillRect(52, 84, 216, 26);
      R('#fff'); ctx.beginPath(); ctx.arc(160, 150, 44, 0, 7); ctx.fill(); ctx.stroke();
      R('#244BFF'); ctx.beginPath(); ctx.arc(160, 150, 26, 0, 7); ctx.fill(); ctx.stroke();
      R('#FFDA45'); ctx.fillRect(104, 62, 34, 24); ctx.strokeRect(104, 62, 34, 24); ctx.fillRect(196, 64, 22, 22); ctx.strokeRect(196, 64, 22, 22);
      break;
    case 'whale':
      R('#244BFF'); ctx.beginPath(); ctx.moveTo(36, 140); ctx.quadraticCurveTo(90, 66, 200, 92); ctx.quadraticCurveTo(258, 106, 256, 142); ctx.quadraticCurveTo(200, 188, 96, 178); ctx.quadraticCurveTo(48, 172, 36, 140); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(252, 118); ctx.quadraticCurveTo(292, 92, 300, 78); ctx.quadraticCurveTo(292, 118, 300, 144); ctx.quadraticCurveTo(278, 148, 252, 142); ctx.closePath(); ctx.fill(); ctx.stroke();
      R('#fff'); ctx.beginPath(); ctx.ellipse(140, 158, 66, 22, 0, 0, 7); ctx.fill();
      R('#171717'); ctx.beginPath(); ctx.arc(84, 128, 7, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.moveTo(110, 66); ctx.quadraticCurveTo(120, 40, 104, 26); ctx.moveTo(138, 60); ctx.quadraticCurveTo(150, 34, 138, 18); ctx.stroke();
      break;
    case 'tree':
      R('#8A5A2B'); ctx.fillRect(148, 150, 24, 70); ctx.strokeRect(148, 150, 24, 70);
      R('#52B86A'); ctx.beginPath(); ctx.arc(112, 112, 44, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(208, 112, 44, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(160, 78, 52, 0, 7); ctx.fill(); ctx.stroke();
      R('#F33B24'); [[120, 96], [196, 102], [162, 128], [140, 140]].forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.fill(); ctx.stroke(); });
      break;
    case 'castle':
      R('#C9CDD6'); ctx.fillRect(84, 110, 152, 110); ctx.strokeRect(84, 110, 152, 110);
      ctx.fillRect(48, 76, 52, 144); ctx.strokeRect(48, 76, 52, 144);
      ctx.fillRect(220, 76, 52, 144); ctx.strokeRect(220, 76, 52, 144);
      for (let x = 84; x < 236; x += 30) { ctx.fillRect(x, 92, 18, 22); ctx.strokeRect(x, 92, 18, 22); }
      R('#F33B24'); ctx.beginPath(); ctx.moveTo(74, 78); ctx.lineTo(74, 42); ctx.lineTo(106, 54); ctx.lineTo(74, 66); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(246, 78); ctx.lineTo(246, 42); ctx.lineTo(278, 54); ctx.lineTo(246, 66); ctx.closePath(); ctx.fill(); ctx.stroke();
      R('#171717'); ctx.beginPath(); ctx.arc(160, 196, 26, Math.PI, 0); ctx.closePath(); ctx.fill();
      R('#FFDA45'); ctx.fillRect(150, 132, 20, 24); ctx.strokeRect(150, 132, 20, 24);
      break;
    case 'penguin':
      R('#171717'); ctx.beginPath(); ctx.ellipse(160, 132, 56, 80, 0, 0, 7); ctx.fill(); ctx.stroke();
      R('#fff'); ctx.beginPath(); ctx.ellipse(160, 150, 36, 56, 0, 0, 7); ctx.fill();
      R('#FFDA45'); ctx.beginPath(); ctx.moveTo(146, 118); ctx.lineTo(174, 118); ctx.lineTo(160, 136); ctx.closePath(); ctx.fill(); ctx.stroke();
      R('#fff'); ctx.beginPath(); ctx.arc(144, 96, 10, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(176, 96, 10, 0, 7); ctx.fill(); ctx.stroke();
      R('#171717'); ctx.beginPath(); ctx.arc(144, 96, 4.5, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(176, 96, 4.5, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.moveTo(106, 140); ctx.quadraticCurveTo(84, 176, 104, 196); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(214, 140); ctx.quadraticCurveTo(236, 176, 216, 196); ctx.stroke();
      R('#F33B24'); ctx.beginPath(); ctx.ellipse(138, 218, 20, 8, -14 * Math.PI / 180, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(182, 218, 20, 8, 14 * Math.PI / 180, 0, 7); ctx.fill(); ctx.stroke();
      break;
    case 'banana':
      R('#FFDA45'); ctx.beginPath(); ctx.moveTo(72, 66); ctx.quadraticCurveTo(96, 196, 252, 190); ctx.quadraticCurveTo(140, 150, 110, 70); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(108, 64); ctx.lineTo(126, 38); ctx.stroke();
      break;
    default:
      R('#FFDA45'); ctx.beginPath(); ctx.arc(160, 120, 70, 0, 7); ctx.fill(); ctx.stroke();
  }
}

function PixelCanvas({ shapeId, revealed, endsAt, durationMs }: { shapeId: string; revealed: boolean; endsAt: number; durationMs: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const spriteRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (!spriteRef.current) { spriteRef.current = document.createElement('canvas'); spriteRef.current.width = 320; spriteRef.current.height = 240; }
    const sprite = spriteRef.current;
    const sctx = sprite.getContext('2d')!;
    drawShape(sctx, shapeId);
    const small = document.createElement('canvas');
    const draw = () => {
      const canvas = ref.current; if (!canvas) return;
      const ctx = canvas.getContext('2d'); if (!ctx) return;
      const frac = revealed ? 1 : Math.min(1, Math.max(0, 1 - (endsAt - Date.now()) / Math.max(1, durationMs)));
      const cell = revealed ? 1 : Math.max(2, Math.round(26 - frac * 24));
      const cols = Math.ceil(320 / cell), rows = Math.ceil(240 / cell);
      small.width = cols; small.height = rows;
      const s2 = small.getContext('2d')!;
      s2.imageSmoothingEnabled = true;
      s2.drawImage(sprite, 0, 0, cols, rows);
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, 320, 240);
      ctx.drawImage(small, 0, 0, 320, 240);
    };
    draw();
    if (!revealed) { const id = setInterval(draw, 240); return () => clearInterval(id); }
  }, [shapeId, revealed, endsAt, durationMs]);
  return <canvas ref={ref} width={320} height={240} role="img" aria-label={revealed ? 'The revealed picture' : 'A pixelated mystery picture'} />;
}

/* ---------------- main screen ---------------- */
export default function GameScreen({ view, humour, onSubmit, onPowerup, onAdvance, onLeave, notify }: Props) {
  const m = view.match;
  const q = m.question;
  const roundKey = `${m.roundIndex}:${q.id}:${q.bluffStage || ''}:${q.stageRole || ''}`;
  const meta = modeMeta(q.mode);
  const left = useCountdown(m.phaseEndsAt, m.durationMs);
  const secs = Math.ceil(left / 1000);
  const lastTick = useRef(0);
  useEffect(() => {
    if (m.phase === 'question' && secs <= 3 && secs > 0 && lastTick.current !== secs) { lastTick.current = secs; sfx('tick'); buzz(12); }
  }, [secs, m.phase]);

  const playersById = useMemo(() => Object.fromEntries(view.players.map((p: any) => [p.id, p])), [view.players]);
  const lang = view.settings.language || 'en';
  const isHost = view.hostId === view.youId;

  const report = async () => {
    const reason = window.prompt('What is wrong with this question? (sent to moderators)', '');
    if (!reason) return;
    try { await fetch('/api/reports', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ questionId: q.id, prompt: q.prompt, reason }) }); notify('Report filed. Thank you.', 'good'); }
    catch { notify('Could not file the report right now.', 'bad'); }
  };

  return (
    <main className="game-wrap">
      <div className="game-top">
        <div className="mode-banner" style={{ background: meta.color }}>
          <div className="mb-name">{meta.name}</div>
          <div style={{ fontWeight: 700, fontSize: '.82rem' }}>{t(lang, 'round')} {m.roundIndex + 1}/{m.totalRounds}{m.finalMultiplier > 1 ? ` · ${t(lang, 'final')}` : ''}</div>
        </div>
        <div className="timer-box" aria-live="off">
          <div className="timer-num">{m.phase === 'question' ? secs : m.phase === 'reveal' ? '★' : '◆'}</div>
          <div className="timer-bar"><div className={`timer-fill ${secs <= 5 && m.phase === 'question' ? 'low' : ''}`} style={{ width: `${Math.min(100, Math.max(0, (left / Math.max(1, m.durationMs)) * 100))}%` }} /></div>
          <div style={{ fontSize: '.68rem', fontWeight: 800, textTransform: 'uppercase' }}>{m.phase === 'question' ? 'seconds left' : m.phase}</div>
        </div>
      </div>

      <div className="game-grid">
        <aside className="players-rail" aria-label="Players">
          {view.players.filter((p: any) => !p.isSpectator).map((p: any) => {
            const answered = (m.answeredIds || []).includes(p.id);
            const revealEntry = m.reveal?.entries?.find((e: any) => e.playerId === p.id);
            let mood: Mood = 'idle';
            if (m.phase === 'reveal' || m.phase === 'leaderboard') mood = revealEntry?.correct ? 'happy' : revealEntry ? 'sad' : 'waiting';
            else if (answered) mood = 'confident';
            else if (q.mode === 'who-knows') mood = 'thinking';
            return (
              <div key={p.id} className={`mini-player ${p.id === view.youId ? 'me' : ''}`}>
                <Character id={p.characterId} color={p.color} accessory={p.accessory} size={40} mood={mood} />
                <span>
                  <span className="mp-name">{p.name}{p.isBot ? ' 🤖' : ''}</span><br />
                  <span className={`mp-status ${answered ? 'done' : 'wait'}`}>{p.eliminated ? 'eliminated' : answered ? '✓ locked in' : 'thinking…'}{m.kind === 'survival' ? ` · ♥${p.lives}` : ''}</span>
                </span>
                <span className="mp-score"><RollingNumber value={p.score} /></span>
              </div>
            );
          })}
          {view.players.filter((p: any) => p.isSpectator).length > 0 && (
            <div className="mini-player" style={{ opacity: .8 }}>
              <span className="mp-name">Spectators: {view.players.filter((p: any) => p.isSpectator).map((p: any) => p.name).join(', ')}</span>
            </div>
          )}
        </aside>

        <section>
          {m.phase === 'mode-intro' ? (
            <div className="stage-card intro-card">
              <span className="chip" style={{ background: meta.color, color: meta.color === '#FFDA45' || meta.color === '#FF91B8' ? '#171717' : '#fff' }}>
                {t(lang, 'round')} {m.roundIndex + 1} of {m.totalRounds}
              </span>
              <div className="intro-mode-name" style={{ color: meta.color === '#171717' ? 'var(--ink)' : meta.color }}>{meta.name}</div>
              <p style={{ fontWeight: 700, fontSize: '1.1rem', maxWidth: 520, margin: '0 auto' }}>{meta.tagline}</p>
              <p style={{ opacity: .8, maxWidth: 560, margin: '8px auto 0' }}>{meta.how}</p>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 16 }}>
                <Character id={3} color="#F33B24" size={74} mood="thinking" />
                <Character id={2} color="#FF91B8" size={74} mood="happy" />
                <Character id={7} color="#244BFF" size={74} mood="surprised" />
              </div>
              <p className="hand-note" style={{ marginTop: 12 }}>get ready… the clock starts next</p>
            </div>
          ) : (
            <RoundInner key={roundKey} view={view} humour={humour} onSubmit={onSubmit} onPowerup={onPowerup} notify={notify} />
          )}

          <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
            {isHost && (m.phase === 'reveal' || m.phase === 'leaderboard') && (
              <button type="button" className="btn btn-sm" onClick={onAdvance}>Host: skip ahead ⏩</button>
            )}
            <button type="button" className="btn btn-text btn-sm" onClick={report}>Report question</button>
            <button type="button" className="btn btn-text btn-sm" onClick={onLeave}>Leave match</button>
          </div>
        </section>
      </div>
    </main>
  );
}

/* ---------------- one round ---------------- */
function RoundInner({ view, humour, onSubmit, onPowerup, notify }: Omit<Props, 'onAdvance' | 'onLeave'>) {
  const m = view.match;
  const q = m.question;
  const me = view.players.find((p: any) => p.id === view.youId);
  const meta = modeMeta(q.mode);
  const lang = view.settings.language || 'en';
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [cells, setCells] = useState<Record<string, string>>({});
  const [estimateUnit, setEstimateUnit] = useState(q.unit || '');
  const [order, setOrder] = useState<string[]>(q.events?.map((e: any) => e.event) || []);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [whoText, setWhoText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { inputRef.current?.focus({ preventScroll: true }); }, []);

  const submit = async (answer: any, successSound: any = 'submit') => {
    setBusy(true); setErr('');
    const res = await onSubmit(answer);
    setBusy(false);
    if (res && res.ok === false) { setErr(res.error || 'Hmm, that was rejected.'); sfx('wrong'); buzz(50); }
    else { sfx(successSound); buzz(20); }
    return res;
  };

  const duringQuestion = m.phase === 'question';
  const locked = m.youAnswered && duringQuestion && !['chain', 'pixel', 'speed'].includes(q.mode);
  const reveal = m.reveal;

  const submitMcq = (opt: string) => { setPicked(opt); submit(opt, 'correct'); };

  const powerupsBar = me && !me.isBot && !me.isSpectator && (
    <div className="powerbar" aria-label="Power-ups">
      <span style={{ fontWeight: 800, alignSelf: 'center' }}>⚡ {t(lang, 'powerups')}:</span>
      {PW.map((pw) => {
        const count = me.powerups?.[pw.kind] ?? 0;
        const active = (pw.kind === 'double' && m.myFlags?.double) || (pw.kind === 'shield' && m.myFlags?.shield) || (pw.kind === 'hint' && q.hint);
        return (
          <button key={pw.kind} type="button" className={`pw-btn ${active ? 'pw-active' : ''}`} disabled={count <= 0 || !duringQuestion || busy}
            onClick={async () => { const r = await onPowerup(pw.kind); if (r?.ok) sfx('power'); }} title={`${pw.label} — ${count} left`}>
            <span aria-hidden>{pw.icon}</span> {pw.label} <span className="pw-count">{count}</span>
          </button>
        );
      })}
    </div>
  );

  const header = (
    <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <span className="chip" style={{ background: meta.color, color: meta.color === '#FFDA45' || meta.color === '#FF91B8' || meta.color === '#52B86A' ? '#171717' : '#fff' }}>{meta.name}</span>
        <span className="chip">{q.category}</span>
        {q.letter && <span className="letter-badge" aria-label={`Letter ${q.letter}`}>{q.letter}</span>}
        {view.settings.powerupsEnabled === false && <span className="chip">power-ups off</span>}
      </div>
      <h2 className="prompt-text">{q.prompt}</h2>
      {q.bridge && duringQuestion && (
        <div className="island-row">
          <div className="island">{q.bridge.a}</div>
          <div className="bridge-zone"><div style={{ textAlign: 'center', fontWeight: 800 }}>+ ? =</div><div className="bridge-planks">{Array.from({ length: 7 }).map((_, i) => <span key={i} className="plank" />)}</div></div>
          <div className="island b">{q.bridge.b}</div>
        </div>
      )}
      {err && <p role="alert" style={{ color: 'var(--vermilion)', fontWeight: 800, margin: '10px 0 0' }}>{err}</p>}
      {q.hint && <div className="hint-note">💡 Hint: {q.hint}</div>}
    </>
  );

  /* ---------- reveal / leaderboard ---------- */
  if (m.phase === 'reveal' || m.phase === 'leaderboard') {
    return (
      <div className="stage-card">
        {header}
        <RevealBody view={view} humour={humour} />
        {powerupsBar}
      </div>
    );
  }

  /* ---------- active question forms ---------- */
  let form: React.ReactNode = null;

  const textForm = (placeholder: string, btnLabel = t(lang, 'submit')) => (
    <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) { submit(text); setText(''); } }}>
      <div className="answer-row">
        <input ref={inputRef} className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} maxLength={120} aria-label="Your answer" disabled={busy || locked} autoComplete="off" />
        <button type="submit" className="btn btn-vermilion" disabled={busy || locked || !text.trim()}>{locked ? t(lang, 'lockedIn') : btnLabel}</button>
      </div>
    </form>
  );

  if (locked) {
    form = <div className="locked-note"><Character id={me.characterId} color={me.color} size={44} mood="confident" accessory={me.accessory} /><span>{t(lang, 'lockedIn')} — now we wait for everyone else. {view.settings.powerupsEnabled ? 'Second Chance can still unlock you.' : ''}</span></div>;
  } else if (q.mode === 'odd-mind' || q.mode === 'brain-bridge') {
    form = textForm(q.mode === 'odd-mind' ? `A ${q.category.toLowerCase()} starting with ${q.letter}…` : 'The connecting word or idea…');
  } else if (q.mode === 'estimate') {
    const units = q.unit === 'km' ? ['km', 'mi', 'm'] : q.unit === 'm' ? ['m', 'km', 'ft'] : q.unit === 'kg' ? ['kg', 'g'] : [q.unit || ''];
    form = (
      <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) submit(`${text.replace(',', '.')} ${estimateUnit}`.trim()); }}>
        <div className="answer-row">
          <input ref={inputRef} className="input" style={{ fontFamily: "'IBM Plex Mono', monospace" }} value={text} onChange={(e) => setText(e.target.value)} placeholder={q.isYear ? 'e.g. 1969' : 'Type a number…'} inputMode="decimal" aria-label="Your estimate" disabled={busy} autoComplete="off" />
          {!q.isYear && units.length > 1 && (
            <select className="select" style={{ flex: '0 0 110px', width: 110 }} value={estimateUnit} onChange={(e) => setEstimateUnit(e.target.value)} aria-label="Unit">
              {units.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          )}
          <button type="submit" className="btn btn-vermilion" disabled={busy || !text.trim()}>{t(lang, 'submit')}</button>
        </div>
        <p className="field-hint" style={{ marginTop: 8 }}>Units are converted for you. {q.isYear ? 'Closest year wins.' : 'Closest guess wins.'}</p>
      </form>
    );
  } else if (q.mode === 'bluff') {
    if (q.bluffStage === 'bluff') {
      form = (
        <>
          <p style={{ fontWeight: 600 }}>Invent a believable <strong>wrong</strong> answer. The more people pick it later, the more points you earn.</p>
          {textForm('Your bluff… try sounding boringly plausible')}
        </>
      );
    } else {
      form = (
        <>
          <p style={{ fontWeight: 600 }}>One of these placards is the truth. The others were invented by your friends. <strong>You can&apos;t pick your own bluff.</strong></p>
          <div className="placard-grid">
            {(q.placards || []).map((pl: any) => (
              <button key={pl.id} type="button" className={`placard ${picked === pl.id ? 'correct' : ''}`} disabled={busy} onClick={() => { setPicked(pl.id); submit(pl.id, 'paper'); }}>
                {pl.text}
              </button>
            ))}
          </div>
        </>
      );
    }
  } else if (q.mode === 'category-chaos') {
    form = (
      <form onSubmit={(e) => { e.preventDefault(); submit(cells); }}>
        <div className="chaos-grid">
          {(q.categories || []).map((cat: string) => (
            <div key={cat} className="chaos-cell field" style={{ marginBottom: 0 }}>
              <label htmlFor={`chaos-${cat}`}>{cat} ({q.letter})</label>
              <input id={`chaos-${cat}`} className="input" value={cells[cat] || ''} onChange={(e) => setCells({ ...cells, [cat]: e.target.value })} placeholder={`${q.letter}…`} maxLength={40} disabled={busy} autoComplete="off" />
            </div>
          ))}
        </div>
        <div className="answer-row">
          <button type="submit" className="btn btn-vermilion" disabled={busy}>{t(lang, 'submit')} the sheet</button>
          <span className="field-hint" style={{ alignSelf: 'center' }}>Valid = 10pts · unique valid = 20pts · per category. Blank cells score 0.</span>
        </div>
      </form>
    );
  } else if (q.mode === 'chain') {
    form = (
      <div>
        <div className="chain-tiles" aria-label="Current chain">
          {(q.chain || []).map((w: string, i: number) => (
            <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              {i > 0 && <span className="chain-link">⇢</span>}
              <span className="chain-tile" style={{ borderColor: 'var(--ink)', background: i === (q.chain.length - 1) ? 'var(--butter)' : '#fff' }}>{w}</span>
            </span>
          ))}
          <span className="chip" style={{ background: 'var(--cobalt)', color: '#fff' }}>next: {q.nextLetter}</span>
        </div>
        {(q.strikes ?? 0) > 0 && <p style={{ fontWeight: 800, color: 'var(--vermilion)' }}>⚠ {q.strikes} invalid attempt{q.strikes > 1 ? 's' : ''} — 3 strikes and you&apos;re benched for this chain.</p>}
        <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) submit(text).then(() => setText('')); }}>
          <div className="answer-row">
            <input ref={inputRef} className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={`Something starting with ${q.nextLetter}…`} maxLength={40} aria-label="Chain word" disabled={busy} autoComplete="off" />
            <button type="submit" className="btn btn-cobalt" disabled={busy || !text.trim()}>Link it ⛓</button>
          </div>
        </form>
        <p className="field-hint" style={{ marginTop: 8 }}>Everyone builds one shared chain at the same time. Each valid word = 20 points.</p>
      </div>
    );
  } else if (q.mode === 'who-knows') {
    const featured = view.players.find((p: any) => p.id === q.featuredId);
    const role = q.stageRole;
    const choicesForm = (label: string) => (
      <div>
        <div className="opt-grid">
          {(q.choices || []).map((c: string) => (
            <button key={c} type="button" className={`opt-btn ${picked === c ? 'picked' : ''}`} onClick={() => setPicked(c)} disabled={busy}>{c}</button>
          ))}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); const ans = whoText.trim() || picked; if (ans) submit(ans, 'paper'); }}>
          <div className="answer-row">
            <input className="input" value={whoText} onChange={(e) => setWhoText(e.target.value)} placeholder="…or type a custom answer" maxLength={80} aria-label="Custom answer" disabled={busy} />
            <button type="submit" className="btn btn-pink" disabled={busy || (!picked && !whoText.trim())}>{label}</button>
          </div>
        </form>
      </div>
    );
    form = (
      <div>
        <div className="tv-screen">
          {featured && <Character id={featured.characterId} color={featured.color} size={110} mood={role === 'featured' ? 'thinking' : 'happy'} accessory={featured.accessory} />}
          <div className="display" style={{ fontWeight: 800, fontSize: '1.3rem' }}>{featured ? `${featured.name} answers in private…` : '…'}</div>
          <div style={{ opacity: .9 }}>{role === 'featured' ? 'Your answer is the target. Be honest — your friends are watching (telepathically).' : role === 'waiting-featured' ? 'Shhh. The featured player is committing to an answer.' : role === 'waiting-predictions' ? 'Predictions are flying in. You just wait there, looking mysterious.' : 'Predict what they picked. Match = 100 points.'}</div>
        </div>
        {role === 'featured' && choicesForm('Lock my answer')}
        {role === 'predictor' && choicesForm('Lock my prediction')}
      </div>
    );
  } else if (q.mode === 'pixel') {
    form = (
      <div>
        <div className="pixel-frame"><PixelCanvas shapeId={q.shapeId} revealed={false} endsAt={m.phaseEndsAt} durationMs={m.durationMs} /></div>
        <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) submit(text, 'paper').then(() => setText('')); }}>
          <div className="answer-row">
            <input ref={inputRef} className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="What is it? Guess early for more points…" maxLength={60} aria-label="Your guess" disabled={busy || (q.pixelAttemptsLeft ?? 5) <= 0} autoComplete="off" />
            <button type="submit" className="btn btn-grass" disabled={busy || !text.trim() || (q.pixelAttemptsLeft ?? 5) <= 0}>Guess</button>
          </div>
        </form>
        <p className="field-hint" style={{ marginTop: 8 }}>{q.pixelAttemptsLeft ?? 5} guesses left · earlier finds pay more · the picture sharpens as the clock runs</p>
      </div>
    );
  } else if (q.mode === 'timeline') {
    const move = (i: number, dir: -1 | 1) => {
      const j = i + dir; if (j < 0 || j >= order.length) return;
      const next = [...order]; [next[i], next[j]] = [next[j], next[i]]; setOrder(next); sfx('paper');
    };
    form = (
      <div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9, marginTop: 14 }} role="list" aria-label="Event tickets, oldest first">
          {order.map((ev, i) => (
            <div key={ev} className={`ticket ${dragIdx === i ? 'dragging' : ''}`}
              draggable onDragStart={() => setDragIdx(i)}
              onDragOver={(e) => { e.preventDefault(); if (dragIdx != null && dragIdx !== i) { const next = [...order]; const [moved] = next.splice(dragIdx, 1); next.splice(i, 0, moved); setOrder(next); setDragIdx(i); } }}
              onDragEnd={() => setDragIdx(null)}>
              <span className="rank-badge">{i + 1}</span>
              <span style={{ flex: 1, fontWeight: 700 }}>{ev}</span>
              <button type="button" className="btn btn-sm" aria-label={`Move ${ev} earlier`} onClick={() => move(i, -1)} disabled={i === 0}>↑</button>
              <button type="button" className="btn btn-sm" aria-label={`Move ${ev} later`} onClick={() => move(i, 1)} disabled={i === order.length - 1}>↓</button>
              <span aria-hidden style={{ cursor: 'grab', opacity: .6 }}>⠿</span>
            </div>
          ))}
        </div>
        <div className="answer-row">
          <button type="button" className="btn btn-vermilion" disabled={busy} onClick={() => submit(order)}>{t(lang, 'submit')} this order</button>
          <span className="field-hint" style={{ alignSelf: 'center' }}>Drag tickets, or use ↑ ↓ buttons (keyboard friendly).</span>
        </div>
      </div>
    );
  } else if (q.mode === 'higher-lower') {
    form = (
      <div>
        <div className="island-row" style={{ justifyContent: 'center' }}>
          <div className="island" style={{ fontSize: '1.05rem' }}>{q.pair?.aLabel}</div>
          <div className="display" style={{ fontWeight: 800, fontSize: '1.6rem' }}>VS</div>
          <div className="island b" style={{ fontSize: '1.05rem' }}>{q.pair?.bLabel}</div>
        </div>
        <div className="opt-grid">
          {(q.options || []).map((o: string) => (
            <button key={o} type="button" className={`opt-btn ${picked === o ? 'picked' : ''}`} disabled={busy} onClick={() => submitMcq(o)}>{o === 'The first one' ? '⬅ First is bigger' : 'Second is bigger ➡'}</button>
          ))}
        </div>
      </div>
    );
  } else if (q.mode === 'speed') {
    const sp = q.speed || { index: 0, score: 0, correct: 0 };
    form = (
      <div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <span className="chip" style={{ background: 'var(--butter)' }}>Q{sp.index + 1} · score {sp.score}</span>
          <span className="chip">✓ {sp.correct} correct</span>
        </div>
        <div className="opt-grid">
          {(q.options || []).map((o: string) => (
            <button key={o} type="button" className={`opt-btn ${picked === o ? 'picked' : ''}`} disabled={busy} onClick={() => { setPicked(o); submit(o, 'click'); const t = setTimeout(() => setPicked(null), 350); }}>{o}</button>
          ))}
        </div>
        <p className="field-hint" style={{ marginTop: 10 }}>Correct = 100 + speed bonus. Keep going until time runs out.</p>
      </div>
    );
  } else if (q.mode === 'two-truths') {
    form = (
      <div className="placard-grid" style={{ gridTemplateColumns: '1fr' }}>
        {(q.statements || []).map((s: string) => (
          <button key={s} type="button" className={`placard ${picked === s ? 'correct' : ''}`} style={{ textAlign: 'left', background: picked === s ? undefined : 'var(--pink)' }} disabled={busy} onClick={() => submitMcq(s)}>
            “{s}”
          </button>
        ))}
      </div>
    );
  } else {
    // MCQ family: survival / odd-one
    form = (
      <div className="opt-grid">
        {(q.options || []).map((o: string) => (
          <button key={o} type="button" className={`opt-btn ${picked === o ? 'picked' : ''}`} disabled={busy} onClick={() => submitMcq(o)}>{o}</button>
        ))}
      </div>
    );
  }

  return (
    <div className="stage-card">
      {header}
      {form}
      {powerupsBar}
    </div>
  );
}

/* ---------------- reveal ---------------- */
function RevealBody({ view, humour }: { view: any; humour: boolean }) {
  const m = view.match;
  const q = m.question;
  const reveal = m.reveal || { entries: [], explanation: '' };
  const entries = [...reveal.entries].sort((a: any, b: any) => b.points - a.points);
  const byId = Object.fromEntries(view.players.map((p: any) => [p.id, p]));
  const [snack] = useState(() => pickLine(MICROCOPY.correct));

  const snackLine = (() => {
    if (!humour || !entries.length) return null;
    if (q.mode === 'odd-mind') {
      const groups: Record<string, number> = {};
      entries.forEach((e: any) => { if (e.canonical) groups[e.canonical] = (groups[e.canonical] || 0) + 1; });
      const dup = Object.values(groups).find((n) => n >= 2);
      if (dup) return pickLine(MICROCOPY.duplicate);
      if (entries.some((e: any) => e.correct)) return pickLine(MICROCOPY.unique);
    }
    if (entries[0]?.correct && entries[0].elapsedMs > 18000) return pickLine(MICROCOPY.lastSecond);
    if (entries.every((e: any) => !e.correct)) return pickLine(MICROCOPY.wrong);
    return snack;
  })();

  const row = (e: any, i: number) => {
    const p = byId[e.playerId] || { name: e.name, characterId: e.characterId, color: '#F33B24' };
    const mood: Mood = e.correct ? 'celebrating' : !e.answer || e.answer.startsWith('(no') ? 'sleepy' : 'sad';
    return (
      <div key={e.playerId} className={`score-row ${i === 0 && e.points > 0 ? 'top' : ''}`} style={{ animationDelay: `${i * 90}ms` }}>
        <span className="rank-badge">{i + 1}</span>
        <Character id={p.characterId ?? e.characterId ?? 0} color={p.color || '#F33B24'} size={42} mood={mood} accessory={p.accessory} />
        <span style={{ minWidth: 0 }}>
          <strong>{p.name}</strong>
          <div className="sr-answer">“{e.answer || '—'}”{e.matched ? ` → ${e.matched}` : ''}{e.canonical && e.canonical !== e.answer ? ` (${e.canonical})` : ''}</div>
        </span>
        <span className="sr-points points-pop">+{e.points}</span>
      </div>
    );
  };

  let special: React.ReactNode = null;
  if (q.mode === 'odd-mind') {
    const groups = new Map<string, any[]>();
    for (const e of entries) {
      const key = e.canonical ? `v:${e.canonical.toLowerCase()}` : `x:${(e.answer || '').toLowerCase()}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(e);
    }
    const sorted = [...groups.values()].sort((a, b) => {
      const au = a[0].correct && a.length === 1 ? 0 : 1, bu = b[0].correct && b.length === 1 ? 0 : 1;
      return au - bu || b[0].points - a[0].points;
    });
    special = (
      <div className="slip-stack">
        {sorted.map((g, gi) => {
          const first = g[0];
          const unique = first.correct && g.length === 1;
          return (
            <div key={gi} className="paper-slip" style={{ animationDelay: `${gi * 130}ms`, opacity: first.correct ? 1 : 0.75 }}>
              {unique && <span className="unique-burst">UNIQUE!</span>}
              <div className="slip-word">“{first.answer || '—'}”</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                {g.map((e: any) => {
                  const p = byId[e.playerId];
                  return <span key={e.playerId} title={p?.name || e.name}><Character id={p?.characterId ?? e.characterId ?? 0} color={p?.color || '#F33B24'} size={34} mood={e.correct ? 'happy' : 'sad'} /></span>;
                })}
                <span className="mono" style={{ fontWeight: 600, marginLeft: 4 }}>{first.correct ? `+${first.points}` : 'invalid'}</span>
              </div>
              <div style={{ fontSize: '.75rem', fontWeight: 700, opacity: .75 }}>{g.length > 1 ? `${g.length} minds said the same thing` : first.correct ? 'nobody else said that' : 'not in the bank'}</div>
            </div>
          );
        })}
      </div>
    );
  } else if (q.mode === 'brain-bridge' && q.bridge) {
    const correctCount = entries.filter((e: any) => e.correct).length;
    special = (
      <div className="island-row">
        <div className="island">{q.bridge.a}</div>
        <div className="bridge-zone">
          <div className="bridge-planks">{Array.from({ length: 8 }).map((_, i) => <span key={i} className="plank" style={i < correctCount * 2 ? {} : undefined} />)}</div>
          <div style={{ textAlign: 'center', fontWeight: 700, marginTop: 6 }}>{correctCount ? `Bridge built by ${correctCount} mind${correctCount > 1 ? 's' : ''}!` : 'The bridge stayed theoretical.'}</div>
        </div>
        <div className="island b">{q.bridge.b}</div>
      </div>
    );
  } else if (q.mode === 'estimate' && reveal.truth != null) {
    const guesses = entries.filter((e: any) => typeof e.guess === 'number').map((e: any) => e.guess);
    const all = [...guesses, reveal.truth];
    let min = Math.min(...all), max = Math.max(...all);
    const pad = (max - min) * 0.12 || Math.abs(max) * 0.1 || 1;
    min -= pad; max += pad;
    const pct = (v: number) => `${Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100))}%`;
    special = (
      <div className="scale-wrap">
        <div className="scale-track">
          <span className="scale-truth" style={{ left: pct(reveal.truth) }}>TRUE: {reveal.truth} {reveal.truthUnit || ''}</span>
          {entries.filter((e: any) => typeof e.guess === 'number').map((e: any) => {
            const p = byId[e.playerId];
            return (
              <span key={e.playerId} className="scale-marker" style={{ left: pct(e.guess) }} title={`${p?.name || e.name}: ${e.guess}`}>
                <Character id={p?.characterId ?? e.characterId ?? 0} color={p?.color || '#F33B24'} size={36} mood={e.points >= 80 ? 'celebrating' : 'idle'} />
              </span>
            );
          })}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: "'IBM Plex Mono', monospace", fontSize: '.75rem', marginTop: 44 }}>
          <span>{Math.round(min)} {reveal.truthUnit || ''}</span><span>{Math.round(max)} {reveal.truthUnit || ''}</span>
        </div>
      </div>
    );
  } else if (q.mode === 'bluff') {
    special = (
      <div className="placard-grid">
        {(reveal.placards || []).map((pl: any) => {
          const author = pl.isCorrect ? null : byId[pl.authorId];
          const pickers = entries.filter((e: any) => e.pickedId === pl.id);
          return (
            <div key={pl.id} className={`placard ${pl.isCorrect ? 'correct' : ''}`}>
              <div>{pl.text}</div>
              <div style={{ fontSize: '.8rem', marginTop: 10, fontWeight: 800 }}>
                {pl.isCorrect ? '★ THE TRUTH (OFFBEAT)' : `✎ bluff by ${author?.name || 'someone'}`}
              </div>
              <div style={{ fontSize: '.78rem', marginTop: 2 }}>{pickers.length ? `picked by ${pickers.map((e: any) => byId[e.playerId]?.name || e.name).join(', ')}` : 'no takers'}</div>
              {!pl.isCorrect && author && (
                <div style={{ display: 'flex', justifyContent: 'center', marginTop: 6 }}><Character id={author.characterId} color={author.color} size={44} mood={pickers.length ? 'laughing' : 'waiting'} /></div>
              )}
            </div>
          );
        })}
      </div>
    );
  } else if (q.mode === 'category-chaos') {
    special = (
      <div style={{ overflowX: 'auto', marginTop: 14 }}>
        <table className="plain">
          <thead><tr><th>Player</th>{(q.categories || []).map((c: string) => <th key={c}>{c}</th>)}<th>Pts</th></tr></thead>
          <tbody>
            {entries.map((e: any) => (
              <tr key={e.playerId}>
                <td><strong>{byId[e.playerId]?.name || e.name}</strong></td>
                {(q.categories || []).map((c: string) => {
                  const cell = e.cells?.[c];
                  return <td key={c}>{cell?.answer || '—'} {cell ? (cell.valid ? (cell.unique ? '★' : '✓') : '✗') : ''}</td>;
                })}
                <td className="mono"><strong>+{e.points}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  } else if (q.mode === 'chain') {
    special = (
      <div className="chain-tiles">
        {(reveal.chainFinal || []).map((w: string, i: number) => (
          <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            {i > 0 && <span className="chain-link">⇢</span>}
            <span className="chain-tile" style={{ background: i === reveal.chainFinal.length - 1 ? 'var(--butter)' : '#fff' }}>{w}</span>
          </span>
        ))}
      </div>
    );
  } else if (q.mode === 'timeline') {
    special = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14 }}>
        {(reveal.correctOrder || []).map((ev: any, i: number) => (
          <div key={i} className="ticket"><span className="rank-badge">{i + 1}</span><span style={{ flex: 1, fontWeight: 700 }}>{ev.event}</span><span className="t-year">{ev.year}</span></div>
        ))}
      </div>
    );
  } else if (q.mode === 'who-knows') {
    const featuredEntry = entries.find((e: any) => e.featured);
    const featuredP = featuredEntry ? byId[featuredEntry.playerId] : null;
    special = featuredP ? (
      <div className="tv-screen" style={{ marginTop: 14 }}>
        <Character id={featuredP.characterId} color={featuredP.color} size={120} mood="happy" accessory={featuredP.accessory} />
        <div className="display" style={{ fontWeight: 800, fontSize: '1.3rem' }}>{featuredP.name} actually picked: “{reveal.featuredAnswer || '(no answer)'}”</div>
      </div>
    ) : null;
  } else if (q.mode === 'pixel') {
    special = (
      <div className="pixel-frame" style={{ maxWidth: 520, margin: '14px auto 0' }}>
        <PixelCanvas shapeId={q.shapeId} revealed endsAt={m.phaseEndsAt} durationMs={m.durationMs} />
      </div>
    );
  } else if (m.kind === 'survival' || q.mode === 'survival') {
    const alive = view.players.filter((p: any) => !p.isSpectator);
    special = (
      <div className="podium-row">
        {alive.map((p: any) => (
          <div key={p.id} className="podium-col">
            <Character id={p.characterId} color={p.color} size={58} mood={p.eliminated ? 'sad' : 'confident'} accessory={p.accessory} />
            <div className={`podium ${p.eliminated ? 'out' : ''}`} style={{ height: 34 + p.lives * 34 }}>{'♥'.repeat(p.lives) || '💀'}</div>
            <strong style={{ fontSize: '.82rem' }}>{p.name}</strong>
          </div>
        ))}
      </div>
    );
  }

  if (m.phase === 'leaderboard') {
    const standings = m.standings || [];
    return (
      <div>
        <h3 className="display" style={{ fontSize: '1.5rem', margin: '4px 0 12px' }}>Standings after round {m.roundIndex + 1}</h3>
        <div className="reveal-list" style={{ marginTop: 0 }}>
          {standings.map((s: any, i: number) => {
            const p = byId[s.id];
            return (
              <div key={s.id} className={`score-row standings-row ${i === 0 ? 'top' : ''}`}>
                <span className="rank-badge">{i + 1}</span>
                <Character id={p?.characterId ?? 0} color={p?.color || '#F33B24'} size={44} mood={i === 0 ? 'celebrating' : 'idle'} accessory={p?.accessory} />
                <span className="sr-answer">{p?.name || s.id}{p?.isBot ? ' 🤖' : ''}{s.delta ? <span className="mono" style={{ opacity: .75 }}> · +{s.delta} this round</span> : null}</span>
                <span className="sr-points"><RollingNumber value={s.score} /></span>
              </div>
            );
          })}
        </div>
        <p className="hand-note" style={{ marginTop: 14 }}>{t(view.settings.language || 'en', 'waiting')}</p>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <h3 className="display" style={{ fontSize: '1.5rem', margin: 0 }}>The reveal!</h3>
        {reveal.correctDisplay && <span className="chip" style={{ background: 'var(--butter)' }}>{reveal.correctDisplay}</span>}
        {snackLine && <span className="snack-line">“{snackLine}”</span>}
      </div>
      {special}
      {q.mode === 'bluff' ? (
        <div className="reveal-list">{entries.map((e: any, i: number) => row(e, i))}</div>
      ) : ['odd-mind', 'category-chaos', 'estimate'].includes(q.mode) ? (
        (q.mode !== 'category-chaos' && <div className="reveal-list">{entries.map((e: any, i: number) => row(e, i))}</div>)
      ) : (
        <div className="reveal-list">{entries.map((e: any, i: number) => row(e, i))}</div>
      )}
      {reveal.explanation && <div className="explain-box">📖 {reveal.explanation}</div>}
    </div>
  );
}
