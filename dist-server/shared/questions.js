"use strict";
// Question generation for every OFFBEAT mode.
// Questions are built at match time from the curated datasets in data.ts
// using a seeded RNG, so the server can honour "no repeats this session"
// and daily challenges stay reproducible per date.
Object.defineProperty(exports, "__esModule", { value: true });
exports.totalBaseQuestions = exports.totalPlayableQuestions = exports.CATEGORY_BANKS = exports.modeMeta = exports.MODES = void 0;
exports.bankForLetter = bankForLetter;
exports.buildQuestion = buildQuestion;
exports.dailyQuestions = dailyQuestions;
exports.poolCounts = poolCounts;
const data_1 = require("./data");
const validation_1 = require("./validation");
exports.MODES = [
    { id: 'odd-mind', name: 'Odd Mind', tagline: 'Same question, rare answers win', how: 'Answer the prompt. Unique valid answers score most — copies split the points.', color: '#F33B24', duration: 25 },
    { id: 'brain-bridge', name: 'Brain Bridge', tagline: 'Two concepts, one connecting word', how: 'Type the word or idea that links both concepts. Faster pays better.', color: '#244BFF', duration: 25 },
    { id: 'estimate', name: 'Estimate It', tagline: 'Closest guess takes the crown', how: 'Type a number. The closer to the truth, the bigger the score.', color: '#FFDA45', duration: 20 },
    { id: 'bluff', name: 'Bluff Master', tagline: 'Invent a believable lie', how: 'Stage 1: invent a fake answer. Stage 2: pick the real one. Fooling people pays.', color: '#FF91B8', duration: 30 },
    { id: 'category-chaos', name: 'Category Chaos', tagline: 'Five categories, one letter', how: 'Fill every category with something starting with the letter. Unique answers bonus.', color: '#52B86A', duration: 30 },
    { id: 'survival', name: 'Knowledge Survival', tagline: 'Three lives. Rising difficulty.', how: 'Wrong answers cost a life. Last brain standing wins.', color: '#171717', duration: 15 },
    { id: 'chain', name: 'Chain Reaction', tagline: 'End letter starts the next word', how: 'Submit a word starting with the last letter of the chain. Keep it alive!', color: '#244BFF', duration: 45 },
    { id: 'who-knows', name: 'Who Knows Me', tagline: 'Predict the featured player', how: 'One player answers privately; everyone else predicts them. Match the mind, win points.', color: '#FF91B8', duration: 20 },
    { id: 'pixel', name: 'Pixel Panic', tagline: 'Name that blurry picture', how: 'The picture sharpens over time. Guess early for maximum points — wrong guesses cost you guesses.', color: '#52B86A', duration: 30 },
    { id: 'timeline', name: 'Timeline', tagline: 'Put history in order', how: 'Drag the tickets (or use arrow keys) into chronological order.', color: '#F33B24', duration: 25 },
    { id: 'odd-one', name: 'Odd One Out', tagline: 'One of these is not like the others', how: 'Pick the item that does not belong.', color: '#FFDA45', duration: 15 },
    { id: 'higher-lower', name: 'Higher or Lower', tagline: 'Which number is bigger?', how: 'Compare the two quantities and pick the larger.', color: '#244BFF', duration: 12 },
    { id: 'two-truths', name: 'Two Truths & a Lie', tagline: 'Spot the fib', how: 'Two statements are true, one is invented. Find the lie.', color: '#FF91B8', duration: 18 },
    { id: 'speed', name: 'Speed Round', tagline: 'As many as you can, fast', how: 'Answer rapid-fire questions for 45 seconds. Correct = points, wrong = time lost.', color: '#F33B24', duration: 45 },
    { id: 'mind-wars', name: 'Mind Wars', tagline: 'The flagship mixed tournament', how: 'Ten rounds, every mechanic, power-ups and a comeback finale.', color: '#171717', duration: 20 },
];
const modeMeta = (id) => exports.MODES.find((m) => m.id === id) ?? exports.MODES[0];
exports.modeMeta = modeMeta;
/** Word banks per category (used by Odd Mind, Category Chaos, Chain). */
exports.CATEGORY_BANKS = {
    Country: (0, data_1.uniq)(data_1.COUNTRIES.map((c) => c[0])),
    Animal: (0, data_1.uniq)(data_1.ANIMALS),
    Food: (0, data_1.uniq)(data_1.FOODS),
    City: (0, data_1.uniq)(data_1.CITIES),
    Sport: (0, data_1.uniq)(data_1.SPORTS),
    Fruit: (0, data_1.uniq)(data_1.FRUITS),
    Element: (0, data_1.uniq)(data_1.ELEMENTS.map((e) => e[1])),
};
function bankForLetter(bank, letter) {
    const L = letter.toUpperCase();
    return bank.filter((w) => w.toUpperCase().startsWith(L));
}
function lettersWith(bank, min) {
    return 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').filter((L) => bankForLetter(bank, L).length >= min);
}
const FALSE_STATEMENTS = [
    'The Great Wall of India can be seen from the Moon.',
    'Fish sleep with their eyes wide open and never rest.',
    'Humans evolved from chimpanzees directly (chimps turned into humans).',
    'Lightning always strikes the tallest tree first.',
    'Goldfish bowls are the natural habitat of goldfish.',
    'The Sun revolves around the Earth once a day.',
    'Bats are completely blind and navigate only by sound.',
    'Sharks must swim constantly or they instantly die.',
    'Humans use only ten percent of their brains, always.',
    'Water is blue because it reflects the sky like a mirror.',
    'Coriolis force decides which way bathwater drains in your sink.',
    'A penny dropped from a skyscraper will crack the pavement.',
    'Mice love cheese above all other foods.',
    'Ostriches bury their heads in sand when scared.',
    'Glass is a liquid that flows measurably over a century.',
    'Albert Einstein failed mathematics badly at school.',
    'Vikings wore horned helmets into battle.',
    'The Great Wall of China is a single continuous wall.',
    'Bullfighting bulls charge because they hate the colour red.',
    'Humans have exactly five senses and no more.',
    'Seasons happen because Earth is closer to the Sun in summer.',
    'A goldfish has a three-second memory.',
    'Thomas Edison single-handedly invented the light bulb from scratch.',
    'Hair and fingernails keep growing for weeks after death.',
];
function mcqFromFact(rng, maxDiff = 3) {
    const pool = data_1.FACTS.filter((f) => f.diff <= maxDiff);
    const fact = (0, validation_1.pick)(pool, rng);
    const distractors = (0, validation_1.shuffled)(pool.filter((f) => f.a !== fact.a && f.cat === fact.cat), rng)
        .slice(0, 3);
    const filler = (0, validation_1.shuffled)(pool.filter((f) => f.a !== fact.a && !distractors.includes(f)), rng);
    while (distractors.length < 3 && filler.length)
        distractors.push(filler.pop());
    const options = (0, validation_1.shuffled)([fact.a, ...distractors.map((d) => d.a)], rng);
    return {
        id: `fact-${(0, validation_1.hashString)(fact.q)}`, mode: 'survival', category: fact.cat,
        difficulty: fact.diff, prompt: fact.q, options, answer: fact.a,
        why: fact.why, hint: `Think ${fact.cat.toLowerCase()}…`,
    };
}
const CATEGORIES_FOR_CHAOS = ['Country', 'Animal', 'Food', 'City', 'Sport'];
function buildQuestion(mode, rng, opts = {}) {
    const used = opts.used ?? new Set();
    const fresh = (arr, key) => {
        const avail = arr.filter((x) => !used.has(key(x)));
        return (0, validation_1.pick)(avail.length ? avail : arr, rng);
    };
    switch (mode) {
        case 'odd-mind': {
            const cats = Object.keys(exports.CATEGORY_BANKS).filter((c) => lettersWith(exports.CATEGORY_BANKS[c], 3).length >= 5);
            const category = (0, validation_1.pick)(cats, rng);
            const letter = (0, validation_1.pick)(lettersWith(exports.CATEGORY_BANKS[category], opts.difficulty && opts.difficulty >= 3 ? 3 : 4), rng);
            const valid = bankForLetter(exports.CATEGORY_BANKS[category], letter);
            return {
                id: `odd-${category}-${letter}-${valid.length}`, mode, category,
                difficulty: (opts.difficulty ?? 2),
                prompt: `Name a ${category.toLowerCase()} beginning with ${letter}.`,
                letter, valid,
                hint: `Begins with ${letter}. There are ${valid.length} in our bank… how many can you think of?`,
                why: `${valid.length} valid ${category.toLowerCase()}s start with ${letter} in the OFFBEAT bank.`,
            };
        }
        case 'brain-bridge': {
            const b = fresh(data_1.BRIDGES, (x) => x.a + x.b);
            return {
                id: `bridge-${(0, validation_1.hashString)(b.a + b.b)}`, mode, category: 'Wordplay', difficulty: 2,
                prompt: 'Find the connecting word or idea.', bridge: { a: b.a, b: b.b },
                accepted: b.answers, why: b.why, hint: b.answers[0] ? `One link: “${b.answers[0]}”.` : '',
            };
        }
        case 'estimate': {
            const e = fresh(data_1.ESTIMATES, (x) => x.q);
            return {
                id: `est-${(0, validation_1.hashString)(e.q)}`, mode, category: e.year ? 'Year' : 'Number',
                difficulty: 2, prompt: e.q, numericAnswer: e.value, unit: e.unit,
                isYear: !!e.year, why: e.why, hint: e.year ? 'Think about the era, then narrow it down.' : 'Order of magnitude first, then refine.',
            };
        }
        case 'bluff': {
            const b = fresh(data_1.BLUFFS, (x) => x.q);
            return {
                id: `bluff-${(0, validation_1.hashString)(b.q)}`, mode, category: b.cat, difficulty: 3,
                prompt: b.q, accepted: [b.correct], answer: b.correct, why: b.why,
                hint: `The category is ${b.cat}. Make your lie sound boringly plausible.`,
            };
        }
        case 'category-chaos': {
            const goodLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').filter((L) => CATEGORIES_FOR_CHAOS.every((c) => bankForLetter(exports.CATEGORY_BANKS[c], L).length >= 2));
            const letter = (0, validation_1.pick)(goodLetters.length ? goodLetters : ['A'], rng);
            const validByCategory = {};
            for (const c of CATEGORIES_FOR_CHAOS)
                validByCategory[c] = bankForLetter(exports.CATEGORY_BANKS[c], letter);
            return {
                id: `chaos-${letter}`, mode, category: 'Mixed', difficulty: 2,
                prompt: `Five answers, all beginning with ${letter}.`,
                letter, categories: CATEGORIES_FOR_CHAOS, validByCategory,
                hint: 'Country and city are the usual bottlenecks — think capitals first.',
                why: `Every category had a ${letter} answer in the bank this time.`,
            };
        }
        case 'survival': {
            const maxDiff = Math.min(3, Math.max(1, (opts.difficulty ?? 1)));
            const q = mcqFromFact(rng, difficultyCapWithEscalation(maxDiff, used));
            q.mode = 'survival';
            return q;
        }
        case 'speed': {
            const q = mcqFromFact(rng, 1);
            q.mode = 'speed';
            return q;
        }
        case 'chain': {
            const cats = ['Country', 'Animal', 'City', 'Fruit', 'Food'];
            const category = (0, validation_1.pick)(cats, rng);
            const bank = exports.CATEGORY_BANKS[category];
            const starter = (0, validation_1.pick)(bank.filter((w) => bankForLetter(bank, w.slice(-1)).length >= 3), rng);
            return {
                id: `chain-${category}-${starter}`, mode, category,
                difficulty: 2,
                prompt: `Chain with ${category.toLowerCase()}s — each answer starts with the last letter of the previous one.`,
                starter, valid: bank, hint: `Starter: ${starter}. Next must start with “${starter.slice(-1).toUpperCase()}”.`,
                why: 'The chain lives or dies by its last letters.',
            };
        }
        case 'who-knows': {
            const p = fresh(data_1.WHO_PROMPTS, (x) => x.q);
            return {
                id: `who-${(0, validation_1.hashString)(p.q)}`, mode, category: 'Personal', difficulty: 1,
                prompt: p.q, choices: p.choices,
                hint: opts.featuredName ? `What would ${opts.featuredName} really pick?` : 'Match the featured player\u2019s mind.',
                why: 'Points go to everyone who predicted the featured player correctly.',
            };
        }
        case 'pixel': {
            const s = fresh(data_1.PIXEL_SHAPES, (x) => x.id);
            return {
                id: `pixel-${s.id}`, mode, category: s.cat, difficulty: 2,
                prompt: `What is this picture? Category: ${s.cat}.`,
                shapeId: s.id, accepted: s.answers, hint: s.hint, answer: s.answers[0],
                why: `It was a ${s.answers[0]}.`,
            };
        }
        case 'timeline': {
            const picks = (0, validation_1.shuffled)(data_1.TIMELINE_EVENTS.filter((e) => !used.has(e.event)), rng).slice(0, 4);
            const events = (picks.length === 4 ? picks : (0, validation_1.shuffled)(data_1.TIMELINE_EVENTS, rng).slice(0, 4));
            events.forEach((e) => used.add(e.event));
            return {
                id: `time-${(0, validation_1.hashString)(events.map((e) => e.event).join('|'))}`, mode,
                category: 'History', difficulty: 2,
                prompt: 'Put these events in chronological order (oldest first).',
                events: [...events].sort((a, b) => a.year - b.year),
                hint: 'Anchor the oldest and newest first, then place the middles.',
                why: events.map((e) => `${e.event} (${e.year})`).sort((a, b) => 0).join(' · '),
            };
        }
        case 'odd-one': {
            const group = (0, validation_1.pick)(data_1.ODD_GROUPS, rng);
            const other = (0, validation_1.pick)(data_1.ODD_GROUPS.filter((g) => g.name !== group.name), rng);
            const members = (0, validation_1.shuffled)((0, data_1.uniq)(group.items), rng).slice(0, 3);
            const intruder = (0, validation_1.pick)((0, data_1.uniq)(other.items).filter((i) => !members.includes(i)), rng);
            const options = (0, validation_1.shuffled)([...members, intruder], rng);
            return {
                id: `oddone-${(0, validation_1.hashString)(group.name + intruder)}`, mode, category: group.name,
                difficulty: 1, prompt: 'Which one does NOT belong?',
                options, answer: intruder,
                why: `${members.join(', ')} are ${group.name.toLowerCase()}; ${intruder} is not.`,
                hint: `Three share a secret category. ${intruder} doesn\u2019t.`,
            };
        }
        case 'higher-lower': {
            const pool = data_1.ESTIMATES.filter((e) => !e.year && e.base && e.base !== 'billion' && e.value > 1);
            const a = (0, validation_1.pick)(pool, rng);
            let b = (0, validation_1.pick)(pool.filter((x) => x.q !== a.q && Math.abs(Math.log10(x.value) - Math.log10(a.value)) > 0.3), rng);
            if (!b)
                b = data_1.ESTIMATES.find((e) => e.q !== a.q);
            const [first, second] = rng() < 0.5 ? [a, b] : [b, a];
            const bigger = first.value >= second.value ? 0 : 1;
            return {
                id: `hl-${(0, validation_1.hashString)(first.q + second.q)}`, mode, category: 'Numbers', difficulty: 2,
                prompt: 'Which is bigger?',
                pair: { aLabel: first.q, aValue: first.value, bLabel: second.q, bValue: second.value, unit: first.unit },
                options: ['The first one', 'The second one'],
                answer: bigger === 0 ? 'The first one' : 'The second one',
                hint: 'Compare the units before the numbers!',
                why: `${first.q} — ${first.value} ${first.unit}. ${second.q} — ${second.value} ${second.unit}.`,
            };
        }
        case 'two-truths': {
            const truths = (0, validation_1.shuffled)(data_1.FACTS, rng).slice(0, 2).map((f) => f.s);
            const lie = (0, validation_1.pick)(FALSE_STATEMENTS, rng);
            const statements = (0, validation_1.shuffled)([...truths, lie], rng);
            return {
                id: `tt-${(0, validation_1.hashString)(statements.join('|'))}`, mode, category: 'Mixed', difficulty: 2,
                prompt: 'Two are true, one is a lie. Which is the lie?',
                statements, lieIndex: statements.indexOf(lie),
                answer: lie,
                why: `The lie was: “${lie}” The other two are true.`,
                hint: 'Absolutes like "always" and "never" are suspicious…',
            };
        }
        default: {
            const q = mcqFromFact(rng, 2);
            q.mode = mode;
            return q;
        }
    }
}
function difficultyCapWithEscalation(base, used) {
    // Survival ramps: as the deck of used questions grows, allow harder facts.
    return Math.min(3, base + Math.floor(used.size / 6));
}
/** Deterministic daily question set (same for everyone, resets server-side by date). */
function dailyQuestions(dateISO, count = 7) {
    const rng = (0, validation_1.makeRng)((0, validation_1.hashString)('offbeat-daily-' + dateISO));
    const modes = ['odd-mind', 'estimate', 'survival', 'brain-bridge', 'timeline', 'odd-one', 'bluff'];
    const used = new Set();
    return modes.slice(0, count).map((m) => {
        const q = buildQuestion(m, rng, { used });
        used.add(q.id);
        return q;
    });
}
function poolCounts() {
    const oddCombos = Object.values(exports.CATEGORY_BANKS).reduce((sum, bank) => sum + lettersWith(bank, 3).length, 0);
    const chaosLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').filter((L) => CATEGORIES_FOR_CHAOS.every((c) => bankForLetter(exports.CATEGORY_BANKS[c], L).length >= 2)).length;
    const timelineCombos = (n, k) => {
        let r = 1;
        for (let i = 0; i < k; i++)
            r = (r * (n - i)) / (i + 1);
        return Math.round(r);
    };
    return [
        { mode: 'odd-mind', base: Object.values(exports.CATEGORY_BANKS).reduce((s, b) => s + b.length, 0), playable: oddCombos, note: 'category × letter prompts from verified word banks' },
        { mode: 'brain-bridge', base: data_1.BRIDGES.length, playable: data_1.BRIDGES.length, note: 'hand-curated concept pairs (multiple answers accepted where defensible)' },
        { mode: 'estimate', base: data_1.ESTIMATES.length, playable: data_1.ESTIMATES.length, note: 'curated numerical facts with explanations' },
        { mode: 'bluff', base: data_1.BLUFFS.length, playable: data_1.BLUFFS.length, note: 'obscure facts; players supply the decoys' },
        { mode: 'category-chaos', base: Object.values(exports.CATEGORY_BANKS).reduce((s, b) => s + b.length, 0), playable: chaosLetters, note: 'letters with a full five-category bank' },
        { mode: 'survival', base: data_1.FACTS.length, playable: data_1.FACTS.length, note: 'curated facts; distractors drawn from the same category pool' },
        { mode: 'chain', base: isChainBase(), playable: isChainBase(), note: 'starter words with a viable continuation in each bank' },
        { mode: 'who-knows', base: data_1.WHO_PROMPTS.length, playable: data_1.WHO_PROMPTS.length, note: 'friendly personal prompts + generated choices (non-sensitive only)' },
        { mode: 'pixel', base: data_1.PIXEL_SHAPES.length, playable: data_1.PIXEL_SHAPES.length, note: 'original procedurally drawn pictures (no external imagery)' },
        { mode: 'timeline', base: data_1.TIMELINE_EVENTS.length, playable: timelineCombos(data_1.TIMELINE_EVENTS.length, 4), note: '4-event orderings from the dated event dataset' },
        { mode: 'odd-one', base: data_1.ODD_GROUPS.reduce((s, g) => s + g.items.length, 0), playable: 9999, note: 'group/intruder combinations (see admin for exact formula inputs)' },
        { mode: 'higher-lower', base: data_1.ESTIMATES.filter((e) => !e.year).length, playable: 0, note: 'pairwise comparisons of numeric facts' },
        { mode: 'two-truths', base: data_1.FACTS.length + FALSE_STATEMENTS.length, playable: 0, note: '2 true statements + 1 curated false statement' },
        { mode: 'speed', base: data_1.FACTS.filter((f) => f.diff === 1).length, playable: data_1.FACTS.filter((f) => f.diff === 1).length, note: 'easy curated facts under time pressure' },
    ].map((p) => {
        if (p.mode === 'higher-lower') {
            const n = p.base;
            p.playable = (n * (n - 1)) / 2;
        }
        if (p.mode === 'two-truths') {
            const t = data_1.FACTS.length;
            p.playable = ((t * (t - 1)) / 2) * FALSE_STATEMENTS.length;
        }
        if (p.mode === 'odd-one') {
            p.playable = data_1.ODD_GROUPS.reduce((sum, g) => {
                const others = data_1.ODD_GROUPS.filter((o) => o.name !== g.name).reduce((s, o) => s + o.items.length, 0);
                const choose3 = (g.items.length * (g.items.length - 1) * (g.items.length - 2)) / 6;
                return sum + choose3 * others;
            }, 0);
        }
        return p;
    });
}
function isChainBase() {
    return ['Country', 'Animal', 'City', 'Fruit', 'Food'].reduce((s, c) => s + exports.CATEGORY_BANKS[c].filter((w) => bankForLetter(exports.CATEGORY_BANKS[c], w.slice(-1)).length >= 3).length, 0);
}
const totalPlayableQuestions = () => poolCounts().reduce((s, p) => s + p.playable, 0);
exports.totalPlayableQuestions = totalPlayableQuestions;
const totalBaseQuestions = () => poolCounts().reduce((s, p) => s + p.base, 0);
exports.totalBaseQuestions = totalBaseQuestions;
