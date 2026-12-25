"use strict";
// OFFBEAT game server — authoritative Node + Socket.IO.
// The server owns match state, question selection, timers, validation and
// scoring. Clients never submit scores/timestamps and never see correct
// answers before the reveal phase (views are built per-player).
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const http_1 = __importDefault(require("http"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const crypto_1 = __importDefault(require("crypto"));
const socket_io_1 = require("socket.io");
const validation_1 = require("../shared/validation");
const questions_1 = require("../shared/questions");
const data_1 = require("../shared/data");
if (fs_1.default.existsSync('.env') && typeof process.loadEnvFile === 'function')
    process.loadEnvFile('.env');
const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '0.0.0.0';
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const app = (0, express_1.default)();
app.use(express_1.default.json({ limit: '256kb' }));
const httpServer = http_1.default.createServer(app);
const io = new socket_io_1.Server(httpServer, { cors: { origin: '*' }, pingInterval: 20000, pingTimeout: 30000 });
// ---------------------------------------------------------------- helpers
const now = () => Date.now();
const uid = (n = 8) => crypto_1.default.randomBytes(n).toString('hex').slice(0, n);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, isFinite(v) ? v : lo));
const cleanName = (v) => String(v ?? '').replace(/[<>&"']/g, '').trim().slice(0, 24) || 'Player';
const cleanText = (v, max = 140) => String(v ?? '').replace(/[<>&"']/g, '').trim().slice(0, max);
const sha = (s) => crypto_1.default.createHash('sha256').update(s).digest('hex');
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function genCode() {
    let code = '';
    do {
        code = Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
    } while (rooms.has(code));
    return code;
}
const VALID_MODES = [
    'odd-mind', 'brain-bridge', 'estimate', 'bluff', 'category-chaos', 'survival',
    'chain', 'who-knows', 'pixel', 'timeline', 'odd-one', 'higher-lower', 'two-truths', 'speed', 'mind-wars',
];
const defaultSettings = (partial = {}) => ({
    mode: VALID_MODES.includes(partial.mode) ? partial.mode : 'mind-wars',
    rounds: clamp(Math.round(partial.rounds ?? 10), 1, 20),
    durationSec: partial.durationSec ? clamp(Math.round(partial.durationSec), 5, 120) : null,
    difficulty: clamp(Math.round(partial.difficulty ?? 2), 1, 3),
    maxPlayers: clamp(Math.round(partial.maxPlayers ?? 12), 2, 12),
    spectatorsAllowed: partial.spectatorsAllowed !== false,
    powerupsEnabled: partial.powerupsEnabled !== false,
    botsEnabled: !!partial.botsEnabled,
    allowLateJoin: partial.allowLateJoin !== false,
    locked: !!partial.locked,
    hasPassword: !!partial.password,
    passwordHash: partial.password ? sha(String(partial.password)) : undefined,
    familyFriendly: partial.familyFriendly !== false,
    finalMultiplier: partial.finalMultiplier === 1 ? 1 : 2,
    language: ['en', 'hi', 'hinglish'].includes(partial.language) ? partial.language : 'en',
    daily: !!partial.daily,
    practiceBots: clamp(Math.round(partial.practiceBots ?? 0), 0, 5),
    customPackName: partial.customPack ? String(partial.customPack.name || 'Custom pack').slice(0, 40) : undefined,
    customPack: normalizeCustomPack(partial.customPack),
});
function normalizeCustomPack(pack) {
    if (!pack || !Array.isArray(pack.questions))
        return null;
    const out = pack.questions.filter((q) => ['brain-bridge', 'odd-mind', 'estimate', 'survival'].includes(q?.mode)).slice(0, 50).map((q, i) => ({
        id: `pack-${i}`,
        mode: VALID_MODES.includes(q.mode) ? q.mode : 'odd-mind',
        prompt: cleanText(q.prompt, 220),
        accepted: Array.isArray(q.accepted) ? q.accepted.map((a) => cleanText(a, 60)).filter(Boolean).slice(0, 12) : [],
        valid: Array.isArray(q.valid) ? q.valid.map((a) => cleanText(a, 60)).filter(Boolean).slice(0, 400) : [],
        options: Array.isArray(q.options) ? q.options.map((a) => cleanText(a, 80)).filter(Boolean).slice(0, 6) : [],
        answer: cleanText(q.answer, 80),
        numericAnswer: typeof q.numericAnswer === 'number' ? q.numericAnswer : undefined,
        unit: cleanText(q.unit, 12),
        isYear: !!q.isYear,
        why: cleanText(q.why, 300) || 'From your custom pack.',
        hint: cleanText(q.hint, 200),
        category: cleanText(q.category, 40) || 'Custom',
    })).filter((q) => q.prompt && ((q.mode === 'odd-mind' && q.valid.length) ||
        (q.mode === 'brain-bridge' && q.accepted.length) ||
        (q.mode === 'estimate' && Number.isFinite(q.numericAnswer)) ||
        (q.mode === 'survival' && q.options.length >= 2 && q.options.includes(q.answer))));
    return out.length ? out : null;
}
const rooms = new Map();
const reports = [];
let gamesPlayed = 0;
const dailyCompetitive = new Map(); // `${date}:${token}`
function later(room, ms, fn) {
    const t = setTimeout(() => { room.timers.delete(t); try {
        fn();
    }
    catch (e) {
        console.error('[offbeat]', e);
    } }, ms);
    room.timers.add(t);
    return t;
}
function clearRoomTimers(room) {
    room.timers.forEach((t) => clearTimeout(t));
    room.timers.clear();
}
function touch(room) { room.lastActivity = now(); }
function activePlayers(room) {
    return [...room.players.values()].filter((p) => !p.isSpectator);
}
function humans(room) {
    return [...room.players.values()].filter((p) => !p.isBot && !p.isSpectator);
}
function bots(room) {
    return [...room.players.values()].filter((p) => p.isBot);
}
function playerBySocket(room, socketId) {
    return [...room.players.values()].find((p) => p.socketId === socketId);
}
function makePlayer(data, isBot = false) {
    return {
        id: uid(8), token: uid(16), socketId: null,
        name: cleanName(data.name),
        characterId: clamp(Math.round(data.characterId ?? 0), 0, 15),
        color: typeof data.color === 'string' && /^#[0-9a-f]{6}$/i.test(data.color) ? data.color : '#F33B24',
        accessory: cleanText(data.accessory, 30),
        ready: false, connected: !isBot, isBot, isSpectator: !!data.asSpectator,
        joinedAt: now(), score: 0, lives: 3, eliminated: false,
        powerups: {}, stats: { rounds: 0, correct: 0, uniques: 0, fastestMs: null, answers: 0 },
        dailyPractice: false, lastReactionAt: 0, graceTimer: null,
    };
}
// ---------------------------------------------------------------- views
function publicPlayer(p) {
    return {
        id: p.id, name: p.name, characterId: p.characterId, color: p.color, accessory: p.accessory,
        ready: p.ready, connected: p.connected, isBot: p.isBot, isSpectator: p.isSpectator,
        lives: p.lives, eliminated: p.eliminated, score: p.score,
        powerups: { ...p.powerups }, joinedAt: p.joinedAt, stats: { ...p.stats },
    };
}
function publicSettings(s) {
    const { passwordHash, customPack, ...rest } = s;
    return { ...rest, customPack: undefined, packQuestionCount: customPack?.length ?? 0 };
}
function answeredNow(room, viewerId) {
    const rs = room.match?.round;
    if (!rs)
        return false;
    if (rs.mode === 'chain')
        return (rs.chainByPlayer[viewerId]?.length ?? 0) > 0;
    if (rs.mode === 'pixel')
        return !!rs.pixelFound[viewerId] || (rs.pixelAttempts[viewerId] ?? 0) >= 5;
    if (rs.mode === 'speed')
        return false;
    if (rs.mode === 'who-knows') {
        return rs.stage === 'featured' ? viewerId === rs.featuredId && !!rs.featuredAnswer
            : !!rs.predictions[viewerId];
    }
    if (rs.mode === 'bluff') {
        return rs.stage === 'bluff' ? !!rs.bluffs[viewerId] : !!rs.picks[viewerId];
    }
    return !!rs.submissions[viewerId];
}
function publicQuestion(room, viewer) {
    const m = room.match;
    const q = m.question;
    const rs = m.round;
    const base = {
        id: q.id, mode: q.mode === 'survival' && m.kind !== 'survival' ? 'survival' : q.mode,
        category: q.category, prompt: q.prompt, difficulty: q.difficulty,
    };
    if (q.letter)
        base.letter = q.letter;
    if (q.bridge)
        base.bridge = q.bridge;
    if (q.shapeId)
        base.shapeId = q.shapeId;
    if (q.starter)
        base.starter = q.starter;
    if (q.choices)
        base.choices = q.choices;
    if (q.statements)
        base.statements = q.statements;
    if (q.unit)
        base.unit = q.unit;
    if (q.isYear)
        base.isYear = true;
    if (q.categories)
        base.categories = q.categories;
    switch (q.mode) {
        case 'timeline':
            base.events = rs.presentation; // labels only, never years
            break;
        case 'higher-lower':
            base.pair = { aLabel: q.pair.aLabel, bLabel: q.pair.bLabel, unit: q.unit || q.pair.unit };
            base.options = q.options;
            break;
        case 'chain':
            base.chain = rs.chain;
            base.nextLetter = rs.nextLetter;
            base.strikes = rs.strikes[viewer.id] ?? 0;
            break;
        case 'bluff':
            if (rs.stage === 'pick') {
                base.placards = rs.placards
                    .filter((pl) => pl.authorId !== viewer.id)
                    .map((pl) => ({ id: pl.id, text: pl.text }));
            }
            break;
        case 'speed': {
            const st = rs.speedState[viewer.id];
            if (st) {
                const cur = st.current;
                base.prompt = cur.prompt;
                base.options = cur.options;
                base.category = cur.category;
                base.speed = { index: st.index, correct: st.correct, wrong: st.wrong, score: st.score };
            }
            break;
        }
        default:
            if (q.options)
                base.options = q.options;
    }
    if (rs.hintsGiven?.[viewer.id] && q.hint)
        base.hint = q.hint;
    if (q.mode === 'who-knows') {
        base.stageRole = rs.stage === 'featured'
            ? (viewer.id === rs.featuredId ? 'featured' : 'waiting-featured')
            : (viewer.id === rs.featuredId ? 'waiting-predictions' : 'predictor');
        base.featuredId = rs.featuredId;
    }
    if (q.mode === 'bluff')
        base.bluffStage = rs.stage;
    if (q.mode === 'pixel')
        base.pixelAttemptsLeft = Math.max(0, 5 - (rs.pixelAttempts[viewer.id] ?? 0));
    return base;
}
function buildView(room, viewer) {
    const m = room.match;
    const view = {
        code: room.code, youId: viewer.id, hostId: room.hostId, status: room.status,
        createdAt: room.createdAt, serverTime: now(), matchNumber: room.matchNumber,
        players: [...room.players.values()].map(publicPlayer),
        settings: publicSettings(room.settings),
        dailyPractice: viewer.dailyPractice,
    };
    if (m) {
        const standings = activePlayers(room)
            .map((p) => ({ id: p.id, score: p.score, lives: p.lives, eliminated: p.eliminated, delta: m.round?.lastDelta?.[p.id] ?? 0 }))
            .sort((a, b) => b.score - a.score || b.lives - a.lives);
        view.match = {
            kind: m.kind, roundIndex: m.roundIndex, totalRounds: m.questions.length,
            phase: m.phase, phaseEndsAt: m.phaseEndsAt, roundStartedAt: m.roundStartedAt,
            durationMs: m.durationMs, answeredCount: activePlayers(room).filter((p) => !p.eliminated && answeredNow(room, p.id)).length,
            answeredIds: activePlayers(room).filter((p) => answeredNow(room, p.id)).map((p) => p.id),
            myFlags: {
                double: !!m.round?.doubleUsed?.[viewer.id],
                shield: !!m.round?.shields?.[viewer.id],
                hint: !!m.round?.hintsGiven?.[viewer.id],
            },
            activeCount: activePlayers(room).filter((p) => !p.eliminated).length,
            question: publicQuestion(room, viewer),
            youAnswered: answeredNow(room, viewer.id),
            standings,
            reveal: m.phase === 'reveal' || m.phase === 'leaderboard' ? m.round.reveal : null,
            history: m.history,
            finalMultiplier: m.round?.finalMultiplier ?? 1,
        };
        if (room.status === 'finished')
            view.results = m.results;
    }
    return view;
}
function broadcast(room) {
    touch(room);
    for (const p of room.players.values()) {
        if (p.socketId)
            io.to(p.socketId).emit('room:state', buildView(room, p));
    }
}
function toastTo(room, player, text, kind = 'info') {
    if (player.socketId)
        io.to(player.socketId).emit('room:toast', { text, kind });
}
function toastAll(room, text, kind = 'info') {
    io.to(room.code).emit('room:toast', { text, kind });
}
// ---------------------------------------------------------------- questions
function buildOneQuestion(room, mode, rng, used, roundIdx) {
    let attempts = 0;
    while (attempts++ < 12) {
        const q = (0, questions_1.buildQuestion)(mode, rng, {
            used,
            difficulty: room.settings.difficulty + (mode === 'survival' ? Math.floor(roundIdx / 4) : 0),
        });
        if (!used.has(q.id) || attempts >= 12) {
            used.add(q.id);
            q.mode = mode === 'survival' && room.settings.mode !== 'survival' ? 'survival' : q.mode;
            return q;
        }
    }
    return (0, questions_1.buildQuestion)(mode, rng, {});
}
function buildQuestionList(room) {
    const s = room.settings;
    if (s.daily) {
        const today = new Date().toISOString().slice(0, 10);
        return (0, questions_1.dailyQuestions)(today, 7);
    }
    const rng = (0, validation_1.makeRng)((0, validation_1.hashString)(room.code + ':' + room.matchNumber + ':' + now()));
    const used = new Set();
    const rounds = s.mode === 'survival' ? clamp(s.rounds, 5, 15) : s.rounds;
    const qs = [];
    if (s.customPack?.length) {
        const pack = s.customPack;
        const relevant = s.mode === 'mind-wars' ? pack : pack.filter((p) => p.mode === s.mode);
        const source = relevant.length ? relevant : pack;
        for (let i = 0; i < rounds; i++) {
            const p = source[i % source.length];
            qs.push({
                id: p.id + '-' + i, mode: p.mode, category: p.category, difficulty: 2,
                prompt: p.prompt, accepted: p.accepted?.length ? p.accepted : (p.answer ? [p.answer] : []),
                valid: p.valid?.length ? p.valid : undefined, options: p.options?.length ? p.options : undefined,
                answer: p.answer, numericAnswer: p.numericAnswer, unit: p.unit, isYear: p.isYear,
                why: p.why, hint: p.hint,
            });
        }
        return qs;
    }
    if (s.mode === 'mind-wars') {
        const pool = ['odd-mind', 'brain-bridge', 'estimate', 'bluff', 'category-chaos',
            'odd-one', 'higher-lower', 'two-truths', 'timeline', 'pixel', 'speed'];
        if (activePlayers(room).length >= 3)
            pool.push('who-knows', 'chain');
        let last = null;
        for (let i = 0; i < rounds; i++) {
            if (i === rounds - 1 && rounds > 2) {
                const q = buildOneQuestion(room, 'category-chaos', rng, used, i);
                q.finalMultiplier = s.finalMultiplier; // comeback finale
                qs.push(q);
                last = 'category-chaos';
                continue;
            }
            let mode = (0, validation_1.pick)(pool, rng);
            if (mode === last)
                mode = (0, validation_1.pick)(pool.filter((x) => x !== last), rng);
            if (mode === 'bluff' && activePlayers(room).length < 2)
                mode = 'brain-bridge';
            qs.push(buildOneQuestion(room, mode, rng, used, i));
            last = mode;
        }
        return qs;
    }
    const mode = s.mode;
    for (let i = 0; i < rounds; i++) {
        const useMode = mode === 'bluff' && activePlayers(room).length < 2 ? 'brain-bridge' : mode;
        qs.push(buildOneQuestion(room, useMode, rng, used, i));
    }
    return qs;
}
// ---------------------------------------------------------------- match flow
function modeDuration(room, q) {
    if (room.settings.durationSec)
        return room.settings.durationSec * 1000;
    let ms = ((0, questions_1.modeMeta)(q.mode).duration || 20) * 1000;
    if (room.settings.mode === 'mind-wars' && q.mode === 'survival')
        ms = 15000;
    return ms;
}
function startMatch(room) {
    room.matchNumber = (room.matchNumber || 0) + 1;
    const questions = buildQuestionList(room);
    for (const p of room.players.values()) {
        p.score = 0;
        p.lives = 3;
        p.eliminated = false;
        p.stats = { rounds: 0, correct: 0, uniques: 0, fastestMs: null, answers: 0 };
        p.powerups = room.settings.powerupsEnabled ? { double: 1, hint: 1, 'extra-time': 0, shield: 0, 'second-chance': 0, swap: 0 } : {};
        p.ready = p.isBot;
        if (room.settings.daily && !p.isBot) {
            const key = `${new Date().toISOString().slice(0, 10)}:${p.token}`;
            if (dailyCompetitive.has(key))
                p.dailyPractice = true;
            else
                dailyCompetitive.set(key, true);
        }
        else if (!room.settings.daily)
            p.dailyPractice = false;
    }
    room.match = {
        kind: room.settings.mode === 'survival' ? 'survival' : 'points',
        questions, roundIndex: -1, phase: 'mode-intro', phaseEndsAt: 0,
        roundStartedAt: 0, durationMs: 0, round: null, history: [], results: null,
        featuredRotation: 0, tiebreaksUsed: 0,
    };
    room.status = 'playing';
    for (const p of room.players.values())
        if (p.powerups && room.settings.powerupsEnabled && !p.isBot) { /* inventory in view */ }
    startRound(room);
    broadcast(room);
}
function newRoundState(q) {
    return {
        mode: q.mode, stage: q.mode === 'bluff' ? 'bluff' : q.mode === 'who-knows' ? 'featured' : 'main',
        submissions: {}, hintsGiven: {}, shields: {}, doubleUsed: {}, secondChanceUsed: {},
        bluffs: {}, picks: {}, placards: [], featuredId: null, featuredAnswer: null, predictions: {},
        chain: q.starter ? [q.starter] : [], chainByPlayer: {}, nextLetter: q.starter ? q.starter.slice(-1).toUpperCase() : null,
        chainUsed: new Set(q.starter ? [(0, validation_1.normalizeAnswer)(q.starter)] : []), strikes: {},
        pixelAttempts: {}, pixelFound: {}, pixelFoundAt: {},
        speedState: {}, lastDelta: {}, reveal: null, finalMultiplier: q.finalMultiplier || 1,
        presentation: q.mode === 'timeline' ? (0, validation_1.shuffled)(q.events.map((e) => e.event)) : undefined,
        ended: false,
    };
}
function startRound(room) {
    const m = room.match;
    m.roundIndex += 1;
    const q = m.questions[m.roundIndex];
    m.question = q;
    m.round = newRoundState(q);
    const rs = m.round;
    if (q.mode === 'who-knows') {
        const candidates = activePlayers(room).filter((p) => !p.eliminated);
        const c = candidates[m.featuredRotation % Math.max(1, candidates.length)];
        rs.featuredId = c?.id ?? null;
        m.featuredRotation += 1;
    }
    if (q.mode === 'speed') {
        const rng = (0, validation_1.makeRng)((0, validation_1.hashString)(q.id + room.code + m.roundIndex));
        for (const p of activePlayers(room)) {
            rs.speedState[p.id] = { index: 0, correct: 0, wrong: 0, score: 0, current: (0, questions_1.buildQuestion)('speed', rng, {}), currentAt: now(), done: false };
        }
    }
    m.phase = 'mode-intro';
    m.phaseEndsAt = now() + 2600;
    m.roundStartedAt = now();
    m.durationMs = modeDuration(room, q);
    later(room, 2600, () => activateQuestion(room));
    broadcast(room);
}
function activateQuestion(room) {
    const m = room.match;
    if (!m || room.status !== 'playing' || m.phase !== 'mode-intro')
        return;
    m.phase = 'question';
    m.roundStartedAt = now();
    m.phaseEndsAt = now() + m.durationMs;
    m.round.deadline = m.phaseEndsAt;
    scheduleStageEnd(room, m.durationMs);
    scheduleBots(room);
    broadcast(room);
}
function scheduleStageEnd(room, ms) {
    const m = room.match;
    if (m.roundTimer)
        clearTimeout(m.roundTimer);
    m.roundTimer = later(room, Math.max(50, ms), () => {
        const rs = m.round;
        if (!rs || rs.ended)
            return;
        if (rs.mode === 'bluff' && rs.stage === 'bluff')
            return advanceBluffStage(room);
        if (rs.mode === 'who-knows' && rs.stage === 'featured')
            return advanceWhoStage(room);
        endRound(room);
    });
}
function maybeFinishStageEarly(room) {
    const m = room.match;
    if (!m || !m.round)
        return;
    const rs = m.round;
    if (!m || m.phase !== 'question' || room.status !== 'playing')
        return;
    const actives = activePlayers(room).filter((p) => !p.eliminated && (p.connected || p.isBot));
    if (!actives.length)
        return;
    let done = false;
    if (rs.mode === 'bluff')
        done = rs.stage === 'bluff'
            ? actives.every((p) => !!rs.bluffs[p.id])
            : actives.every((p) => !!rs.picks[p.id]);
    else if (rs.mode === 'who-knows')
        done = rs.stage === 'featured'
            ? !!rs.featuredAnswer
            : actives.filter((p) => p.id !== rs.featuredId).every((p) => !!rs.predictions[p.id]);
    else if (['chain', 'pixel', 'speed'].includes(rs.mode))
        return;
    else
        done = actives.every((p) => !!rs.submissions[p.id]);
    if (done) {
        if (m.earlyTimer)
            clearTimeout(m.earlyTimer);
        const stage = rs.stage;
        m.earlyTimer = later(room, 1100, () => {
            if (rs.stage !== stage || m.round !== rs || rs.ended)
                return;
            if (rs.mode === 'bluff' && rs.stage === 'bluff')
                advanceBluffStage(room);
            else if (rs.mode === 'who-knows' && rs.stage === 'featured')
                advanceWhoStage(room);
            else
                endRound(room);
        });
    }
}
function buildPlacards(room) {
    const m = room.match;
    const rs = m.round;
    const q = m.question;
    const placards = [{ id: uid(6), text: q.answer || q.accepted[0], authorId: '__correct__', isCorrect: true }];
    const usedNorm = new Set([(0, validation_1.normalizeAnswer)(q.answer || q.accepted[0])]);
    for (const [pid, text] of Object.entries(rs.bluffs)) {
        let t = String(text);
        if (usedNorm.has((0, validation_1.normalizeAnswer)(t)) || !t.trim()) {
            const decoy = (0, validation_1.pick)(data_1.BLUFFS.map((b) => b.correct).filter((c) => !usedNorm.has((0, validation_1.normalizeAnswer)(c))));
            t = decoy || 'Something entirely different';
        }
        usedNorm.add((0, validation_1.normalizeAnswer)(t));
        placards.push({ id: uid(6), text: t, authorId: pid, isCorrect: false });
    }
    rs.placards = (0, validation_1.shuffled)(placards);
}
function advanceBluffStage(room) {
    const m = room.match;
    const rs = m.round;
    if (!rs || rs.ended || rs.stage !== 'bluff')
        return;
    buildPlacards(room);
    rs.stage = 'pick';
    m.roundStartedAt = now();
    const dur = Math.min(m.durationMs, 20000);
    m.durationMs = dur;
    m.phaseEndsAt = now() + dur;
    scheduleStageEnd(room, dur);
    scheduleBots(room);
    broadcast(room);
    toastAll(room, 'Bluffs are in. Pick the real answer!', 'info');
}
function advanceWhoStage(room) {
    const m = room.match;
    const rs = m.round;
    if (!rs || rs.ended || rs.stage !== 'featured')
        return;
    rs.stage = 'predict';
    m.roundStartedAt = now();
    const dur = Math.min(m.durationMs, 20000);
    m.durationMs = dur;
    m.phaseEndsAt = now() + dur;
    scheduleStageEnd(room, dur);
    scheduleBots(room);
    broadcast(room);
}
// ---------------------------------------------------------------- scoring
function applyPoints(room, pid, basePoints, rs) {
    const p = room.players.get(pid);
    if (!p)
        return 0;
    let pts = Math.max(0, Math.round(basePoints));
    if (rs.doubleUsed[pid] && pts > 0)
        pts *= 2;
    if (rs.finalMultiplier > 1 && pts > 0)
        pts = Math.round(pts * rs.finalMultiplier);
    if (!p.isSpectator && !p.eliminated)
        p.score += pts;
    rs.lastDelta[pid] = pts;
    p.stats.rounds += 1;
    p.stats.points = (p.stats.points || 0) + pts;
    return pts;
}
function scoreRound(room) {
    const m = room.match;
    const rs = m.round;
    const q = m.question;
    const actives = activePlayers(room);
    const entries = [];
    const dur = m.durationMs;
    const elapsedOf = (pid) => {
        const sub = rs.submissions[pid];
        return sub ? sub.at - m.roundStartedAt : dur;
    };
    const commit = (e) => {
        const p = room.players.get(e.playerId);
        if (p) {
            e.name = p.name;
            e.characterId = p.characterId;
            e.isBot = p.isBot;
        }
        entries.push(e);
    };
    switch (q.mode) {
        case 'odd-mind': {
            const groups = new Map();
            const resolved = new Map();
            for (const p of actives) {
                const raw = String(rs.submissions[p.id]?.value ?? '');
                const canon = raw.trim() ? (0, validation_1.matchBank)(raw, q.valid) : null;
                resolved.set(p.id, { raw, canon });
                const key = canon ? (0, validation_1.canonicalize)(canon) : 'invalid:' + (0, validation_1.canonicalize)(raw);
                if (!groups.has(key))
                    groups.set(key, []);
                groups.get(key).push(p.id);
            }
            for (const p of actives) {
                const { raw, canon } = resolved.get(p.id);
                const groupSize = canon ? groups.get((0, validation_1.canonicalize)(canon)).length : 0;
                const base = !canon ? 0 : groupSize === 1 ? 100 : groupSize === 2 ? 50 : 20;
                const pts = applyPoints(room, p.id, base, rs);
                if (canon && groupSize === 1)
                    p.stats.uniques += 1;
                if (canon)
                    p.stats.correct += 1;
                p.stats.answers += raw.trim() ? 1 : 0;
                commit({ playerId: p.id, answer: raw, correct: !!canon, points: pts, basePoints: base, groupSize: canon ? groupSize : 0, canonical: canon, elapsedMs: elapsedOf(p.id) });
            }
            break;
        }
        case 'brain-bridge': {
            for (const p of actives) {
                const raw = String(rs.submissions[p.id]?.value ?? '');
                const hit = raw.trim() ? (0, validation_1.matchAccepted)(raw, q.accepted) : null;
                const base = hit ? 60 + (0, validation_1.speedBonus)(elapsedOf(p.id), dur) : 0;
                const pts = applyPoints(room, p.id, base, rs);
                if (hit)
                    p.stats.correct += 1;
                p.stats.answers += raw.trim() ? 1 : 0;
                commit({ playerId: p.id, answer: raw, correct: !!hit, points: pts, basePoints: base, matched: hit, elapsedMs: elapsedOf(p.id) });
            }
            break;
        }
        case 'estimate': {
            for (const p of actives) {
                const raw = rs.submissions[p.id]?.value;
                const guess = (0, validation_1.parseNumeric)(raw);
                const base = guess == null ? 0 : (0, validation_1.estimateScore)(guess, q.numericAnswer, { year: q.isYear });
                const pts = applyPoints(room, p.id, base, rs);
                if (base >= 80)
                    p.stats.correct += 1;
                p.stats.answers += guess != null ? 1 : 0;
                commit({ playerId: p.id, answer: raw != null ? String(raw) : '', guess, correct: base >= 80, points: pts, basePoints: base, elapsedMs: elapsedOf(p.id) });
            }
            break;
        }
        case 'bluff': {
            const earned = {};
            for (const p of actives) {
                const pickId = rs.picks[p.id];
                const placard = rs.placards.find((pl) => pl.id === pickId);
                const correctPick = !!placard?.isCorrect;
                let base = correctPick ? 100 : 0;
                if (placard && !placard.isCorrect && placard.authorId !== p.id) {
                    earned[placard.authorId] = (earned[placard.authorId] || 0) + 40;
                }
                p._bluffBase = base;
                commit({
                    playerId: p.id, answer: placard ? placard.text : '', correct: correctPick,
                    pickedId: pickId || null, bluffText: rs.bluffs[p.id] || '', elapsedMs: dur,
                    _base: base,
                });
            }
            for (const e of entries) {
                const bonus = earned[e.playerId] || 0;
                e.basePoints = e._base + bonus;
                delete e._base;
                e.foolingBonus = bonus;
                e.points = applyPoints(room, e.playerId, e.basePoints, rs);
                const p = room.players.get(e.playerId);
                if (e.correct)
                    p.stats.correct += 1;
                if (e.bluffText)
                    p.stats.answers += 1;
            }
            break;
        }
        case 'category-chaos': {
            const cellRaw = {};
            const cellCanon = {};
            const groupCounts = {};
            for (const cat of q.categories)
                groupCounts[cat] = new Map();
            for (const p of actives) {
                const ans = (rs.submissions[p.id]?.value ?? {});
                cellRaw[p.id] = {};
                cellCanon[p.id] = {};
                for (const cat of q.categories) {
                    const raw = String(ans[cat] ?? '');
                    cellRaw[p.id][cat] = raw;
                    const canon = raw.trim() ? (0, validation_1.matchBank)(raw, q.validByCategory[cat]) : null;
                    cellCanon[p.id][cat] = canon;
                    if (canon)
                        groupCounts[cat].set((0, validation_1.canonicalize)(canon), (groupCounts[cat].get((0, validation_1.canonicalize)(canon)) || 0) + 1);
                }
            }
            for (const p of actives) {
                let base = 0;
                const cells = {};
                for (const cat of q.categories) {
                    const canon = cellCanon[p.id][cat];
                    const n = canon ? groupCounts[cat].get((0, validation_1.canonicalize)(canon)) : 0;
                    const pts = !canon ? 0 : n === 1 ? 20 : 10;
                    base += pts;
                    cells[cat] = { answer: cellRaw[p.id][cat], valid: !!canon, canonical: canon, points: pts, unique: canon !== null && n === 1 };
                    if (canon && n === 1)
                        p.stats.uniques += 1;
                    if (canon)
                        p.stats.correct += 1;
                }
                p.stats.answers += 1;
                const pts = applyPoints(room, p.id, base, rs);
                commit({ playerId: p.id, answer: q.categories.map((c) => cellRaw[p.id][c] || '—').join(' · '), correct: base >= 50, points: pts, basePoints: base, cells, elapsedMs: elapsedOf(p.id) });
            }
            break;
        }
        case 'chain': {
            for (const p of actives) {
                const words = rs.chainByPlayer[p.id] || [];
                const base = words.length * 20;
                const pts = applyPoints(room, p.id, base, rs);
                if (words.length)
                    p.stats.correct += 1;
                p.stats.answers += words.length;
                commit({ playerId: p.id, answer: words.join(' → ') || 'No move', correct: words.length > 0, points: pts, basePoints: base, words, elapsedMs: dur });
            }
            break;
        }
        case 'who-knows': {
            const featuredId = rs.featuredId;
            const featAns = rs.featuredAnswer ? String(rs.featuredAnswer.value ?? '') : '';
            let matches = 0;
            const matchMap = {};
            for (const p of actives) {
                if (p.id === featuredId)
                    continue;
                const pred = rs.predictions[p.id] ? String(rs.predictions[p.id].value ?? '') : '';
                const ok = featAns.trim() !== '' && (0, validation_1.normalizeAnswer)(pred) === (0, validation_1.normalizeAnswer)(featAns) || (featAns.trim() !== '' && (0, validation_1.canonicalize)(pred) === (0, validation_1.canonicalize)(featAns));
                matchMap[p.id] = ok;
                if (ok)
                    matches += 1;
            }
            for (const p of actives) {
                if (p.id === featuredId) {
                    const base = matches * 20 + (featAns.trim() ? 10 : 0);
                    const pts = applyPoints(room, p.id, base, rs);
                    p.stats.answers += featAns.trim() ? 1 : 0;
                    commit({ playerId: p.id, answer: featAns || '(no answer)', correct: featAns.trim() !== '', points: pts, basePoints: base, featured: true, elapsedMs: dur });
                }
                else {
                    const pred = rs.predictions[p.id] ? String(rs.predictions[p.id].value ?? '') : '';
                    const ok = matchMap[p.id];
                    const base = ok ? 100 : 0;
                    const pts = applyPoints(room, p.id, base, rs);
                    if (ok)
                        p.stats.correct += 1;
                    p.stats.answers += pred.trim() ? 1 : 0;
                    commit({ playerId: p.id, answer: pred || '(no prediction)', correct: ok, points: pts, basePoints: base, elapsedMs: dur });
                }
            }
            break;
        }
        case 'pixel': {
            for (const p of actives) {
                const found = !!rs.pixelFound[p.id];
                const frac = found ? clamp((rs.pixelFoundAt[p.id] - m.roundStartedAt) / dur, 0, 1) : 1;
                const base = found ? Math.round(100 - frac * 60) : 0;
                const pts = applyPoints(room, p.id, base, rs);
                if (found)
                    p.stats.correct += 1;
                p.stats.answers += (rs.pixelAttempts[p.id] ?? 0) > 0 ? 1 : 0;
                // store the winning guess text server-side in guesses
                const winning = (rs.pixelGuesses?.[p.id] || []).find((g) => g.correct);
                commit({ playerId: p.id, answer: winning?.text || (rs.pixelGuesses?.[p.id]?.slice(-1)[0]?.text ?? ''), correct: found, points: pts, basePoints: base, attempts: rs.pixelAttempts[p.id] ?? 0, elapsedMs: found ? rs.pixelFoundAt[p.id] - m.roundStartedAt : dur });
            }
            break;
        }
        case 'timeline': {
            const correctOrder = q.events.map((e) => e.event);
            for (const p of actives) {
                const order = Array.isArray(rs.submissions[p.id]?.value) ? rs.submissions[p.id].value : [];
                let pos = 0;
                correctOrder.forEach((ev, i) => { if (order[i] === ev)
                    pos += 1; });
                let pairs = 0, totalPairs = 0;
                for (let i = 0; i < correctOrder.length; i++)
                    for (let j = i + 1; j < correctOrder.length; j++) {
                        totalPairs += 1;
                        if (order.indexOf(correctOrder[i]) !== -1 && order.indexOf(correctOrder[i]) < order.indexOf(correctOrder[j]))
                            pairs += 1;
                    }
                const base = order.length ? Math.round((pos / correctOrder.length) * 60 + (pairs / totalPairs) * 40) : 0;
                const pts = applyPoints(room, p.id, base, rs);
                if (pos === correctOrder.length)
                    p.stats.correct += 1;
                p.stats.answers += order.length ? 1 : 0;
                commit({ playerId: p.id, answer: order.join(' → ') || '(no order)', correct: pos === correctOrder.length, points: pts, basePoints: base, positionsCorrect: pos, order, elapsedMs: elapsedOf(p.id) });
            }
            break;
        }
        case 'speed': {
            for (const p of actives) {
                const st = rs.speedState[p.id] || { correct: 0, wrong: 0, score: 0 };
                const pts = applyPoints(room, p.id, st.score, rs);
                p.stats.correct += st.correct;
                p.stats.answers += st.correct + st.wrong;
                commit({ playerId: p.id, answer: `${st.correct} correct · ${st.wrong} wrong`, correct: st.correct >= 3, points: pts, basePoints: st.score, speedCorrect: st.correct, speedWrong: st.wrong, elapsedMs: dur });
            }
            break;
        }
        default: { // MCQ family: survival, odd-one, higher-lower, two-truths
            for (const p of actives) {
                const raw = String(rs.submissions[p.id]?.value ?? '');
                let ok = false;
                if (q.mode === 'two-truths')
                    ok = raw !== '' && (0, validation_1.normalizeAnswer)(raw) === (0, validation_1.normalizeAnswer)(q.answer);
                else
                    ok = raw !== '' && (0, validation_1.normalizeAnswer)(raw) === (0, validation_1.normalizeAnswer)(q.answer);
                const base = ok ? 100 : 0;
                const practice = m.kind === 'survival' && p.eliminated;
                const pts = practice ? 0 : applyPoints(room, p.id, base, rs);
                if (m.kind === 'survival' && !practice) {
                    if (!ok) {
                        if (rs.shields[p.id]) {
                            delete rs.shields[p.id];
                        }
                        else {
                            p.lives = Math.max(0, p.lives - 1);
                            if (p.lives === 0)
                                p.eliminated = true;
                        }
                    }
                }
                else if (m.kind === 'survival' && practice && ok) {
                    p.stats.correct += 1;
                }
                if (ok && m.kind !== 'survival')
                    p.stats.correct += 1;
                else if (ok && !practice && m.kind === 'survival')
                    p.stats.correct += 1;
                p.stats.answers += raw.trim() ? 1 : 0;
                commit({ playerId: p.id, answer: raw || '(no answer)', correct: ok, points: pts, basePoints: base, practice, elapsedMs: elapsedOf(p.id) });
            }
        }
    }
    // earn power-ups for strong rounds (>=80)
    if (room.settings.powerupsEnabled) {
        const kinds = ['double', 'hint', 'extra-time', 'shield', 'second-chance', 'swap'];
        for (const e of entries) {
            const p = room.players.get(e.playerId);
            if (p && !p.isBot && e.basePoints >= 80 && p.score >= 0) {
                const kind = (0, validation_1.pick)(kinds);
                p.powerups[kind] = Math.min(2, (p.powerups[kind] || 0) + 1);
                toastTo(room, p, `Power-up earned: ${kindLabel(kind)}`, 'power');
            }
        }
    }
    const reveal = {
        entries,
        explanation: q.why || 'Here is what happened.',
        correctDisplay: correctDisplay(q),
    };
    if (q.mode === 'estimate') {
        reveal.truth = q.numericAnswer;
        reveal.truthUnit = q.unit;
        reveal.isYear = q.isYear;
    }
    if (q.mode === 'timeline')
        reveal.correctOrder = q.events.map((e) => ({ event: e.event, year: e.year }));
    if (q.mode === 'bluff')
        reveal.placards = rs.placards.map((pl) => ({ id: pl.id, text: pl.text, authorId: pl.authorId, isCorrect: pl.isCorrect }));
    if (q.mode === 'who-knows')
        reveal.featuredAnswer = rs.featuredAnswer ? String(rs.featuredAnswer.value ?? '') : '';
    if (q.mode === 'chain')
        reveal.chainFinal = rs.chain;
    if (q.mode === 'odd-mind') {
        reveal.groups = {};
        for (const e of entries)
            if (e.canonical)
                reveal.groups[(0, validation_1.canonicalize)(e.canonical)] = (reveal.groups[(0, validation_1.canonicalize)(e.canonical)] || 0) + 1;
    }
    rs.reveal = reveal;
    m.history.push({
        roundIndex: m.roundIndex, mode: q.mode, prompt: q.prompt, category: q.category,
        explanation: reveal.explanation, correctDisplay: reveal.correctDisplay,
        truth: reveal.truth, truthUnit: reveal.truthUnit, isYear: reveal.isYear,
        correctOrder: reveal.correctOrder, featuredAnswer: reveal.featuredAnswer,
        chainFinal: reveal.chainFinal,
        entries: entries.map((e) => ({
            playerId: e.playerId, name: e.name, characterId: e.characterId, isBot: e.isBot,
            answer: e.answer, correct: e.correct, points: e.points, basePoints: e.basePoints,
            canonical: e.canonical, groupSize: e.groupSize, guess: e.guess, matched: e.matched,
            cells: e.cells, words: e.words, attempts: e.attempts, practice: e.practice,
            featured: e.featured, bluffText: e.bluffText, pickedId: e.pickedId, foolingBonus: e.foolingBonus,
            positionsCorrect: e.positionsCorrect, elapsedMs: e.elapsedMs, speedCorrect: e.speedCorrect,
        })),
    });
}
function correctDisplay(q) {
    switch (q.mode) {
        case 'estimate': return `${q.numericAnswer} ${q.unit || ''}`.trim();
        case 'brain-bridge': return q.accepted[0];
        case 'bluff': return q.answer || q.accepted[0];
        case 'pixel': return q.answer || q.accepted[0];
        case 'odd-mind': return `Any valid ${q.category.toLowerCase()} starting with ${q.letter}`;
        case 'category-chaos': return `All five categories needed a “${q.letter}” answer`;
        case 'chain': return 'Keep the chain alive as long as possible';
        case 'who-knows': return 'Match the featured player';
        case 'timeline': return q.events.map((e) => `${e.year} · ${e.event}`).join(' → ');
        case 'higher-lower': return q.pair ? `${q.pair.aValue} ${q.pair.unit} vs ${q.pair.bValue} ${q.pair.unit} — ${q.answer}` : '';
        default: return q.answer || '';
    }
}
function kindLabel(kind) {
    return { double: 'Double Points', hint: 'Hint', 'extra-time': 'Extra Time', shield: 'Shield', 'second-chance': 'Second Chance', swap: 'Swap' }[kind] || kind;
}
function endRound(room) {
    const m = room.match;
    const rs = m.round;
    if (!m || !rs || rs.ended || room.status !== 'playing')
        return;
    rs.ended = true;
    if (m.roundTimer)
        clearTimeout(m.roundTimer);
    if (m.earlyTimer)
        clearTimeout(m.earlyTimer);
    scoreRound(room);
    m.phase = 'reveal';
    const revealMs = rs.mode === 'chain' || rs.mode === 'bluff' ? 9000 : 7000;
    m.phaseEndsAt = now() + revealMs;
    broadcast(room);
    later(room, revealMs, () => {
        if (room.status !== 'playing')
            return;
        m.phase = 'leaderboard';
        m.phaseEndsAt = now() + 3800;
        broadcast(room);
        later(room, 3800, () => advanceAfterLeaderboard(room));
    });
}
function advanceAfterLeaderboard(room) {
    const m = room.match;
    if (!m || room.status !== 'playing')
        return;
    if (m.kind === 'survival') {
        const alive = activePlayers(room).filter((p) => !p.eliminated);
        if (alive.length <= 1)
            return finishMatch(room);
        if (m.roundIndex + 1 >= m.questions.length) {
            // sudden-death tiebreak if tied on lives at the top
            const sorted = [...alive].sort((a, b) => b.lives - a.lives || b.score - a.score);
            const top = sorted[0];
            const tied = sorted.filter((p) => p.lives === top.lives && p.score === top.score);
            if (tied.length > 1 && m.tiebreaksUsed < 3) {
                m.tiebreaksUsed += 1;
                const rng = (0, validation_1.makeRng)((0, validation_1.hashString)('tie' + now()));
                m.questions.push((0, questions_1.buildQuestion)('survival', rng, { difficulty: 3 }));
                toastAll(room, 'Sudden death! One question decides it.', 'power');
                return startRound(room);
            }
            return finishMatch(room);
        }
        return startRound(room);
    }
    if (m.roundIndex + 1 >= m.questions.length)
        return finishMatch(room);
    startRound(room);
}
function finishMatch(room) {
    const m = room.match;
    room.status = 'finished';
    gamesPlayed += 1;
    clearRoomTimers(room);
    const standings = [...room.players.values()]
        .map((p) => ({ id: p.id, name: p.name, characterId: p.characterId, color: p.color, isBot: p.isBot, isSpectator: p.isSpectator, score: p.score, lives: p.lives, eliminated: p.eliminated, stats: { ...p.stats } }))
        .sort((a, b) => (b.eliminated === a.eliminated ? b.score - a.score : a.eliminated ? 1 : -1) || b.lives - a.lives);
    const contenders = standings.filter((s) => !s.isSpectator);
    const topScore = contenders[0]?.score ?? 0;
    m.results = {
        standings,
        winners: contenders.filter((s) => s.score === topScore && !s.eliminated).map((s) => s.id),
        kind: m.kind, mode: room.settings.mode, roundsPlayed: m.history.length,
        daily: room.settings.daily, practiceBots: bots(room).length > 0,
        history: m.history,
    };
    m.phase = 'leaderboard';
    broadcast(room);
}
// ---------------------------------------------------------------- bots (solo practice only, clearly labelled)
function botDelay() { return 2500 + Math.random() * 5000; }
function botGuessFor(room, m, p, q, rs) {
    const rng = Math.random;
    const skill = 0.65;
    switch (q.mode) {
        case 'odd-mind': {
            const valid = q.valid;
            return rng() < 0.5 ? valid[Math.floor(rng() * Math.min(5, valid.length))] : valid[Math.floor(rng() * valid.length)];
        }
        case 'brain-bridge':
            return rng() < skill ? (0, validation_1.pick)(q.accepted) : (0, validation_1.pick)(['Banana', 'Mirror', 'Window', 'Pizza', 'Guitar']);
        case 'estimate': {
            const factor = 0.65 + rng() * 0.8;
            return Math.round(q.numericAnswer * factor * 100) / 100;
        }
        case 'bluff':
            return rs.stage === 'bluff'
                ? (0, validation_1.pick)(data_1.BLUFFS.map((b) => b.correct).filter((c) => c !== q.answer))
                : (rs.placards.find((pl) => pl.isCorrect && rng() < skill) || (0, validation_1.pick)(rs.placards.filter((pl) => pl.authorId !== p.id)))?.id;
        case 'category-chaos': {
            const out = {};
            for (const cat of q.categories) {
                const bank = q.validByCategory[cat];
                out[cat] = rng() < 0.82 && bank.length ? (0, validation_1.pick)(bank) : (q.letter + 'thing');
            }
            return out;
        }
        case 'chain': {
            const bank = q.valid;
            const options = bank.filter((w) => w.toUpperCase().startsWith(rs.nextLetter) && !rs.chainUsed.has((0, validation_1.normalizeAnswer)(w)));
            return options.length ? (0, validation_1.pick)(options) : null;
        }
        case 'who-knows':
            return rs.stage === 'featured' ? (0, validation_1.pick)(q.choices) : (rng() < 0.5 ? String(rs.featuredAnswer?.value ?? (0, validation_1.pick)(q.choices)) : (0, validation_1.pick)(q.choices));
        case 'pixel':
            return rng() < 0.55 ? q.answer : (0, validation_1.pick)(['Banana', 'Rocket', 'Castle', 'Whale', 'Camera']);
        case 'timeline': {
            const correct = q.events.map((e) => e.event);
            const arr = [...correct];
            const swaps = Math.floor(rng() * 3);
            for (let i = 0; i < swaps; i++) {
                const a = Math.floor(rng() * 4), b = Math.floor(rng() * 4);
                [arr[a], arr[b]] = [arr[b], arr[a]];
            }
            return arr;
        }
        case 'speed': {
            const st = rs.speedState[p.id];
            if (!st || st.done)
                return null;
            return rng() < 0.7 ? st.current.answer : (0, validation_1.pick)(st.current.options.filter((o) => o !== st.current.answer));
        }
        default: // MCQ family
            return rng() < skill ? q.answer : (0, validation_1.pick)((q.options || q.statements || []).filter((o) => o !== q.answer));
    }
}
function scheduleBots(room) {
    const m = room.match;
    if (!m)
        return;
    const q = m.question;
    const rs = m.round;
    const botPlayers = bots(room).filter((b) => !b.eliminated);
    for (const bot of botPlayers) {
        const submitOnce = () => {
            if (room.status !== 'playing' || room.match !== m || m.round !== rs || rs.ended)
                return;
            if (m.phase !== 'question')
                return;
            if (q.mode === 'chain') {
                const guess = botGuessFor(room, m, bot, q, rs);
                if (guess)
                    handleSubmission(room, bot, guess, true);
                if (room.match === m && !rs.ended)
                    later(room, 5000 + Math.random() * 6000, submitOnce);
                return;
            }
            if (q.mode === 'speed') {
                const st = rs.speedState[bot.id];
                if (!st || st.done)
                    return;
                const guess = botGuessFor(room, m, bot, q, rs);
                if (guess != null)
                    handleSubmission(room, bot, guess, true);
                if (room.match === m && !rs.ended)
                    later(room, 2800 + Math.random() * 3200, submitOnce);
                return;
            }
            if (q.mode === 'pixel') {
                const guess = botGuessFor(room, m, bot, q, rs);
                if (guess)
                    handleSubmission(room, bot, guess, true);
                return;
            }
            if (answeredNow(room, bot.id))
                return;
            const guess = botGuessFor(room, m, bot, q, rs);
            if (guess != null)
                handleSubmission(room, bot, guess, true);
        };
        later(room, botDelay() + (q.mode === 'pixel' ? 6000 : 0), submitOnce);
        if (q.mode === 'pixel')
            later(room, botDelay() + 12000, submitOnce);
    }
}
// ---------------------------------------------------------------- submissions
function handleSubmission(room, player, rawAnswer, isBot = false) {
    const m = room.match;
    if (!m || room.status !== 'playing' || m.phase !== 'question')
        return { ok: false, error: 'Round is not accepting answers.' };
    const rs = m.round;
    const q = m.question;
    if (player.isSpectator)
        return { ok: false, error: 'Spectators watch this round.' };
    const at = now();
    if (at > m.phaseEndsAt || player.eliminated)
        return { ok: false, error: 'This round is closed for you.' };
    const already = (key) => !!rs[key]?.[player.id];
    const lockGeneric = (value) => { rs.submissions[player.id] = { value, at }; };
    switch (q.mode) {
        case 'chain': {
            const word = cleanText(rawAnswer, 40);
            if (!word)
                return { ok: false, error: 'Type a word.' };
            const canon = (0, validation_1.matchBank)(word, q.valid);
            if (!canon)
                return { ok: false, error: `“${word}” is not a valid ${q.category.toLowerCase()} in the bank.` };
            if (!canon.toUpperCase().startsWith(rs.nextLetter))
                return { ok: false, error: `Must start with ${rs.nextLetter}.` };
            if (rs.chainUsed.has((0, validation_1.normalizeAnswer)(canon)))
                return { ok: false, error: 'Already used in this chain.' };
            rs.chain.push(canon);
            rs.chainUsed.add((0, validation_1.normalizeAnswer)(canon));
            (rs.chainByPlayer[player.id] ||= []).push(canon);
            rs.nextLetter = canon.slice(-1).toUpperCase();
            // dead chain?
            const aliveNext = q.valid.some((w) => w.toUpperCase().startsWith(rs.nextLetter) && !rs.chainUsed.has((0, validation_1.normalizeAnswer)(w)));
            broadcast(room);
            if (!aliveNext)
                later(room, 1200, () => endRound(room));
            return { ok: true };
        }
        case 'pixel': {
            if (rs.pixelFound[player.id])
                return { ok: false, error: 'You already found it!' };
            if ((rs.pixelAttempts[player.id] ?? 0) >= 5)
                return { ok: false, error: 'Out of guesses.' };
            const text = cleanText(rawAnswer, 60);
            rs.pixelGuesses ||= {};
            (rs.pixelGuesses[player.id] ||= []);
            const hit = text.trim() ? (0, validation_1.matchAccepted)(text, q.accepted) : null;
            rs.pixelAttempts[player.id] = (rs.pixelAttempts[player.id] ?? 0) + 1;
            rs.pixelGuesses[player.id].push({ text, correct: !!hit, at });
            if (hit) {
                rs.pixelFound[player.id] = true;
                rs.pixelFoundAt[player.id] = at;
                toastTo(room, player, 'Found it!', 'good');
                broadcast(room);
                maybeFinishStageEarly(room);
                return { ok: true };
            }
            toastTo(room, player, `Not ${text ? `“${text}”` : 'that'} — ${Math.max(0, 5 - rs.pixelAttempts[player.id])} guesses left.`, 'bad');
            broadcast(room);
            return { ok: true };
        }
        case 'bluff': {
            if (rs.stage === 'bluff') {
                if (already('bluffs'))
                    return { ok: false, error: 'Bluff locked. Use Second Chance to change it.' };
                const text = cleanText(rawAnswer, 80);
                if (text.length < 2)
                    return { ok: false, error: 'Your bluff needs a little more substance.' };
                if ((0, validation_1.matchAccepted)(text, [q.answer || q.accepted[0]]))
                    return { ok: false, error: 'That is actually the correct answer — try a believable lie instead.' };
                if (Object.entries(rs.bluffs).some(([pid, t]) => pid !== player.id && (0, validation_1.normalizeAnswer)(t) === (0, validation_1.normalizeAnswer)(text))) {
                    return { ok: false, error: 'Someone already used that bluff. Invent another.' };
                }
                rs.bluffs[player.id] = text;
            }
            else {
                if (already('picks'))
                    return { ok: false, error: 'Pick locked. Use Second Chance to change it.' };
                const placard = rs.placards.find((pl) => pl.id === String(rawAnswer));
                if (!placard)
                    return { ok: false, error: 'That placard is gone.' };
                if (placard.authorId === player.id)
                    return { ok: false, error: 'You cannot pick your own bluff.' };
                rs.picks[player.id] = placard.id;
            }
            broadcast(room);
            maybeFinishStageEarly(room);
            return { ok: true };
        }
        case 'who-knows': {
            if (rs.stage === 'featured') {
                if (player.id !== rs.featuredId)
                    return { ok: false, error: 'Only the featured player answers this part.' };
                if (rs.featuredAnswer)
                    return { ok: false, error: 'Answer locked.' };
                rs.featuredAnswer = { value: cleanText(rawAnswer, 120), at };
            }
            else {
                if (player.id === rs.featuredId)
                    return { ok: false, error: 'Sit tight — everyone else is predicting you.' };
                if (already('predictions'))
                    return { ok: false, error: 'Prediction locked.' };
                rs.predictions[player.id] = { value: cleanText(rawAnswer, 120), at };
            }
            broadcast(room);
            maybeFinishStageEarly(room);
            return { ok: true };
        }
        case 'speed': {
            const st = rs.speedState[player.id];
            if (!st || st.done)
                return { ok: false, error: 'Speed round finished for you.' };
            const picked = String(rawAnswer ?? '');
            const isCorrect = (0, validation_1.normalizeAnswer)(picked) === (0, validation_1.normalizeAnswer)(st.current.answer);
            const spent = at - st.currentAt;
            if (isCorrect) {
                st.correct += 1;
                st.score += 100 + (0, validation_1.speedBonus)(spent, 10000);
            }
            else
                st.wrong += 1;
            st.index += 1;
            if (st.index >= 8) {
                st.done = true;
            }
            else {
                st.current = (0, questions_1.buildQuestion)('speed', Math.random, {});
                st.currentAt = at;
            }
            broadcast(room);
            return { ok: true };
        }
        case 'category-chaos': {
            if (already('submissions'))
                return { ok: false, error: 'Sheet locked. Use Second Chance to rewrite.' };
            const ans = (rawAnswer && typeof rawAnswer === 'object') ? rawAnswer : {};
            const out = {};
            for (const cat of q.categories)
                out[cat] = cleanText(ans[cat], 40);
            lockGeneric(out);
            break;
        }
        case 'timeline': {
            if (already('submissions'))
                return { ok: false, error: 'Order locked. Use Second Chance to rearrange.' };
            const order = Array.isArray(rawAnswer) ? rawAnswer.map((x) => cleanText(x, 90)) : [];
            const validSet = new Set(q.events.map((e) => e.event));
            if (order.length !== validSet.size || order.some((x) => !validSet.has(x)) || new Set(order).size !== order.length) {
                return { ok: false, error: 'Order every ticket exactly once.' };
            }
            lockGeneric(order);
            break;
        }
        default: {
            if (already('submissions'))
                return { ok: false, error: 'Answer locked. Use Second Chance to change it.' };
            const value = typeof rawAnswer === 'object' ? cleanText(rawAnswer?.value ?? rawAnswer?.text ?? '', 120) : (q.mode === 'estimate' ? Number(rawAnswer) : cleanText(rawAnswer, 120));
            lockGeneric(value);
        }
    }
    if (!isBot)
        toastTo(room, player, 'Locked in.', 'good');
    broadcast(room);
    maybeFinishStageEarly(room);
    return { ok: true };
}
// ---------------------------------------------------------------- power-ups
function usePowerup(room, player, kind) {
    const m = room.match;
    if (player.isSpectator || player.eliminated)
        return { ok: false, error: 'Only active players can use power-ups.' };
    if (!room.settings.powerupsEnabled)
        return { ok: false, error: 'Power-ups are off in this room.' };
    if ((player.powerups[kind] ?? 0) <= 0)
        return { ok: false, error: `No ${kindLabel(kind)} left.` };
    if (!m || room.status !== 'playing')
        return { ok: false, error: 'Power-ups work during a match.' };
    const rs = m.round;
    const q = m.question;
    switch (kind) {
        case 'double': {
            if (m.phase !== 'question')
                return { ok: false, error: 'Double Points must be armed during the round.' };
            if (rs.doubleUsed[player.id])
                return { ok: false, error: 'Double Points already armed this round.' };
            player.powerups.double -= 1;
            rs.doubleUsed[player.id] = true;
            toastTo(room, player, 'Double Points armed — next positive score doubles!', 'power');
            break;
        }
        case 'hint': {
            if (!q.hint)
                return { ok: false, error: 'No hint for this question.' };
            if (rs.hintsGiven[player.id])
                return { ok: false, error: 'Hint already revealed.' };
            player.powerups.hint -= 1;
            rs.hintsGiven[player.id] = true;
            toastTo(room, player, `Hint: ${q.hint}`, 'power');
            break;
        }
        case 'extra-time': {
            if (m.phase !== 'question')
                return { ok: false, error: 'Extra Time works while the clock runs.' };
            if (rs.extraTimeUsed?.[player.id])
                return { ok: false, error: 'Extra Time already used this round.' };
            player.powerups['extra-time'] -= 1;
            (rs.extraTimeUsed ||= {})[player.id] = true;
            const add = 5000;
            m.durationMs += add;
            m.phaseEndsAt += add;
            const remaining = Math.max(400, m.phaseEndsAt - now());
            scheduleStageEnd(room, remaining);
            toastAll(room, `${player.name} bought the round 5 more seconds!`, 'power');
            break;
        }
        case 'shield': {
            if (rs.shields[player.id])
                return { ok: false, error: 'Shield already up.' };
            player.powerups.shield -= 1;
            rs.shields[player.id] = true;
            toastTo(room, player, 'Shield up — one penalty blocked this round (Survival).', 'power');
            break;
        }
        case 'second-chance': {
            const locked = (rs.mode === 'bluff' && rs.stage === 'bluff' && rs.bluffs[player.id])
                || (rs.mode === 'bluff' && rs.stage === 'pick' && rs.picks[player.id])
                || (rs.mode === 'who-knows' && rs.stage === 'predict' && rs.predictions[player.id])
                || (!['chain', 'pixel', 'speed', 'bluff', 'who-knows'].includes(rs.mode) && rs.submissions[player.id]);
            if (!locked)
                return { ok: false, error: 'Nothing locked to redo yet.' };
            if (rs.secondChanceUsed[player.id])
                return { ok: false, error: 'Second Chance already spent this round.' };
            player.powerups['second-chance'] -= 1;
            rs.secondChanceUsed[player.id] = true;
            if (rs.mode === 'bluff')
                (rs.stage === 'bluff' ? delete rs.bluffs[player.id] : delete rs.picks[player.id]);
            else if (rs.mode === 'who-knows')
                delete rs.predictions[player.id];
            else
                delete rs.submissions[player.id];
            toastTo(room, player, 'Second Chance: your answer is unlocked. Go again!', 'power');
            break;
        }
        case 'swap': {
            if (m.phase === 'reveal')
                return { ok: false, error: 'Too late to swap.' };
            const anySubmitted = Object.keys(rs.submissions).length || Object.keys(rs.bluffs).length;
            if (anySubmitted)
                return { ok: false, error: 'Swap works before anyone answers.' };
            player.powerups.swap -= 1;
            const rng = (0, validation_1.makeRng)((0, validation_1.hashString)('swap' + now() + player.id));
            const freshQ = (0, questions_1.buildQuestion)(q.mode === 'speed' ? 'speed' : q.mode, rng, {});
            m.question = freshQ;
            m.round = newRoundState(freshQ);
            if (freshQ.mode === 'who-knows') {
                const c = activePlayers(room).filter((p) => !p.eliminated);
                m.round.featuredId = c[m.featuredRotation % Math.max(1, c.length)]?.id ?? null;
                m.featuredRotation += 1;
            }
            if (freshQ.mode === 'speed') {
                for (const p of activePlayers(room)) {
                    m.round.speedState[p.id] = { index: 0, correct: 0, wrong: 0, score: 0, current: (0, questions_1.buildQuestion)('speed', rng, {}), currentAt: now(), done: false };
                }
            }
            m.phase = 'mode-intro';
            m.phaseEndsAt = now() + 1800;
            m.durationMs = modeDuration(room, freshQ);
            later(room, 1800, () => activateQuestion(room));
            toastAll(room, `${player.name} swapped the question!`, 'power');
            break;
        }
        default:
            return { ok: false, error: 'Unknown power-up.' };
    }
    broadcast(room);
    return { ok: true };
}
// ---------------------------------------------------------------- room ops
function migrateHost(room) {
    const host = room.players.get(room.hostId);
    if (host && host.connected)
        return;
    const next = [...room.players.values()].find((p) => p.connected && !p.isSpectator)
        || [...room.players.values()].find((p) => p.connected);
    if (next) {
        room.hostId = next.id;
        toastAll(room, `${next.name} is now the host.`, 'info');
    }
}
function removePlayer(room, player, reason) {
    if (player.graceTimer)
        clearTimeout(player.graceTimer);
    room.players.delete(player.id);
    if (player.socketId) {
        if (reason !== 'You left the room.')
            io.to(player.socketId).emit('room:removed', { reason });
        io.sockets.sockets.get(player.socketId)?.leave(room.code);
    }
    if (room.hostId === player.id)
        migrateHost(room);
    scheduleCleanup(room);
    broadcast(room);
    maybeFinishStageEarly(room);
}
function scheduleCleanup(room) {
    if (room.emptyTimer || [...room.players.values()].some(p => p.connected))
        return;
    room.emptyTimer = setTimeout(() => {
        room.emptyTimer = null;
        if (rooms.get(room.code) !== room || [...room.players.values()].some(p => p.connected))
            return;
        clearRoomTimers(room);
        rooms.delete(room.code);
    }, 90000);
}
function attachSocket(room, player, socket) {
    const previous = rooms.get(socket.data.roomCode);
    const prior = previous?.players.get(socket.data.playerId);
    if (previous && prior && prior !== player)
        removePlayer(previous, prior, 'Switched rooms.');
    if (room.emptyTimer)
        clearTimeout(room.emptyTimer);
    room.emptyTimer = null;
    // duplicate-session prevention: kick the old socket for this player
    if (player.socketId && player.socketId !== socket.id) {
        const old = io.sockets.sockets.get(player.socketId);
        if (old) {
            old.emit('room:removed', { reason: 'Session moved to another tab.' });
            old.leave(room.code);
            old.data = {};
        }
    }
    if (player.graceTimer) {
        clearTimeout(player.graceTimer);
        player.graceTimer = null;
    }
    player.socketId = socket.id;
    player.connected = true;
    migrateHost(room);
    socket.join(room.code);
    socket.data.roomCode = room.code;
    socket.data.playerId = player.id;
    touch(room);
    broadcast(room);
}
function addPracticeBots(room, count) {
    const names = ['Professor Pebble', 'Captain Chaos', 'Mindy', 'Echo', 'Brackets'];
    const current = bots(room).length;
    for (let i = 0; i < count; i++) {
        const idx = current + i;
        const b = makePlayer({ name: names[idx % names.length] + (idx >= names.length ? ` ${Math.floor(idx / names.length) + 1}` : ''), characterId: (idx * 3 + 2) % 16, color: ['#244BFF', '#52B86A', '#FF91B8', '#FFDA45', '#F33B24'][idx % 5] }, true);
        b.id = 'bot-' + uid(6);
        room.players.set(b.id, b);
    }
}
// ---------------------------------------------------------------- socket API
io.on('connection', (socket) => {
    function createRoom(data, ack, quick = false) {
        const reply = ack || (() => { });
        try {
            const settings = defaultSettings(data?.settings || {});
            if (data?.settings?.customPack && !settings.customPack)
                return reply({ ok: false, error: 'No playable questions. Check the pack answers and options.' });
            const room = {
                quick, code: genCode(), hostId: '', players: new Map(), settings,
                status: 'lobby', createdAt: now(), timers: new Set(), match: null,
                emptyTimer: null, lastActivity: now(),
            };
            room.matchNumber = 0;
            const player = makePlayer(data || {});
            room.hostId = player.id;
            room.players.set(player.id, player);
            rooms.set(room.code, room);
            attachSocket(room, player, socket);
            if (settings.practiceBots > 0 && settings.botsEnabled)
                addPracticeBots(room, settings.practiceBots);
            broadcast(room);
            reply({ ok: true, code: room.code, playerId: player.id, token: player.token });
        }
        catch (e) {
            console.error(e);
            reply({ ok: false, error: 'Could not create room.' });
        }
    }
    socket.on('createRoom', (data, ack) => createRoom(data, ack));
    socket.on('joinRoom', (data, ack) => {
        const reply = ack || (() => { });
        const code = String(data?.code || '').toUpperCase().trim();
        const room = rooms.get(code);
        if (!room)
            return reply({ ok: false, error: `Room ${code || '?'} not found. Check the code and try again.` });
        const s = room.settings;
        if (s.locked)
            return reply({ ok: false, error: 'This room is locked by the host.' });
        if (s.passwordHash && sha(String(data?.password || '')) !== s.passwordHash)
            return reply({ ok: false, error: 'Wrong room password.' });
        const humanPlayers = [...room.players.values()].filter((p) => !p.isBot);
        if (!data?.asSpectator && humanPlayers.length >= s.maxPlayers && !humanPlayers.some((p) => p.token === data?.token)) {
            return reply({ ok: false, error: 'Room is full (max players reached). Join as a spectator instead.' });
        }
        if (data?.asSpectator && !s.spectatorsAllowed)
            return reply({ ok: false, error: 'Spectators are off in this room.' });
        if (room.status === 'playing' && !data?.asSpectator && !s.allowLateJoin) {
            return reply({ ok: false, error: 'Match in progress and late joining is off. Watch as a spectator!' });
        }
        // resume?
        if (data?.playerId && data?.token) {
            const existing = room.players.get(data.playerId);
            if (existing && existing.token === data.token) {
                if (!existing.isSpectator && room.status === 'playing')
                    existing.isSpectator = false;
                attachSocket(room, existing, socket);
                return reply({ ok: true, code: room.code, playerId: existing.id, token: existing.token, resumed: true });
            }
        }
        const player = makePlayer(data || {});
        if (room.status === 'playing' && !data?.asSpectator && s.allowLateJoin) {
            // late joiners watch the current match, then play the rematch
            player.isSpectator = true;
            player.stats.note = 'late';
        }
        room.players.set(player.id, player);
        attachSocket(room, player, socket);
        toastAll(room, `${player.name} joined the room.`, 'good');
        reply({ ok: true, code: room.code, playerId: player.id, token: player.token });
    });
    socket.on('quickMatch', (data, ack) => {
        const reply = ack || (() => { });
        const room = [...rooms.values()].find((r) => r.quick && r.status === 'lobby' && !r.settings.locked && !r.settings.hasPassword && !r.settings.daily
            && [...r.players.values()].filter((p) => !p.isBot && !p.isSpectator).length < r.settings.maxPlayers
            && [...r.players.values()].some((p) => p.connected));
        if (room) {
            const player = makePlayer(data || {});
            room.players.set(player.id, player);
            attachSocket(room, player, socket);
            toastAll(room, `${player.name} joined via Quick Match.`, 'good');
            return reply({ ok: true, code: room.code, playerId: player.id, token: player.token, matched: true });
        }
        // create a fresh public room and wait for an opponent
        createRoom({ ...data, settings: { mode: 'mind-wars', rounds: 5 } }, reply, true);
    });
    socket.on('resume', (data, ack) => {
        const reply = ack || (() => { });
        const code = String(data?.code || '').toUpperCase();
        const room = rooms.get(code);
        const player = room?.players.get(data?.playerId);
        if (!room || !player || player.token !== data?.token)
            return reply({ ok: false, error: 'Session not found. Rejoin with the room code.' });
        attachSocket(room, player, socket);
        reply({ ok: true, code: room.code, playerId: player.id, token: player.token });
    });
    const inRoom = () => {
        const room = rooms.get(socket.data.roomCode);
        const player = room?.players.get(socket.data.playerId);
        return { room, player };
    };
    socket.on('updateProfile', (data, ack) => {
        const { room, player } = inRoom();
        if (!room || !player)
            return ack?.({ ok: false, error: 'Not in a room.' });
        if (room.status === 'playing')
            return ack?.({ ok: false, error: 'Profile changes wait until the match ends.' });
        if (!data)
            return ack?.({ ok: false, error: 'Missing profile.' });
        if (data.name)
            player.name = cleanName(data.name);
        if (data.characterId != null)
            player.characterId = clamp(Math.round(data.characterId), 0, 15);
        if (data.color && /^#[0-9a-f]{6}$/i.test(data.color))
            player.color = data.color;
        if (data.accessory != null)
            player.accessory = cleanText(data.accessory, 30);
        broadcast(room);
        ack?.({ ok: true });
    });
    socket.on('setReady', (data, ack) => {
        const { room, player } = inRoom();
        if (!room || !player || player.isBot || room.status !== 'lobby')
            return ack?.({ ok: false, error: 'Return to the lobby first.' });
        player.ready = !!data?.ready;
        broadcast(room);
        ack?.({ ok: true });
    });
    socket.on('setSpectator', (data, ack) => {
        const { room, player } = inRoom();
        if (!room || !player)
            return ack?.({ ok: false, error: 'Not in a room.' });
        if (room.status === 'playing')
            return ack?.({ ok: false, error: 'Spectator changes apply next match.' });
        player.isSpectator = !!data?.asSpectator;
        if (player.isSpectator)
            player.ready = false;
        broadcast(room);
        ack?.({ ok: true });
    });
    socket.on('updateSettings', (data, ack) => {
        const { room, player } = inRoom();
        if (!room || !player)
            return ack?.({ ok: false, error: 'Not in a room.' });
        if (room.hostId !== player.id)
            return ack?.({ ok: false, error: 'Only the host can change settings.' });
        if (room.status === 'playing')
            return ack?.({ ok: false, error: 'Settings lock once the match starts.' });
        if (!data?.settings || typeof data.settings !== 'object')
            return ack?.({ ok: false, error: 'Missing settings.' });
        const prevBots = bots(room).length;
        const previous = room.settings;
        room.settings = defaultSettings({
            ...previous,
            ...data?.settings,
            password: data?.settings?.password ?? undefined,
            practiceBots: data?.settings?.practiceBots ?? prevBots,
            botsEnabled: data?.settings?.botsEnabled ?? prevBots > 0,
            customPack: data?.settings?.customPack ?? { name: previous.customPackName, questions: previous.customPack },
        });
        if (data?.settings?.password === undefined) {
            room.settings.passwordHash = previous.passwordHash;
            room.settings.hasPassword = previous.hasPassword;
        }
        if (data?.settings && 'password' in data.settings && !data.settings.password)
            room.settings.passwordHash = undefined, room.settings.hasPassword = false;
        const wantBots = room.settings.botsEnabled ? room.settings.practiceBots : 0;
        if (wantBots > prevBots)
            addPracticeBots(room, wantBots - prevBots);
        else if (wantBots < prevBots) {
            for (const b of bots(room).slice(wantBots))
                room.players.delete(b.id);
        }
        broadcast(room);
        ack?.({ ok: true });
    });
    socket.on('addBot', (data, ack) => {
        const { room, player } = inRoom();
        if (!room || !player || room.hostId !== player.id)
            return ack?.({ ok: false, error: 'Only the host can add practice bots.' });
        if (room.status === 'playing')
            return ack?.({ ok: false, error: 'Bots join in the lobby.' });
        room.settings.botsEnabled = true;
        room.settings.practiceBots = Math.min(5, (data?.count ?? 1) + bots(room).length);
        addPracticeBots(room, Math.min(5 - bots(room).length, data?.count ?? 1));
        broadcast(room);
        ack?.({ ok: true });
    });
    socket.on('kick', (data, ack) => {
        const { room, player } = inRoom();
        if (!room || !player || room.hostId !== player.id)
            return ack?.({ ok: false, error: 'Only the host can remove players.' });
        const target = room.players.get(data?.playerId);
        if (!target || target.id === player.id)
            return ack?.({ ok: false, error: 'Cannot remove that player.' });
        removePlayer(room, target, 'The host removed you from the room.');
        ack?.({ ok: true });
    });
    socket.on('startMatch', (_, ack) => {
        const { room, player } = inRoom();
        if (!room || !player)
            return ack?.({ ok: false, error: 'Not in a room.' });
        if (room.hostId !== player.id)
            return ack?.({ ok: false, error: 'Only the host can start the match.' });
        if (room.status === 'playing')
            return ack?.({ ok: false, error: 'Match already running.' });
        const actives = activePlayers(room).filter(p => p.connected || p.isBot);
        const humanActives = actives.filter((p) => !p.isBot);
        if (actives.length < 1)
            return ack?.({ ok: false, error: 'No players ready?' });
        if (humanActives.length === 1 && bots(room).length === 0 && actives.length < 2 && !room.settings.daily) {
            return ack?.({ ok: false, error: 'Add a practice bot (lobby button) or invite a friend with the room code first.' });
        }
        startMatch(room);
        ack?.({ ok: true });
    });
    socket.on('submitAnswer', (data, ack) => {
        const { room, player } = inRoom();
        if (!room || !player)
            return ack?.({ ok: false, error: 'Not in a room.' });
        const res = handleSubmission(room, player, data?.answer, false);
        ack?.(res);
    });
    socket.on('powerup', (data, ack) => {
        const { room, player } = inRoom();
        if (!room || !player)
            return ack?.({ ok: false, error: 'Not in a room.' });
        ack?.(usePowerup(room, player, String(data?.kind || '')));
    });
    socket.on('reaction', (data) => {
        const { room, player } = inRoom();
        if (!room || !player)
            return;
        if (now() - player.lastReactionAt < 800)
            return;
        player.lastReactionAt = now();
        const presets = {
            laugh: '😂', wow: '🤯', clap: '👏', thinking: '🤔', fire: '🔥', skull: '💀', love: '❤️', cry: '😭',
        };
        const text = presets[String(data?.preset || '')] || cleanText(data?.text, 4);
        if (text)
            io.to(room.code).emit('room:reaction', { playerId: player.id, name: player.name, characterId: player.characterId, text });
    });
    socket.on('advancePhase', (_, ack) => {
        const { room, player } = inRoom();
        if (!room || !player || room.hostId !== player.id)
            return ack?.({ ok: false, error: 'Only the host can skip ahead.' });
        const m = room.match;
        if (!m || room.status !== 'playing')
            return ack?.({ ok: false, error: 'No match running.' });
        if (m.phase === 'reveal' || m.phase === 'leaderboard') {
            clearRoomTimers(room);
            room.timers = new Set(room.timers);
            if (m.phase === 'reveal') {
                m.phase = 'leaderboard';
                m.phaseEndsAt = now() + 2500;
                broadcast(room);
                later(room, 2500, () => advanceAfterLeaderboard(room));
            }
            else
                advanceAfterLeaderboard(room);
            return ack?.({ ok: true });
        }
        if (m.phase === 'mode-intro') {
            activateQuestion(room);
            ack?.({ ok: true });
            return;
        }
        if (m.round.mode === 'bluff' && m.round.stage === 'bluff')
            advanceBluffStage(room);
        else if (m.round.mode === 'who-knows' && m.round.stage === 'featured')
            advanceWhoStage(room);
        else
            endRound(room);
        ack?.({ ok: true });
    });
    socket.on('rematch', (_, ack) => {
        const { room, player } = inRoom();
        if (!room || !player)
            return ack?.({ ok: false, error: 'Not in a room.' });
        if (room.hostId !== player.id)
            return ack?.({ ok: false, error: 'Only the host can call a rematch.' });
        clearRoomTimers(room);
        room.match = null;
        room.status = 'lobby';
        for (const p of room.players.values()) {
            if (p.stats.note === 'late') {
                p.isSpectator = false;
                delete p.stats.note;
            }
            p.score = 0;
            p.lives = 3;
            p.eliminated = false;
            p.ready = p.isBot;
        }
        broadcast(room);
        ack?.({ ok: true });
    });
    socket.on('backToLobby', (_, ack) => {
        const { room, player } = inRoom();
        if (!room || !player)
            return ack?.({ ok: false, error: 'Not in a room.' });
        if (room.hostId !== player.id)
            return ack?.({ ok: false, error: 'Only the host can end the match for everyone.' });
        clearRoomTimers(room);
        room.match = null;
        room.status = 'lobby';
        for (const p of room.players.values()) {
            if (p.stats.note === 'late') {
                p.isSpectator = false;
                delete p.stats.note;
            }
            p.score = 0;
            p.lives = 3;
            p.eliminated = false;
            p.ready = p.isBot;
        }
        broadcast(room);
        ack?.({ ok: true });
    });
    socket.on('leaveRoom', (_, ack) => {
        const { room, player } = inRoom();
        if (room && player)
            removePlayer(room, player, 'You left the room.');
        socket.data.roomCode = null;
        socket.data.playerId = null;
        ack?.({ ok: true });
    });
    socket.on('disconnect', () => {
        const { room, player } = inRoom();
        if (!room || !player)
            return;
        player.connected = false;
        scheduleCleanup(room);
        player.socketId = null;
        if (room.hostId === player.id)
            migrateHost(room);
        player.graceTimer = setTimeout(() => {
            if (room.players.has(player.id) && !room.players.get(player.id).connected) {
                // keep match history intact, but free the seat in lobby
                if (room.status === 'lobby')
                    removePlayer(room, player, 'Disconnected.');
                else
                    broadcast(room);
            }
        }, 60000);
        broadcast(room);
        maybeFinishStageEarly(room);
    });
    socket.on('ping:time', (ack) => ack?.(now()));
});
// ---------------------------------------------------------------- HTTP API
app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'offbeat', time: now() }));
app.get('/api/stats', (_req, res) => {
    const playersOnline = [...rooms.values()].reduce((s, r) => s + [...r.players.values()].filter((p) => p.connected).length, 0);
    res.json({
        ok: true, activeRooms: rooms.size, playersOnline, gamesPlayed,
        rooms: [...rooms.values()].filter((r) => r.quick && !r.settings.locked && !r.settings.hasPassword && r.status === 'lobby').slice(0, 20).map((r) => ({
            code: r.code, status: r.status, mode: r.settings.mode,
            players: [...r.players.values()].filter((p) => !p.isSpectator).length,
            spectators: [...r.players.values()].filter((p) => p.isSpectator).length,
            createdAt: r.createdAt, daily: r.settings.daily,
        })),
    });
});
app.get('/api/daily', (_req, res) => {
    const today = new Date();
    const next = new Date(today);
    next.setUTCDate(next.getUTCDate() + 1);
    next.setUTCHours(0, 0, 0, 0);
    res.json({
        ok: true, date: today.toISOString().slice(0, 10), resetsInMs: next.getTime() - today.getTime(),
        questionsCount: 7,
        note: 'Create a room with { daily: true } — the server builds the same 7 questions for everyone today.',
    });
});
app.get('/api/admin/stats', (req, res) => {
    if (!ADMIN_TOKEN || req.header('x-admin-token') !== ADMIN_TOKEN) {
        return res.status(401).json({ ok: false, error: 'Admin token required (set ADMIN_TOKEN and send x-admin-token).' });
    }
    const pools = (0, questions_1.poolCounts)();
    res.json({
        ok: true, servedAt: now(), gamesPlayed,
        totalBaseItems: pools.reduce((s, p) => s + p.base, 0),
        totalPlayablePrompts: (0, questions_1.totalPlayableQuestions)(),
        activeRooms: [...rooms.values()].map((r) => ({
            code: r.code, status: r.status, mode: r.settings.mode, daily: r.settings.daily,
            players: r.players.size, createdAt: r.createdAt, lastActivity: r.lastActivity,
        })),
        questionPools: pools,
        reports: reports.slice(-50),
        categories: Object.keys(questions_1.CATEGORY_BANKS),
    });
});
app.post('/api/reports', (req, res) => {
    const { questionId, prompt, reason } = req.body || {};
    reports.push({ at: now(), questionId: String(questionId || '').slice(0, 80), prompt: String(prompt || '').slice(0, 200), reason: String(reason || '').slice(0, 200) });
    res.json({ ok: true, filed: reports.length });
});
// serve built client (production) + SPA fallback
// dev (tsx): server/ -> ../dist · built (tsc): dist-server/server/ -> ../../dist
const distDir = [
    path_1.default.join(__dirname, '..', 'dist'),
    path_1.default.join(__dirname, '..', '..', 'dist'),
].find((p) => fs_1.default.existsSync(path_1.default.join(p, 'index.html'))) || path_1.default.join(__dirname, '..', 'dist');
if (fs_1.default.existsSync(distDir)) {
    app.use(express_1.default.static(distDir));
    app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api') || req.path.startsWith('/socket.io'))
            return next();
        res.sendFile(path_1.default.join(distDir, 'index.html'));
    });
}
httpServer.on('error', (err) => {
    console.error(err.code === 'EADDRINUSE' ? 'Port ' + PORT + ' already in use. Stop the other server or set PORT in .env.' : err.message);
    process.exitCode = 1;
});
httpServer.listen(PORT, HOST, () => {
    console.log('[OFFBEAT] Open http://localhost:' + PORT + ' in your browser. Keep this terminal open.');
    console.log(`[offbeat] server listening on http://${HOST}:${PORT} (rooms: in-memory, dist: ${fs_1.default.existsSync(distDir) ? 'served' : 'dev mode'})`);
});
