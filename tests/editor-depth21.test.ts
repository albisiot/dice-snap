// «Mano e lato dell'avversario»: carte create nella mano avversaria, Influenza data alle carte avversarie, Influenza tolta
// (o rubata) dalle mani, carte del mazzo o della mano avversaria messe in gioco dalla sua parte, carte in mano senza effetto
// e «Quando questa carta torna nella tua mano».
import { describe, expect, it } from 'vitest';
import { addToHand, computeBoard, presenceOf, returnToHand } from '../src/engine/core';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { TEMPLATES } from '../src/engine/effects/templates';
import { resolveTurn } from '../src/engine/game';
import { buildView } from '../src/engine/view';
import type { CardDef, EffectSpec, G, Side } from '../src/engine/types';
import { dbWith, game, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const text = (fx: EffectSpec[]) => cardPlainText(mk('X', 1, 1, fx));

const MORE: CardDef[] = [
  mk('D2', 2, 3),
  mk('D3', 3, 5),
  mk('D4', 4, 6),
  mk('D5', 5, 4),
  mk('W1', 1, 1),
  mk('AR', 2, 2, [e('give', { target: 'self', amount: 3 })]),
  { ...mk('EV', 2, 0, [e('draw', { n: 2 })]), kind: 'event' },
  mk('CH', 4, 3, [e('h_cost_per', { count: 'hand', per: -1 })]),
];
dbWith(MORE);

/** Una partita con FX (Costo 1, Influenza 4) solo da giocare, mani vuote. */
function table(fx: EffectSpec[], seed = 1): G {
  const g = game(dbWith([...MORE, mk('FX', 1, 4, fx)]), { seed });
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
const play = (g: G, zone = 1) => resolveTurn(g, [[playFromHand(g, 0, 'FX', zone)], []]);
const fx = (g: G) => g.s.units.find((u) => u.code === 'FX')!;
const hand = (g: G, side: 0 | 1) => g.s.sides[side].hand;
/** Gioca la carta che è già in mano (con i suoi segni), con Dadi a volontà. */
function playHeld(g: G, side: Side, code: string, zone: number) {
  g.s.sides[side].charge = 99;
  return { hid: g.s.sides[side].hand.find((h) => h.code === code)!.hid, zone };
}

describe('Nella mano dell\'avversario', () => {
  it('crea carte nella sua mano', () => {
    const f = [e('create', { n: 2, filter: 'card', code: 'D3', to: 'foe' })];
    expect(text(f)).toBe("All'arrivo: Aggiunge alla mano dell'avversario 2 copie di «D3».");
    const g = table(f);
    play(g);
    expect(hand(g, 1).map((h) => [h.code, !!h.created])).toEqual([
      ['D3', true],
      ['D3', true],
    ]);
    expect(hand(g, 0)).toHaveLength(0);
  });
});

describe("Influenza alle carte avversarie", () => {
  it('«Dà Influenza» anche a una carta avversaria', () => {
    const f = [e('give', { target: 'foe_strongest_here', amount: 2 })];
    expect(text(f)).toBe("All'arrivo: +2 Influenza alla carta avversaria più forte qui.");
    const g = table(f);
    const u = place(g, 1, 1, 'D3');
    play(g);
    expect(presenceOf(g, u)).toBe(7);
  });

  it("l'ultima carta giocata dall'avversario", () => {
    const f = [e('give', { target: 'foe_last_played', amount: 3 })];
    expect(text(f)).toBe("All'arrivo: +3 Influenza all'ultima carta giocata dall'avversario.");
    const g = table(f);
    const a = place(g, 1, 0, 'D2');
    const b = place(g, 1, 2, 'D4');
    a.data.played = 1;
    b.data.played = 1;
    place(g, 1, 0, 'W1'); // messa in gioco, non giocata
    play(g);
    expect([presenceOf(g, a), presenceOf(g, b)]).toEqual([3, 9]);
  });

  it('«Sempre»: le carte avversarie qui hanno +2', () => {
    const f = [e('o_debuff', { scope: 'here', amount: 2, dir: 'up' })];
    expect(text(f)).toBe('Sempre: Le carte avversarie qui hanno +2 Influenza.');
    const g = table(f);
    const u = place(g, 1, 1, 'D2');
    const far = place(g, 1, 0, 'D2');
    place(g, 0, 1, 'FX');
    const b = computeBoard(g);
    expect([b.pres.get(u.uid), b.pres.get(far.uid)]).toEqual([5, 3]);
  });
});

describe('Influenza tolta o rubata dalle mani', () => {
  it('a ogni mano, rubata da questa carta', () => {
    const f = [e('hand_boost', { which: 'all', hf: 'cost_even', amount: 1, dir: 'down', side: 'both', how: 'each', to: 'self' })];
    expect(text(f)).toBe("All'arrivo: −1 Influenza alle carte con Costo pari nella mano di ogni giocatore: questa carta prende l'Influenza tolta.");
    const g = table(f);
    addToHand(g, 0, 'D2');
    addToHand(g, 0, 'D3');
    addToHand(g, 1, 'D4');
    addToHand(g, 1, 'EV'); // Influenza 0: non perde niente
    play(g);
    expect(hand(g, 0).map((h) => h.presMod)).toEqual([-1, 0]);
    expect(hand(g, 1).map((h) => h.presMod)).toEqual([-1, 0]);
    expect(presenceOf(g, fx(g))).toBe(6);
  });

  it('N in tutto, un punto alla volta a carte a caso', () => {
    const f = [e('hand_boost', { which: 'all', hf: 'none', amount: 4, dir: 'down', side: 'foe', how: 'spread', to: 'self' })];
    expect(text(f)).toBe(
      "All'arrivo: −4 Influenza in tutto, un punto alla volta a una carta a caso fra le carte nella mano dell'avversario: questa carta prende l'Influenza tolta.",
    );
    const g = table(f);
    addToHand(g, 1, 'W1');
    addToHand(g, 1, 'D2');
    play(g);
    // In tutto le carte avversarie hanno 4 Influenza: le perdono tutte.
    expect(hand(g, 1).map((h) => h.presMod)).toEqual([-1, -3]);
    expect(presenceOf(g, fx(g))).toBe(8);
  });

  it('«Come» compare solo quando le carte sono più di una', () => {
    const how = TEMPLATES.hand_boost.params.find((d) => d.key === 'how')!;
    expect(how.showIf!({ which: 'all' })).toBe(true);
    expect(how.showIf!({ which: 'random', k: 1 })).toBe(false);
    expect(how.showIf!({ which: 'random', k: 2 })).toBe(true);
    const to = TEMPLATES.hand_boost.params.find((d) => d.key === 'to')!;
    expect(to.showIf!({ dir: 'up' })).toBe(false);
  });
});

describe("Dal mazzo o dalla mano dell'avversario, dalla sua parte", () => {
  it('una carta a caso del suo mazzo; se è più debole, eliminata', () => {
    const f: EffectSpec[] = [
      e('summon', { from: 'foe_deck_random', where: 'here', side: 'foe' }),
      e('eliminate', { target: 'prev_unit', tf: 'weaker_self' }, { link: 'then' }),
    ];
    expect(validateEffects(f)).toBeNull();
    expect(cardPlainText(mk('X', 1, 1, f))).toBe(
      "All'arrivo: Mette in gioco qui una carta a caso del mazzo dell'avversario dalla sua parte, senza il suo «All'arrivo». Se lo fai, elimina la stessa carta, se ha meno Influenza di questa carta.",
    );
    const weak = table(f);
    weak.s.sides[1].deck = ['D2'];
    play(weak);
    expect(weak.s.units.some((u) => u.code === 'D2')).toBe(false);
    expect(weak.s.sides[1].eliminated).toContain('D2');

    const strong = table(f);
    strong.s.sides[1].deck = ['D4'];
    play(strong);
    const d4 = strong.s.units.find((u) => u.code === 'D4')!;
    expect([d4.side, d4.zone]).toEqual([1, 1]);
  });

  it('il personaggio con meno Influenza della sua mano', () => {
    const f = [e('summon', { from: 'foe_hand_weak', where: 'here', side: 'foe' })];
    expect(text(f)).toBe("All'arrivo: Mette in gioco qui il personaggio con meno Influenza nella mano dell'avversario dalla sua parte, senza il suo «All'arrivo».");
    const g = table(f);
    addToHand(g, 1, 'D4');
    addToHand(g, 1, 'EV');
    const h = addToHand(g, 1, 'D3')!;
    h.presMod = -3;
    play(g);
    const d3 = g.s.units.find((u) => u.code === 'D3')!;
    expect([d3.side, d3.zone, presenceOf(g, d3)]).toEqual([1, 1, 2]);
    expect(hand(g, 1).map((x) => x.code)).toEqual(['D4', 'EV']);
  });
});

describe('Carte in mano senza effetto', () => {
  const f = [e('hand_mute', { which: 'all', hf: 'none', side: 'foe' })];
  it('testo', () => {
    expect(text(f)).toBe("All'arrivo: Le carte nella mano dell'avversario perdono l'effetto.");
    expect(text([e('hand_mute', { which: 'all', hf: 'cost_ge', hn: 5, side: 'foe' })])).toBe(
      "All'arrivo: Le carte con Costo 5 o più nella mano dell'avversario perdono l'effetto.",
    );
  });

  it('giocate, entrano senza effetto (anche gli Eventi)', () => {
    const g = table(f);
    addToHand(g, 1, 'AR');
    addToHand(g, 1, 'EV');
    addToHand(g, 1, 'CH');
    play(g);
    expect(hand(g, 1).every((h) => h.muted)).toBe(true);
    // «Costa 1 in meno per ogni carta in mano» non vale più.
    expect(buildView(g, 1).hand.map((h) => [h.code, h.cost, h.muted])).toEqual([
      ['AR', 2, true],
      ['EV', 2, true],
      ['CH', 4, true],
    ]);
    const deck = g.s.sides[1].deck.length;
    resolveTurn(g, [[], [playHeld(g, 1, 'AR', 0), playHeld(g, 1, 'EV', 2)]]);
    const ar = g.s.units.find((u) => u.code === 'AR')!;
    expect([ar.silenced, presenceOf(g, ar)]).toEqual([true, 2]);
    expect(g.s.sides[1].deck.length).toBe(deck);
    expect(g.s.sides[1].discard).toContain('EV');
  });

  it('tornata in mano dal tabellone, riprende l\'effetto', () => {
    const g = table(f);
    addToHand(g, 1, 'AR');
    play(g);
    resolveTurn(g, [[], [playHeld(g, 1, 'AR', 0)]]);
    const ar = g.s.units.find((u) => u.code === 'AR')!;
    returnToHand(g, ar, null);
    expect(hand(g, 1).map((h) => !!h.muted)).toEqual([false]);
  });
});

describe('Quando questa carta torna nella tua mano', () => {
  const f: EffectSpec[] = [
    e('x_effect', { when: 'self_returned', where: 'hand', xc: 'always', what: 'steal_hand', n: 4 }),
    e('return_board', { target: 'self' }, { on: 'activate' }),
  ];
  it('testo', () => {
    expect(validateEffects(f)).toBeNull();
    expect(cardPlainText(mk('X', 1, 1, f))).toBe(
      "Dalla mano o dal mazzo: Quando questa carta torna nella tua mano dal tabellone, ruba 4 Influenza, un punto alla volta, a carte a caso nella mano avversaria. Attiva (gratis, una volta): Riporta in mano questa carta.",
    );
  });

  it('ruba Influenza alle carte nella mano avversaria', () => {
    const g = table(f);
    const u = place(g, 0, 1, 'FX');
    addToHand(g, 1, 'W1');
    addToHand(g, 1, 'D2');
    addToHand(g, 0, 'D3'); // un'altra carta in mano: non conta
    returnToHand(g, u, 0);
    const back = hand(g, 0).find((h) => h.code === 'FX')!;
    expect(back.presMod).toBe(4);
    expect(hand(g, 1).reduce((n, h) => n + h.presMod, 0)).toBe(-4);
    expect(hand(g, 0).find((h) => h.code === 'D3')!.presMod).toBe(0);
  });
});
