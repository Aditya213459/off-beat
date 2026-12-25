"use strict";
// OFFBEAT answer-validation engine (shared by server scoring + question tools).
// Deterministic, conservative fuzzy matching — no external AI required.
Object.defineProperty(exports, "__esModule", { value: true });
exports.ALIAS_MAP = void 0;
exports.stripDiacritics = stripDiacritics;
exports.normalizeAnswer = normalizeAnswer;
exports.normalizeNoArticle = normalizeNoArticle;
exports.canonicalize = canonicalize;
exports.levenshtein = levenshtein;
exports.fuzzyEquals = fuzzyEquals;
exports.matchAccepted = matchAccepted;
exports.matchBank = matchBank;
exports.parseNumeric = parseNumeric;
exports.estimateScore = estimateScore;
exports.speedBonus = speedBonus;
exports.makeRng = makeRng;
exports.hashString = hashString;
exports.shuffled = shuffled;
exports.pick = pick;
const ARTICLE_RE = /^(the|a|an)\s+/i;
function stripDiacritics(s) {
    return s.normalize('NFKD').replace(/[̀-ͯ]/g, '');
}
/** Lowercase, unicode-normalised, punctuation/whitespace-collapsed text. */
function normalizeAnswer(input) {
    if (input == null)
        return '';
    let s = String(input);
    s = stripDiacritics(s).toLowerCase();
    s = s.replace(/&/g, ' and ');
    s = s.replace(/[''`]/g, '');
    s = s.replace(/[^a-z0-9]+/g, ' ');
    s = s.trim().replace(/\s+/g, ' ');
    return s;
}
function normalizeNoArticle(input) {
    return normalizeAnswer(input).replace(ARTICLE_RE, '');
}
/** Canonical aliases: many spellings -> one canonical form (context permitting). */
exports.ALIAS_MAP = {
    usa: 'united states', 'u s a': 'united states', 'u s': 'united states',
    'united states of america': 'united states', america: 'united states',
    uk: 'united kingdom', 'u k': 'united kingdom', britain: 'united kingdom',
    'great britain': 'united kingdom', england: 'united kingdom',
    uae: 'united arab emirates', emirates: 'united arab emirates',
    holland: 'netherlands', 'the netherlands': 'netherlands', netherlands: 'netherlands', dutch: 'netherlands',
    'czech republic': 'czechia', burma: 'myanmar', 'ivory coast': "cote d ivoire",
    'cote divoire': "cote d ivoire", russia: 'russia', ussr: 'soviet union',
    'new york city': 'new york', nyc: 'new york',
    'mt everest': 'mount everest', everest: 'mount everest',
    'mt. everest': 'mount everest',
    'new delhi': 'delhi', 'sri lanka': 'sri lanka', ceylon: 'sri lanka',
    tv: 'television', maths: 'mathematics', math: 'mathematics',
    soccer: 'football', kilometre: 'kilometer', kilometreS: 'kilometers',
    'world wide web': 'internet', www: 'internet',
    'h2o': 'water', 'sodium chloride': 'salt',
    'dr apj abdul kalam': 'apj abdul kalam', 'a p j abdul kalam': 'apj abdul kalam',
    gandhi: 'mahatma gandhi',
};
function canonicalize(input) {
    const n = normalizeNoArticle(input);
    if (exports.ALIAS_MAP[n])
        return exports.ALIAS_MAP[n];
    // crude singular/plural fold for trailing s (words longer than 3 chars)
    if (n.length > 3 && n.endsWith('s') && !n.endsWith('ss') && !n.endsWith('us')) {
        const singular = n.slice(0, -1);
        if (exports.ALIAS_MAP[singular])
            return exports.ALIAS_MAP[singular];
        return singular;
    }
    return n;
}
function levenshtein(a, b) {
    const m = a.length, n = b.length;
    if (!m)
        return n;
    if (!n)
        return m;
    let prev = Array.from({ length: n + 1 }, (_, i) => i);
    for (let i = 1; i <= m; i++) {
        const cur = [i];
        for (let j = 1; j <= n; j++) {
            cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
        prev = cur;
    }
    return prev[n];
}
/**
 * Conservative fuzzy equality on canonical forms.
 * Short answers (<=4 chars) must match exactly — "cat" != "car".
 */
function fuzzyEquals(a, b) {
    const ca = canonicalize(a), cb = canonicalize(b);
    if (!ca || !cb)
        return false;
    if (ca === cb)
        return true;
    const minLen = Math.min(ca.replace(/ /g, '').length, cb.replace(/ /g, '').length);
    if (minLen <= 3)
        return false;
    const dist = levenshtein(ca, cb);
    if (minLen === 4)
        return dist <= 1 && ca[0] === cb[0] && ca[ca.length - 1] === cb[cb.length - 1];
    if (minLen >= 9)
        return dist <= 2;
    return dist <= 1;
}
/**
 * Resolve a raw submission against an accepted-answer list.
 * Returns the matched accepted entry, or null. Exact/canonical first,
 * then conservative fuzzy.
 */
function matchAccepted(raw, accepted) {
    const c = canonicalize(raw);
    if (!c)
        return null;
    for (const acc of accepted)
        if (canonicalize(acc) === c)
            return acc;
    for (const acc of accepted)
        if (fuzzyEquals(String(raw), acc))
            return acc;
    return null;
}
/** For Odd Mind style prompts: resolve against a validity bank, returning the
 *  canonical bank entry (so aliased duplicates group together), or null. */
function matchBank(raw, bank) {
    return matchAccepted(raw, bank);
}
const UNIT_FACTORS = {
    km: 1, kilometer: 1, kilometers: 1, kilometre: 1, kilometres: 1,
    m: 0.001, meter: 0.001, meters: 0.001, metre: 0.001, metres: 0.001,
    cm: 0.00001, mm: 0.000001,
    mi: 1.609344, mile: 1.609344, miles: 1.609344,
    ft: 0.0003048, foot: 0.0003048, feet: 0.0003048, inch: 0.0254, inches: 0.0254, in: 0.0254,
    lb: 0.453592, lbs: 0.453592, pound: 0.453592, pounds: 0.453592,
    kg: 1, kilogram: 1, kilograms: 1, g: 0.001, gram: 0.001, grams: 0.001,
    tonne: 1000, tonnes: 1000, ton: 907.185, tons: 907.185,
    l: 1, liter: 1, litre: 1, ml: 0.001,
    crore: 10000000, lakh: 100000, million: 1000000, billion: 1000000000, thousand: 1000,
    year: 1, years: 1, yr: 1, yrs: 1,
    '°c': 1, celsius: 1,
};
/** Parse "384,400 km" / "2.5 crore" / "1857" into a base-unit number. */
function parseNumeric(raw) {
    if (typeof raw === 'number' && Number.isFinite(raw))
        return raw;
    if (raw == null)
        return null;
    const s = stripDiacritics(String(raw)).toLowerCase().replace(/,/g, '');
    const m = s.match(/-?\d+(?:\.\d+)?/);
    if (!m)
        return null;
    const value = parseFloat(m[0]);
    const rest = s.slice((m.index ?? 0) + m[0].length).trim();
    const unit = rest.split(/[\s,]+/).find((w) => UNIT_FACTORS[w] != null);
    if (unit)
        return value * UNIT_FACTORS[unit];
    // word numbers like "crore" appearing before the figure? handled by search:
    for (const u of Object.keys(UNIT_FACTORS)) {
        if (rest.includes(u))
            return value * UNIT_FACTORS[u];
    }
    return value;
}
/** Estimate scoring: 100 for bang-on, decaying with relative error.
 *  Year questions use absolute error scaled by a tolerance window. */
function estimateScore(guess, truth, opts) {
    if (!Number.isFinite(guess) || !Number.isFinite(truth))
        return 0;
    if (opts?.year) {
        const diff = Math.abs(guess - truth);
        if (diff === 0)
            return 100;
        if (diff <= 1)
            return 85;
        if (diff <= 5)
            return 65;
        if (diff <= 15)
            return 45;
        if (diff <= 40)
            return 25;
        if (diff <= 100)
            return 10;
        return 0;
    }
    if (truth === 0)
        return guess === 0 ? 100 : 0;
    if (guess === 0)
        return 0;
    // Symmetric log-ratio scoring: guessing 100 for a 384,400 answer is as
    // wrong as guessing ~1.5 billion — relative error alone hides that.
    const ratio = Math.max(guess, truth) / Math.min(guess, truth);
    if (ratio <= 1.01)
        return 100;
    if (ratio <= 1.05)
        return 90;
    if (ratio <= 1.1)
        return 80;
    if (ratio <= 1.25)
        return 65;
    if (ratio <= 1.5)
        return 50;
    if (ratio <= 2)
        return 35;
    if (ratio <= 3)
        return 22;
    if (ratio <= 5)
        return 12;
    if (ratio <= 10)
        return 5;
    return 0;
}
/** Speed factor: correct answers submitted fast earn up to +40 bonus. */
function speedBonus(elapsedMs, windowMs) {
    if (windowMs <= 0)
        return 0;
    const frac = Math.min(1, Math.max(0, elapsedMs / windowMs));
    return Math.round((1 - frac) * 40);
}
/** Seeded RNG (mulberry32) so daily/match question picks are reproducible. */
function makeRng(seed) {
    let a = seed >>> 0;
    return function rng() {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
function hashString(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}
function shuffled(arr, rng = Math.random) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}
function pick(arr, rng = Math.random) {
    return arr[Math.floor(rng() * arr.length)];
}
