import { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import Character, { CHARACTER_META } from './Characters';
import type { Profile } from '../progression';
import { t } from '../i18n';
import { sfx, buzz } from '../audio';

const COLORS = ['#F33B24', '#244BFF', '#52B86A', '#FFDA45', '#FF91B8', '#171717'];
const ACCESSORIES = [
  { id: 'none', label: 'None' }, { id: 'cap', label: 'Cap' }, { id: 'bow', label: 'Bow' },
  { id: 'shades', label: 'Shades' }, { id: 'star', label: 'Star' }, { id: 'medal', label: 'Medal' },
];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SPEECH: Record<number, string[]> = {
  0: ['I counted the letters. Twice.', 'What if we lose? …Kidding. (Sort of.)'],
  3: ['I was born ready.', 'That question? Easy. Next.'],
  6: ['Page 1 of my brain says: hello.', 'I read about this yesterday.'],
  10: ['I see you hovering.', 'All eyes on the room code.'],
  13: ['Who? What? Where?', 'Excellent question. Next?'],
  2: ['*determined pencil noises*', 'I carried the T. The T is heavy.'],
};

interface HomeProps {
  profile: Profile;
  onSaveProfile: (p: Profile) => void;
  onCreate: (settings: any, profile?: Profile) => void;
  onJoin: (code: string, password: string | undefined, profile?: Profile) => void;
  onQuick: (profile?: Profile) => void;
  onDaily: (profile?: Profile) => void;
  onSolo: (profile?: Profile) => void;
  onOpenPanel: (kind: string) => void;
  busy: boolean;
}

type Intent = 'friends' | 'join' | 'daily' | 'solo' | 'quick' | null;

export function SetupModal({ profile, title, cta, onClose, onConfirm }: {
  profile: Profile; title: string; cta: string;
  onClose: () => void; onConfirm: (p: Profile) => void;
}) {
  const [draft, setDraft] = useState<Profile>(profile);
  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <p className="hand-note" style={{ float: 'right' }}>no account needed ✎</p>
        <h2 className="modal-title">{title}</h2>
        <p className="modal-sub">Pick a name and a character. We&apos;ll remember it on this device.</p>
        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div style={{ flex: '0 0 auto' }}>
            <Character id={draft.characterId} color={draft.color} accessory={draft.accessory} mood="happy" size={118} />
            <div style={{ textAlign: 'center', fontWeight: 800 }}>{CHARACTER_META[draft.characterId].name}</div>
            <div style={{ textAlign: 'center', fontSize: '.78rem', opacity: .75, maxWidth: 150 }}>{CHARACTER_META[draft.characterId].trait}</div>
          </div>
          <div style={{ flex: 1, minWidth: 230 }}>
            <div className="field">
              <label htmlFor="setup-name">Display name</label>
              <input id="setup-name" className="input" value={draft.name} maxLength={24} placeholder="e.g. Aditya" onChange={(e) => setDraft({ ...draft, name: e.target.value })} autoFocus />
            </div>
            <div className="field">
              <span className="field-label">Colour</span>
              <div className="swatch-row">
                {COLORS.map((c) => (
                  <button key={c} type="button" aria-label={`Colour ${c}`} className={`swatch ${draft.color === c ? 'selected' : ''}`} style={{ background: c }} onClick={() => setDraft({ ...draft, color: c })} />
                ))}
              </div>
            </div>
            <div className="field">
              <span className="field-label">Accessory</span>
              <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                {ACCESSORIES.map((a) => (
                  <button key={a.id} type="button" className={`chip ${draft.accessory === a.id ? 'selected' : ''}`} style={draft.accessory === a.id ? { background: 'var(--butter)' } : undefined} onClick={() => setDraft({ ...draft, accessory: a.id })}>{a.label}</button>
                ))}
              </div>
              <span className="field-hint">Cosmetics only — zero gameplay advantage, forever.</span>
            </div>
          </div>
        </div>
        <div className="field" style={{ marginTop: 8 }}>
          <span className="field-label">Character</span>
          <div className="char-grid">
            {CHARACTER_META.map((m, i) => (
              <button key={m.name} type="button" className={`char-cell ${draft.characterId === i ? 'selected' : ''}`} onClick={() => { setDraft({ ...draft, characterId: i }); sfx('click'); }} aria-pressed={draft.characterId === i}>
                <Character id={i} color={draft.color} size={52} mood={i === draft.characterId ? 'celebrating' : 'idle'} />
                <span className="char-name">{i + 1}. {m.name}</span>
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-vermilion" style={{ flex: 1 }} onClick={() => onConfirm({ ...draft, name: draft.name.trim() || 'Player' })}>{cta}</button>
          <button type="button" className="btn" onClick={onClose}>Back</button>
        </div>
      </div>
    </div>
  );
}

function useDailyCountdown() {
  const [left, setLeft] = useState('');
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const next = new Date(now); next.setUTCDate(next.getUTCDate() + 1); next.setUTCHours(0, 0, 0, 0);
      const diff = next.getTime() - now.getTime();
      const h = Math.floor(diff / 3600000), mi = Math.floor(diff / 60000) % 60, s = Math.floor(diff / 1000) % 60;
      setLeft(`${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:${String(s).padStart(2, '0')}`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return left;
}

export default function Home({ profile, onSaveProfile, onCreate, onJoin, onQuick, onDaily, onSolo, onOpenPanel, busy }: HomeProps) {
  const lang = profile.settings.language;
  const [intent, setIntent] = useState<Intent>(null);
  const [code, setCode] = useState<string[]>(['', '', '', '', '', '']);
  const [codeErr, setCodeErr] = useState(false);
  const [speech, setSpeech] = useState<{ id: number; text: string } | null>(null);
  const [introDone, setIntroDone] = useState(() => {
    if (typeof window === 'undefined') return true;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return reduced || !!sessionStorage.getItem('offbeat-seen');
  });
  const introRef = useRef<HTMLDivElement>(null);
  const dailyLeft = useDailyCountdown();
  const codeRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (introDone) return;
    if (profile.settings.reducedMotion) { setIntroDone(true); return; }
    const letters = introRef.current?.querySelectorAll('.intro-letter');
    const carrier = introRef.current?.querySelector('.intro-carrier');
    const overlay = introRef.current;
    if (!letters?.length || !overlay) { setIntroDone(true); return; }
    const tl = gsap.timeline({ onComplete: () => { sessionStorage.setItem('offbeat-seen', '1'); setIntroDone(true); } });
    tl.fromTo(letters[0], { y: -320, rotation: -24, opacity: 0 }, { y: 0, rotation: 0, opacity: 1, duration: 0.55, ease: 'bounce.out' })
      .fromTo(letters[1], { scale: 0, rotation: 260 }, { scale: 1, rotation: 0, duration: 0.5, ease: 'back.out(2.2)' }, '-=0.25')
      .fromTo(letters[2], { y: 240, scaleY: 0.3 }, { y: 0, scaleY: 1, duration: 0.45, ease: 'elastic.out(1,0.5)' }, '-=0.2')
      .fromTo(Array.from(letters).slice(3, 6), { y: -160, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4, stagger: 0.09, ease: 'power2.out' }, '-=0.2')
      .fromTo(carrier, { x: -220, opacity: 0 }, { x: 0, opacity: 1, duration: 0.5, ease: 'power2.out' }, '-=0.25')
      .fromTo(letters[6], { y: -60, rotation: 30 }, { y: 8, rotation: -8, duration: 0.35, ease: 'power2.in' }, '-=0.1')
      .to(letters[6], { y: 0, rotation: 0, duration: 0.3, ease: 'bounce.out' })
      .to(overlay, { opacity: 0, duration: 0.3, delay: 0.25 });
    return () => { tl.kill(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [introDone]);

  const fullCode = useMemo(() => code.join(''), [code]);
  const setCell = (i: number, v: string) => {
    const clean = v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-1);
    const next = [...code];
    next[i] = clean;
    setCode(next);
    setCodeErr(false);
    if (clean && i < 5) codeRefs.current[i + 1]?.focus();
  };
  const cycleCell = (i: number, dir: 1 | -1) => {
    const cur = code[i] || 'A';
    let idx = CODE_ALPHABET.indexOf(cur);
    if (idx < 0) idx = 0;
    const nextCh = CODE_ALPHABET[(idx + dir + CODE_ALPHABET.length) % CODE_ALPHABET.length];
    setCell(i, nextCh);
    sfx('tick');
  };

  const openIntent = (i: Exclude<Intent, null>) => {
    if (busy) return;
    sfx('click'); buzz(15);
    if (i === 'join' && fullCode.length < 6) { setCodeErr(true); buzz(60); return; }
    setIntent(i);
  };

  const confirmSetup = (p: Profile) => {
    onSaveProfile(p);
    const it = intent;
    setIntent(null);
    if (it === 'friends') onCreate({ mode: 'mind-wars', rounds: 10 }, p);
    else if (it === 'join') onJoin(fullCode, undefined, p);
    else if (it === 'daily') onDaily(p);
    else if (it === 'solo') onSolo(p);
    else if (it === 'quick') onQuick(p);
  };

  const intentTitle = intent === 'friends' ? 'Create your room' : intent === 'join' ? `Join room ${fullCode}` : intent === 'daily' ? 'Daily challenge' : intent === 'solo' ? 'Solo practice' : 'Quick match';
  const intentCta = intent === 'friends' ? 'Create room' : intent === 'join' ? 'Join room' : intent === 'daily' ? 'Play today\u2019s daily' : intent === 'solo' ? 'Start practicing' : 'Find a match';

  const pokeChar = (id: number) => {
    const lines = SPEECH[id] || ['Hello!'];
    setSpeech({ id, text: lines[Math.floor(Math.random() * lines.length)] });
    sfx('join'); buzz(12);
  };

  return (
    <div>
      {!introDone && (
        <div className="intro-overlay" ref={introRef} onClick={() => { sessionStorage.setItem('offbeat-seen', '1'); setIntroDone(true); }} aria-hidden="true">
          <div className="intro-word" style={{ position: 'relative' }}>
            {['O', 'F', 'F', 'B', 'E', 'A'].map((l, i) => (
              <span key={i} className="intro-letter" style={{ color: ['#F33B24', '#171717', '#244BFF', '#171717', '#F33B24', '#52B86A'][i] }}>{l}</span>
            ))}
            <span className="intro-letter" style={{ color: '#171717' }}>T</span>
            <span className="intro-carrier" style={{ position: 'absolute', right: '-64px', bottom: '-8px' }}>
              <Character id={2} color="#FF91B8" size={56} mood="confident" />
            </span>
          </div>
          <div className="intro-hint">tap to skip the drama ↓</div>
        </div>
      )}

      <main className="home-wrap">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span className="chip" style={{ background: 'var(--butter)' }}>● 2–12 players · no sign-up</span>
          <label className="chip" style={{ cursor: 'pointer' }}>
            🌐
            <select aria-label="Language" value={lang} onChange={(e) => onSaveProfile({ ...profile, settings: { ...profile.settings, language: e.target.value as any } })} style={{ border: 'none', background: 'none', fontWeight: 700, cursor: 'pointer' }}>
              <option value="en">English</option>
              <option value="hi">हिन्दी</option>
              <option value="hinglish">Hinglish</option>
            </select>
          </label>
        </div>

        <h1 className="wordmark" aria-label="OFFBEAT">
          {'OFFBEAT'.split('').map((l, i) => <span key={i} className="wm-letter">{l}</span>)}
        </h1>
        <p className="home-tag">{t(lang, 'tagline')}</p>

        <div className="home-stage" aria-hidden="false">
          <button type="button" className="home-char hc-sit" onClick={() => pokeChar(0)} aria-label="Squarelet says hello">
            <Character id={0} color={profile.characterId === 0 ? profile.color : '#244BFF'} size={84} mood="nervous" accessory={profile.characterId === 0 ? profile.accessory : undefined} />
          </button>
          <button type="button" className="home-char hc-lean" onClick={() => pokeChar(3)} aria-label="Tri says hello">
            <Character id={3} color="#F33B24" size={76} mood="confident" />
          </button>
          <button type="button" className="home-char hc-press" onClick={() => pokeChar(2)} aria-label="Pencillo says hello">
            <Character id={2} color="#FF91B8" size={72} mood="confident" />
          </button>
          <button type="button" className="home-char hc-side" onClick={() => pokeChar(6)} aria-label="Bookworm says hello">
            <Character id={6} color="#52B86A" size={70} mood="happy" />
          </button>
          <button type="button" className="home-char hc-side2" onClick={() => pokeChar(10)} aria-label="Eyeball says hello">
            <Character id={10} color="#FFDA45" size={66} mood="idle" />
          </button>
          {speech && <div className="home-speech" style={{ left: speech.id === 3 ? 'auto' : '12%', right: speech.id === 3 ? '8%' : 'auto', top: 0 }}>{speech.text}</div>}
        </div>

        <div className="home-actions">
          <div>
            <button type="button" className="big-action ba-friends" onClick={() => openIntent('friends')} disabled={busy}>
              <span className="ba-title">{t(lang, 'playFriends')}</span>
              <span className="ba-sub">Create a room → get a 6-letter code → share it on WhatsApp. Friends are in within seconds.</span>
            </button>
            <p style={{ marginTop: 12 }}><span className="hand-note">psst — tap the characters. they talk.</span></p>
          </div>
          <div className="action-stack">
            <div className="big-action ba-join" style={{ cursor: 'default' }}>
              <span className="ba-title">{t(lang, 'joinRoom')}</span>
              <div className={`code-boxes ${codeErr ? 'shake' : ''}`} role="group" aria-label="Room code">
                {code.map((ch, i) => (
                  <span key={i} className="code-slot">
                    <button type="button" className="code-arrow" aria-label={`Next letter for position ${i + 1}`} onClick={() => cycleCell(i, 1)}>▲</button>
                    <input
                      ref={(el) => { codeRefs.current[i] = el; }}
                      className="code-cell" value={ch} inputMode="text" autoComplete="off" maxLength={1}
                      aria-label={`Room code letter ${i + 1}`}
                      onChange={(e) => setCell(i, e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'ArrowUp') { e.preventDefault(); cycleCell(i, 1); } if (e.key === 'ArrowDown') { e.preventDefault(); cycleCell(i, -1); } if (e.key === 'Backspace' && !ch && i > 0) codeRefs.current[i - 1]?.focus(); }}
                      onPaste={(e) => { e.preventDefault(); const txt = e.clipboardData.getData('text').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); if (txt) { const arr = txt.split(''); while (arr.length < 6) arr.push(''); setCode(arr); codeRefs.current[Math.min(5, txt.length)]?.focus(); } }}
                    />
                    <button type="button" className="code-arrow" aria-label={`Previous letter for position ${i + 1}`} onClick={() => cycleCell(i, -1)}>▼</button>
                  </span>
                ))}
              </div>
              <button type="button" className="btn btn-ink btn-sm" style={{ marginTop: 8, alignSelf: 'flex-start' }} onClick={() => openIntent('join')} disabled={busy}>
                {fullCode.length === 6 ? `Join ${fullCode}` : t(lang, 'joinRoom')}
              </button>
              {codeErr && <span style={{ fontWeight: 700, color: 'var(--vermilion)', fontSize: '.85rem' }}>Enter all 6 characters of the code first.</span>}
            </div>
            <button type="button" className="big-action ba-daily" onClick={() => openIntent('daily')} disabled={busy}>
              <span className="ba-title">{t(lang, 'daily')} <span className="mono" style={{ fontSize: '.62em' }}>{dailyLeft}</span></span>
              <span className="ba-sub">7 questions, same for everyone today. Streaks, bests, bragging rights.</span>
            </button>
            <button type="button" className="big-action ba-solo" onClick={() => openIntent('solo')} disabled={busy}>
              <span className="ba-title">{t(lang, 'solo')}</span>
              <span className="ba-sub">Practice against clearly-labelled bots. Zero witnesses.</span>
            </button>
            <button type="button" className="big-action ba-quick" onClick={() => openIntent('quick')} disabled={busy}>
              <span className="ba-title">{t(lang, 'quick')}</span>
              <span className="ba-sub">Jump into an open public room, or start one and wait for a challenger.</span>
            </button>
          </div>
        </div>

        <nav className="home-secondary" aria-label="More">
          <button type="button" className="btn btn-text" onClick={() => onOpenPanel('how')}>{t(lang, 'howto')}</button>
          <button type="button" className="btn btn-text" onClick={() => onOpenPanel('stats')}>{t(lang, 'stats')}</button>
          <button type="button" className="btn btn-text" onClick={() => onOpenPanel('characters')}>{t(lang, 'characters')}</button>
          <button type="button" className="btn btn-text" onClick={() => onOpenPanel('packs')}>Question packs</button>
          <button type="button" className="btn btn-text" onClick={() => onOpenPanel('admin')}>Admin &amp; question pool</button>
          <button type="button" className="btn btn-text" onClick={() => onOpenPanel('settings')}>{t(lang, 'settings')}</button>
        </nav>
        <p className="footer-note">OFFBEAT · odd answers win · works on budget phones · sound is synthesized live, no downloads</p>
      </main>

      {intent && (
        <SetupModal profile={profile} title={intentTitle} cta={intentCta} onClose={() => setIntent(null)} onConfirm={confirmSetup} />
      )}
    </div>
  );
}
