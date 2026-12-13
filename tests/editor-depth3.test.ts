// La prossima carta, effetti dalla mano o dal mazzo, «la stessa carta» dell'effetto prima.
import { describe, expect, it } from 'vitest';
import { computeBoard } from '../src/engine/core';
import { playTurn, resolveTurn } from '../src/engine/game';
import { cardPlainText, specText, validateEffects } from '../src/engine/effects/compile';
import { TEMPLATES } from '../src/engine/effects/templates';
import { CARDS } from '../src/data/cards';
import type { CardDef, EffectSpec, G, Side } from '../src/engine/types';
import { dbWith, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });

const DECKS = [mk('D1', 1, 2), mk('D2', 2, 3), mk('D3', 3, 5), mk('D4', 4, 6), mk('D5', 5, 9)];

function table(fx: EffectSpec[], extra: CardDef[] = []) {
  const db = dbWith([mk('FX', 1, 3, fx), mk('CHEAP', 1, 6), ...DECKS, ...extra]);
  const g = game(db);
  g.s.sides[0].deck = ['D3', 'D1', 'D5', 'D2', 'D4'];
  g.s.sides[1].deck = ['D1', 'D2'];
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  place(g, 0, 1, 'N01');
  place(g, 1, 1, 'CHEAP');
  return g;
}
const play = (g: G, code: string, zone = 1, side: Side = 0) => {
  const p = playFromHand(g, side, code, zone);
  resolveTurn(g, side === 0 ? [[p], []] : [[], [p]]);
};
const unitOf = (g: G, code: string, side: Side = 0) => g.s.units.find((x) => x.code === code && x.side === side);
const presOf = (g: G, code: string, side: Side = 0) => {
  const u = unitOf(g, code, side);
  return u ? computeBoard(g).pres.get(u.uid) : undefined;
};
const nextCard = (params: Record<string, number | string>) => e('next_card', { who: 'own', scope: 'here', span: 'next', ...params });

describe('la prossima carta', () => {
  it('entra con la stessa Influenza di questa carta', () => {
    const g = table([nextCard({ mode: 'copy_pres' })]);
    play(g, 'FX');
    play(g, 'D5');
    expect(presOf(g, 'D5')).toBe(3);
  });

  it('viene eliminata e questa carta prende la sua Influenza', () => {
    const g = table([nextCard({ mode: 'devour' })]);
    play(g, 'FX');
    play(g, 'D3');
    expect(unitOf(g, 'D3')).toBeUndefined();
    expect(presOf(g, 'FX')).toBe(3 + 5);
  });

  it('raddoppia solo se passa il filtro (Costo 4 o più)', () => {
    const g = table([nextCard({ mode: 'double', scope: 'anywhere', nf: 'cost_ge', nn: 4 })]);
    play(g, 'FX');
    play(g, 'D1', 0);
    expect(presOf(g, 'D1')).toBe(2);
    play(g, 'D4', 2);
    expect(presOf(g, 'D4')).toBe(12);
    // il segno è usato: la carta dopo non raddoppia
    play(g, 'D5', 2);
    expect(presOf(g, 'D5')).toBe(9);
  });

  it('viene spostata nel rione a destra', () => {
    const g = table([nextCard({ mode: 'move_right' })]);
    play(g, 'FX');
    play(g, 'D2');
    expect(unitOf(g, 'D2')?.zone).toBe(2);
  });

  it('nel prossimo turno, ogni carta giocata qui dà +1 a questa', () => {
    const g = table([nextCard({ mode: 'give_source', amount: 1, span: 'turn' })]);
    const p = playFromHand(g, 0, 'FX', 1);
    playTurn(g, [[p], []]);
    const a = playFromHand(g, 0, 'D1', 1);
    const b = playFromHand(g, 0, 'D2', 1);
    resolveTurn(g, [[a, b], []]);
    expect(presOf(g, 'FX')).toBe(3 + 2);
  });

  it('i testi', () => {
    expect(specText(nextCard({ mode: 'double', scope: 'anywhere', nf: 'cost_ge', nn: 4 })).body).toBe(
      "La prossima carta con Costo 4 o più che giochi raddoppia la sua Influenza dopo l'arrivo.",
    );
    expect(specText(nextCard({ mode: 'devour', span: 'turn' })).body).toBe(
      "Nel prossimo turno, le carte che giochi qui vengono eliminate dopo l'arrivo e questa carta prende la loro Influenza.",
    );
    const nf = TEMPLATES.next_card.params.find((d) => d.key === 'nn')!;
    expect(nf.showIf!({ nf: 'none' })).toBe(false);
    expect(nf.showIf!({ nf: 'cost_ge' })).toBe(true);
  });
});

describe('dalla mano o dal mazzo', () => {
  const RES = (params: Record<string, number | string>) => mk('RES', 2, 4, [e('x_effect', { where: 'both', arrive: 'no', ...params })]);

  it('quando una tua carta viene eliminata, entra al suo posto (dalla mano)', () => {
    const g = table([e('eliminate', { target: 'own_all_here' })], [RES({ when: 'own_elim', what: 'there' })]);
    hand(g, 0, 'RES');
    play(g, 'FX');
    expect(unitOf(g, 'N01')).toBeUndefined();
    expect(unitOf(g, 'RES')?.zone).toBe(1);
    expect(g.s.sides[0].hand.some((h) => h.code === 'RES')).toBe(false);
  });

  it('… e anche dal mazzo, ma solo se è dove dice', () => {
    let g = table([e('eliminate', { target: 'own_all_here' })], [RES({ when: 'own_elim', what: 'there' })]);
    g.s.sides[0].deck.push('RES');
    play(g, 'FX');
    expect(unitOf(g, 'RES')?.zone).toBe(1);
    expect(g.s.sides[0].deck).not.toContain('RES');
    g = table([e('eliminate', { target: 'own_all_here' })], [RES({ when: 'own_elim', what: 'there', where: 'hand' })]);
    g.s.sides[0].deck.push('RES');
    play(g, 'FX');
    expect(unitOf(g, 'RES')).toBeUndefined();
  });

  it('a fine partita entra dal mazzo dove hai meno Influenza', () => {
    const g = table([], [RES({ when: 'game_end', where: 'deck', what: 'weakest' })]);
    g.s.sides[0].deck.push('RES');
    g.s.turn = g.s.lastTurn;
    resolveTurn(g, [[], []]);
    expect(g.s.phase).toBe('over');
    expect(unitOf(g, 'RES')?.zone).toBe(0);
  });

  it('a fine turno cresce mentre è in mano', () => {
    const g = table([], [RES({ when: 'turn_end', where: 'hand', what: 'boost', n: 1 })]);
    const h = hand(g, 0, 'RES');
    resolveTurn(g, [[], []]);
    resolveTurn(g, [[], []]);
    expect(h.presMod).toBe(2);
    g.s.sides[0].charge = 99;
    resolveTurn(g, [[{ hid: h.hid, zone: 0 }], []]);
    expect(presOf(g, 'RES')).toBe(4 + 2);
  });

  it('solo se la carta giocata passa il filtro', () => {
    const g = table([], [RES({ when: 'own_play', where: 'deck', what: 'random', xf: 'cost_ge', xn: 4 })]);
    g.s.sides[0].deck.push('RES');
    play(g, 'D1', 0);
    expect(unitOf(g, 'RES')).toBeUndefined();
    play(g, 'D4', 2);
    expect(unitOf(g, 'RES')).toBeDefined();
  });

  it("quando l'avversario gioca, dal mazzo finisce in mano", () => {
    const g = table([], [RES({ when: 'foe_play', what: 'draw_self' })]);
    g.s.sides[0].deck.unshift('RES');
    play(g, 'D1', 0, 1);
    expect(g.s.sides[0].hand.map((h) => h.code)).toContain('RES');
  });

  it('i testi e il momento nuovo', () => {
    expect(cardPlainText(CARDS.find((c) => c.code === 'C40')!)).toBe(
      "Dalla mano o dal mazzo: Quando una tua carta in gioco viene eliminata, se questa carta è nella tua mano o nel tuo mazzo, entra in gioco al suo posto (senza il suo «All'arrivo»).",
    );
    // «dove è successo» senza una carta in gioco: dove hai meno Influenza
    expect(specText(e('x_effect', { when: 'turn_end', where: 'hand', what: 'there', arrive: 'yes' })).body).toBe(
      "A fine turno, se questa carta è nella tua mano, entra in gioco nel rione dove hai meno Influenza, con il suo «All'arrivo».",
    );
    expect(specText(e('x_effect', { when: 'own_draw', where: 'hand', what: 'cheaper', n: 1, xf: 'cost_ge', xn: 3 })).body).toBe(
      "Quando peschi un'altra carta con Costo 3 o più, se questa carta è nella tua mano, costa 1 in meno.",
    );
    expect(TEMPLATES.x_effect.moment).toBe('hidden');
  });
});

describe('la carta colpita dall’effetto prima', () => {
  it('«la stessa carta»: sposta e indebolisce la stessa carta', () => {
    const fx = [e('move_foe', { target: 'foe_strongest_here', dest: 'random' }), e('take', { target: 'prev_unit', amount: 2 }, { link: 'then' })];
    let g = table(fx);
    play(g, 'FX');
    const u = unitOf(g, 'CHEAP', 1)!;
    expect(u.zone).not.toBe(1);
    expect(presOf(g, 'CHEAP', 1)).toBe(4);
    // nessuna carta da spostare: niente «se lo fai»
    g = table(fx);
    g.s.units = g.s.units.filter((x) => x.code !== 'CHEAP');
    play(g, 'FX');
    expect(presOf(g, 'FX')).toBe(3);
    expect(cardPlainText({ ...CARDS[0], effects: fx })).toBe(
      "All'arrivo: Sposta la carta avversaria più forte qui in un altro rione a caso. Se lo fai, −2 Influenza alla stessa carta.",
    );
  });

  it('«se la carta colpita costa 4 o più»: guarda anche le carte del mazzo', () => {
    const fx = [e('deck_remove', { side: 'own', which: 'top', how: 'exile' }), e('give', { target: 'self', amount: 4, cond: 'prev_costly' }, { link: 'then' })];
    let g = table(fx);
    play(g, 'FX');
    expect(g.s.sides[0].exiled).toContain('D3');
    expect(presOf(g, 'FX')).toBe(3);
    g = table(fx);
    g.s.sides[0].deck.unshift('D4');
    play(g, 'FX');
    expect(presOf(g, 'FX')).toBe(3 + 4);
    // «Se lo fai, se la carta colpita…» si accorcia
    expect(cardPlainText({ ...CARDS[0], effects: fx })).toBe(
      "All'arrivo: Esilia la carta in cima al tuo mazzo. Se la carta colpita costa 4 o più, +4 Influenza a questa carta.",
    );
  });

  it('se la carta colpita è avversaria o tua', () => {
    const fx = [e('take', { target: 'any_weakest_here', amount: 1 }), e('give', { target: 'self', amount: 2, cond: 'prev_foe' }, { link: 'then' })];
    const g = table(fx);
    place(g, 1, 1, 'D5');
    play(g, 'FX');
    // la più debole qui è la tua N01: non è avversaria
    expect(presOf(g, 'FX')).toBe(3);
  });

  it('valgono solo in un effetto legato con «Se lo fai»', () => {
    expect(validateEffects([e('take', { target: 'prev_unit', amount: 1 })])).toMatch(/Se lo fai/);
    expect(validateEffects([e('draw', { n: 1 }), e('give', { target: 'self', amount: 1, cond: 'prev_own' }, { link: 'else' })])).toMatch(/Se lo fai/);
    expect(validateEffects([e('draw', { n: 1 }), e('give', { target: 'prev_unit', amount: 1 }, { link: 'then' })])).toBeNull();
    const opt = TEMPLATES.give.params.find((d) => d.key === 'target')!.options!.find((o) => o.v === 'prev_unit');
    expect(opt?.label).toBe("la stessa carta (colpita dall'effetto prima)");
  });
});

describe('catalogo', () => {
  it('le 9 carte nuove sono valide', () => {
    const codes = ['C39', 'C40', 'C41', 'B39', 'B40', 'B41', 'V40', 'V41', 'V42'];
    for (const code of codes) {
      const c = CARDS.find((x) => x.code === code);
      expect(c, code).toBeDefined();
      expect(validateEffects(c!.effects), code).toBeNull();
    }
  });
});
