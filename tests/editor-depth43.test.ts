// Carte speciali (arrivano solo con un effetto) e carte ancora da finire: fuori dai mazzi, dal bot e dalle carte a caso.
import { describe, expect, it } from 'vitest';
import { blankCard, checkCustomCard, mergeCustom } from '../src/data/custom';
import { THREATS } from '../src/data/threats';
import { botDeckFor } from '../src/engine/bot';
import { catalogCodes } from '../src/engine/core';
import { createGame, playTurn, validateDeck } from '../src/engine/game';
import { trialMatch, trySetup } from '../src/engine/match';
import type { CardDef, EffectSpec, Threat } from '../src/engine/types';
import { DECK_A, DECK_B, VANILLA, dbWith, game, mk, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, more: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...more });
const only = (c: CardDef, v: CardDef['only']): CardDef => ({ ...c, only: v });

describe('Carte fuori dai mazzi', () => {
  const extra = [only(mk('S01', 1, 7), 'effect'), only(mk('D01', 1, 7), 'draft'), only(mk('W01', 1, 7), 'new')];

  it('non si mettono nei mazzi, con il motivo', () => {
    const db = dbWith(extra);
    expect(validateDeck(db, ['S01', ...DECK_A.slice(1)])).toContain('arriva solo con un effetto');
    expect(validateDeck(db, ['D01', ...DECK_A.slice(1)])).toContain('da finire');
    expect(validateDeck(db, DECK_A)).toBeNull();
  });

  it('il bot non le usa e non escono a caso', () => {
    // Poche carte: se si potessero usare, prima o poi uscirebbero.
    const db = dbWith(extra);
    expect(catalogCodes(db)).not.toContain('S01');
    expect(catalogCodes(db)).toHaveLength(VANILLA.length);
    for (let seed = 0; seed < 60; seed++) {
      expect(botDeckFor(db, DECK_A, seed).some((c) => ['S01', 'D01', 'W01'].includes(c))).toBe(false);
      expect(createGame(db, { decks: [DECK_A, DECK_B], seed }).s.pool.some((c) => ['S01', 'D01', 'W01'].includes(c))).toBe(false);
    }
  });

  it('un effetto che la indica la porta in gioco; con la squadra anche', () => {
    const team = { team: 'Gemme' };
    const cards = [
      mk('FX', 1, 1, [e('create', { filter: 'card', code: 'S01', n: 1 })]),
      mk('TM', 1, 1, [e('create', { filter: 'team', code: 'S01', n: 3 })]),
      { ...only(mk('S01', 1, 7), 'effect'), ...team },
      { ...only(mk('D01', 1, 7), 'draft'), ...team },
    ];
    const g = game(dbWith(cards));
    playTurn(g, [[playFromHand(g, 0, 'FX', 0)], []]);
    expect(g.s.sides[0].hand.map((h) => h.code)).toContain('S01');
    const h = game(dbWith(cards));
    h.s.sides[0].hand = [];
    playTurn(h, [[playFromHand(h, 0, 'TM', 0)], []]);
    const got = h.s.sides[0].hand.map((x) => x.code);
    expect(got.filter((c) => c === 'S01')).toHaveLength(3);
    expect(got).not.toContain('D01');
  });

  it('in prova si gioca anche una carta speciale', () => {
    const cards = [...VANILLA, ...extra];
    const rec = trialMatch(cards, THREATS, DECK_A, 'normal', 3, { card: extra[0], scene: { hand: ['D01'] } });
    expect(rec.decks[0]).toEqual(expect.arrayContaining(['S01', 'D01']));
    expect(rec.cards.find((c) => c.code === 'S01')!.only).toBeUndefined();
    expect(rec.cards.find((c) => c.code === 'W01')!.only).toBe('new');
    expect(trySetup(rec)).toMatchObject({ ok: true });
  });

  it('si salva, si controlla e si manda', () => {
    const b = blankCard('X00', 'Nuova');
    expect(b.only).toBe('new');
    expect(checkCustomCard({ ...b, only: 'effect' }).card!.only).toBe('effect');
    expect(checkCustomCard({ ...b, only: 'boh' }).card!.only).toBeUndefined();
    expect(mergeCustom([], [{ ...b, only: 'effect' }]).added[0].only).toBe('effect');
  });
});

it('un Imprevisto ancora vuoto non esce a caso', () => {
  const empty: Threat = { id: 'U00', name: 'Vuoto', place: 'Nessuno', abilities: [] };
  const db = dbWith([], [...THREATS.slice(0, 6), empty]);
  for (let seed = 0; seed < 40; seed++) {
    const g = createGame(db, { decks: [DECK_A, DECK_B], seed });
    expect([...g.s.threats, ...g.s.reserve].some((t) => t.id === 'U00')).toBe(false);
  }
});
