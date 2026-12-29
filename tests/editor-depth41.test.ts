// Le scelte dell'avversario: quale sua carta perde, che cosa scarta, quale effetto subisce.
import { describe, expect, it } from 'vitest';
import { presenceOf } from '../src/engine/core';
import { cardPlainText, specError, specText, validateEffects } from '../src/engine/effects/compile';
import { playTurn } from '../src/engine/game';
import { tryResolve } from '../src/engine/match';
import type { Choice, Decider, EffectSpec, Side } from '../src/engine/types';
import { dbWith, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, more: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...more });
const body = (s: EffectSpec) => specText(s).body;

/** A gioca FX nel primo rione; pick: come risponde chi deve scegliere. Dice chi ha scelto e che cosa gli è stato chiesto. */
function run(fx: EffectSpec[], pick: number, before: (g: ReturnType<typeof game>) => void) {
  expect(validateEffects(fx)).toBeNull();
  const g = game(dbWith([mk('FX', 1, 1, fx), mk('BIG', 1, 9), mk('SML', 1, 1)]));
  before(g);
  const asked: { side: Side; choice: Choice }[] = [];
  const d: Decider = (_g, side, choice) => {
    asked.push({ side, choice });
    return pick;
  };
  g.decide = [d, d];
  playTurn(g, [[playFromHand(g, 0, 'FX', 0)], []]);
  return { g, asked };
}

describe("L'avversario sceglie la carta", () => {
  it('elimina una sua carta a sua scelta', () => {
    const fx = e('eliminate', { target: 'foe_fchoose_here' });
    expect(body(fx)).toBe("Elimina una carta avversaria qui a scelta dell'avversario.");
    const { g, asked } = run([fx], 1, (x) => void (place(x, 1, 0, 'BIG'), place(x, 1, 0, 'SML'), place(x, 1, 1, 'BIG')));
    expect(asked.map((a) => [a.side, a.choice.options.length])).toEqual([[1, 2]]);
    expect(asked[0].choice.title).toContain('scegli tu');
    expect(g.s.units.filter((u) => u.side === 1).map((u) => u.code)).toEqual(['BIG', 'BIG']);
  });

  it('il bot al suo posto perde la più debole', () => {
    const g = game(dbWith([mk('FX', 1, 1, [e('eliminate', { target: 'foe_fchoose_here' })]), mk('BIG', 1, 9), mk('SML', 1, 1)]));
    place(g, 1, 0, 'BIG');
    place(g, 1, 0, 'SML');
    playTurn(g, [[playFromHand(g, 0, 'FX', 0)], []]);
    expect(g.s.units.filter((u) => u.side === 1).map((u) => u.code)).toEqual(['BIG']);
  });

  it('sceglie anche fra le tue, con un filtro', () => {
    const fx = e('give', { target: 'own_fchoose_any', amount: 3, tf: 'cost_le', tn: 1 });
    expect(body(fx)).toMatch(/^\+3 Influenza a un'altra tua carta a scelta dell'avversario/);
    const { g, asked } = run([fx], 0, (x) => void (place(x, 0, 1, 'BIG'), place(x, 0, 2, 'SML')));
    expect(asked[0].side).toBe(1);
    expect(presenceOf(g, g.s.units.find((u) => u.code === 'BIG')!)).toBe(12);
  });
});

describe("L'avversario sceglie che cosa scartare o subire", () => {
  it('scarta una carta a sua scelta', () => {
    const fx = e('discard_foe', { which: 'choose', n: 1 });
    expect(body(fx)).toBe("L'avversario scarta una carta a sua scelta dalla mano.");
    expect(body(e('discard_foe', { which: 'choose', n: 2 }))).toBe("L'avversario scarta 2 carte (a sua scelta) dalla mano.");
    const { g, asked } = run([fx], 1, (x) => {
      x.s.sides[1].hand = [];
      hand(x, 1, 'BIG');
      hand(x, 1, 'SML');
    });
    expect(asked[0].side).toBe(1);
    expect(g.s.sides[1].discard).toContain('SML');
  });

  it('«L\'avversario sceglie: A; oppure B»', () => {
    const fx = [e('give', { target: 'self', amount: 5 }), e('draw', { n: 2 }, { link: 'orf' })];
    expect(cardPlainText(mk('FX', 1, 1, fx))).toMatch(/L'avversario sceglie: .*; oppure /);
    const { g, asked } = run(fx, 0, () => undefined);
    expect(asked[0]).toMatchObject({ side: 1 });
    expect(asked[0].choice.options).toHaveLength(2);
    expect(presenceOf(g, g.s.units.find((u) => u.code === 'FX')!)).toBe(6);
  });

  it('in partita, se la carta è del bot la domanda arriva a te, e la tua risposta conta', () => {
    const fx = [e('give', { target: 'self', amount: 5 }), e('draw', { n: 2 }, { link: 'orf' })];
    const g = game(dbWith([mk('FX', 1, 1, fx)]));
    const bot = { plays: [playFromHand(g, 1, 'FX', 0)], acts: [] };
    const first = tryResolve(g, [], [], [], bot);
    expect(first).toMatchObject({ ok: false, choice: { options: [{}, {}] } });
    const drawn = [0, 1].map((k) => {
      const r = tryResolve(g, [], [], [k], bot);
      if (!r.ok) throw new Error('turno non risolto');
      return [presenceOf(r.g, r.g.s.units.find((u) => u.code === 'FX')!), r.g.s.sides[1].hand.length];
    });
    expect(drawn[0][0]).toBe(6);
    expect(drawn[1]).toEqual([1, drawn[0][1] + 2]);
  });

  it('non si mescola con un altro tipo di «Oppure»', () => {
    const fx = [e('give'), e('draw', {}, { link: 'orf' }), e('charge_next', {}, { link: 'or' })];
    expect(validateEffects(fx)).toBeTruthy();
    expect(specError(e('pick_card', { target: 'foe_fchoose_any' }))).toBeNull();
    expect(body(e('pick_card', { target: 'foe_fchoose_any' }))).toBe("L'avversario sceglie una sua carta.");
  });
});
