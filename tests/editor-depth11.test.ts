// Pezzo E: riportare in gioco o in mano più carte, sceglierle per Costo, mettere in gioco dalla mano o dal mazzo.
import { describe, expect, it } from 'vitest';
import { computeBoard, discardFromHand, eliminate } from '../src/engine/core';
import { resolveTurn } from '../src/engine/game';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { TEMPLATES } from '../src/engine/effects/templates';
import { CONFIG } from '../src/engine/config';
import type { CardDef, EffectSpec, G, Side } from '../src/engine/types';
import { dbWith, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });

const EV: CardDef = { ...mk('EV', 1, 0), kind: 'event' };
const MORE = [mk('D1', 1, 2), mk('D2', 2, 3), mk('D3', 3, 5), mk('D4', 4, 6), mk('D5', 5, 1), mk('AR', 2, 1, [e('give', { target: 'self', amount: 3 })]), EV];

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
/** Mette in gioco e subito elimina: la carta finisce fra le eliminate (e nel registro). */
const kill = (g: G, code: string, side: Side = 0, zone = 0) => eliminate(g, place(g, side, zone, code), null, true);
/** Mette in mano e scarta. */
const toss = (g: G, code: string, side: Side = 0) => discardFromHand(g, side, hand(g, side, code).hid, side);
const units = (g: G, side: Side = 0) => g.s.units.filter((u) => u.side === side && u.code !== 'FX');
const codesIn = (g: G, zone: number, side: Side = 0) => units(g, side).filter((u) => u.zone === zone).map((u) => u.code);

describe('riportare in mano', () => {
  it('i testi di prima non cambiano', () => {
    let g = table([e('return_own', { from: 'eliminated', n: 1 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Riporta in mano l'ultima tua carta eliminata.");
    g = table([e('return_own', { from: 'eliminated', n: 2, costMod: -1 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Riporta in mano le ultime 2 tue carte eliminate (costano 1 in meno).");
    g = table([e('return_own', { from: 'discard', n: 1 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Riporta in mano l'ultima carta dei tuoi scarti.");
  });

  it("dalle eliminate e dagli scarti: l'ultima finita lì, poi tutte con +3", () => {
    let g = table([e('return_own', { from: 'both' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Riporta in mano l'ultima tua carta eliminata o scartata.");
    kill(g, 'D2');
    toss(g, 'D3');
    kill(g, 'D4');
    play(g, 'FX');
    expect(handCodes(g)).toEqual(['D4']);

    g = table([e('return_own', { from: 'both' })]);
    kill(g, 'D2');
    toss(g, 'D3');
    play(g, 'FX');
    expect(handCodes(g)).toEqual(['D3']);

    g = table([e('return_own', { from: 'both', which: 'all', pres: 3 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Riporta in mano tutte le tue carte eliminate o scartate (+3 Influenza).");
    kill(g, 'D2');
    toss(g, 'D3');
    kill(g, 'D4');
    play(g, 'FX');
    expect(handCodes(g).sort()).toEqual(['D2', 'D3', 'D4']);
    expect(g.s.sides[0].hand.every((h) => h.presMod === 3)).toBe(true);
    expect(g.s.sides[0].eliminated).toEqual([]);
    expect(g.s.sides[0].discard).toEqual([]);
  });

  it('la più costosa con Costo 2 o meno; a tua scelta; la mano piena ferma tutto', () => {
    let g = table([e('return_own', { from: 'discard', which: 'costly', rf: 'cost_le', rn: 2 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Riporta in mano la carta dei tuoi scarti più costosa, fra quelle con Costo 2 o meno.");
    for (const c of ['D1', 'D2', 'D4']) toss(g, c);
    play(g, 'FX');
    expect(handCodes(g)).toEqual(['D2']);
    expect(g.s.sides[0].discard).toEqual(['D1', 'D4']);

    g = table([e('return_own', { from: 'eliminated', which: 'choose' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Riporta in mano una tua carta eliminata a tua scelta.");
    for (const c of ['D1', 'D3']) kill(g, c);
    const asked: string[][] = [];
    g.decide = [
      (_g, _s, q) => {
        asked.push(q.options.map((o) => o.label));
        return 1;
      },
      () => 0,
    ];
    play(g, 'FX');
    expect(asked[0]).toEqual(['D3 (Costo 3, Influenza 5)', 'D1 (Costo 1, Influenza 2)']);
    expect(handCodes(g)).toEqual(['D1']);

    g = table([e('return_own', { from: 'eliminated', which: 'all' })]);
    for (const c of ['D1', 'D2', 'D3']) kill(g, c);
    for (let i = 0; i < CONFIG.handLimit - 2; i++) hand(g, 0, 'D5');
    play(g, 'FX');
    expect(g.s.sides[0].hand.length).toBe(CONFIG.handLimit);
    expect(g.s.sides[0].eliminated.length).toBe(1);
  });
});

describe('riportare in gioco', () => {
  it("l'ultima eliminata, qui, senza il suo «All'arrivo»", () => {
    const g = table([e('revive')]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Riporta in gioco qui l'ultima tua carta eliminata, senza il suo «All'arrivo».");
    kill(g, 'D2');
    kill(g, 'AR');
    play(g, 'FX');
    const u = units(g).find((x) => x.code === 'AR')!;
    expect(u.zone).toBe(1);
    expect(pres(g, u.uid)).toBe(1);
    expect(g.s.sides[0].eliminated).toEqual(['D2']);
  });

  it("con il suo «All'arrivo»; Influenza raddoppiata, +N o uguale a N", () => {
    let g = table([e('revive', { arrive: 'yes' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Riporta in gioco qui l'ultima tua carta eliminata, con il suo «All'arrivo».");
    kill(g, 'AR');
    play(g, 'FX');
    expect(pres(g, units(g).find((x) => x.code === 'AR')!.uid)).toBe(4);

    g = table([e('revive', { which: 'strong', pm: 'double' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "All'arrivo: Riporta in gioco qui la tua carta eliminata con più Influenza, con l'Influenza raddoppiata e senza il suo «All'arrivo».",
    );
    kill(g, 'D4');
    kill(g, 'D2');
    play(g, 'FX');
    expect(pres(g, units(g).find((x) => x.code === 'D4')!.uid)).toBe(12);

    g = table([e('revive', { which: 'cheap', pm: 'set', pres: 5 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "All'arrivo: Riporta in gioco qui la tua carta eliminata più economica, con l'Influenza a 5 e senza il suo «All'arrivo».",
    );
    kill(g, 'D4');
    kill(g, 'D1');
    play(g, 'FX');
    expect(pres(g, units(g).find((x) => x.code === 'D1')!.uid)).toBe(5);

    g = table([e('revive', { pm: 'plus', pres: 3 })]);
    kill(g, 'D1');
    play(g, 'FX');
    expect(pres(g, units(g).find((x) => x.code === 'D1')!.uid)).toBe(5);
  });

  it('una per ogni Costo diverso, tutte, mai gli Eventi', () => {
    let g = table([e('revive', { from: 'discard', which: 'each_cost', where: 'random' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "All'arrivo: Riporta in gioco in rioni a caso una carta dei tuoi scarti per ogni Costo diverso, senza i loro «All'arrivo».",
    );
    for (const c of ['D1', 'D1', 'D2', 'D3', 'EV']) toss(g, c);
    play(g, 'FX');
    expect(units(g).map((u) => u.code).sort()).toEqual(['D1', 'D2', 'D3']);
    expect(g.s.sides[0].discard.sort()).toEqual(['D1', 'EV']);

    g = table([e('revive', { which: 'all', where: 'random' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Riporta in gioco in rioni a caso tutte le tue carte eliminate, senza i loro «All'arrivo».");
    for (const c of ['D1', 'D2', 'D3', 'D4', 'D5']) kill(g, c);
    play(g, 'FX');
    expect(units(g).length).toBe(5);
    expect(g.s.sides[0].eliminated).toEqual([]);
  });

  it('qui senza posto: le carte restano dove sono', () => {
    const g = table([e('revive', { which: 'all' })]);
    for (const c of ['D1', 'D2', 'D3', 'D4', 'D5']) kill(g, c);
    play(g, 'FX');
    const room = units(g).filter((u) => u.zone === 1).length;
    expect(room + g.s.sides[0].eliminated.length).toBe(5);
    expect(g.s.sides[0].eliminated.length).toBeGreaterThan(0);
  });

  it("dalla parte tua le carte avversarie; quelle con Costo 3; da poco", () => {
    let g = table([e('revive', { from: 'foe', which: 'strong' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "All'arrivo: Riporta in gioco qui, dalla tua parte, la carta avversaria eliminata o scartata con più Influenza, senza il suo «All'arrivo».",
    );
    kill(g, 'D2', 1);
    toss(g, 'D4', 1);
    play(g, 'FX');
    const u = units(g).find((x) => x.code === 'D4')!;
    expect(u.side).toBe(0);
    expect(u.owner).toBe(0);
    expect(g.s.sides[1].discard).toEqual([]);

    g = table([e('revive', { from: 'both', which: 'random', rf: 'cost_eq', rn: 3 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "All'arrivo: Riporta in gioco qui una tua carta eliminata o scartata a caso, fra quelle con Costo 3, senza il suo «All'arrivo».",
    );
    kill(g, 'D2');
    toss(g, 'D3');
    kill(g, 'D4');
    play(g, 'FX');
    expect(units(g).map((x) => x.code)).toEqual(['D3']);

    g = table([e('revive', { which: 'recent', n: 2 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "All'arrivo: Riporta in gioco qui 2 tue carte eliminate in questo turno o in quello prima, senza i loro «All'arrivo».",
    );
    g.s.turn = 1;
    kill(g, 'D4');
    g.s.turn = 3;
    kill(g, 'D2');
    g.s.turn = 4;
    kill(g, 'D3');
    play(g, 'FX');
    expect(units(g).map((x) => x.code).sort()).toEqual(['D2', 'D3']);
    expect(g.s.sides[0].eliminated).toEqual(['D4']);
  });

  it('a tua scelta, due volte', () => {
    const g = table([e('revive', { which: 'choose', n: 2 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Riporta in gioco qui 2 tue carte eliminate (a tua scelta), senza i loro «All'arrivo».");
    for (const c of ['D1', 'D2', 'D3']) kill(g, c);
    const asked: number[] = [];
    g.decide = [
      (_g, _s, q) => {
        asked.push(q.options.length);
        return q.options.length - 1;
      },
      () => 0,
    ];
    play(g, 'FX');
    expect(asked).toEqual([3, 2]);
    expect(codesIn(g, 1).sort()).toEqual(['D1', 'D2']);
  });

  it('due carte che si eliminano e si riportano in gioco a vicenda si fermano', () => {
    const fx = [e('eliminate', { target: 'own_all_here' }), e('revive', { arrive: 'yes' }, { on: 'own_eliminated' })];
    expect(validateEffects(fx)).toBeNull();
    const g = table([], [mk('PING', 1, 1, fx)]);
    place(g, 0, 1, 'PING');
    const before = g.s.log.length;
    play(g, 'PING');
    const back = g.s.log.slice(before).filter((l) => l.text.includes('entra in gioco')).length;
    expect(back).toBeGreaterThan(0);
    expect(back).toBeLessThanOrEqual(3);
  });
});

describe('mettere in gioco dalla mano o dal mazzo', () => {
  it('la più costosa della mano, con le sue modifiche', () => {
    const g = table([e('put_from')]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Mette in gioco qui la carta più costosa della tua mano, senza il suo «All'arrivo».");
    hand(g, 0, 'D1');
    hand(g, 0, 'D4').presMod = 1;
    hand(g, 0, 'D2');
    play(g, 'FX');
    expect(handCodes(g)).toEqual(['D1', 'D2']);
    const u = units(g).find((x) => x.code === 'D4')!;
    expect(u.zone).toBe(1);
    expect(pres(g, u.uid)).toBe(7);
  });

  it("una con Costo 3 o più in un altro rione; con +2 e il suo «All'arrivo»; mai gli Eventi", () => {
    let g = table([e('put_from', { which: 'random', hf: 'cost_ge', hn: 3, where: 'other' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "All'arrivo: Mette in gioco in un altro rione a caso una carta a caso della tua mano, fra quelle con Costo 3 o più, senza il suo «All'arrivo».",
    );
    for (const c of ['D1', 'D2', 'D3']) hand(g, 0, c);
    play(g, 'FX');
    const u = units(g).find((x) => x.code === 'D3')!;
    expect(u.zone).not.toBe(1);
    expect(handCodes(g)).toEqual(['D1', 'D2']);

    g = table([e('put_from', { which: 'choose', pres: 2, arrive: 'yes' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "All'arrivo: Mette in gioco qui una carta a tua scelta della tua mano, con +2 Influenza e con il suo «All'arrivo».",
    );
    for (const c of ['EV', 'D1', 'AR']) hand(g, 0, c);
    const asked: string[][] = [];
    g.decide = [
      (_g, _s, q) => {
        asked.push(q.options.map((o) => o.label));
        return 1;
      },
      () => 0,
    ];
    play(g, 'FX');
    expect(asked[0]).toEqual(['D1 (Costo 1, Influenza 2)', 'AR (Costo 2, Influenza 1)']);
    expect(pres(g, units(g).find((x) => x.code === 'AR')!.uid)).toBe(6);
    expect(handCodes(g)).toEqual(['EV', 'D1']);
  });

  it("dalla mano o, se non c'è, dal mazzo; le prime 2 del mazzo", () => {
    let g = table([e('put_from', { src: 'hand_deck', which: 'random', hf: 'cost_eq', hn: 4 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "All'arrivo: Mette in gioco qui una carta a caso della tua mano o, se non ce n'è, del tuo mazzo, fra quelle con Costo 4, senza il suo «All'arrivo».",
    );
    g.s.sides[0].deck = ['D3', 'D4', 'D1'];
    hand(g, 0, 'D2');
    play(g, 'FX');
    expect(codesIn(g, 1)).toEqual(['D4']);
    expect(g.s.sides[0].deck).toEqual(['D3', 'D1']);
    expect(handCodes(g)).toEqual(['D2']);

    g = table([e('put_from', { src: 'deck', which: 'first', n: 2, where: 'random' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Mette in gioco in rioni a caso 2 carte del tuo mazzo (dalla cima), senza i loro «All'arrivo».");
    play(g, 'FX');
    expect(units(g).map((u) => u.code).sort()).toEqual(['D1', 'D3']);
    expect(g.s.sides[0].deck).toEqual(['D2']);
  });

  it('quando viene eliminata, al suo posto una carta con Costo 4 dalla mano o dal mazzo', () => {
    const g = table([], [mk('REP', 2, 2, [e('put_from', { src: 'hand_deck', which: 'random', hf: 'cost_eq', hn: 4 }, { on: 'self_eliminated' })])]);
    g.s.sides[0].deck = ['D4', 'D1'];
    const r = place(g, 0, 2, 'REP');
    eliminate(g, r, 1);
    expect(codesIn(g, 2)).toEqual(['D4']);
    expect(g.s.sides[0].deck).toEqual(['D1']);
  });
});

describe('EDITOR', () => {
  it('tutte le scelte nuove sono valide e il testo si legge', () => {
    const cases: [string, string[]][] = [
      ['return_own', ['from', 'which', 'rf']],
      ['revive', ['from', 'which', 'rf', 'where', 'pm', 'arrive']],
      ['put_from', ['src', 'which', 'hf', 'where', 'arrive']],
    ];
    for (const [id, keys] of cases) {
      const t = TEMPLATES[id];
      const defs = t.params.reduce((a, x) => ({ ...a, [x.key]: x.def }), {} as Record<string, unknown>);
      const has = (k: string) => t.params.some((x) => x.key === k);
      for (const d of t.params.filter((x) => keys.includes(x.key) && x.options)) {
        // «Nel rione della carta colpita» vale solo legata all'effetto prima.
        for (const o of d.options!.filter((x) => x.v !== 'prev_zone')) {
          for (const n of [1, 2]) {
            const params = { [d.key]: o.v, n, ...(has('rn') ? { rn: 2 } : {}), ...(has('hn') ? { hn: 2 } : {}), ...(has('pres') ? { pres: 2 } : {}) };
            expect(validateEffects([e(id, params)]), `${id} ${d.key}=${o.v}`).toBeNull();
            expect(t.text({ ...defs, ...params }), `${id} ${o.v}`).not.toMatch(/undefined|NaN|  |\.\.|,,/);
          }
        }
      }
    }
  });
});
