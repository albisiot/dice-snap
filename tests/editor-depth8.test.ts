// Pezzo B: copiare il testo o usare l'«All'arrivo» di carte non in gioco.
import { describe, expect, it } from 'vitest';
import { computeBoard, eliminate } from '../src/engine/core';
import { resolveTurn } from '../src/engine/game';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { TEMPLATES } from '../src/engine/effects/templates';
import type { CardDef, EffectSpec, G, Side } from '../src/engine/types';
import { dbWith, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });

const MORE = [
  mk('D1', 1, 2),
  mk('D2', 2, 3),
  mk('D3', 3, 5),
  mk('D4', 4, 6),
  mk('A1', 1, 1, [e('give', { target: 'self', amount: 1 })]),
  mk('A3', 1, 1, [e('give', { target: 'self', amount: 3 })]),
  mk('ONG', 2, 1, [e('o_per', { count: 'turn', amount: 2, cap: 0 })]),
];

function table(fx: EffectSpec[] = [], extra: CardDef[] = []) {
  const g = game(dbWith([mk('FX', 1, 2, fx), ...MORE, ...extra]));
  g.s.sides[0].deck = ['D3', 'D1', 'D2'];
  g.s.sides[1].deck = ['D1', 'D2', 'D3'];
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
const play = (g: G, code: string, zone = 1, side: Side = 0) => {
  const p = playFromHand(g, side, code, zone);
  resolveTurn(g, side === 0 ? [[p], []] : [[], [p]]);
};
const presOf = (g: G, code: string, side: Side = 0) => {
  const u = g.s.units.find((x) => x.code === code && x.side === side);
  return u ? computeBoard(g).pres.get(u.uid) : undefined;
};
const handCodes = (g: G, side: Side = 0) => g.s.sides[side].hand.map((h) => h.code);

describe('l’ultima carta giocata', () => {
  it('si ricorda dopo il suo «All’arrivo»: durante l’arrivo è quella di prima', () => {
    const g = table([e('copy_fx', { source: 'last_played', mode: 'arrive' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Fa scattare come suo l'«All'arrivo» dell'ultima carta che hai giocato prima di questa.");
    play(g, 'A3', 0);
    expect(g.s.sides[0].lastPlayed).toBe('A3');
    play(g, 'FX', 1);
    expect(presOf(g, 'FX')).toBe(5);
    expect(g.s.sides[0].lastPlayed).toBe('FX');
  });

  it('con il filtro: niente se l’ultima carta non lo passa', () => {
    const g = table([e('copy_fx', { source: 'last_played', mode: 'text', sf: 'ongoing' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "All'arrivo: Ottiene anche il testo dell'ultima carta che hai giocato prima di questa, se ha un effetto «Sempre», senza rifarne l'«All'arrivo».",
    );
    play(g, 'A1', 0);
    play(g, 'FX', 1);
    const fx = g.s.units.find((u) => u.code === 'FX')!;
    expect(fx.extra ?? []).toEqual([]);
  });

  it('l’ultima carta giocata dall’avversario, anche un Evento', () => {
    const g = table([e('copy_card', { source: 'foe_last_played', dest: 'hand' })], [{ ...mk('EVX', 1, 0, [e('draw', { n: 1 })]), kind: 'event' }]);
    play(g, 'EVX', 0, 1);
    expect(g.s.sides[1].lastPlayed).toBe('EVX');
    play(g, 'FX', 1);
    expect(handCodes(g)).toContain('EVX');
  });
});

describe('cima del mazzo e mano', () => {
  it('ottiene il testo della carta in cima al tuo mazzo', () => {
    const g = table([e('copy_fx', { source: 'deck_top', mode: 'text' })]);
    g.s.sides[0].deck = ['ONG', 'D1'];
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Ottiene anche il testo della carta in cima al tuo mazzo, senza rifarne l'«All'arrivo».");
    play(g, 'FX', 1);
    const fx = g.s.units.find((u) => u.code === 'FX')!;
    expect(fx.extra).toEqual(['ONG']);
    expect(presOf(g, 'FX')).toBe(2 + 2 * g.s.turn);
    expect(g.s.sides[0].deck[0]).toBe('ONG'); // la carta resta nel mazzo
  });

  it('una carta della tua mano a tua scelta, solo fra quelle con «All’arrivo»', () => {
    const g = table([e('copy_fx', { source: 'own_hand_choose', mode: 'arrive', sf: 'arrive' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "All'arrivo: Fa scattare come suo l'«All'arrivo» di una carta della tua mano a tua scelta con un «All'arrivo».",
    );
    hand(g, 0, 'D1');
    hand(g, 0, 'A3');
    play(g, 'FX', 1);
    expect(presOf(g, 'FX')).toBe(5);
    expect(handCodes(g)).toEqual(['D1', 'A3']); // la carta resta in mano
  });

  it('copia in mano la carta più costosa della mano avversaria, con +2 Influenza', () => {
    const g = table([e('copy_card', { source: 'foe_hand_costliest', dest: 'hand', costMod: -1, presMod: 2 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Aggiunge alla tua mano una copia della carta più costosa della mano avversaria (costa 1 in meno, +2 Influenza).");
    hand(g, 1, 'D1');
    hand(g, 1, 'D4');
    hand(g, 1, 'D2');
    play(g, 'FX', 1);
    const h = g.s.sides[0].hand.find((x) => x.code === 'D4')!;
    expect(h).toBeTruthy();
    expect(h.costMod).toBe(-1);
    expect(h.presMod).toBe(2);
    expect(h.created).toBe(true);
    expect(handCodes(g, 1)).toEqual(['D1', 'D4', 'D2']);
  });

  it('la più economica della mano avversaria, la tua carta in mano da più tempo, ogni carta della tua mano', () => {
    let g = table([e('copy_card', { source: 'foe_hand_cheapest', dest: 'hand' })]);
    hand(g, 1, 'D4');
    hand(g, 1, 'D2');
    play(g, 'FX', 1);
    expect(handCodes(g)).toEqual(['D2']);

    g = table([e('copy_card', { source: 'own_hand_first', dest: 'here' })]);
    hand(g, 0, 'D3');
    hand(g, 0, 'D1');
    play(g, 'FX', 1);
    expect(g.s.units.filter((u) => u.side === 0).map((u) => u.code)).toEqual(['FX', 'D3']);

    g = table([e('copy_card', { source: 'own_hand_all', dest: 'hand', sf: 'cost_le', sn: 2 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Aggiunge alla tua mano una copia di ogni carta della tua mano con Costo 2 o meno.");
    hand(g, 0, 'D1');
    hand(g, 0, 'D3');
    hand(g, 0, 'D2');
    play(g, 'FX', 1);
    expect(handCodes(g)).toEqual(['D1', 'D3', 'D2', 'D1', 'D2']);
  });
});

describe('carte giocate qui in questo turno e carte uscite dal gioco', () => {
  it('a fine turno copia in mano una carta che l’avversario ha giocato qui in questo turno', () => {
    const g = table([e('copy_card', { source: 'foe_random_new_here', dest: 'hand' }, { on: 'endTurn' })]);
    place(g, 0, 1, 'FX');
    place(g, 1, 1, 'D1'); // c’era già
    play(g, 'D4', 1, 1);
    expect(handCodes(g)).toEqual(['D4']);
    // un turno nuovo senza giocate: niente
    g.s.turn++;
    resolveTurn(g, [[], []]);
    expect(handCodes(g)).toEqual(['D4']);
  });

  it('quando una tua carta viene eliminata, fa scattare come suo il suo «All’arrivo»', () => {
    const g = table([e('copy_fx', { source: 'event_unit', mode: 'arrive' }, { on: 'own_eliminated' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("Quando un'altra tua carta viene eliminata: Fa scattare come suo l'«All'arrivo» di quella carta.");
    place(g, 0, 1, 'FX');
    const a3 = place(g, 0, 0, 'A3');
    eliminate(g, a3, 1);
    expect(presOf(g, 'FX')).toBe(5);
  });

  it('si trasforma in una copia di una carta della mano avversaria', () => {
    const g = table([e('transform', { target: 'self', into: 'foe_hand' })]);
    expect(cardPlainText(g.db.cards.FX)).toMatch(/^All'arrivo: Trasforma questa carta in una copia di una carta a caso della mano avversaria/);
    hand(g, 1, 'D4');
    play(g, 'FX', 1);
    expect(g.s.units.some((u) => u.code === 'D4' && u.side === 0)).toBe(true);
    expect(handCodes(g, 1)).toEqual(['D4']);
  });
});

describe('EDITOR', () => {
  it('le fonti nuove si scelgono e tutte le combinazioni sono valide', () => {
    for (const id of ['copy_fx', 'copy_card']) {
      const src = TEMPLATES[id].params.find((p) => p.key === 'source')!;
      const vs = (src.options ?? []).map((o) => o.v);
      for (const v of ['last_played', 'foe_last_played', 'deck_top', 'own_hand_first', 'own_hand_costliest', 'own_hand_choose', 'foe_hand_costliest', 'foe_hand_cheapest', 'own_last', 'any_random_new_here'])
        expect(vs, `${id} ${v}`).toContain(v);
      expect(TEMPLATES[id].params.some((p) => p.key === 'sf')).toBe(true);
      for (const v of vs.filter((x) => x !== 'prev_unit')) {
        const spec = [e(id, id === 'copy_fx' ? { source: v, mode: 'text' } : { source: v, dest: 'hand' })];
        expect(validateEffects(spec), `${id} ${v}`).toBeNull();
        const text = TEMPLATES[id].text({ source: v, mode: 'arrive', dest: 'hand', costMod: 0, presMod: 0, sf: 'cost_le', sn: 3 });
        expect(text, `${id} ${v}`).not.toMatch(/undefined|NaN|  /);
      }
    }
    expect(TEMPLATES.copy_card.params.some((p) => p.key === 'presMod')).toBe(true);
  });
});
