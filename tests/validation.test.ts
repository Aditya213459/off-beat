import { describe, it, expect } from 'vitest';
import {
  normalizeAnswer, canonicalize, fuzzyEquals, matchAccepted, matchBank,
  parseNumeric, estimateScore, makeRng,
} from '../shared/validation';
import { buildQuestion, dailyQuestions, poolCounts, totalPlayableQuestions, CATEGORY_BANKS } from '../shared/questions';

describe('answer validation', () => {
  it('normalises case, punctuation, whitespace and diacritics', () => {
    expect(normalizeAnswer('  New   DELHI!! ')).toBe('new delhi');
    expect(normalizeAnswer('Zürich')).toBe('zurich');
    expect(normalizeAnswer('The Beatles')).toBe('the beatles');
  });

  it('resolves common aliases to one canonical answer', () => {
    expect(canonicalize('USA')).toBe(canonicalize('U.S.A.'));
    expect(canonicalize('United States of America')).toBe('united states');
    expect(canonicalize('America')).toBe('united states');
    expect(canonicalize('Holland')).toBe(canonicalize('Netherlands'));
  });

  it('accepts minor spelling mistakes on longer answers only', () => {
    expect(fuzzyEquals('Australia', 'Austrlia')).toBe(true);
    expect(fuzzyEquals('cat', 'car')).toBe(false);
    expect(matchAccepted('Austrlia', ['Australia', 'Austria'])).toBe('Australia');
    expect(matchAccepted('cat', ['car'])).toBeNull();
  });

  it('matches against odd-mind banks', () => {
    const bank = CATEGORY_BANKS.Country;
    expect(matchBank('india', bank)).toBe('India');
    expect(matchBank('Inda', bank)).toBe('India');
    expect(matchBank('Atlantis', bank)).toBeNull();
  });
});

describe('numeric estimates', () => {
  it('parses units and Indian number words', () => {
    expect(parseNumeric('384,400 km')).toBe(384400);
    expect(parseNumeric('1.45 billion')).toBeCloseTo(1450000000, -3);
    expect(parseNumeric('2 crore')).toBe(20000000);
    expect(parseNumeric('1969')).toBe(1969);
    expect(parseNumeric('no idea')).toBeNull();
  });

  it('scores closeness with sane decay', () => {
    expect(estimateScore(384400, 384400)).toBe(100);
    expect(estimateScore(400000, 384400)).toBeGreaterThanOrEqual(90);
    expect(estimateScore(100, 384400)).toBe(0);
    expect(estimateScore(1970, 1969, { year: true })).toBe(85);
    expect(estimateScore(1800, 1969, { year: true })).toBe(0);
  });
});

describe('question generation', () => {
  it('builds a playable question for every mode', () => {
    const rng = makeRng(42);
    const modes = ['odd-mind', 'brain-bridge', 'estimate', 'bluff', 'category-chaos', 'survival', 'chain', 'who-knows', 'pixel', 'timeline', 'odd-one', 'higher-lower', 'two-truths', 'speed'] as const;
    for (const mode of modes) {
      const q = buildQuestion(mode, rng, {});
      expect(q.prompt, mode).toBeTruthy();
      expect(q.category, mode).toBeTruthy();
    }
  });

  it('timeline events are stored sorted server-side', () => {
    const rng = makeRng(7);
    const q = buildQuestion('timeline', rng, {});
    expect(q.events!.length).toBe(4);
    const years = q.events!.map((e) => e.year);
    expect(years).toEqual([...years].sort((a, b) => a - b));
  });

  it('daily questions are deterministic per date', () => {
    const a = dailyQuestions('2026-12-24', 7).map((q) => q.id + q.prompt);
    const b = dailyQuestions('2026-12-24', 7).map((q) => q.id + q.prompt);
    const c = dailyQuestions('2026-12-25', 7).map((q) => q.id + q.prompt);
    expect(a).toEqual(b);
    expect(a.length).toBe(7);
    expect(c).not.toEqual(a);
  });

  it('reports an honest pool of 1000+ playable prompts', () => {
    const pools = poolCounts();
    expect(pools.length).toBeGreaterThanOrEqual(14);
    expect(totalPlayableQuestions()).toBeGreaterThan(1000);
    for (const p of pools) expect(p.base).toBeGreaterThan(0);
  });
});
