import { useEffect, useMemo, useRef, useState } from 'react';
import Character, { CHARACTER_META } from './Characters';
import { ACHIEVEMENTS, levelFromXp, xpForLevel, type Profile } from '../progression';
import { MODES, buildQuestion, poolCounts, type ModeId } from '../../shared/questions';
import { FACTS } from '../../shared/data';
import { sfx } from '../audio';
import { t } from '../i18n';

export type PanelKind = 'how' | 'stats' | 'characters' | 'settings' | 'packs' | 'admin';

function Modal({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <button type="button" className="btn btn-sm" style={{ float: 'right' }} onClick={onClose} aria-label="Close">✕ Close</button>
        <h2 className="modal-title">{title}</h2>
        {sub && <p className="modal-sub">{sub}</p>}
        {children}
      </div>
    </div>
  );
}

function ToggleRow({ label, hint, on, onChange }: any) {
  return (
    <div className="toggle-row">
      <span>{label}{hint && <span className="field-hint" style={{ display: 'block', fontWeight: 400 }}>{hint}</span>}</span>
      <button type="button" className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={!!on} aria-label={label} onClick={() => onChange(!on)} />
    </div>
  );
}

interface PanelProps {
  kind: PanelKind;
  profile: Profile;
  onSaveProfile: (p: Profile) => void;
  onClose: () => void;
  notify: (text: string, kind?: string) => void;
  onPlayPack?: (pack: any) => void;
}

export default function Panels({ kind, profile, onSaveProfile, onClose, notify, onPlayPack }: PanelProps) {
  const s = profile.settings;
  const setSettings = (patch: Partial<Profile['settings']>) => onSaveProfile({ ...profile, settings: { ...s, ...patch } });

  if (kind === 'how') {
    return (
      <Modal title="How to play OFFBEAT" sub="No tutorial levels. No 40-page manual. Pick a mode, answer in the time given, odd answers win." onClose={onClose}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {MODES.filter((m) => m.id !== 'mind-wars').map((m) => (
            <div key={m.id} className="mode-how-row">
              <div className="mode-swatch" style={{ background: m.color }} />
              <div>
                <strong className="display" style={{ fontSize: '1.05rem' }}>{m.name}</strong>
                <div style={{ fontWeight: 700, fontSize: '.88rem', opacity: .8 }}>{m.tagline}</div>
                <div style={{ fontSize: '.92rem', marginTop: 2 }}>{m.how}</div>
              </div>
            </div>
          ))}
          <div className="mode-how-row">
            <div className="mode-swatch" style={{ background: 'var(--ink)' }} />
            <div>
              <strong className="display" style={{ fontSize: '1.05rem' }}>Mind Wars ⭐</strong>
              <div style={{ fontSize: '.88rem', opacity: .8, fontWeight: 700 }}>The flagship mixed tournament</div>
              <div style={{ fontSize: '.92rem', marginTop: 2 }}>Different mechanics every round, power-ups earned by strong rounds, and a Category Chaos finale with doubled points. Comebacks encouraged.</div>
            </div>
          </div>
          <div className="explain-box">
            <strong>Power-ups:</strong> ×2 Double Points · 💡 Hint · +5s Extra Time · ⛨ Shield (Survival) · ↺ Second Chance · ⇄ Swap question. Earn more by scoring 80+ in a round. No pay-to-win, ever.
          </div>
          <div className="explain-box">
            <strong>Odd Mind scoring:</strong> unique valid answer 100 · shared by two 50 each · shared by 3+ 20 each · invalid 0. Spelling wobbles and aliases (USA / United States) are forgiven by the validation engine.
          </div>
        </div>
      </Modal>
    );
  }

  if (kind === 'settings') {
    return (
      <Modal title={t(s.language, 'settings')} sub="Preferences are saved on this device and apply instantly." onClose={onClose}>
        <ToggleRow label="Sound" hint="Synthesized clicks, paper, ticks and fanfares — no audio files." on={s.sound} onChange={(v: boolean) => setSettings({ sound: v })} />
        {s.sound && (
          <div className="field" style={{ marginTop: 12 }}>
            <label htmlFor="vol">Volume: <span className="mono">{Math.round(s.volume * 100)}%</span></label>
            <input id="vol" type="range" min={0} max={1} step={0.05} value={s.volume} onChange={(e) => setSettings({ volume: Number(e.target.value) })} />
          </div>
        )}
        <ToggleRow label="Humorous commentary" hint="Snarky lines in reveals (“Two minds. One brain cell.”)." on={s.humour} onChange={(v: boolean) => setSettings({ humour: v })} />
        <ToggleRow label="Vibration (mobile)" on={s.vibration} onChange={(v: boolean) => setSettings({ vibration: v })} />
        <ToggleRow label="Reduced motion" hint="Calms character and transition animation." on={s.reducedMotion} onChange={(v: boolean) => setSettings({ reducedMotion: v })} />
        <ToggleRow label="High contrast" on={s.contrast} onChange={(v: boolean) => setSettings({ contrast: v })} />
        <div className="field" style={{ marginTop: 12 }}>
          <span className="field-label">Text size</span>
          <div style={{ display: 'flex', gap: 8 }}>
            {(['m', 'l', 'xl'] as const).map((z) => (
              <button key={z} type="button" className={`chip ${s.textSize === z ? '' : ''}`} style={s.textSize === z ? { background: 'var(--butter)' } : undefined} onClick={() => setSettings({ textSize: z })}>{z === 'm' ? 'Standard' : z === 'l' ? 'Large' : 'Extra large'}</button>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="lang">Language (interface)</label>
          <select id="lang" className="select" value={s.language} onChange={(e) => setSettings({ language: e.target.value as any })}>
            <option value="en">English</option>
            <option value="hi">हिन्दी (Hindi)</option>
            <option value="hinglish">Hinglish</option>
          </select>
          <span className="field-hint">Questions currently ship in English; translated content packs are a roadmap item (see README known limitations).</span>
        </div>
        <button type="button" className="btn btn-vermilion" style={{ width: '100%' }} onClick={() => { sfx('correct'); onClose(); }}>Done</button>
      </Modal>
    );
  }

  if (kind === 'stats') return <StatsPanel profile={profile} onClose={onClose} />;
  if (kind === 'characters') return <CharactersPanel profile={profile} onSaveProfile={onSaveProfile} onClose={onClose} />;
  if (kind === 'packs') return <PacksPanel notify={notify} onClose={onClose} onPlayPack={onPlayPack} />;
  return <AdminPanel onClose={onClose} notify={notify} />;
}

function StatsPanel({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const lvl = levelFromXp(profile.xp);
  const cur = xpForLevel(lvl), next = xpForLevel(lvl + 1);
  const progress = Math.min(100, ((profile.xp - cur) / Math.max(1, next - cur)) * 100);
  const acc = profile.totalAnswers ? Math.round((profile.correctAnswers / profile.totalAnswers) * 100) : 0;
  const winPct = profile.games ? Math.round((profile.wins / profile.games) * 100) : 0;
  const catEntries = Object.entries(profile.categoryStats).sort((a, b) => b[1].a - a[1].a).slice(0, 8);
  const days = useMemo(() => {
    const out: { date: string; n: number }[] = [];
    for (let i = 34; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      out.push({ date: key, n: profile.history.filter((h) => new Date(h.at).toISOString().slice(0, 10) === key).length });
    }
    return out;
  }, [profile.history]);

  const radar = useMemo(() => {
    const top = catEntries.slice(0, 6);
    if (top.length < 3) return null;
    const cx = 70, cy = 70, R = 52;
    const pt = (i: number, frac: number) => {
      const ang = (Math.PI * 2 * i) / top.length - Math.PI / 2;
      return `${cx + Math.cos(ang) * R * frac},${cy + Math.sin(ang) * R * frac}`;
    };
    const poly = top.map(([_, st], i) => pt(i, st.a ? st.c / st.a : 0)).join(' ');
    const grid = [0.33, 0.66, 1].map((f) => top.map((_, i) => pt(i, f)).join(' '));
    return (
      <svg viewBox="0 0 140 150" width={170} height={180} role="img" aria-label="Category accuracy radar">
        {grid.map((g, i) => <polygon key={i} points={g} fill="none" stroke="#171717" strokeOpacity={0.25} />)}
        <polygon points={poly} fill="#F33B24" fillOpacity={0.45} stroke="#171717" strokeWidth={2} />
        {top.map(([name], i) => { const [x, y] = pt(i, 1.22).split(','); return <text key={name} x={x} y={y} fontSize={8.5} textAnchor="middle" fontWeight={700}>{name.slice(0, 9)}</text>; })}
      </svg>
    );
  }, [catEntries]);

  return (
    <Modal title="Your OFFBEAT statistics" sub="Stored on this device. Cloud profiles will sync the same stats when accounts ship." onClose={onClose}>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <Character id={profile.characterId} color={profile.color} accessory={profile.accessory} size={72} mood="proud" />
        <div style={{ flex: 1, minWidth: 200 }}>
          <div className="display" style={{ fontWeight: 800, fontSize: '1.3rem' }}>{profile.name || 'Player'} · Level {lvl}</div>
          <div className="stat-bar" style={{ marginTop: 6 }}><div style={{ width: `${progress}%` }} /></div>
          <div className="field-hint">{profile.xp} XP · {next - profile.xp} XP to level {lvl + 1}</div>
        </div>
      </div>
      <div className="panel-grid" style={{ marginBottom: 16 }}>
        {[
          ['Matches', profile.games], ['Wins', `${profile.wins} (${winPct}%)`], ['Rounds', profile.roundsPlayed],
          ['Accuracy', `${acc}%`], ['Correct', profile.correctAnswers], ['Unique answers', profile.uniqueAnswers],
          ['Daily streak', `${profile.daily.playedDates.length} day(s)`], ['Daily best', profile.daily.bestScore || '—'],
        ].map(([l, v]) => (
          <div key={l as string} className="mini-card"><div className="mono" style={{ fontSize: '1.3rem', fontWeight: 600 }}>{v}</div><div style={{ fontWeight: 700, fontSize: '.78rem', textTransform: 'uppercase', opacity: .7 }}>{l}</div></div>
        ))}
      </div>

      <h3 className="display">Knowledge strengths</h3>
      {catEntries.length ? (
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 220px' }}>
            {catEntries.map(([cat, st]) => (
              <div key={cat} style={{ marginBottom: 9 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '.88rem' }}><span>{cat}</span><span className="mono">{st.c}/{st.a}</span></div>
                <div className="stat-bar"><div style={{ width: `${st.a ? (st.c / st.a) * 100 : 0}%` }} /></div>
              </div>
            ))}
          </div>
          {radar}
        </div>
      ) : <p className="field-hint">Play a match or two — your category strengths will appear here.</p>}

      <h3 className="display" style={{ marginTop: 18 }}>Activity — last 35 days</h3>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }} aria-label="Activity calendar">
        {days.map((d) => (
          <span key={d.date} title={`${d.date}: ${d.n} match(es)`} style={{ width: 22, height: 22, borderRadius: 5, border: '2px solid var(--ink)', background: d.n ? 'var(--grass)' : '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '.62rem', fontWeight: 800 }}>{d.n || ''}</span>
        ))}
      </div>

      <h3 className="display" style={{ marginTop: 18 }}>Achievements ({profile.achievements.length}/{ACHIEVEMENTS.length})</h3>
      <div className="ach-grid">
        {ACHIEVEMENTS.map((a) => (
          <div key={a.id} className={`ach-cell ${profile.achievements.includes(a.id) ? 'unlocked' : ''}`}>
            <div className="ach-name">{profile.achievements.includes(a.id) ? '🏆 ' : '🔒 '}{a.name}</div>
            <div className="ach-desc">{a.desc}</div>
          </div>
        ))}
      </div>

      <h3 className="display" style={{ marginTop: 18 }}>Recent matches</h3>
      {profile.history.length === 0 ? <p className="field-hint">No matches yet. The lever awaits.</p> : (
        <table className="plain"><thead><tr><th>When</th><th>Mode</th><th>Place</th><th>Score</th><th /></tr></thead>
          <tbody>{profile.history.slice(0, 12).map((h, i) => (
            <tr key={i}><td>{new Date(h.at).toLocaleDateString()}</td><td>{h.mode}{h.daily ? ' · daily' : ''}{h.practiceBots ? ' · bots' : ''}</td><td>#{h.place}/{h.players}</td><td className="mono">{h.score}</td><td>{h.won ? '🏆' : ''}</td></tr>
          ))}</tbody></table>
      )}
    </Modal>
  );
}

function CharactersPanel({ profile, onSaveProfile, onClose }: { profile: Profile; onSaveProfile: (p: Profile) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(profile);
  const save = () => { onSaveProfile(draft); sfx('ready'); onClose(); };
  return (
    <Modal title="Characters" sub="Sixteen originals. Pick a favourite; cosmetics are earned-looking but purely decorative — no gameplay edges." onClose={onClose}>
      <div className="char-grid">
        {CHARACTER_META.map((m, i) => (
          <button key={m.name} type="button" className={`char-cell ${draft.characterId === i ? 'selected' : ''}`} onClick={() => setDraft({ ...draft, characterId: i })} aria-pressed={draft.characterId === i}>
            <Character id={i} color={draft.color} accessory={draft.accessory} size={58} mood={draft.characterId === i ? 'happy' : 'idle'} />
            <span className="char-name">{i + 1}. {m.name}</span>
            <span style={{ fontSize: '.66rem', opacity: .75, textAlign: 'center', lineHeight: 1.15 }}>{m.trait}</span>
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-vermilion" style={{ flex: 1 }} onClick={save}>Save character</button>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}

interface PackQuestion { mode: string; prompt: string; accepted: string[]; valid: string[]; options: string[]; answer: string; numericAnswer?: number; unit?: string; isYear?: boolean; why: string; hint: string }
interface Pack { id: string; name: string; questions: PackQuestion[] }

function loadPacks(): Pack[] { try { return JSON.parse(localStorage.getItem('offbeat-packs-v1') || '[]'); } catch { return []; } }
function savePacks(p: Pack[]) { try { localStorage.setItem('offbeat-packs-v1', JSON.stringify(p)); } catch { /* noop */ } }

function PacksPanel({ notify, onClose, onPlayPack }: { notify: (t: string, k?: string) => void; onClose: () => void; onPlayPack?: (p: any) => void }) {
  const [packs, setPacks] = useState<Pack[]>(loadPacks);
  const [name, setName] = useState('Friday Night Pack');
  const [qs, setQs] = useState<PackQuestion[]>([]);
  const [draft, setDraft] = useState({ mode: 'brain-bridge' as ModeId, prompt: '', accepted: '', valid: '', options: '', answer: '', numericAnswer: '', unit: '', why: '', hint: '' });
  const fileRef = useRef<HTMLInputElement>(null);

  const csv = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
  const addQ = () => {
    if (!draft.prompt.trim()) { notify('A question needs text first.', 'bad'); return; }
    const q: PackQuestion = {
      mode: draft.mode, prompt: draft.prompt.trim(),
      accepted: csv(draft.accepted), valid: csv(draft.valid), options: csv(draft.options),
      answer: draft.answer.trim(), why: draft.why.trim() || 'From your custom pack.',
      hint: draft.hint.trim(), unit: draft.unit.trim(),
      numericAnswer: draft.numericAnswer ? Number(draft.numericAnswer) : undefined,
      isYear: draft.mode === 'estimate' && draft.unit.toLowerCase().includes('year'),
    };
    if (q.mode === 'odd-mind' && !q.valid.length) { notify('Odd Mind needs a valid-answer bank (comma list).', 'bad'); return; }
    if (q.mode === 'brain-bridge' && !q.accepted.length) { notify('Bridge needs at least one accepted answer.', 'bad'); return; }
    if (q.mode === 'survival' && (q.options.length < 2 || !q.answer)) { notify('MCQ needs 2+ options and the correct answer.', 'bad'); return; }
    if (q.mode === 'estimate' && q.numericAnswer == null) { notify('Estimate needs a numeric answer.', 'bad'); return; }
    setQs([...qs, q]);
    setDraft({ mode: draft.mode, prompt: '', accepted: '', valid: '', options: '', answer: '', numericAnswer: '', unit: '', why: '', hint: '' });
    sfx('paper');
  };
  const persist = (next: Pack[]) => { setPacks(next); savePacks(next); };
  const savePack = () => {
    if (!qs.length) { notify('Add at least one question.', 'bad'); return; }
    persist([...packs, { id: 'pack-' + Date.now(), name: name.trim() || 'Untitled pack', questions: qs }]);
    setQs([]); notify('Pack saved on this device.', 'good'); sfx('correct');
  };
  const exportPack = (p: Pack) => {
    const blob = new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `${p.name.replace(/\s+/g, '-').toLowerCase()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };
  const importPack = async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      const pack: Pack = { id: 'pack-' + Date.now(), name: String(data.name || 'Imported pack').slice(0, 50), questions: Array.isArray(data.questions) ? data.questions.slice(0, 50) : [] };
      if (!pack.questions.length) throw new Error('empty');
      persist([...packs, pack]); notify('Pack imported.', 'good');
    } catch { notify('That file is not a valid OFFBEAT pack.', 'bad'); }
  };

  return (
    <Modal title="Custom question packs" sub="Private packs for your room. Public distribution would need moderation review (not enabled in this build)." onClose={onClose}>
      <div className="field"><label htmlFor="pack-name">Pack name</label><input id="pack-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={50} /></div>
      <div className="settings-grid">
        <div className="field"><label htmlFor="pq-mode">Mode</label>
          <select id="pq-mode" className="select" value={draft.mode} onChange={(e) => setDraft({ ...draft, mode: e.target.value as ModeId })}>
            <option value="brain-bridge">Brain Bridge</option><option value="odd-mind">Odd Mind</option><option value="survival">Quiz (MCQ)</option><option value="estimate">Estimate It</option>
          </select></div>
        <div className="field"><label htmlFor="pq-prompt">Question / prompt</label><input id="pq-prompt" className="input" value={draft.prompt} onChange={(e) => setDraft({ ...draft, prompt: e.target.value })} placeholder="e.g. Linking word for Tea + Pot?" /></div>
      </div>
      {draft.mode === 'brain-bridge' && <div className="field"><label>Accepted answers (comma separated)</label><input className="input" value={draft.accepted} onChange={(e) => setDraft({ ...draft, accepted: e.target.value })} placeholder="Teapot, kettle" /></div>}
      {draft.mode === 'odd-mind' && <div className="field"><label>Valid answer bank (comma separated)</label><input className="input" value={draft.valid} onChange={(e) => setDraft({ ...draft, valid: e.target.value })} placeholder="Apple, Apricot, Avocado…" /></div>}
      {draft.mode === 'survival' && (<>
        <div className="field"><label>Options (comma separated, 2–4)</label><input className="input" value={draft.options} onChange={(e) => setDraft({ ...draft, options: e.target.value })} /></div>
        <div className="field"><label>Correct answer (must match one option)</label><input className="input" value={draft.answer} onChange={(e) => setDraft({ ...draft, answer: e.target.value })} /></div>
      </>)}
      {draft.mode === 'estimate' && (<div style={{ display: 'flex', gap: 10 }}>
        <div className="field" style={{ flex: 1 }}><label>Numeric answer</label><input className="input" type="number" value={draft.numericAnswer} onChange={(e) => setDraft({ ...draft, numericAnswer: e.target.value })} /></div>
        <div className="field" style={{ flex: 1 }}><label>Unit</label><input className="input" value={draft.unit} onChange={(e) => setDraft({ ...draft, unit: e.target.value })} placeholder="km / year / °C" /></div>
      </div>)}
      <div style={{ display: 'flex', gap: 10 }}>
        <div className="field" style={{ flex: 1 }}><label>Explanation (optional)</label><input className="input" value={draft.why} onChange={(e) => setDraft({ ...draft, why: e.target.value })} /></div>
        <div className="field" style={{ flex: 1 }}><label>Hint (optional)</label><input className="input" value={draft.hint} onChange={(e) => setDraft({ ...draft, hint: e.target.value })} /></div>
      </div>
      <button type="button" className="btn btn-cobalt" onClick={addQ}>+ Add question</button>

      {qs.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <strong>Draft pack ({qs.length})</strong>
          {qs.map((q, i) => (
            <div key={i} className="pack-q-row">
              <span><strong>{i + 1}. [{MODES.find((m) => m.id === q.mode)?.name || q.mode}]</strong> {q.prompt}</span>
              <span style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn btn-sm" aria-label="Move up" onClick={() => { if (i > 0) { const n = [...qs]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; setQs(n); } }}>↑</button>
                <button type="button" className="btn btn-sm" aria-label="Move down" onClick={() => { if (i < qs.length - 1) { const n = [...qs]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; setQs(n); } }}>↓</button>
                <button type="button" className="btn btn-sm" aria-label="Delete question" onClick={() => setQs(qs.filter((_, j) => j !== i))}>✕</button>
              </span>
            </div>
          ))}
          <button type="button" className="btn btn-vermilion" onClick={savePack}>Save pack</button>
        </div>
      )}

      <h3 className="display" style={{ marginTop: 22 }}>Saved packs</h3>
      {packs.length === 0 ? <p className="field-hint">None yet — teachers and friend groups: your masterpiece belongs here.</p> : packs.map((p) => (
        <div key={p.id} className="mini-card" style={{ marginBottom: 10, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <strong>{p.name}</strong><span className="chip">{p.questions.length} questions</span>
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 7, flexWrap: 'wrap' }}>
            {onPlayPack && <button type="button" className="btn btn-sm btn-grass" onClick={() => { onClose(); onPlayPack(p); }}>Play this pack</button>}
            <button type="button" className="btn btn-sm" onClick={() => exportPack(p)}>Export</button>
            <button type="button" className="btn btn-sm" onClick={() => notify('Public packs need moderation review before sharing — not enabled here. The pack works in private rooms.', 'info')}>Share (review)</button>
            <button type="button" className="btn btn-sm" onClick={() => persist(packs.filter((x) => x.id !== p.id))}>Delete</button>
          </span>
        </div>
      ))}
      <div style={{ marginTop: 12 }}>
        <input ref={fileRef} type="file" accept="application/json" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void importPack(f); e.target.value = ''; }} />
        <button type="button" className="btn" onClick={() => fileRef.current?.click()}>Import pack JSON</button>
      </div>
    </Modal>
  );
}

function AdminPanel({ onClose, notify }: { onClose: () => void; notify: (t: string, k?: string) => void }) {
  const [token, setToken] = useState(sessionStorage.getItem('offbeat-admin-token') || '');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const pools = useMemo(() => poolCounts(), []);
  const dupFacts = useMemo(() => {
    const seen = new Set<string>(); let dups = 0;
    for (const f of FACTS) { const k = f.q.toLowerCase(); if (seen.has(k)) dups += 1; seen.add(k); }
    return dups;
  }, []);
  const samples = useMemo(() => MODES.filter((m) => m.id !== 'mind-wars').map((m) => {
    try { const q = buildQuestion(m.id, Math.random, {}); return { mode: m.name, prompt: q.prompt }; } catch { return { mode: m.name, prompt: '—' }; }
  }), []);

  const load = async () => {
    setLoading(true);
    sessionStorage.setItem('offbeat-admin-token', token);
    try {
      const res = await fetch('/api/admin/stats', { headers: token ? { 'x-admin-token': token } : {} });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed');
      setData(json);
    } catch (e: any) { notify(e.message || 'Could not load admin stats.', 'bad'); }
    setLoading(false);
  };

  return (
    <Modal title="Admin & question pool" sub="Only recorded, real statistics are shown. In production set ADMIN_TOKEN and send it as x-admin-token." onClose={onClose}>
      <div className="field"><label htmlFor="adm-token">Admin token (set ADMIN_TOKEN on the server first)</label>
        <input id="adm-token" className="input" type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Required" /></div>
      <button type="button" className="btn btn-ink" onClick={load} disabled={loading}>{loading ? 'Loading…' : 'Load live server stats'}</button>
      {data && (
        <div style={{ marginTop: 14 }}>
          <div className="panel-grid">
            <div className="mini-card"><div className="mono" style={{ fontSize: '1.5rem', fontWeight: 600 }}>{data.gamesPlayed}</div><div style={{ fontWeight: 700, fontSize: '.78rem' }}>MATCHES FINISHED (THIS SERVER RUN)</div></div>
            <div className="mini-card"><div className="mono" style={{ fontSize: '1.5rem', fontWeight: 600 }}>{data.activeRooms?.length}</div><div style={{ fontWeight: 700, fontSize: '.78rem' }}>ACTIVE ROOMS</div></div>
            <div className="mini-card"><div className="mono" style={{ fontSize: '1.5rem', fontWeight: 600 }}>{data.totalBaseItems}</div><div style={{ fontWeight: 700, fontSize: '.78rem' }}>CURATED BASE ITEMS</div></div>
            <div className="mini-card"><div className="mono" style={{ fontSize: '1.5rem', fontWeight: 600 }}>{data.totalPlayablePrompts.toLocaleString()}</div><div style={{ fontWeight: 700, fontSize: '.78rem' }}>PLAYABLE PROMPT COMBINATIONS</div></div>
          </div>
          {data.activeRooms?.length > 0 && (
            <table className="plain" style={{ marginTop: 12 }}><thead><tr><th>Room</th><th>Status</th><th>Mode</th><th>Players</th></tr></thead>
              <tbody>{data.activeRooms.map((r: any) => <tr key={r.code}><td className="mono">{r.code}</td><td>{r.status}</td><td>{r.mode}{r.daily ? ' · daily' : ''}</td><td>{r.players}</td></tr>)}</tbody></table>
          )}
          {data.reports?.length > 0 && (<><h4>Reports</h4>{data.reports.map((r: any, i: number) => <p key={i} className="field-hint">[{r.questionId}] {r.prompt} — {r.reason}</p>)}</>)}
        </div>
      )}
      <h3 className="display" style={{ marginTop: 20 }}>Question pool — honest counts</h3>
      <p className="field-hint">Base items are curated datasets; “playable” counts distinct prompt combinations generated from them (e.g. every valid category×letter). Templated items come from verified reference data or computed maths — never invented “sources”.</p>
      <table className="plain">
        <thead><tr><th>Mode</th><th>Base items</th><th>Playable prompts</th><th>Notes</th></tr></thead>
        <tbody>{pools.map((p) => (
          <tr key={p.mode}><td><strong>{MODES.find((m) => m.id === p.mode)?.name}</strong></td><td className="mono">{p.base}</td><td className="mono">{p.playable.toLocaleString()}</td><td style={{ fontSize: '.8rem' }}>{p.note}</td></tr>
        ))}</tbody>
      </table>
      <p className="field-hint" style={{ marginTop: 8 }}>Duplicate check on curated facts: <strong>{dupFacts} duplicate prompts</strong> found. Session repetition is prevented server-side by question ID.</p>
      <h3 className="display">Sample generated prompts</h3>
      {samples.map((s) => <p key={s.mode} style={{ margin: '4px 0', fontSize: '.9rem' }}><strong>{s.mode}:</strong> {s.prompt}</p>)}
    </Modal>
  );
}
