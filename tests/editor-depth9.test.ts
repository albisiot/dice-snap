// Pezzo C: un rione preciso come bersaglio (a sinistra, a destra, un altro, ogni altro, qui).
import { describe, expect, it } from 'vitest';
import { computeBoard, putIntoPlay } from '../src/engine/core';
import { resolveTurn } from '../src/engine/game';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { TEMPLATES } from '../src/engine/effects/templates';
import type { CardDef, EffectSpec, G, Side } from '../src/engine/types';
import { dbWith, game, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });

const MORE = [mk('D1', 1, 2), mk('D2', 2, 3), mk('D3', 3, 5), mk('D4', 4, 6)];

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
const pres = (g: G, uid: number) => computeBoard(g).pres.get(uid);
const zonesOf = (g: G, code: string | null, side: Side = 0) =>
  g.s.units
    .filter((u) => u.code === code && u.side === side)
    .map((u) => u.zone)
    .sort();

describe('bersagli per rione', () => {
  it('le tue carte nel rione a sinistra e a destra', () => {
    const g = table([e('give', { target: 'own_all_left', amount: 2 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: +2 Influenza alle tue carte nel rione a sinistra.");
    const l = place(g, 0, 0, 'D1');
    const r = place(g, 0, 2, 'D1');
    play(g, 'FX', 1);
    expect(pres(g, l.uid)).toBe(4);
    expect(pres(g, r.uid)).toBe(2);
    // dal rione di sinistra non c'è niente più a sinistra
    const g2 = table([e('give', { target: 'own_all_left', amount: 2 })]);
    const r2 = place(g2, 0, 1, 'D1');
    play(g2, 'FX', 0);
    expect(pres(g2, r2.uid)).toBe(2);
  });

  it('una carta per rione: la più debole, la più forte, a caso', () => {
    const g = table([e('give', { target: 'own_weakest_each', amount: 2 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: +2 Influenza alla tua carta più debole in ogni rione.");
    const a = place(g, 0, 0, 'D1');
    const b = place(g, 0, 0, 'D3');
    const c = place(g, 0, 2, 'D4');
    play(g, 'FX', 1);
    expect([pres(g, a.uid), pres(g, b.uid), pres(g, c.uid)]).toEqual([4, 5, 8]);
    const fx = g.s.units.find((u) => u.code === 'FX')!;
    expect(pres(g, fx.uid)).toBe(4); // unica sua nel rione centrale: è lei la più debole

    const g2 = table([e('take', { target: 'foe_strongest_each', amount: 2 })]);
    const f1 = place(g2, 1, 0, 'D1');
    const f2 = place(g2, 1, 0, 'D4');
    const f3 = place(g2, 1, 1, 'D2');
    play(g2, 'FX', 1);
    expect([pres(g2, f1.uid), pres(g2, f2.uid), pres(g2, f3.uid)]).toEqual([2, 4, 1]);
  });

  it('le tue carte rimaste da sole negli altri rioni', () => {
    const g = table([e('give', { target: 'own_alone_else', amount: 5 })]);
    const alone = place(g, 0, 0, 'D1');
    const p1 = place(g, 0, 2, 'D1');
    const p2 = place(g, 0, 2, 'D2');
    play(g, 'FX', 1);
    expect([pres(g, alone.uid), pres(g, p1.uid), pres(g, p2.uid)]).toEqual([7, 2, 3]);
  });
});

describe('effetti «Sempre» su un rione preciso', () => {
  it('il totale del rione a destra e le carte nel rione a sinistra', () => {
    const g = table([e('o_zone_total', { where: 'right', side: 'own', amount: 6 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe('Sempre: Il tuo totale nel rione a destra ha +6.');
    putIntoPlay(g, 0, 1, 'FX', false);
    const t = computeBoard(g).totals;
    expect([t[0][0], t[1][0], t[2][0]]).toEqual([0, 2, 6]);

    const g2 = table([e('o_buff', { scope: 'left', amount: 2, filter: 'all' })]);
    expect(cardPlainText(g2.db.cards.FX)).toBe('Sempre: Le tue altre carte nel rione a sinistra hanno +2 Influenza.');
    const l = place(g2, 0, 1, 'D1');
    const r = place(g2, 0, 0, 'D1');
    putIntoPlay(g2, 0, 2, 'FX', false);
    expect([pres(g2, l.uid), pres(g2, r.uid)]).toEqual([4, 2]);
  });
});

describe('dove si mettono pedine, carte e copie', () => {
  it('pedine in un altro rione, nel rione centrale, da tutte e due le parti', () => {
    let g = table([e('tokens', { n: 1, pres: 2, where: 'other', side: 'own', name: 'Gregario' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Mette una pedina «Gregario» da 2 in un altro rione a caso.");
    play(g, 'FX', 1);
    const z = zonesOf(g, null);
    expect(z.length).toBe(1);
    expect(z[0]).not.toBe(1);

    g = table([e('tokens', { n: 1, pres: 1, where: 'here', side: 'both', name: 'Scheggia' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Mette una pedina «Scheggia» da 1 qui da tutte e due le parti.");
    play(g, 'FX', 2);
    expect(zonesOf(g, null, 0)).toEqual([2]);
    expect(zonesOf(g, null, 1)).toEqual([2]);

    g = table([e('tokens', { n: 2, pres: 1, where: 'center', side: 'foe', name: 'Esca' })]);
    play(g, 'FX', 0);
    expect(zonesOf(g, null, 1)).toEqual([1, 1]);
  });

  it('mettere in gioco nel rione dove hai meno Influenza, a sinistra o in un altro rione', () => {
    let g = table([e('summon', { from: 'deck_top', where: 'weakest' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "All'arrivo: Mette in gioco nel rione dove hai meno Influenza la carta in cima al tuo mazzo, senza il suo «All'arrivo».",
    );
    place(g, 0, 0, 'D4');
    place(g, 0, 2, 'D2');
    play(g, 'FX', 0);
    // rione 1 = 0, il più debole
    expect(zonesOf(g, 'D3')).toEqual([1]);

    g = table([e('summon', { from: 'deck_top', where: 'left' })]);
    play(g, 'FX', 2);
    expect(zonesOf(g, 'D3')).toEqual([1]);

    g = table([e('summon', { from: 'deck_top', where: 'other' })]);
    play(g, 'FX', 1);
    expect(zonesOf(g, 'D3').length).toBe(1);
    expect(zonesOf(g, 'D3')[0]).not.toBe(1);
  });

  it('una copia in ogni altro rione', () => {
    const g = table([e('copy_card', { source: 'own_strongest_here', dest: 'others' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Mette in gioco in ogni altro rione una copia della tua altra carta più forte qui, senza il suo «All'arrivo».");
    place(g, 0, 1, 'D3');
    play(g, 'FX', 1);
    expect(zonesOf(g, 'D3')).toEqual([0, 1, 2]);
    expect(g.s.units.filter((u) => u.code === 'D3' && u.data.created).length).toBe(2);
  });
});

describe('spostare in un rione preciso', () => {
  it('porta qui le carte avversarie di Costo 3 o più, da ogni rione', () => {
    const g = table([e('move_foe', { target: 'foe_all', tf: 'cost_ge', tn: 3, dest: 'here' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Porta qui tutte le carte avversarie con Costo 3 o più.");
    place(g, 1, 0, 'D3');
    place(g, 1, 2, 'D4');
    place(g, 1, 2, 'D1');
    play(g, 'FX', 1);
    expect(zonesOf(g, 'D3', 1)).toEqual([1]);
    expect(zonesOf(g, 'D4', 1)).toEqual([1]);
    expect(zonesOf(g, 'D1', 1)).toEqual([2]);
  });

  it('sposta le tue altre carte di un rione a sinistra; porta qui la tua più forte di ogni rione', () => {
    let g = table([e('move_own', { target: 'own_all', dest: 'left' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Sposta tutte le tue altre carte di un rione a sinistra.");
    place(g, 0, 1, 'D1');
    place(g, 0, 2, 'D2');
    play(g, 'FX', 0);
    expect(zonesOf(g, 'D1')).toEqual([0]);
    expect(zonesOf(g, 'D2')).toEqual([1]);

    g = table([e('move_own', { target: 'own_strongest_each', dest: 'here' })]);
    place(g, 0, 0, 'D1');
    place(g, 0, 0, 'D4');
    place(g, 0, 2, 'D2');
    play(g, 'FX', 1);
    expect(zonesOf(g, 'D4')).toEqual([1]);
    expect(zonesOf(g, 'D2')).toEqual([1]);
    expect(zonesOf(g, 'D1')).toEqual([0]);
  });
});

describe('EDITOR', () => {
  it('tutte le scelte nuove sono valide e il testo si legge', () => {
    const cases: [string, Record<string, string | number>][] = [
      ['tokens', { n: 1, pres: 1, name: 'Ombra' }],
      ['summon', { from: 'deck_top' }],
      ['copy_card', { source: 'own_front' }],
      ['o_zone_total', { side: 'own', amount: 2 }],
      ['o_buff', { amount: 1, filter: 'all' }],
      ['move_foe', { target: 'foe_strongest_here' }],
      ['move_own', { target: 'own_random_any' }],
    ];
    for (const [id, base] of cases) {
      for (const d of TEMPLATES[id].params.filter((x) => ['where', 'dest', 'scope', 'side', 'target'].includes(x.key) && x.options)) {
        for (const o of d.options!) {
          if (['prev_unit', 'prev_zones', 'prev_zone'].includes(o.v)) continue;
          const params = { ...base, [d.key]: o.v };
          expect(validateEffects([e(id, params)]), `${id} ${d.key}=${o.v}`).toBeNull();
          expect(TEMPLATES[id].text({ ...TEMPLATES[id].params.reduce((a, x) => ({ ...a, [x.key]: x.def }), {}), ...params }), `${id} ${o.v}`).not.toMatch(/undefined|NaN|  /);
        }
      }
    }
  });
});
