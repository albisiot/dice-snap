// Le regole «Sempre» che prima non potevano avere una condizione, e gli sconti «per ogni…».
import { describe, expect, it } from 'vitest';
import { computeBoard, eliminate, inPlay, isUntouchable, presenceOf } from '../src/engine/core';
import { specText, validateEffects } from '../src/engine/effects/compile';
import { playCost } from '../src/engine/game';
import type { EffectSpec } from '../src/engine/types';
import { dbWith, game, hand, mk, place } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, more: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...more });
const body = (s: EffectSpec) => specText(s).body;
const BIG = mk('BIG', 1, 9);
const setup = (...fx: EffectSpec[]) => {
  expect(validateEffects(fx)).toBeNull();
  return game(dbWith([mk('FX', 1, 1, fx), BIG, mk('BUF', 1, 1, [e('o_buff', { amount: 2 })])]));
};

describe('Regole fisse a condizione', () => {
  it('i testi', () => {
    expect(body(e('survive', { cond: 'losing_here' }))).toBe('Se stai perdendo questo rione, la prima volta che sta per essere eliminata, resta in gioco.');
    expect(body(e('untouchable', { cond: 'back_line' }))).toMatch(/^Intoccabile se .*: nessun effetto/);
    expect(body(e('untouchable'))).toMatch(/^Intoccabile: nessun effetto/);
    expect(body(e('o_cap', { n: 3, cond: 'last_turn' }))).toBe("Nell'ultimo turno, nessuna carta avversaria qui supera 3 Influenza.");
  });

  it('il tetto e «valgono 0» si accendono e si spengono', () => {
    for (const [fx, on] of [[e('o_cap', { n: 3, cond: 'winning_here' }), 3], [e('o_nullify', { cond: 'winning_here' }), 0]] as const) {
      const g = setup(fx);
      place(g, 0, 0, 'FX');
      const foe = place(g, 1, 0, 'BIG');
      expect(presenceOf(g, foe)).toBe(9);
      const ally = place(g, 0, 0, 'BIG');
      ally.base = 20;
      expect(presenceOf(g, foe)).toBe(on);
    }
  });

  it('raddoppia i «Sempre» solo se la condizione è vera', () => {
    const g = setup(e('o_double_ongoing', { cond: 'foe_here' }));
    const fx = place(g, 0, 0, 'FX');
    place(g, 0, 0, 'BUF');
    expect(presenceOf(g, fx)).toBe(3);
    place(g, 1, 0, 'N01');
    expect(presenceOf(g, fx)).toBe(5);
  });

  it('resiste, prende il posto di un\'altra', () => {
    const g = setup(e('survive', { cond: 'losing_here' }));
    const a = place(g, 0, 0, 'FX');
    const foe = place(g, 1, 0, 'BIG');
    eliminate(g, a, 1);
    expect(inPlay(g, a)).toBe(true);
    const b = place(g, 0, 1, 'FX');
    eliminate(g, b, 1);
    expect(inPlay(g, b)).toBe(false);
    void foe;
    const h = setup(e('stand_in', { cond: 'losing_here' }));
    const guard = place(h, 0, 0, 'FX');
    const ally = place(h, 0, 0, 'N01');
    eliminate(h, ally, 1);
    expect([inPlay(h, ally), inPlay(h, guard)]).toEqual([false, true]);
    const ally2 = place(h, 0, 0, 'N01');
    place(h, 1, 0, 'BIG');
    eliminate(h, ally2, 1);
    expect([inPlay(h, ally2), inPlay(h, guard)]).toEqual([true, false]);
  });

  it('Intoccabile a condizione, anche due carte che si guardano: niente giri in tondo', () => {
    const g = setup(e('untouchable', { cond: 'foe_here' }));
    const a = place(g, 0, 0, 'FX');
    expect(isUntouchable(g, a)).toBe(false);
    const b = place(g, 1, 0, 'FX');
    expect(isUntouchable(g, a)).toBe(true);
    expect(isUntouchable(g, b)).toBe(true);
    expect(() => computeBoard(g)).not.toThrow();
    const hc = hand(g, 0, 'FX');
    expect(playCost(g, 0, hc, 0)).toBe(1);
  });

  it('con e senza condizione sulla stessa carta: quella senza vale sempre', () => {
    const g = setup(e('o_cap', { n: 5 }), e('o_cap', { n: 2, cond: 'winning_here' }));
    const me = place(g, 0, 0, 'FX');
    const foe = place(g, 1, 0, 'BIG');
    expect(presenceOf(g, foe)).toBe(5);
    me.base = 20;
    expect(presenceOf(g, foe)).toBe(2);
  });

  it('solo dopo l\'obiettivo e con una condizione insieme', () => {
    const goal = e('objective', { goal: 'units_n', n: 9, reward: 'draw' });
    const g = setup(goal, e('o_cap', { n: 2, cond: 'winning_here' }, { after: 'objective' }));
    place(g, 0, 0, 'FX').base = 20;
    const foe = place(g, 1, 0, 'BIG');
    expect(presenceOf(g, foe)).toBe(9);
    g.s.sides[0].objDone.push('FX');
    expect(presenceOf(g, foe)).toBe(2);
  });
});

describe('Sconti «per ogni…»', () => {
  it('sulle carte da giocare, con un massimo', () => {
    const fx = e('o_cost', { delta: -1, scope: 'all', per: 'own_here', cap: 2 });
    expect(body(fx)).toMatch(/^Le carte che giochi costano 1 in meno per ogni .* \(al massimo 2\)\.$/);
    expect(body(e('o_cost', { delta: -1 }))).toBe('Le carte che giochi qui costano 1 in meno.');
    const g = game(dbWith([mk('FX', 1, 1, [fx]), mk('EXP', 6, 1), BIG]));
    place(g, 0, 0, 'FX');
    const hc = hand(g, 0, 'EXP');
    const costs = [playCost(g, 0, hc, 1)];
    for (let i = 0; i < 3; i++) {
      place(g, 0, 0, 'N01');
      costs.push(playCost(g, 0, hc, 1));
    }
    expect(costs).toEqual([6, 5, 4, 4]);
  });

  it('per ogni carta scelta da te', () => {
    const fx = e('o_cost', { side: 'foe', delta: 1, scope: 'all', per: 'pick', kw: 'foe', kz: 'any', kf: 'cost_ge', kn: 3 });
    expect(validateEffects([fx])).toBeNull();
    expect(body(fx)).toMatch(/costano 1 in più per ogni .*Costo 3 o più/);
  });

  it('la carta che costa meno per ogni… può avere una condizione e un massimo', () => {
    const fx = e('h_cost_per', { count: 'own_any', per: -1, cap: 2, cond: 'turn4' });
    expect(validateEffects([fx])).toBeNull();
    expect(body(fx)).toMatch(/^Dal turno 4 in poi, costa 1 in meno per ogni .* \(al massimo 2\)\.$/);
    const g = game(dbWith([mk('FX', 6, 1, [fx])]));
    for (let i = 0; i < 3; i++) place(g, 0, 0, 'N01');
    const hc = hand(g, 0, 'FX');
    g.s.turn = 3;
    expect(playCost(g, 0, hc, 1)).toBe(6);
    g.s.turn = 4;
    expect(playCost(g, 0, hc, 1)).toBe(4);
  });
});
