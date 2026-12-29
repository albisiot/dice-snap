// «Quanto è forte?»: partite fra bot a coppie, con la carta e con un'altra dello stesso Costo al suo posto.
import { describe, expect, it } from 'vitest';
import { THREATS } from '../src/data/threats';
import { botRunner } from '../src/engine/botJob';
import { MIN_PAIRS, powerCards, powerPair, powerSummary, type PowerPair } from '../src/engine/power';
import { buildDb } from '../src/engine/effects/compile';
import type { CardDef } from '../src/engine/types';
import { DECK_A, PLAIN_THREATS, VANILLA, dbWith, mk } from './helpers';

const dbOf = (c: CardDef) => dbWith([c]);
const play = (c: CardDef, n: number, deck?: string[]) => {
  const db = dbOf(c);
  return powerSummary(Array.from({ length: n }, (_, i) => powerPair(db, c.code, i, deck)));
};

describe('quanto è forte una carta', () => {
  it('una fortissima si vede, una senza Influenza anche', () => {
    expect(play(mk('BIG', 1, 25), 30).verdict).toBe('strong');
    const zero = play(mk('ZERO', 1, -9), 30);
    expect(['weak', 'low']).toContain(zero.verdict);
    expect(zero.gain).toBeLessThan(0);
  });

  it('una uguale alle altre non fa differenza', () => {
    const s = play(mk('SAME', 1, 1), 24);
    expect(s).toMatchObject({ gain: 0, verdict: 'even' });
    expect(s.with).toBe(s.without);
  });

  it('la stessa coppia dà sempre lo stesso risultato, anche col tuo mazzo', () => {
    const db = dbOf(mk('BIG', 1, 9));
    expect(powerPair(db, 'BIG', 3)).toEqual(powerPair(db, 'BIG', 3));
    expect(powerPair(db, 'BIG', 3, DECK_A)).toEqual(powerPair(db, 'BIG', 3, DECK_A));
    expect(powerPair(db, 'BIG', 3, ['BIG', ...DECK_A.slice(1)])).toBeTruthy();
  });

  it('vale anche per una carta speciale, da finire o molto cara', () => {
    const c: CardDef = { ...mk('S01', 9, 30), only: 'effect' };
    const cards = powerCards(VANILLA, c);
    expect(cards.at(-1)!.only).toBeUndefined();
    expect(powerCards(cards, { ...c, presence: 3 })).toHaveLength(cards.length);
    expect(powerPair(buildDb(cards, PLAIN_THREATS), 'S01', 0)).toBeTruthy();
  });

  it('con poche partite non si sbilancia, e una differenza piccola non conta', () => {
    const p = (sum: number, w = 0): PowerPair => ({ with: w, without: 0, sum });
    expect(powerSummary([]).verdict).toBe('none');
    expect(powerSummary(Array(MIN_PAIRS - 1).fill(p(9))).verdict).toBe('none');
    expect(powerSummary(Array(40).fill(p(1))).verdict).toBe('even');
    expect(powerSummary(Array(40).fill(p(2))).verdict).toBe('good');
    expect(powerSummary(Array(40).fill(p(-2))).verdict).toBe('low');
    expect(powerSummary(Array(40).fill(p(-9))).verdict).toBe('weak');
    // Molto variabile: la media è alta ma può essere un caso.
    expect(powerSummary(Array.from({ length: 24 }, (_, i) => p(i % 2 ? 20 : -16))).verdict).toBe('even');
    // Vince in un altro modo: contano le vittorie.
    expect(powerSummary(Array(40).fill(p(0, 1))).verdict).toBe('strong');
  });

  it('nel worker è la stessa cosa', () => {
    const cards = [...VANILLA, mk('BIG', 1, 9)];
    const run = botRunner('b1');
    expect(run({ type: 'db', build: 'b1', cards, threats: THREATS })).toBeNull();
    const db = buildDb(cards, THREATS);
    expect(run({ type: 'power', id: 7, code: 'BIG', from: 4, n: 2 })).toEqual({ id: 7, from: 4, pairs: [powerPair(db, 'BIG', 4), powerPair(db, 'BIG', 5)] });
    expect(run({ type: 'power', id: 8, code: 'BOH', from: 0, n: 1 })).toHaveProperty('error');
  });
});
