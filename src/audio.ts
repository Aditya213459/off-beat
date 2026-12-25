// Tiny WebAudio synth for OFFBEAT feedback sounds — no audio assets needed.
// Sounds are only created after a user gesture (browser autoplay rules).

let ctx: AudioContext | null = null;
let enabled = true;
let volume = 0.6;

export function configureAudio(opts: { enabled?: boolean; volume?: number }) {
  if (opts.enabled != null) enabled = opts.enabled;
  if (opts.volume != null) volume = Math.max(0, Math.min(1, opts.volume));
}

function ac(): AudioContext | null {
  if (!enabled || volume <= 0) return null;
  try {
    if (!ctx) ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
}

function blip(freq: number, dur = 0.09, type: OscillatorType = 'triangle', delay = 0, glideTo?: number) {
  const c = ac(); if (!c) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t0 + dur);
  gain.gain.setValueAtTime(volume * 0.22, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

function noise(dur = 0.08, delay = 0, freq = 1800) {
  const c = ac(); if (!c) return;
  const t0 = c.currentTime + delay;
  const buffer = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource(); src.buffer = buffer;
  const filter = c.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = freq;
  const gain = c.createGain();
  gain.gain.setValueAtTime(volume * 0.18, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(filter).connect(gain).connect(c.destination);
  src.start(t0);
}

export type SfxName = 'click' | 'submit' | 'correct' | 'wrong' | 'tick' | 'join' | 'ready' | 'win' | 'reveal' | 'power' | 'paper' | 'lever';

export function sfx(name: SfxName) {
  switch (name) {
    case 'click': blip(520, 0.06); break;
    case 'submit': noise(0.07, 0, 2400); blip(660, 0.08, 'triangle', 0.03); break;
    case 'correct': blip(523, 0.1); blip(659, 0.1, 'triangle', 0.07); blip(784, 0.16, 'triangle', 0.14); break;
    case 'wrong': blip(220, 0.16, 'square', 0, 140); break;
    case 'tick': blip(980, 0.045, 'square'); break;
    case 'join': blip(440, 0.09, 'triangle', 0, 720); break;
    case 'ready': blip(740, 0.09); blip(880, 0.12, 'triangle', 0.08); break;
    case 'reveal': noise(0.18, 0, 900); blip(330, 0.2, 'sine', 0.05, 560); break;
    case 'paper': noise(0.12, 0, 1400); break;
    case 'power': blip(880, 0.1, 'triangle', 0, 1320); blip(1320, 0.14, 'triangle', 0.09); break;
    case 'lever': noise(0.1, 0, 500); blip(180, 0.2, 'square', 0.05, 90); break;
    case 'win': [523, 659, 784, 1046, 784, 1046].forEach((f, i) => blip(f, 0.16, 'triangle', i * 0.11)); break;
  }
}

export function buzz(ms = 30) {
  try { if (navigator.vibrate) navigator.vibrate(ms); } catch { /* noop */ }
}
