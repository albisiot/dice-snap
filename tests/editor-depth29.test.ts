// Tre errori corretti (combinazioni accettate dall'EDITOR che bloccavano la partita) e i filtri nuovi:
// due filtri insieme, banda, famiglia, rarità, talento e «della stessa banda / famiglia di questa carta».
import { describe, expect, it } from 'vitest';
import { CARDS } from '../src/data/catalog';
import { THREATS } from '../src/data/threats';
import { changePresence, computeBoard } from '../src/engine/core';
import { buildDb, cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { filterPhrase } from '../src/engine/effects/helpers';
import { resolveTurn } from '../src/engine/game';
import { playMatch } from '../src/engine/sim';
import type { CardDef, EffectSpec, G } from '../src/engine/types';
import { dbWith, game, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const text = (fx: EffectSpec[]) => cardPlainText(mk('X', 1, 1, fx));

/** Una partita del bot contro sé stesso con 24 carte fatte apposta. */
function selfPlay(fx: (i: number) => EffectSpec[], seed: number) {
  const mine = CARDS.slice(0, 24).map((c, i) => ({ ...c, kind: undefined, cost: 1, presence: 2, effects: fx(i) }));
  const db = buildDb([...mine, ...CARDS.slice(24)], THREATS);
  return playMatch(db, [mine.slice(0, 12).map((c) => c.code), mine.slice(12).map((c) => c.code)], seed, ['easy', 'easy']).result;
}

describe('Combinazioni che bloccavano la partita', () => {
  it('due carte che si fanno diventare GIGANTI e rifanno l\'«All\'arrivo» non si rincorrono all\'infinito', () => {
    for (let s = 0; s < 4; s++) expect(selfPlay(() => [e('grow_large')], s)).toBeTruthy();
    expect(selfPlay(() => [e('grow_large', { target: 'self' })], 1)).toBeTruthy();
  });

  it('«Protegge» con un filtro sull\'Influenza funziona anche contro un «Sempre»', () => {
    const g = game(dbWith([mk('PR', 1, 3, [e('o_protect', { who: 'own_all', from: 'loss', pf: 'pres_le', pn: 5 })]), mk('DE', 1, 1, [e('o_debuff', { amount: 2 })]), mk('BIG', 3, 9)]));
    const pr = place(g, 0, 1, 'PR');
    const big = place(g, 0, 1, 'BIG');
    place(g, 1, 1, 'DE');
    const b = computeBoard(g);
    // La carta da 3 è protetta; quella da 9 no.
    expect(b.pres.get(pr.uid)).toBe(3);
    expect(b.pres.get(big.uid)).toBe(7);
    changePresence(g, pr, -2, 1);
    expect(pr.bonus).toBe(0);
  });

  it('una reazione con una scelta («dai +N a una carta a tua scelta») non si ripete dentro le prove del bot', () => {
    const t0 = performance.now();
    for (let s = 0; s < 3; s++)
      expect(selfPlay((i) => (i === 0 ? [e('give', { target: 'own_choose_any' }, { on: 'own_gained' })] : [e('give', { target: 'own_random_here', amount: 1 })]), s)).toBeTruthy();
    expect(performance.now() - t0).toBeLessThan(20_000);
  });
});

const ID: CardDef[] = [
  { ...mk('HB', 1, 2), faction: 'hero', family: 'body', rarity: 1, talents: ['str'] },
  { ...mk('VM', 4, 3), faction: 'villain', family: 'mind', rarity: 4, talents: ['mag', 'int'] },
  { ...mk('HA', 4, 4, [e('give', { target: 'self', amount: 1 })]), faction: 'hero', family: 'arcane', rarity: 5, talents: ['mag'] },
];
function table(fx: EffectSpec[]): G {
  const g = game(dbWith([...ID, { ...mk('FX', 1, 1, fx), faction: 'hero', family: 'mind' }]));
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
const bonus = (g: G, code: string) => g.s.units.find((u) => u.code === code)!.bonus;
/** Gioca FX nel rione 1, dove ci sono già le tre carte di prova (una per rione, tutte tue). */
function run(params: Record<string, number | string>) {
  const g = table([e('give', { target: 'own_all', amount: 2, ...params })]);
  place(g, 0, 0, 'HB');
  place(g, 0, 1, 'VM');
  place(g, 0, 2, 'HA');
  resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
  return ['HB', 'VM', 'HA'].filter((c) => bonus(g, c) > 0);
}

describe('Filtri per banda, famiglia, rarità e talento', () => {
  it('ogni filtro sceglie le carte giuste', () => {
    expect(run({ tf: 'band_hero' })).toEqual(['HB', 'HA']);
    expect(run({ tf: 'fam_mind' })).toEqual(['VM']);
    expect(run({ tf: 'rar_5' })).toEqual(['HA']);
    expect(run({ tf: 'tal_mag' })).toEqual(['VM', 'HA']);
    expect(run({ tf: 'same_band_self' })).toEqual(['HB', 'HA']);
    expect(run({ tf: 'same_fam_self' })).toEqual(['VM']);
  });

  it('due filtri insieme: la carta deve passarli tutti e due', () => {
    expect(run({ tf: 'tal_mag', tf2: 'band_hero' })).toEqual(['HA']);
    expect(run({ tf: 'cost_ge', tn: 4, tf2: 'arrive' })).toEqual(['HA']);
    expect(run({ tf: 'cost_ge', tn: 2, tf2: 'pres_le', tf2n: 3 })).toEqual(['VM']);
    expect(run({ tf: 'not_named', tfc: 'HB', tf2: 'not_named', tf2c: 'HA' })).toEqual(['VM']);
    // Senza il primo, il secondo non conta.
    expect(run({ tf: 'none', tf2: 'band_hero' })).toEqual(['HB', 'VM', 'HA']);
  });

  it('un talento dato o tolto in gioco conta', () => {
    const g = table([e('give', { target: 'own_all', amount: 2, tf: 'tal_mag' })]);
    const hb = place(g, 0, 0, 'HB');
    hb.data.tl_mag = 1;
    const vm = place(g, 0, 1, 'VM');
    vm.data.tl_mag = -1;
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    expect([hb.bonus, vm.bonus]).toEqual([2, 0]);
  });

  it('scrive i testi con uno e con due filtri', () => {
    expect(text([e('give', { target: 'own_all', tf: 'tal_mag', tf2: 'band_hero' })])).toContain('tutte le tue altre carte con il talento Magia e della banda dei Custodi');
    expect(text([e('take', { target: 'foe_all', tf: 'cost_le', tn: 2, tf2: 'ongoing' })])).toContain('con Costo 2 o meno e con un effetto «Sempre»');
    expect(text([e('give', { target: 'event_unit', tf: 'cost_le', tn: 2, tf2: 'created' }, { on: 'own_play_any' })])).toContain('quella carta, se ha Costo 2 o meno ed è creata da un effetto');
    expect(filterPhrase('rar_4', 0, true)).toBe('di rarità Oro');
  });

  it('rifiuta due filtri uguali', () => {
    expect(validateEffects([e('give', { target: 'own_all', tf: 'arrive', tf2: 'arrive' })])).toContain('i due filtri sono uguali');
    expect(validateEffects([e('give', { target: 'own_all', tf: 'cost_ge', tn: 2, tf2: 'cost_ge', tf2n: 2 })])).toContain('i due filtri sono uguali');
    expect(validateEffects([e('give', { target: 'own_all', tf: 'cost_ge', tn: 2, tf2: 'cost_ge', tf2n: 3 })])).toBeNull();
  });
});

describe('Due filtri anche altrove', () => {
  it('sulla carta di una reazione', () => {
    const fx = [e('give', { target: 'self', amount: 2 }, { on: 'own_play_any', ef: 'tal_mag', ef2: 'cost_ge', en2: 4 })];
    expect(validateEffects(fx)).toBeNull();
    expect(text(fx)).toContain("Quando giochi un'altra carta con il talento Magia e con Costo 4 o più");
    const g = table(fx);
    const u = place(g, 0, 1, 'FX');
    resolveTurn(g, [[playFromHand(g, 0, 'VM', 0)], []]);
    expect(u.bonus).toBe(2);
    resolveTurn(g, [[playFromHand(g, 0, 'HB', 0)], []]);
    expect(u.bonus).toBe(2);
    expect(validateEffects([e('give', {}, { on: 'own_play_any', ef2: 'tal_mag' })])).toContain('insieme al primo');
  });

  it('su mano, mazzo e conteggi', () => {
    let g = table([e('hand_boost', { which: 'all', amount: 2, hf: 'tal_mag', hf2: 'band_hero' })]);
    const play = playFromHand(g, 0, 'FX', 1);
    playFromHand(g, 0, 'VM', 1);
    playFromHand(g, 0, 'HA', 1);
    resolveTurn(g, [[play], []]);
    expect(g.s.sides[0].hand.filter((h) => h.presMod > 0).map((h) => h.code)).toEqual(['HA']);
    g = table([e('gain_per', { count: 'pick', amount: 1, kw: 'own', kz: 'any', kf: 'tal_mag', kf2: 'cost_ge', kf2n: 4 })]);
    place(g, 0, 0, 'HB');
    place(g, 0, 0, 'VM');
    place(g, 0, 2, 'HA');
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    expect(bonus(g, 'FX')).toBe(2);
  });
});
