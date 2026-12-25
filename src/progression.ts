// Local player profile, progression, achievements and match history.
// In this release guest profiles persist in localStorage; the SQL schema
// (database/schema.sql) defines the same shapes for cloud accounts later.

export interface Settings {
  sound: boolean; volume: number; humour: boolean; vibration: boolean;
  reducedMotion: boolean; contrast: boolean; textSize: 'm' | 'l' | 'xl';
  language: 'en' | 'hi' | 'hinglish';
}

export interface MatchRecord {
  code: string; at: number; mode: string; rounds: number;
  place: number; players: number; score: number; winnerScore: number;
  correct: number; answers: number; uniques: number;
  perfectRound: boolean; winByOne: boolean; comeback: boolean;
  lastSecondCorrect: boolean; daily: boolean; practiceBots: boolean;
  won: boolean;
}

export interface Profile {
  name: string; characterId: number; color: string; accessory: string;
  xp: number; games: number; wins: number; roundsPlayed: number;
  correctAnswers: number; totalAnswers: number; uniqueAnswers: number;
  categoryStats: Record<string, { a: number; c: number }>;
  achievements: string[];
  history: MatchRecord[];
  daily: { streak: number; lastDate: string; bestScore: number; playedDates: string[] };
  settings: Settings;
}

export const defaultProfile = (): Profile => ({
  name: '', characterId: 0, color: '#F33B24', accessory: 'none',
  xp: 0, games: 0, wins: 0, roundsPlayed: 0, correctAnswers: 0, totalAnswers: 0, uniqueAnswers: 0,
  categoryStats: {}, achievements: [], history: [],
  daily: { streak: 0, lastDate: '', bestScore: 0, playedDates: [] },
  settings: {
    sound: true, volume: 0.6, humour: true, vibration: true,
    reducedMotion: false, contrast: false, textSize: 'm', language: 'en',
  },
});

const KEY = 'offbeat-profile-v1';
export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultProfile();
    const parsed = JSON.parse(raw);
    const base = defaultProfile();
    return { ...base, ...parsed, settings: { ...base.settings, ...(parsed.settings || {}) } };
  } catch { return defaultProfile(); }
}
export function saveProfile(p: Profile) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode */ }
}

export const levelFromXp = (xp: number) => Math.floor(Math.sqrt(xp / 60)) + 1;
export const xpForLevel = (lvl: number) => 60 * (lvl - 1) * (lvl - 1);

export interface Achievement { id: string; name: string; desc: string }
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-game', name: 'First Steps', desc: 'Finish your first match' },
  { id: 'first-win', name: 'Hello, Winner', desc: 'Win a match' },
  { id: 'win-5', name: 'Regular Champion', desc: 'Win 5 matches' },
  { id: 'win-10', name: 'Trophy Shelf', desc: 'Win 10 matches' },
  { id: 'games-10', name: 'Ten-Match Milestone', desc: 'Complete 10 matches' },
  { id: 'games-25', name: 'Quarter-Century Club', desc: 'Complete 25 matches' },
  { id: 'games-50', name: 'Offbeat Veteran', desc: 'Complete 50 matches' },
  { id: 'correct-10', name: 'Warming Up', desc: 'Answer 10 questions correctly' },
  { id: 'correct-50', name: 'Book Smart', desc: 'Answer 50 questions correctly' },
  { id: 'correct-150', name: 'Walking Encyclopedia', desc: 'Answer 150 questions correctly' },
  { id: 'unique-1', name: 'Certified Odd Mind', desc: 'Submit a unique valid Odd Mind answer' },
  { id: 'unique-5', name: 'Beautifully Alone', desc: 'Submit 5 unique answers' },
  { id: 'unique-20', name: 'Professional Contrarian', desc: 'Submit 20 unique answers' },
  { id: 'perfect-round', name: 'Suspiciously Intelligent', desc: 'Score a perfect round' },
  { id: 'win-by-one', name: 'By One Point!', desc: 'Win a match by a single point' },
  { id: 'comeback', name: 'Ridiculous Comeback', desc: 'Win after being last partway through' },
  { id: 'last-second', name: 'Last Second Legend', desc: 'Answer correctly in the final moments' },
  { id: 'no-power-win', name: 'Pure Brain', desc: 'Win a match without using a power-up' },
  { id: 'big-score', name: 'Score Machine', desc: 'Score 500+ points in one match' },
  { id: 'big-score-1000', name: 'Four Figures', desc: 'Score 1000+ points in one match' },
  { id: 'rounds-100', name: 'Century of Rounds', desc: 'Play 100 rounds' },
  { id: 'rounds-500', name: 'Marathon Mind', desc: 'Play 500 rounds' },
  { id: 'accuracy-60', name: 'Sharp Shooter', desc: 'Reach 60% accuracy over 30+ answers' },
  { id: 'accuracy-80', name: 'Surgical Precision', desc: 'Reach 80% accuracy over 50+ answers' },
  { id: 'category-master', name: 'Category Master', desc: 'Hit 80% in any category (5+ answers)' },
  { id: 'two-cats-master', name: 'Double Specialist', desc: 'Hit 80% in two categories (5+ answers each)' },
  { id: 'daily-1', name: 'Daily Debut', desc: 'Play a daily challenge' },
  { id: 'daily-streak-3', name: 'Three-Day Streak', desc: 'Play daily challenges on 3 different days' },
  { id: 'daily-streak-7', name: 'Week of Wonders', desc: 'Play daily challenges on 7 different days' },
  { id: 'daily-best', name: 'Daily Champion', desc: 'Score 400+ in a daily challenge' },
  { id: 'multiplayer-2', name: 'Party Starter', desc: 'Finish a match with 2+ humans' },
  { id: 'crowd-6', name: 'Full House', desc: 'Finish a match with 6+ players' },
  { id: 'bluff-fool-3', name: 'Master of Deception', desc: 'Fool 3+ players with your bluffs (tracked over matches)' },
  { id: 'survivor', name: 'Last Brain Standing', desc: 'Win a Knowledge Survival match' },
  { id: 'estimator', name: 'Human Calculator', desc: 'Score 90+ on an Estimate round' },
  { id: 'pixel-eye', name: 'Eagle Eye', desc: 'Solve a Pixel Panic picture in the first third' },
  { id: 'chain-5', name: 'Chain Link', desc: 'Make 5+ chain contributions in one round' },
  { id: 'timeline-perfect', name: 'Time Traveller', desc: 'Order a Timeline round perfectly' },
  { id: 'level-5', name: 'Level 5', desc: 'Reach level 5' },
  { id: 'level-10', name: 'Level 10 Legend', desc: 'Reach level 10' },
];

/** Re-derive earned achievements from aggregate stats + match history.
 *  `extra` carries strike-counters that only the live match knows. */
export function computeAchievements(p: Profile, extra?: { bluffFools?: number; flags?: string[] }): string[] {
  const have = new Set(p.achievements);
  const add = (id: string) => have.add(id);
  const h = p.history;
  if (p.games >= 1) add('first-game');
  if (p.wins >= 1) add('first-win');
  if (p.wins >= 5) add('win-5');
  if (p.wins >= 10) add('win-10');
  if (p.games >= 10) add('games-10');
  if (p.games >= 25) add('games-25');
  if (p.games >= 50) add('games-50');
  if (p.correctAnswers >= 10) add('correct-10');
  if (p.correctAnswers >= 50) add('correct-50');
  if (p.correctAnswers >= 150) add('correct-150');
  if (p.uniqueAnswers >= 1) add('unique-1');
  if (p.uniqueAnswers >= 5) add('unique-5');
  if (p.uniqueAnswers >= 20) add('unique-20');
  if (h.some((m) => m.perfectRound)) add('perfect-round');
  if (h.some((m) => m.winByOne)) add('win-by-one');
  if (h.some((m) => m.comeback)) add('comeback');
  if (h.some((m) => m.lastSecondCorrect)) add('last-second');
  if (h.some((m) => m.score >= 500)) add('big-score');
  if (h.some((m) => m.score >= 1000)) add('big-score-1000');
  if (p.roundsPlayed >= 100) add('rounds-100');
  if (p.roundsPlayed >= 500) add('rounds-500');
  const acc = p.totalAnswers > 0 ? p.correctAnswers / p.totalAnswers : 0;
  if (p.totalAnswers >= 30 && acc >= 0.6) add('accuracy-60');
  if (p.totalAnswers >= 50 && acc >= 0.8) add('accuracy-80');
  const masters = Object.values(p.categoryStats).filter((s) => s.a >= 5 && s.c / s.a >= 0.8);
  if (masters.length >= 1) add('category-master');
  if (masters.length >= 2) add('two-cats-master');
  if (p.daily.playedDates.length >= 1) add('daily-1');
  if (p.daily.playedDates.length >= 3) add('daily-streak-3');
  if (p.daily.playedDates.length >= 7) add('daily-streak-7');
  if (p.daily.bestScore >= 400) add('daily-best');
  if (h.some((m) => m.players >= 2)) add('multiplayer-2');
  if (h.some((m) => m.players >= 6)) add('crowd-6');
  if (h.some((m) => m.mode === 'survival' && m.won)) add('survivor');
  if (extra?.bluffFools && extra.bluffFools >= 3) add('bluff-fool-3');
  if (extra?.flags?.includes('no-power-win') && p.wins >= 1) add('no-power-win');
  if (extra?.flags?.includes('estimator')) add('estimator');
  if (extra?.flags?.includes('pixel-eye')) add('pixel-eye');
  if (extra?.flags?.includes('chain-5')) add('chain-5');
  if (extra?.flags?.includes('timeline-perfect')) add('timeline-perfect');
  if (levelFromXp(p.xp) >= 5) add('level-5');
  if (levelFromXp(p.xp) >= 10) add('level-10');
  return ACHIEVEMENTS.filter((a) => have.has(a.id)).map((a) => a.id);
}
