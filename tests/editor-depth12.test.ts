// Pezzo F: quantità uguale all'Influenza di una carta (questa, quella che fa scattare l'effetto, quelle eliminate o scartate).
import { describe, expect, it } from 'vitest';
import { changePresence, computeBoard, drawCard, eliminate } from '../src/engine/core';
import { resolveTurn } from '../src/engine/game';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { count } from '../src/engine/effects/helpers';
import { TEMPLATES } from '../src/engine/effects/templates';
import type { CardDef, EffectSpec, G, Side } from '../src/engine/types';
import { dbWith, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });

const MORE = [mk('D1', 1, 2), mk('D2', 2, 3), mk('D3', 3, 5), mk('D4', 4, 6), mk('D5', 5, 1)];

function table(code: string, pres: number, fx: EffectSpec[]) {
  const extra: CardDef[] = [mk(code, 1, pres, fx)];
  const g = game(dbWith([...MORE, ...extra]));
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
const pres = (g: G, uid: number) => computeBoard(g).pres.get(uid);
const unitOf = (g: G, code: string, side: Side = 0) => g.s.units.find((u) => u.code === code && u.side === side)!;

describe("l'Influenza di questa carta", () => {
  it('toglie a una carta avversaria tanta Influenza quanta ne ha questa', () => {
    const g = table('FX', 4, [e('take', { target: 'foe_strongest_here', amtOf: 'self' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: −X Influenza alla carta avversaria più forte qui, dove X è l'Influenza di questa carta.");
    const f = place(g, 1, 1, 'D4');
    play(g, 'FX');
    expect(pres(g, f.uid)).toBe(2);
  });

  it('pedine con la sua stessa Influenza; +X alla carta appena pescata', () => {
    let g = table('FX', 3, [e('tokens', { n: 2, amtOf: 'self', where: 'here' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Mette 2 pedine «Gregario» da X qui, dove X è l'Influenza di questa carta.");
    play(g, 'FX');
    const tokens = g.s.units.filter((u) => !u.code);
    expect(tokens.map((u) => pres(g, u.uid))).toEqual([3, 3]);

    g = table('FX', 3, [e('hand_boost', { which: 'last', amtOf: 'self' }, { on: 'own_draw' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("Quando peschi: +X Influenza all'ultima carta arrivata nella tua mano, dove X è l'Influenza di questa carta.");
    changePresence(g, place(g, 0, 1, 'FX'), 1, 0);
    drawCard(g, 0);
    expect(g.s.sides[0].hand.at(-1)!.presMod).toBe(4);
  });

  it('«Sempre»: le altre carte qui hanno +X, dove X è la sua Influenza', () => {
    const g = table('FX', 3, [e('o_buff', { scope: 'here', amtOf: 'self', filter: 'all' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("Sempre: Le tue altre carte qui hanno +X Influenza, dove X è l'Influenza di questa carta.");
    const fx = place(g, 0, 1, 'FX');
    const a = place(g, 0, 1, 'D1');
    const b = place(g, 0, 0, 'D1');
    expect(pres(g, a.uid)).toBe(5);
    expect(pres(g, b.uid)).toBe(2);
    changePresence(g, fx, 2, 0);
    expect(pres(g, a.uid)).toBe(7);
  });
});

describe("l'Influenza delle carte eliminate o scartate dall'effetto prima", () => {
  it('elimina le tue altre carte qui e prende la loro Influenza (bonus compresi)', () => {
    const g = table('FX', 2, [e('eliminate', { target: 'own_all_here' }), e('give', { target: 'self', amtOf: 'prev_elim' }, { link: 'then' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "All'arrivo: Elimina le tue altre carte qui. Se lo fai, +X Influenza a questa carta, dove X è l'Influenza totale delle carte eliminate.",
    );
    changePresence(g, place(g, 0, 1, 'D2'), 2, 0);
    place(g, 0, 1, 'D3');
    place(g, 0, 0, 'D4');
    play(g, 'FX');
    expect(pres(g, unitOf(g, 'FX').uid)).toBe(12);
    expect(g.s.sides[0].eliminated.sort()).toEqual(['D2', 'D3']);
  });

  it('elimina la tua più forte qui e toglie altrettanto alla più forte avversaria', () => {
    const g = table('FX', 2, [
      e('eliminate', { target: 'own_strongest_here' }),
      e('take', { target: 'foe_strongest_any', amtOf: 'prev_elim' }, { link: 'then' }),
    ]);
    place(g, 0, 1, 'D3');
    const f = place(g, 1, 2, 'D4');
    play(g, 'FX');
    expect(pres(g, f.uid)).toBe(1);
  });

  it('scarta la più debole della mano e perde la sua Influenza; a fine partita ne guadagna', () => {
    const g = table('FX', 8, [e('discard_own', { which: 'weak' }), e('take', { target: 'self', amtOf: 'prev_disc' }, { link: 'then' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "All'arrivo: Scarti la carta con meno Influenza della tua mano. Se lo fai, −X Influenza a questa carta, dove X è l'Influenza totale delle carte scartate.",
    );
    hand(g, 0, 'D1').presMod = 1;
    hand(g, 0, 'D3');
    play(g, 'FX');
    expect(g.s.sides[0].discard).toEqual(['D1']);
    expect(pres(g, unitOf(g, 'FX').uid)).toBe(5);
  });

  it("l'Influenza della carta colpita, dopo l'effetto", () => {
    const g = table('FX', 2, [e('give', { target: 'own_weakest_here', amount: 2 }), e('give', { target: 'self', amtOf: 'prev' }, { link: 'then' })]);
    place(g, 0, 1, 'D1');
    play(g, 'FX');
    expect(pres(g, unitOf(g, 'FX').uid)).toBe(6);
  });
});

describe("l'Influenza della carta che fa scattare l'effetto", () => {
  it("quando un'altra tua carta viene eliminata prende la sua Influenza", () => {
    const g = table('FX', 1, [e('give', { target: 'self', amtOf: 'event' }, { on: 'own_eliminated' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "Quando un'altra tua carta viene eliminata: +X Influenza a questa carta, dove X è l'Influenza di quella carta.",
    );
    const fx = place(g, 0, 0, 'FX');
    const d = place(g, 0, 1, 'D3');
    changePresence(g, d, 1, 0);
    eliminate(g, d, 1);
    expect(pres(g, fx.uid)).toBe(7);
  });

  it('quando viene eliminata torna in mano con il doppio della sua Influenza', () => {
    const g = table('FX', 3, [e('return_own', { from: 'eliminated', amtOf: 'event' }, { on: 'self_eliminated' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "Quando viene eliminata: Riporta in mano l'ultima tua carta eliminata (+X Influenza), dove X è l'Influenza di quella carta.",
    );
    const fx = place(g, 0, 1, 'FX');
    changePresence(g, fx, 1, 0);
    eliminate(g, fx, 1);
    expect(g.s.sides[0].hand.map((h) => [h.code, h.presMod])).toEqual([['FX', 4]]);
  });
});

describe('tutte le carte eliminate', () => {
  it('X con un massimo, e i conteggi per «Sempre»', () => {
    const g = table('FX', 1, [e('give', { target: 'self', amtOf: 'elim_all', amtMax: 8 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "All'arrivo: +X Influenza a questa carta, dove X è l'Influenza scritta di tutte le carte eliminate in questa partita (al massimo 8).",
    );
    eliminate(g, place(g, 0, 0, 'D3'), null, true);
    eliminate(g, place(g, 1, 0, 'D4'), null, true);
    g.s.sides[0].discard = ['D2', 'D5'];
    play(g, 'FX');
    const fx = unitOf(g, 'FX');
    expect(pres(g, fx.uid)).toBe(9);
    expect(count(g, fx, 'elim_pres')).toBe(11);
    expect(count(g, fx, 'discard_pres')).toBe(4);
  });
});

describe('EDITOR', () => {
  it('ogni modello con «Quantità» accetta tutte le scelte e il testo si legge', () => {
    for (const id of ['give', 'take', 'tokens', 'hand_boost', 'return_own', 'o_buff']) {
      const t = TEMPLATES[id];
      const d = t.params.find((x) => x.key === 'amtOf')!;
      expect(d, id).toBeTruthy();
      const defs = t.params.reduce((a, x) => ({ ...a, [x.key]: x.def }), {} as Record<string, string | number>);
      for (const o of d.options!) {
        for (const max of id === 'o_buff' ? [0] : [0, 5]) {
          const params: Record<string, string | number> = { amtOf: o.v, ...(id === 'o_buff' ? {} : { amtMax: max }) };
          // Il risultato del dado si può usare solo dopo «Lancia un dado».
          const list = o.v === 'roll' ? [e('roll'), { ...e(id, params), link: 'then' as const }] : [e(id, params)];
          expect(validateEffects(list), `${id} ${o.v}`).toBeNull();
          const text = t.text({ ...defs, ...params });
          expect(text, `${id} ${o.v}`).not.toMatch(/undefined|NaN|7777|  |\.\./);
          if (o.v === 'count') expect(text, `${id} ${o.v}`).toContain('per ogni');
          else if (o.v !== 'n') expect(text, `${id} ${o.v}`).toContain('dove X è');
        }
      }
    }
  });
});
