// Le opzioni piccole che mancavano per il secondo file di carte: bersagli e filtri nuovi, condizioni sui Dadi e sulle fusioni,
// conteggi, «triplica», Influenza uguale a questa carta, metà delle carte, Costo delle carte scartate, effetti dalla mano a inizio
// turno (Costo in più, Costo e Influenza a caso), la regola «niente carte aggiunte alla mano» e la meta «Influenza in più».
import { describe, expect, it } from 'vitest';
import { addToHand, changePresence, drawCard, fuseInto, presenceOf, returnToHand } from '../src/engine/core';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { cond } from '../src/engine/effects/helpers';
import { GOALS } from '../src/engine/effects/templates';
import { resolveTurn, startTurn } from '../src/engine/game';
import type { CardDef, EffectSpec, G, Unit } from '../src/engine/types';
import { dbWith, game, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const text = (fx: EffectSpec[]) => cardPlainText(mk('X', 1, 1, fx));

const MORE: CardDef[] = [
  mk('D2', 2, 3),
  mk('D3', 3, 5),
  mk('D5', 5, 4),
  mk('A3', 3, 2, [e('give', { target: 'self', amount: 1 })]),
  mk('A5', 5, 2, [e('give', { target: 'self', amount: 2 })]),
];

function table(fx: EffectSpec[], seed = 1, extra: CardDef[] = []): G {
  const g = game(dbWith([...MORE, ...extra, mk('FX', 1, 4, fx)]), { seed });
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
const play = (g: G, zone = 1, code = 'FX') => resolveTurn(g, [[playFromHand(g, 0, code, zone)], []]);
const fxUnit = (g: G) => g.s.units.find((u) => u.code === 'FX')!;
const pres = (g: G, u: Unit) => presenceOf(g, u);
const ok = (fx: EffectSpec[]) => expect(validateEffects(fx)).toBeNull();

describe('Bersagli e scelte nuove', () => {
  it('«Copia l\'effetto» della tua altra carta più costosa, con un filtro', () => {
    const f = [e('copy_fx', { source: 'own_costliest_any', sf: 'arrive', mode: 'arrive' })];
    ok(f);
    expect(text(f)).toContain("della tua altra carta più costosa con un «All'arrivo»");
    const g = table(f);
    place(g, 0, 0, 'D5'); // la più costosa, ma senza «All'arrivo»
    place(g, 0, 2, 'A5');
    place(g, 0, 2, 'A3');
    play(g);
    expect(pres(g, fxUnit(g))).toBe(6); // l'«All'arrivo» di A5: +2
  });

  it('«Si unisce» e «Sposta» con «un\'altra tua carta qui a tua scelta»', () => {
    const fu = [e('fuse', { target: 'own_choose_here', text: 'no' })];
    ok(fu);
    let g = table(fu);
    const d = place(g, 0, 1, 'D2');
    play(g);
    expect(g.s.units.includes(d)).toBe(false);
    expect(pres(g, fxUnit(g))).toBe(7);

    const mv = [e('move_own', { target: 'own_choose_here', dest: 'random' })];
    ok(mv);
    g = table(mv);
    const m = place(g, 0, 1, 'D2');
    play(g);
    expect(m.zone).not.toBe(1);
  });

  it('«Rende Spostabile» anche le carte avversarie qui (ognuno sposta le sue)', () => {
    const f = [e('give_movable', { target: 'all_here', dur: 'next' })];
    ok(f);
    expect(text(f)).toContain('ogni giocatore può spostare le sue');
    const g = table(f);
    const mine = place(g, 0, 1, 'D2');
    const foe = place(g, 1, 1, 'D3');
    const far = place(g, 1, 0, 'D3');
    play(g);
    expect(mine.data.gMoveFrom).toBe(g.s.turn + 1);
    expect(foe.data.gMoveFrom).toBe(g.s.turn + 1);
    expect(far.data.gMoveFrom).toBeUndefined();
  });

  it('«Mette in gioco» il personaggio con più Influenza della mano avversaria', () => {
    const f = [e('summon', { from: 'foe_hand_strong', where: 'here', side: 'foe', arrive: 'no' })];
    ok(f);
    const g = table(f);
    for (const c of ['D2', 'D3', 'D5']) addToHand(g, 1, c);
    play(g);
    expect(g.s.units.filter((u) => u.side === 1).map((u) => u.code)).toEqual(['D3']);
    expect(g.s.sides[1].hand.map((h) => h.code)).toEqual(['D2', 'D5']);
  });

  it('carte in mano «con meno Influenza di questa carta»', () => {
    const f = [e('hand_boost', { which: 'all', hf: 'weaker_self', amount: 1, dir: 'up', side: 'own' })];
    ok(f);
    expect(text(f)).toContain('alle carte con meno Influenza di questa carta nella tua mano');
    const g = table(f);
    for (const c of ['D2', 'D3', 'D5']) addToHand(g, 0, c);
    play(g); // questa carta ha 4: solo D2 (3) ne ha meno
    expect(g.s.sides[0].hand.map((h) => h.presMod)).toEqual([1, 0, 0]);
  });
});

describe('Numeri nuovi', () => {
  it('«Triplica» l\'Influenza', () => {
    const f = [e('double', { target: 'self', mode: 'triple' })];
    ok(f);
    expect(text(f)).toBe("All'arrivo: Triplica l'Influenza di questa carta.");
    const g = table(f);
    play(g);
    expect(pres(g, fxUnit(g))).toBe(12);
  });

  it("«Imposta l'Influenza» uguale a quella di questa carta", () => {
    const f = [e('set_pres', { target: 'own_all_here', mode: 'self' })];
    ok(f);
    expect(text(f)).toContain('diventa uguale a quella di questa carta');
    const g = table(f);
    const a = place(g, 0, 1, 'D3');
    const b = place(g, 0, 1, 'D2');
    play(g);
    expect([pres(g, a), pres(g, b), pres(g, fxUnit(g))]).toEqual([4, 4, 4]);
  });

  it('«Esilia» metà delle altre carte di ogni giocatore (per difetto)', () => {
    const f = [e('exile', { target: 'half_each' })];
    ok(f);
    for (const seed of [1, 2, 3]) {
      const g = table(f, seed);
      for (const z of [0, 0, 2, 2]) place(g, 0, z, 'D2');
      for (const z of [0, 1, 2]) place(g, 1, z, 'D3');
      play(g);
      expect(g.s.units.filter((u) => u.side === 0 && u.code !== 'FX')).toHaveLength(2);
      expect(g.s.units.filter((u) => u.side === 1)).toHaveLength(2);
      expect(g.s.units.includes(fxUnit(g))).toBe(true);
      expect(g.s.sides[0].exiled).toHaveLength(2);
    }
  });

  it('Quantità: il Costo delle carte scartate', () => {
    const f = [e('discard_own', { n: 1, which: 'strong' }), e('give', { target: 'self', amtOf: 'prev_cost' }, { link: 'then' })];
    ok(f);
    expect(text(f)).toContain('dove X è il Costo totale delle carte colpite');
    const g = table(f);
    for (const c of ['D5', 'D3']) addToHand(g, 0, c);
    play(g); // scarta D3 (5 Influenza), che costa 3
    expect(pres(g, fxUnit(g))).toBe(7);
  });

  it('«Per ogni…» anche in meno', () => {
    const f = [e('o_per', { count: 'foe_hand', amount: 2, dir: 'down' })];
    ok(f);
    expect(text(f)).toBe("Sempre: −2 Influenza per ogni carta nella mano dell'avversario.");
    const g = table(f);
    const u = place(g, 0, 1, 'FX');
    addToHand(g, 1, 'D2');
    expect(pres(g, u)).toBe(2);
    expect(text([e('o_per', { count: 'foe_hand', amount: 1, dir: 'down', cap: 4 })])).toContain('(massimo −4)');
  });

  it('conteggio «rione dove la carta più costosa è tua»', () => {
    const f = [e('o_per', { count: 'zones_costliest', amount: 2 })];
    ok(f);
    const g = table(f);
    const u = place(g, 0, 1, 'FX');
    place(g, 0, 0, 'D5');
    place(g, 1, 0, 'D3'); // rione 0: tuo 5 contro 3
    place(g, 0, 1, 'D2');
    place(g, 1, 1, 'D3'); // rione 1: tuo 2 contro 3
    place(g, 0, 2, 'D3');
    place(g, 1, 2, 'D3'); // rione 2: pari, non conta
    expect(pres(g, u)).toBe(6);
  });
});

describe('Condizioni nuove', () => {
  it('se i Dadi che hai in questo turno sono almeno N', () => {
    const f = [e('give', { target: 'self', amount: 1, cond: 'count_cmp', qk: 'dice', qc: 'ge', qn: 6 }, { on: 'startTurn' })];
    ok(f);
    expect(text(f)).toContain('Se i Dadi che hai in questo turno sono almeno 6');
    const g = table([]);
    const u = place(g, 0, 1, 'D2');
    g.s.sides[0].charge = 5;
    expect(cond(g, u, 'cnt~dice~ge~6')).toBe(false);
    g.s.sides[0].charge = 6;
    expect(cond(g, u, 'cnt~dice~ge~6')).toBe(true);
  });

  it('se in questo turno tu e l\'avversario avete giocato nello stesso rione', () => {
    ok([e('charge_next', { n: 1, cond: 'both_played_same' }, { on: 'endTurn' })]);
    const g = table([]);
    const u = place(g, 0, 1, 'D2');
    g.s.sides[0].playedZones = [0, 2];
    g.s.sides[1].playedZones = [1];
    expect(cond(g, u, 'both_played_same')).toBe(false);
    g.s.sides[1].playedZones = [1, 2];
    expect(cond(g, u, 'both_played_same')).toBe(true);
  });

  it('se in questo turno una tua carta si è unita con un\'altra', () => {
    ok([e('steal_pres', { target: 'foe_random_here', amount: 2, to: 'self', cond: 'fused_now' }, { on: 'endTurn' })]);
    const g = table([]);
    const a = place(g, 0, 1, 'D2');
    const b = place(g, 0, 1, 'D3');
    expect(cond(g, a, 'fused_now')).toBe(false);
    expect(fuseInto(g, a, b, false)).toBe(true);
    expect(cond(g, a, 'fused_now')).toBe(true);
    startTurn(g);
    expect(cond(g, a, 'fused_now')).toBe(false);
  });

  it('innesco su una carta pagata meno del suo Costo', () => {
    const f = [e('give', { target: 'self', amount: 1 }, { on: 'own_play_any', ef: 'discounted' })];
    ok(f);
    expect(text(f)).toBe('Quando giochi un\'altra carta pagata meno del suo Costo scritto: +1 Influenza a questa carta.');
    const g = table(f);
    const u = place(g, 0, 0, 'FX');
    resolveTurn(g, [[playFromHand(g, 0, 'D3', 1)], []]);
    expect(pres(g, u)).toBe(4);
    startTurn(g);
    const p = playFromHand(g, 0, 'D3', 1);
    g.s.sides[0].hand.find((h) => h.hid === p.hid)!.costMod = -1;
    resolveTurn(g, [[p], []]);
    expect(pres(g, u)).toBe(5);
  });
});

describe('Dalla mano, a inizio turno', () => {
  it('Costo e Influenza a caso fra due numeri', () => {
    const f = [e('x_effect', { when: 'turn_start', where: 'hand', what: 'reroll', c1: 0, c2: 3, p1: 1, p2: 8 })];
    ok(f);
    expect(text(f)).toBe(
      'Dalla mano o dal mazzo: A inizio turno, se questa carta è nella tua mano, il suo Costo diventa un numero a caso da 0 a 3 e la sua Influenza un numero a caso da 1 a 8.',
    );
    const costs = new Set<number>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const g = table(f, seed);
      const h = addToHand(g, 0, 'FX')!;
      startTurn(g);
      const c = 1 + h.costMod;
      const p = 4 + h.presMod;
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(3);
      expect(p).toBeGreaterThanOrEqual(1);
      expect(p).toBeLessThanOrEqual(8);
      costs.add(c);
    }
    expect(costs.size).toBeGreaterThan(1);
  });

  it('costa N in più e prende +N Influenza, ogni turno in mano', () => {
    const f = [
      e('x_effect', { when: 'turn_start', where: 'hand', what: 'pricier', n: 1 }),
      e('x_effect', { when: 'turn_start', where: 'hand', what: 'boost', n: 3 }),
    ];
    ok(f);
    expect(text(f)).toContain('A inizio turno, se questa carta è nella tua mano, costa 1 in più.');
    const g = table(f);
    const h = addToHand(g, 0, 'FX')!;
    startTurn(g);
    startTurn(g);
    expect([h.costMod, h.presMod]).toEqual([2, 6]);
  });
});

describe('Regola e obiettivo', () => {
  it('nessuno può aggiungere carte alla mano, tranne pescandole', () => {
    const f = [e('o_rule', { mode: 'no_add_hand' })];
    ok(f);
    const g = table(f);
    const d = place(g, 0, 1, 'D2');
    place(g, 1, 2, 'FX'); // vale per tutti e due
    expect(addToHand(g, 0, 'D3')).toBeNull();
    expect(returnToHand(g, d, 0)).toBe(false);
    expect(g.s.units.includes(d)).toBe(true);
    drawCard(g, 0);
    expect(g.s.sides[0].hand).toHaveLength(1);
  });

  it('meta: almeno N Influenza in più di quella scritta fra le tue carte', () => {
    const goal = GOALS.find((x) => x.v === 'extra_n')!;
    ok([e('objective', { goal: 'extra_n', n: 10, reward: 'none', amount: 1 })]);
    const g = table([]);
    const a = place(g, 0, 0, 'D2');
    const b = place(g, 0, 1, 'D3');
    changePresence(g, a, 6, 0);
    changePresence(g, b, 3, 0);
    expect(goal.done(g, 0, 'FX', null, 10, {})).toBe(false);
    changePresence(g, b, 1, 0);
    expect(goal.done(g, 0, 'FX', null, 10, {})).toBe(true);
  });
});
