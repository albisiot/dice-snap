// Reazioni nuove (scarti dell'avversario, Influenza persa dagli altri, esilio, trasformazione, cambio di lato, «Attiva»)
// e azioni fatte fuori dal tabellone: «Allo scarto», «Alla pesca» e «Dalla mano o dal mazzo».
import { describe, expect, it } from 'vitest';
import { addToHand, changePresence, changeSide, discardFromHand, drawCard, eliminate, exile, transform } from '../src/engine/core';
import { cardPlainText, fitParams, specError, validateEffects } from '../src/engine/effects/compile';
import { playTurn, resolveTurn } from '../src/engine/game';
import type { CardDef, EffectSpec, G } from '../src/engine/types';
import { dbWith, game, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const text = (fx: EffectSpec[]) => cardPlainText(mk('X', 1, 1, fx));
const OTHER: CardDef[] = [mk('BIG', 5, 6), mk('LOW', 1, 2), mk('AT', 2, 2, [e('give', { target: 'self', amount: 1 }, { on: 'activate', onCost: 0, onEach: true })])];
function table(fx: EffectSpec[]): G {
  const g = game(dbWith([...OTHER, mk('FX', 1, 1, fx)]));
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
const grow = (on: string, extra: Partial<EffectSpec> = {}) => [e('give', { target: 'self', amount: 3 }, { on, ...extra })];

describe('Reazioni nuove', () => {
  it("l'avversario scarta una carta (non quando scarti tu)", () => {
    const g = table(grow('foe_discard'));
    const u = place(g, 0, 1, 'FX');
    discardFromHand(g, 0, addToHand(g, 0, 'LOW')!.hid, 0);
    expect(u.bonus).toBe(0);
    discardFromHand(g, 1, addToHand(g, 1, 'LOW')!.hid, 0);
    expect(u.bonus).toBe(3);
  });

  it("un'altra carta perde o guadagna Influenza", () => {
    for (const [on, side, d, hit] of [
      ['own_lost', 0, -1, true],
      ['own_lost', 1, -1, false],
      ['foe_lost', 1, -1, true],
      ['foe_lost', 1, 1, false],
      ['foe_gained', 1, 1, true],
      ['foe_gained', 0, 1, false],
    ] as const) {
      const g = table(grow(on));
      const u = place(g, 0, 1, 'FX');
      changePresence(g, place(g, side, 0, 'BIG'), d, 1);
      expect([on, side, d, u.bonus > 0]).toEqual([on, side, d, hit]);
    }
  });

  it('esilio, trasformazione e cambio di lato', () => {
    let g = table(grow('any_exiled'));
    let u = place(g, 0, 1, 'FX');
    exile(g, place(g, 1, 0, 'BIG'), 0);
    expect(u.bonus).toBe(3);

    g = table([e('draw', { n: 1 }, { on: 'self_exiled' })]);
    exile(g, place(g, 0, 1, 'FX'), 1);
    expect(g.s.sides[0].hand).toHaveLength(1);

    g = table(grow('any_transformed', { ef: 'cost_ge', en: 5 }));
    u = place(g, 0, 1, 'FX');
    transform(g, place(g, 1, 0, 'BIG'), 'LOW', 0);
    expect(u.bonus).toBe(0);
    transform(g, place(g, 1, 0, 'LOW'), 'BIG', 0);
    expect(u.bonus).toBe(3);

    g = table(grow('side_to_own'));
    u = place(g, 0, 1, 'FX');
    changeSide(g, place(g, 0, 0, 'BIG'), 1);
    expect(u.bonus).toBe(0);
    changeSide(g, place(g, 1, 0, 'LOW'), 0);
    expect(u.bonus).toBe(3);

    g = table(grow('side_to_foe'));
    u = place(g, 0, 1, 'FX');
    changeSide(g, place(g, 0, 0, 'BIG'), 1);
    expect(u.bonus).toBe(3);

    g = table(grow('self_side'));
    u = place(g, 0, 1, 'FX');
    changeSide(g, u, 1);
    expect([u.side, u.bonus]).toEqual([1, 3]);
  });

  it("usi l'«Attiva» di un'altra carta", () => {
    for (const [on, side, hit] of [['own_activated', 0, 3], ['own_activated', 1, 0], ['foe_activated', 1, 3]] as const) {
      const g = table(grow(on));
      const u = place(g, 0, 1, 'FX');
      const at = place(g, side, 0, 'AT');
      playTurn(g, [[], []]);
      playTurn(g, [[], []], side === 0 ? [[at.uid], []] : [[], [at.uid]]);
      expect([on, side, u.bonus]).toEqual([on, side, hit]);
    }
  });

  it('scrive i testi, anche con un filtro', () => {
    expect(text(grow('foe_discard', { ef: 'cost_ge', en: 4 }))).toBe("Quando l'avversario scarta una carta con Costo 4 o più: +3 Influenza a questa carta.");
    expect(text(grow('foe_lost', { ef: 'tal_mag' }))).toBe('Quando una carta avversaria con il talento Magia perde Influenza: +3 Influenza a questa carta.');
  });
});

describe('Azioni fuori dal tabellone', () => {
  it('«Allo scarto» può fare quasi tutto, con condizioni ed effetti legati', () => {
    const fx = [e('eliminate', { target: 'foe_weakest_any' }, { on: 'discard' }), e('draw', { n: 1 }, { on: 'discard', link: 'then' })];
    expect(validateEffects(fx)).toBeNull();
    expect(text(fx)).toBe('Allo scarto: Elimina la carta avversaria più debole. Se lo fai, peschi una carta.');
    const g = table(fx);
    place(g, 1, 0, 'BIG');
    place(g, 1, 2, 'LOW');
    discardFromHand(g, 0, addToHand(g, 0, 'FX')!.hid, 0);
    expect(g.s.units.map((u) => u.code)).toEqual(['BIG']);
    expect(g.s.sides[0].hand).toHaveLength(1);
  });

  it('gli effetti «Allo scarto» già pronti possono avere una condizione', () => {
    const fx = [e('d_effect', { mode: 'hand', xc: 'last_turn' })];
    expect(text(fx)).toBe("Allo scarto: Nell'ultimo turno, torna in mano.");
    const g = table(fx);
    discardFromHand(g, 0, addToHand(g, 0, 'FX')!.hid, 0);
    expect(g.s.sides[0].hand).toHaveLength(0);
  });

  it('«Alla pesca» può toccare il tabellone', () => {
    const g = table([e('take', { target: 'foe_strongest_any', amount: 2 }, { on: 'draw' })]);
    const big = place(g, 1, 0, 'BIG');
    g.s.sides[0].deck.unshift('FX');
    drawCard(g, 0);
    expect(big.bonus).toBe(-2);
  });

  it('dalla mano: quando una tua carta viene eliminata, una volta per turno', () => {
    const fx = [e('give', { target: 'own_all', amount: 1 }, { on: 'hidden', hw: 'own_elim', hp: 'hand', limit: 'turn' })];
    expect(validateEffects(fx)).toBeNull();
    expect(text(fx)).toBe('Quando una tua carta in gioco viene eliminata, se questa carta è nella tua mano (una volta per turno): +1 Influenza a tutte le tue carte.');
    const g = table(fx);
    const big = place(g, 0, 0, 'BIG');
    eliminate(g, place(g, 0, 1, 'LOW'), 1);
    expect(big.bonus).toBe(0);
    addToHand(g, 0, 'FX');
    eliminate(g, place(g, 0, 1, 'LOW'), 1);
    eliminate(g, place(g, 0, 1, 'LOW'), 1);
    expect(big.bonus).toBe(1);
  });

  it('dal mazzo: a fine turno, con un filtro sulla carta che la fa scattare', () => {
    const g = table([e('take', { target: 'foe_all', amount: 1 }, { on: 'hidden', hw: 'turn_end', hp: 'deck' })]);
    const big = place(g, 1, 0, 'BIG');
    g.s.sides[0].deck.push('FX');
    resolveTurn(g, [[], []]);
    expect(big.bonus).toBe(-1);

    const f = [e('give', { target: 'event_unit', amount: 2 }, { on: 'hidden', hw: 'own_play', hp: 'hand', ef: 'cost_ge', en: 5 })];
    expect(text(f)).toBe('Quando giochi una carta con Costo 5 o più, se questa carta è nella tua mano: +2 Influenza a quella carta.');
    const h = table(f);
    addToHand(h, 0, 'FX');
    resolveTurn(h, [[playFromHand(h, 0, 'BIG', 0), playFromHand(h, 0, 'LOW', 1)], []]);
    expect(h.s.units.map((u) => [u.code, u.bonus])).toEqual([['BIG', 2], ['LOW', 0]]);
  });

  it("l'Influenza di questa carta vale anche in mano (con i bonus)", () => {
    const g = table([e('give', { target: 'own_all', amtOf: 'self' }, { on: 'discard' })]);
    const big = place(g, 0, 0, 'BIG');
    discardFromHand(g, 0, addToHand(g, 0, 'FX')!.hid, 0);
    expect(big.bonus).toBe(1);
  });

  it('spiega che cosa non vale e trova da solo una scelta che va bene', () => {
    expect(validateEffects([e('give', { target: 'own_all_here' }, { on: 'discard' })])).toContain('«qui» non vale');
    expect(validateEffects([e('give', { target: 'self' }, { on: 'hidden', hw: 'turn_end' })])).toContain('«questa carta» non vale');
    expect(validateEffects([e('fuse', {}, { on: 'discard' })])).toContain('non è in gioco');
    expect(validateEffects([e('draw', {}, { on: 'hidden' })])).toContain('Scegli quando agisce');
    expect(validateEffects([e('draw', {}, { hw: 'turn_end' })])).toContain('valgono solo con');
    expect(fitParams(e('give', {}, { on: 'discard' })).params.target).toBe('own_random_any');
    const ev = fitParams(e('give'), 'event');
    expect(specError(e('give'), 'event')).toContain('questa carta');
    expect(specError(ev, 'event')).toBeNull();
  });
});
