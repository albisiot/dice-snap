// Carte create, modifiche, link e partite salvati quando le carte avevano 12 abilità da 1 a 10: si convertono ai talenti.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CARDS, STARTER_DECK, applyOverrides } from '../src/data/catalog';
import { checkCustomCard, cleanIncoming, loadCustomCards } from '../src/data/custom';
import { familyOfStats, talentsOf, upgradeCard } from '../src/data/legacy';
import { THREATS } from '../src/data/threats';
import { setExtraCards } from '../src/engine/effects/templates';
import { newMatch, replay } from '../src/engine/match';
import { ABILITIES, type Ability, type CardDef } from '../src/engine/types';
import { cleanPayload } from '../src/ui/share';
import { loadMatch } from '../src/ui/store';

type Stats = Record<Ability, number>;
const stats = (over: Partial<Stats> = {}): Stats => ({ ...(Object.fromEntries(ABILITIES.map((a) => [a, 5])) as Stats), ...over });
const old = (code: string, name: string, over: Partial<Stats> = {}, effects: unknown[] = []) => ({
  code,
  name,
  epithet: '',
  faction: 'hero',
  rarity: 2,
  stats: stats(over),
  cost: 2,
  presence: 3,
  effects,
  lore: '',
});
const RAISE = { template: 'ability', params: { target: 'self', ab: 'str', amount: 3 } };
const RAISED = { template: 'ability', params: { target: 'self', ab: 'str' } };

afterEach(() => {
  setExtraCards([]);
  vi.unstubAllGlobals();
});

describe('dalle 12 abilità ai talenti', () => {
  it('conta da 8 in su, dal più alto; la famiglia è quella con la somma più alta', () => {
    expect(talentsOf(stats({ str: 7, int: 8, stl: 10, mag: 8 }))).toEqual(['stl', 'int', 'mag']);
    expect(talentsOf(stats())).toEqual([]);
    expect(familyOfStats(stats({ mag: 6 }))).toBe('arcane');
    expect(familyOfStats(stats())).toBe('body');
  });

  it('una carta di oggi resta com’è', () => {
    for (const c of CARDS) expect(upgradeCard(c)).toEqual(c);
  });

  it('una carta creata allora si carica, senza le 12 abilità', () => {
    const { cards, errors } = loadCustomCards([old('X00', 'Vecchia Guardia', { cmb: 9, str: 8 })]);
    expect(errors).toEqual([]);
    expect(cards[0]).toMatchObject({ family: 'craft', talents: ['cmb', 'str'] });
    expect('stats' in cards[0]).toBe(false);
    expect(checkCustomCard(old('X00', 'Rotta', { str: 11 })).error).toMatch(/Famiglia|talenti/);
  });

  it('«+3 Forza» diventa «Dà il talento Forza», anche se un altro effetto della carta non vale più', () => {
    const grown = { ...RAISE, on: 'startTurn_x', grow: 2 };
    expect(upgradeCard(old('X00', 'A', {}, [grown])).effects).toEqual([{ ...RAISED, on: 'startTurn_x' }]);
    const { cards, errors } = loadCustomCards([old('X00', 'Allenatore', {}, [RAISE, { template: 'non_esiste', params: {} }])]);
    expect(cards[0].effects).toEqual([RAISED]);
    expect(errors).toHaveLength(1);
    const over = applyOverrides(CARDS, { C01: { effects: [RAISE] } });
    expect(over.errors).toEqual([]);
    expect(over.cards.find((c) => c.code === 'C01')!.effects).toEqual([RAISED]);
  });

  it('un link o un file di allora si apre', () => {
    const { cards, discarded } = cleanIncoming([old('X03', 'Dal File', { luk: 8 })]);
    expect([cards[0].talents, discarded]).toEqual([['luk'], []]);
    const link = cleanPayload({ v: 1, custom: [old('X04', 'Dal Link', { tec: 9 })], cards: { C02: { effects: [RAISE] } } });
    expect(link.discarded).toEqual([]);
    expect(link.payload.custom![0].talents).toEqual(['tec']);
    expect(link.payload.cards!.C02.effects).toEqual([RAISED]);
  });
});

describe('la partita in corso salvata allora', () => {
  const stored = (value: unknown) => vi.stubGlobal('localStorage', { getItem: () => (value === null ? null : JSON.stringify(value)) });

  it('riprende con le stesse carte e lo stesso stato', () => {
    const rec = newMatch(CARDS, THREATS, STARTER_DECK, 'easy', 7);
    // Le stesse carte, scritte come allora: 10, 9 e 8 per i talenti, 5 per il resto.
    const asOld = ({ family: _f, talents, ...c }: CardDef) => ({ ...c, stats: stats(Object.fromEntries(talents.map((a, i) => [a, Math.max(8, 10 - i)]))) });
    stored({ ...rec, cards: rec.cards.map(asOld) });
    const got = loadMatch()!;
    expect(got.cards.every((c) => !('stats' in c))).toBe(true);
    expect(got.cards.map((c) => [...c.talents].sort())).toEqual(rec.cards.map((c) => [...c.talents].sort()));
    expect(replay(got).s).toEqual(replay(rec).s);
  });

  it('nessuna partita, o una rovinata: non c’è niente da riprendere', () => {
    stored(null);
    expect(loadMatch()).toBeNull();
    stored({ version: 1 });
    expect(loadMatch()).toBeNull();
  });
});
