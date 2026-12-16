// Pezzo D: scartare con un filtro e azioni «Allo scarto» più ricche.
import { describe, expect, it } from 'vitest';
import { computeBoard, discardFromHand } from '../src/engine/core';
import { resolveTurn } from '../src/engine/game';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { cond, count } from '../src/engine/effects/helpers';
import { TEMPLATES } from '../src/engine/effects/templates';
import type { CardDef, EffectSpec, G, Side } from '../src/engine/types';
import { dbWith, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });

const MORE = [mk('D1', 1, 2), mk('D2', 2, 3), mk('D3', 3, 5), mk('D4', 4, 6), mk('D5', 5, 1)];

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
const handCodes = (g: G, side: Side = 0) => g.s.sides[side].hand.map((h) => h.code);
const pres = (g: G, uid: number) => computeBoard(g).pres.get(uid);

describe('scartare dalla tua mano con un filtro', () => {
  it('una carta con Costo pari, la più debole, la prima arrivata', () => {
    let g = table([e('discard_own', { which: 'random', hf: 'cost_even' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Scarti una carta a caso dalla tua mano, fra quelle con Costo pari.");
    for (const c of ['D1', 'D3', 'D4', 'D5']) hand(g, 0, c);
    play(g, 'FX');
    expect(handCodes(g)).toEqual(['D1', 'D3', 'D5']);
    expect(g.s.sides[0].discard).toContain('D4');

    g = table([e('discard_own', { which: 'weak' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Scarti la carta con meno Influenza della tua mano.");
    for (const c of ['D3', 'D5', 'D2']) hand(g, 0, c);
    play(g, 'FX');
    expect(handCodes(g)).toEqual(['D3', 'D2']);

    g = table([e('discard_own', { which: 'first', n: 2 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Scarti 2 carte dalla tua mano (le più a sinistra).");
    for (const c of ['D3', 'D5', 'D2']) hand(g, 0, c);
    play(g, 'FX');
    expect(handCodes(g)).toEqual(['D2']);
  });

  it('tutta la mano, o tutte le carte con Costo 1 o meno', () => {
    let g = table([e('discard_own', { which: 'all' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Scarti tutta la tua mano.");
    for (const c of ['D1', 'D2', 'D3']) hand(g, 0, c);
    play(g, 'FX');
    expect(handCodes(g)).toEqual([]);
    expect(g.s.sides[0].discarded).toBe(3);

    g = table([e('discard_own', { which: 'all', hf: 'cost_le', hn: 1 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Scarti dalla tua mano tutte le carte con Costo 1 o meno.");
    for (const c of ['D1', 'D2', 'D1']) hand(g, 0, c);
    play(g, 'FX');
    expect(handCodes(g)).toEqual(['D2']);
  });

  it('a tua scelta: chiede quale carta', () => {
    const g = table([e('discard_own', { which: 'choose' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Scarti una carta a tua scelta dalla tua mano.");
    for (const c of ['D1', 'D2', 'D3']) hand(g, 0, c);
    const asked: string[][] = [];
    g.decide = [
      (_g, _s, q) => {
        asked.push(q.options.map((o) => o.label));
        return 2;
      },
      () => 0,
    ];
    play(g, 'FX');
    expect(asked[0]).toEqual(['D1 (Costo 1)', 'D2 (Costo 2)', 'D3 (Costo 3)']);
    expect(handCodes(g)).toEqual(['D1', 'D2']);
  });

  it('al loro posto carte dello stesso Costo, oppure peschi', () => {
    let g = table([e('discard_own', { which: 'costly', refill: 'same_cost' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "All'arrivo: Scarti la carta più costosa della tua mano e al suo posto prendi una carta a caso dello stesso Costo.",
    );
    hand(g, 0, 'D1');
    hand(g, 0, 'D4');
    play(g, 'FX');
    const h = g.s.sides[0].hand;
    expect(h.length).toBe(2);
    expect(g.db.cards[h[1].code].cost).toBe(4);
    expect(h[1].created).toBe(true);

    g = table([e('discard_own', { which: 'random', n: 2, refill: 'draw' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Scarti 2 carte dalla tua mano (a caso) e peschi una carta per ogni carta scartata.");
    hand(g, 0, 'D1');
    hand(g, 0, 'D4');
    play(g, 'FX');
    expect(handCodes(g)).toEqual(['D3', 'D1']);
  });

  it('«Scarta una carta. Se lo fai…» con il legame', () => {
    const g = table([e('discard_own', { which: 'cheap' }), e('take', { target: 'foe_strongest_any', amount: 4 }, { link: 'then' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "All'arrivo: Scarti la carta più economica della tua mano. Se lo fai, −4 Influenza alla carta avversaria più forte.",
    );
    const f = place(g, 1, 0, 'D4');
    play(g, 'FX');
    expect(pres(g, f.uid)).toBe(6); // niente in mano: niente da scartare
    hand(g, 0, 'D2');
    play(g, 'FX', 2);
    expect(pres(g, f.uid)).toBe(2);
  });
});

describe("far scartare l'avversario, o tutti e due", () => {
  it('ogni giocatore scarta la sua carta con Costo pari', () => {
    const g = table([e('discard_foe', { which: 'random', hf: 'cost_even', who: 'both' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Ogni giocatore scarta una carta a caso dalla mano, fra quelle con Costo pari.");
    for (const c of ['D1', 'D2']) hand(g, 0, c);
    for (const c of ['D3', 'D4']) hand(g, 1, c);
    play(g, 'FX');
    expect(handCodes(g, 0)).toEqual(['D1']);
    expect(handCodes(g, 1)).toEqual(['D3']);
  });

  it("l'avversario scarta la sua carta con meno Influenza; le prime 2 arrivate", () => {
    let g = table([e('discard_foe', { which: 'weak' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: L'avversario scarta la sua carta con meno Influenza dalla mano.");
    for (const c of ['D4', 'D5', 'D1']) hand(g, 1, c);
    play(g, 'FX');
    expect(handCodes(g, 1)).toEqual(['D4', 'D1']);

    g = table([e('discard_foe', { which: 'first', n: 2, hf: 'character' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: L'avversario scarta 2 carte che non sono Eventi (le prime arrivate) dalla mano.");
  });
});

describe('«Allo scarto» più ricco', () => {
  it('entra nel rione dove hai meno Influenza, con +2', () => {
    const DX = mk('DX', 2, 3, [e('d_effect', { mode: 'enter', where: 'weakest', pres: 2 })]);
    const g = table([e('discard_own', { which: 'random' })], [DX]);
    expect(cardPlainText(DX)).toBe('Allo scarto: Entra in gioco nel rione dove hai meno Influenza (dove hai posto), con +2 Influenza.');
    place(g, 0, 0, 'D4');
    place(g, 0, 2, 'D3');
    hand(g, 0, 'DX');
    play(g, 'FX', 0);
    const u = g.s.units.find((x) => x.code === 'DX')!;
    expect(u.zone).toBe(1);
    expect(pres(g, u.uid)).toBe(5);
    expect(g.s.sides[0].discard).not.toContain('DX');
  });

  it('torna in mano più forte e più economica; copie in mano', () => {
    const DX = mk('DX', 3, 3, [e('d_effect', { mode: 'hand', pres: 4, costMod: -2 })]);
    const DY = mk('DY', 2, 2, [e('d_effect', { mode: 'copies', n: 2, costMod: -1 })]);
    expect(cardPlainText(DX)).toBe('Allo scarto: Torna in mano (costa 2 in meno, +4 Influenza).');
    expect(cardPlainText(DY)).toBe('Allo scarto: Aggiunge alla tua mano 2 copie di questa carta (costano 1 in meno).');
    const g = table([e('discard_own', { which: 'all' })], [DX, DY]);
    hand(g, 0, 'DX');
    hand(g, 0, 'DY');
    play(g, 'FX');
    const h = g.s.sides[0].hand;
    expect(h.map((x) => [x.code, x.costMod, x.presMod])).toEqual([
      ['DX', -2, 4],
      ['DY', -1, 0],
      ['DY', -1, 0],
    ]);
    expect(g.s.sides[0].discard).toEqual(['DY']);
  });

  it('se non ha posto, resta negli scarti', () => {
    const DX = mk('DX', 2, 3, [e('d_effect', { mode: 'enter', where: 'center' })]);
    const g = table([], [DX]);
    for (let i = 0; i < 4; i++) place(g, 0, 1, 'D1');
    const h = hand(g, 0, 'DX');
    discardFromHand(g, 0, h.hid, 0);
    expect(g.s.sides[0].discard).toEqual(['DX']);
  });

  it("le azioni: −N divisa, +N a tutte le tue carte, Dadi, riempire la mano, l'avversario scarta", () => {
    const mkD = (code: string, params: Record<string, string | number>) => mk(code, 2, 2, [e('d_action', params)]);
    const cards = [
      mkD('A1', { what: 'split', n: 6 }),
      mkD('A2', { what: 'give', who: 'own_all', n: 2 }),
      mkD('A3', { what: 'charge', n: 2 }),
      mkD('A4', { what: 'fill' }),
      mkD('A5', { what: 'foe_discard', n: 1 }),
      mkD('A6', { what: 'take', foe: 'foe_strongest_any', n: 3 }),
    ];
    expect(cards.map((c) => cardPlainText(c))).toEqual([
      'Allo scarto: −6 Influenza divisa a caso fra le carte avversarie.',
      'Allo scarto: +2 Influenza a tutte le tue carte in gioco.',
      'Allo scarto: +2 Dadi nel prossimo turno.',
      'Allo scarto: Riempie la tua mano di carte a caso della riserva.',
      "Allo scarto: L'avversario scarta una carta a caso dalla mano.",
      'Allo scarto: −3 Influenza alla carta avversaria più forte.',
    ]);
    const g = table([], cards);
    const f1 = place(g, 1, 0, 'D4');
    const f2 = place(g, 1, 2, 'D3');
    const o1 = place(g, 0, 0, 'D1');
    const o2 = place(g, 0, 1, 'D2');
    hand(g, 1, 'D1');
    const drop = (code: string) => discardFromHand(g, 0, hand(g, 0, code).hid, 0);
    drop('A1');
    expect(pres(g, f1.uid)! + pres(g, f2.uid)!).toBe(6 + 5 - 6);
    drop('A2');
    expect([pres(g, o1.uid), pres(g, o2.uid)]).toEqual([4, 5]);
    drop('A3');
    expect(g.s.sides[0].chargeNext[g.s.turn + 1]).toBe(2);
    drop('A5');
    expect(handCodes(g, 1)).toEqual([]);
    const before = pres(g, f1.uid)! >= pres(g, f2.uid)! ? f1 : f2;
    const v = pres(g, before.uid)!;
    drop('A6');
    expect(pres(g, before.uid)).toBe(v - 3);
    drop('A4');
    expect(g.s.sides[0].hand.length).toBe(7);
  });

  it('scartare a catena le carte con «Allo scarto» si ferma da sola', () => {
    const CH = mk('CH', 1, 1, [e('d_action', { what: 'chain', n: 1 }), e('d_effect', { mode: 'copies', n: 2 })]);
    expect(cardPlainText(CH)).toContain("Scarti dalla tua mano un'altra carta con un effetto «Allo scarto», a caso.");
    const g = table([], [CH]);
    hand(g, 0, 'D1');
    hand(g, 0, 'CH');
    const h = hand(g, 0, 'CH');
    discardFromHand(g, 0, h.hid, 0);
    expect(g.s.sides[0].hand.length).toBeLessThanOrEqual(7);
    expect(handCodes(g)).toContain('D1');
  });
});

describe('contare gli scarti', () => {
  it('turni in cui hai scartato, scarti avversari, «se in questo turno hai scartato»', () => {
    const g = table();
    const self = place(g, 0, 1, 'D1');
    expect(count(g, self, 'discard_turns')).toBe(0);
    expect(cond(g, self, 'discarded_now')).toBe(false);
    discardFromHand(g, 0, hand(g, 0, 'D2').hid, 0);
    discardFromHand(g, 0, hand(g, 0, 'D2').hid, 0);
    expect(count(g, self, 'discard_turns')).toBe(1);
    expect(cond(g, self, 'discarded_now')).toBe(true);
    g.s.turn++;
    expect(cond(g, self, 'discarded_now')).toBe(false);
    discardFromHand(g, 0, hand(g, 0, 'D2').hid, 0);
    expect(count(g, self, 'discard_turns')).toBe(2);
    discardFromHand(g, 1, hand(g, 1, 'D2').hid, 1);
    expect(count(g, self, 'foe_discarded')).toBe(1);
  });

  it('il filtro «con un effetto «Allo scarto»» per le carte in mano', () => {
    const DX = mk('DX', 2, 3, [e('d_effect', { mode: 'hand' })]);
    const g = table([e('discard_own', { which: 'random', hf: 'discard_fx' })], [DX]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Scarti una carta a caso dalla tua mano, fra quelle con un effetto «Allo scarto».");
    hand(g, 0, 'D1');
    hand(g, 0, 'DX');
    play(g, 'FX');
    expect(handCodes(g)).toEqual(['D1', 'DX']);
    expect(g.s.sides[0].discarded).toBe(1);
  });
});

describe('EDITOR', () => {
  it('tutte le scelte nuove sono valide e il testo si legge', () => {
    const cases: [string, Record<string, string | number>, string[]][] = [
      ['discard_own', {}, ['which', 'hf', 'refill']],
      ['discard_foe', {}, ['which', 'hf', 'who']],
      ['d_effect', {}, ['mode', 'where']],
      ['d_action', {}, ['what', 'who', 'foe']],
    ];
    for (const [id, base, keys] of cases) {
      const t = TEMPLATES[id];
      const defs = t.params.reduce((a, x) => ({ ...a, [x.key]: x.def }), {} as Record<string, unknown>);
      for (const d of t.params.filter((x) => keys.includes(x.key) && x.options)) {
        for (const o of d.options!) {
          for (const n of [1, 2]) {
            const has = (k: string) => t.params.some((x) => x.key === k);
            const params = { ...base, [d.key]: o.v, ...(has('n') ? { n } : {}), ...(has('hn') ? { hn: 2 } : {}) };
            const ok = validateEffects([e(id, params)]);
            expect(ok, `${id} ${d.key}=${o.v}`).toBeNull();
            expect(t.text({ ...defs, ...params }), `${id} ${o.v}`).not.toMatch(/undefined|NaN|  |\.\./);
          }
        }
      }
    }
  });
});
