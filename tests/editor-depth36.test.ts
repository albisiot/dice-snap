// Scelte con più passi: «Scegli: peschi 2 carte (e anche: ne scarti una); oppure +3 Influenza».
import { describe, expect, it } from 'vitest';
import { computeBoard } from '../src/engine/core';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { before, linkInfo, linkTree } from '../src/engine/effects/links';
import { playTurn } from '../src/engine/game';
import type { EffectSpec, G } from '../src/engine/types';
import { fromSpec, toSpecs } from '../src/ui/editorSpecs';
import { dbWith, game, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, more: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...more });
const DRAW = e('draw', { n: 2 });
const DROP = e('discard_own', { n: 1 });
const UP = (n: number, more: Partial<EffectSpec> = {}) => e('give', { target: 'self', amount: n }, more);
const text = (fx: EffectSpec[]) => cardPlainText(mk('FX', 1, 1, fx));

/** Gioca FX scegliendo l'alternativa indicata; before: per preparare il tabellone. */
function play(fx: EffectSpec[], pick: number, prepare?: (g: G) => void) {
  expect(validateEffects(fx)).toBeNull();
  const g = game(dbWith([mk('FX', 1, 1, fx)]));
  prepare?.(g);
  const asked: string[][] = [];
  const d: G['decide'][number] = (_g, _s, ch) => {
    asked.push(ch.options.map((o) => o.label));
    return pick;
  };
  g.decide = [d, d];
  const p = playFromHand(g, 0, 'FX', 0);
  const deck = g.s.sides[0].deck.length;
  playTurn(g, [[p], []]);
  const u = g.s.units.find((x) => x.code === 'FX')!;
  // Una carta si pesca comunque a inizio turno.
  return { g, asked, drawn: deck - g.s.sides[0].deck.length - 1, dropped: g.s.sides[0].discarded, pres: computeBoard(g).pres.get(u.uid)! };
}

describe('Scelte con più passi', () => {
  it('«Oppure» vale al posto di tutto quello che c\'è prima, come dice il testo', () => {
    const fx = [DRAW, { ...DROP, link: 'also' as const }, UP(3, { link: 'or' })];
    expect(text(fx)).toBe("All'arrivo: Scegli: peschi 2 carte (e anche: scarti una carta a caso dalla tua mano); oppure +3 Influenza a questa carta.");
    const a = play(fx, 0);
    expect(a.asked).toEqual([['Peschi 2 carte (e anche: scarti una carta a caso dalla tua mano).', '+3 Influenza a questa carta.']]);
    expect([a.drawn, a.dropped, a.pres]).toEqual([2, 1, 1]);
    const b = play(fx, 1);
    expect([b.drawn, b.dropped, b.pres]).toEqual([0, 0, 4]);
  });

  it('oppure solo al posto dell\'effetto prima', () => {
    const fx = [DRAW, { ...DROP, link: 'also' as const }, UP(3, { link: 'or', lk: 'one' })];
    expect(text(fx)).toBe("All'arrivo: Peschi 2 carte. E anche scegli: scarti una carta a caso dalla tua mano; oppure +3 Influenza a questa carta.");
    const a = play(fx, 1);
    expect([a.drawn, a.dropped, a.pres]).toEqual([2, 0, 4]);
  });

  it('un passo dopo una scelta vale in ogni caso, o solo con l\'ultima alternativa', () => {
    const any = [UP(3), { ...DRAW, link: 'or' as const }, { ...DROP, link: 'also' as const }];
    expect(text(any)).toBe("All'arrivo: Scegli: +3 Influenza a questa carta; oppure peschi 2 carte. In ogni caso, scarti una carta a caso dalla tua mano.");
    expect(play(any, 0).dropped).toBe(1);
    const only = [any[0], any[1], { ...any[2], lk: 'in' as const }];
    expect(text(only)).toBe("All'arrivo: Scegli: +3 Influenza a questa carta; oppure peschi 2 carte (e anche: scarti una carta a caso dalla tua mano).");
    const a = play(only, 0);
    expect([a.drawn, a.dropped, a.pres]).toEqual([0, 0, 4]);
    const b = play(only, 1);
    expect([b.drawn, b.dropped, b.pres]).toEqual([2, 1, 1]);
  });

  it('più passi in tutti e due i rami, «Se lo fai» compreso', () => {
    const fx = [e('eliminate', { target: 'foe_weakest_here' }), UP(5, { link: 'then' }), { ...DRAW, link: 'or' as const }, UP(1, { link: 'also', lk: 'in' })];
    expect(text(fx)).toContain('(se lo fai, +5 Influenza a questa carta); oppure peschi 2 carte (e anche: +1 Influenza a questa carta).');
    expect(play(fx, 0).pres).toBe(1); // nessuna carta da eliminare: niente +5
    expect(play(fx, 0, (g) => void place(g, 1, 0, 'N13')).pres).toBe(6);
    expect(play(fx, 1, (g) => void place(g, 1, 0, 'N13')).pres).toBe(2);
  });

  it('dopo un dado la scelta usa il risultato, dopo «Se lo fai» la carta colpita', () => {
    const roll = [e('roll'), UP(2, { link: 'then', params: { target: 'self', amount: 2, cond: 'roll_even' } }), UP(4, { link: 'or', params: { target: 'self', amount: 4, cond: 'roll_odd' } })];
    expect(validateEffects(roll)).toBeNull();
    expect(text(roll)).toMatch(/^All'arrivo: Lancia un dado\. Scegli: /);
    expect(before(roll, 2)).toEqual([0]);
    const hit = [e('take', { target: 'foe_weakest_here', amount: 1 }), e('eliminate', { target: 'prev_unit' }, { link: 'then' }), e('silence', { target: 'prev_unit' }, { link: 'or', lk: 'one' })];
    expect(validateEffects(hit)).toBeNull();
    expect(validateEffects([hit[0], hit[1], { ...hit[2], lk: undefined }])).toMatch(/stessa carta/);
    const r = play(hit, 1, (g) => void (place(g, 1, 0, 'N13').base = 5));
    expect(r.g.s.units.find((u) => u.side === 1)).toMatchObject({ silenced: true });
  });

  it('a caso e a giro, e tipi diversi non si mescolano nella stessa scelta', () => {
    const turn = [UP(1), { ...DRAW, link: 'also' as const }, UP(5, { link: 'turn' })];
    expect(text(turn)).toContain('(dal turno 1): +1 Influenza a questa carta (e anche: peschi 2 carte); poi +5 Influenza a questa carta.');
    expect(play(turn, 0).drawn).toBe(2);
    expect(validateEffects([UP(1), { ...DRAW, link: 'or' }, { ...DROP, link: 'also', lk: 'in' }, UP(2, { link: 'rand' })])).toMatch(/stesso modo/);
    // Dopo un effetto «in ogni caso» comincia un'altra scelta.
    const two = [UP(1), { ...DRAW, link: 'or' as const }, { ...DROP, link: 'also' as const }, UP(2, { link: 'rand' })];
    expect(validateEffects(two)).toBeNull();
    expect(text(two)).toContain('In ogni caso, a caso, uno fra: scarti una carta a caso dalla tua mano; oppure +2 Influenza a questa carta.');
  });

  it("l'EDITOR tiene «fin dove» solo dove serve", () => {
    const fx = [DRAW, { ...DROP, link: 'also' as const }, UP(3, { link: 'or', lk: 'one' })];
    expect(toSpecs(fx.map(fromSpec))[2].lk).toBe('one');
    expect(linkInfo(fx, 2)).toMatchObject({ scope: 'alt', lk: 'one' });
    // Con un solo effetto prima non c'è niente da scegliere.
    expect(toSpecs([fx[0], fx[2]].map(fromSpec))[1].lk).toBeUndefined();
    expect(linkTree([UP(1), { ...DRAW, link: 'or' }])).toHaveLength(1);
    expect(validateEffects([fx[0], { ...fx[1], lk: 'one' }])).toMatch(/Legame/);
  });
});
