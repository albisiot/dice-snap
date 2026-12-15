// Pezzo A: condizioni, conteggi e mete nuove.
import { describe, expect, it } from 'vitest';
import { changePresence, computeBoard, eliminate, moveUnit, noteSteal } from '../src/engine/core';
import { playCost, playTurn, resolveTurn } from '../src/engine/game';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { COUNTS, CONDITIONS, cond, condConflict, count } from '../src/engine/effects/helpers';
import { TEMPLATES } from '../src/engine/effects/templates';
import type { CardDef, EffectSpec, G, Side } from '../src/engine/types';
import { dbWith, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });

const MORE = [
  mk('D1', 1, 2),
  mk('D2', 2, 3),
  mk('D3', 3, 5),
  mk('D4', 4, 6),
  mk('D5', 5, 9),
  mk('A1', 1, 1, [e('give', { target: 'self', amount: 1 })]),
  mk('THIEF', 1, 1, [e('steal_pres', { target: 'foe_strongest_here', amount: 1, to: 'self' })]),
];

function table(fx: EffectSpec[] = [], extra: CardDef[] = []) {
  const db = dbWith([mk('FX', 1, 3, fx), ...MORE, ...extra]);
  const g = game(db);
  g.s.sides[0].deck = ['D3', 'D1', 'D2', 'D1'];
  g.s.sides[1].deck = ['D1', 'D2', 'D3'];
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
const playAll = (g: G, side: Side, list: [string, number][]) => {
  const ps = list.map(([c, z]) => playFromHand(g, side, c, z));
  resolveTurn(g, side === 0 ? [ps, []] : [[], ps]);
};
const presOf = (g: G, code: string, side: Side = 0) => {
  const u = g.s.units.find((x) => x.code === code && x.side === side);
  return u ? computeBoard(g).pres.get(u.uid) : undefined;
};
const done = (g: G, code: string, side: Side = 0) => g.s.sides[side].objDone.includes(code);

describe('condizioni nuove', () => {
  it('esattamente 2 carte, una con «All’arrivo», una di Costo 1 o meno, una di Costo 4 o più', () => {
    const g = table();
    const fx = place(g, 0, 1, 'FX');
    playAll(g, 0, [
      ['A1', 0],
      ['D4', 2],
    ]);
    expect(cond(g, fx, 'played_2')).toBe(true);
    expect(cond(g, fx, 'played_arrive_now')).toBe(true);
    expect(cond(g, fx, 'played_cheap_now')).toBe(true);
    expect(cond(g, fx, 'played_costly_now')).toBe(true);
    g.s.sides[0].playedZones = [];
    g.s.sides[0].playedCodes = [];
    playAll(g, 0, [['D2', 0]]);
    expect(cond(g, fx, 'played_2')).toBe(false);
    expect(cond(g, fx, 'played_arrive_now')).toBe(false);
    expect(cond(g, fx, 'played_cheap_now')).toBe(false);
    expect(cond(g, fx, 'played_costly_now')).toBe(false);
  });

  it('l’avversario ha giocato in questo turno una carta con più Influenza di questa', () => {
    const g = table();
    const fx = place(g, 0, 1, 'FX');
    place(g, 1, 0, 'D5'); // c’era già: non conta
    expect(cond(g, fx, 'foe_played_stronger')).toBe(false);
    playAll(g, 1, [['D1', 2]]);
    expect(cond(g, fx, 'foe_played_stronger')).toBe(false);
    g.s.turn++;
    playAll(g, 1, [['D4', 2]]);
    expect(cond(g, fx, 'foe_played_stronger')).toBe(true);
  });

  it('la carta con più Influenza in gioco: tua, o proprio questa', () => {
    const g = table();
    const fx = place(g, 0, 1, 'FX');
    const d2 = place(g, 1, 1, 'D2');
    expect(cond(g, fx, 'own_strongest')).toBe(false);
    expect(cond(g, fx, 'self_strongest')).toBe(false);
    changePresence(g, fx, 1, 0); // 4 contro 3
    expect(cond(g, fx, 'own_strongest')).toBe(true);
    expect(cond(g, fx, 'self_strongest')).toBe(true);
    const d5 = place(g, 0, 2, 'D5');
    expect(cond(g, fx, 'own_strongest')).toBe(true);
    expect(cond(g, fx, 'self_strongest')).toBe(false);
    expect(cond(g, d5, 'self_strongest')).toBe(true);
    // pari: nessuna è «la più forte»
    changePresence(g, d2, 6, 1);
    expect(cond(g, d5, 'self_strongest')).toBe(false);
    expect(cond(g, fx, 'own_strongest')).toBe(false);
  });

  it('spostamenti: in questo turno, nel turno prima, da te, in partita', () => {
    const g = table();
    const fx = place(g, 0, 1, 'FX');
    const d1 = place(g, 0, 0, 'D1');
    const foe = place(g, 1, 0, 'D1');
    expect(cond(g, fx, 'moved_now')).toBe(false);
    moveUnit(g, foe, 2, 1);
    expect(cond(g, fx, 'moved_now')).toBe(true);
    expect(cond(g, fx, 'own_moved_any')).toBe(false);
    expect(cond(g, fx, 'own_move_now')).toBe(false);
    g.s.turn++;
    expect(cond(g, fx, 'moved_now')).toBe(false);
    expect(cond(g, fx, 'moved_last')).toBe(true);
    moveUnit(g, d1, 2, 1); // spostata dall’avversario: è tua, ma non l’hai spostata tu
    expect(cond(g, fx, 'own_moved_any')).toBe(true);
    expect(cond(g, fx, 'own_move_now')).toBe(false);
    moveUnit(g, d1, 0, 0);
    expect(cond(g, fx, 'own_move_now')).toBe(true);
    g.s.turn += 2;
    expect(cond(g, fx, 'moved_last')).toBe(false);
    expect(count(g, fx, 'own_moves')).toBe(2);
  });

  it('l’avversario ha scartato, una tua carta ha rubato', () => {
    const g = table();
    const fx = place(g, 0, 1, 'FX');
    expect(cond(g, fx, 'foe_discarded_any')).toBe(false);
    g.s.sides[1].discarded = 1;
    expect(cond(g, fx, 'foe_discarded_any')).toBe(true);
    expect(cond(g, fx, 'stole_any')).toBe(false);
    place(g, 1, 0, 'D2');
    playAll(g, 0, [['THIEF', 0]]);
    expect(presOf(g, 'THIEF')).toBe(2);
    expect(cond(g, fx, 'stole_any')).toBe(true);
  });

  it('qui hai almeno 2 carte, tutte di Costo diverso; non è arrivata in questo turno', () => {
    const g = table();
    const fx = place(g, 0, 1, 'FX'); // Costo 1
    expect(cond(g, fx, 'costs_diff_here')).toBe(false);
    place(g, 0, 1, 'D2');
    expect(cond(g, fx, 'costs_diff_here')).toBe(true);
    place(g, 0, 1, 'D1'); // un altro Costo 1
    expect(cond(g, fx, 'costs_diff_here')).toBe(false);
    fx.arrivedTurn = g.s.turn;
    expect(cond(g, fx, 'not_new')).toBe(false);
    g.s.turn++;
    expect(cond(g, fx, 'not_new')).toBe(true);
  });

  it('effetto a fine turno «se l’avversario non ha giocato qui» che salta il turno d’arrivo', () => {
    const fxSpec = [e('give', { target: 'self', amount: 2, cond: 'foe_not_played_here', cond2: 'not_new' }, { on: 'endTurn' })];
    const g = table(fxSpec);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "A fine turno: Se l'avversario non ha giocato qui in questo turno e se non è arrivata in questo turno, +2 Influenza a questa carta.",
    );
    const p = playFromHand(g, 0, 'FX', 1);
    playTurn(g, [[p], []]);
    expect(presOf(g, 'FX')).toBe(3); // turno d’arrivo: niente
    playTurn(g, [[], []]);
    expect(presOf(g, 'FX')).toBe(5);
    const q = playFromHand(g, 1, 'D1', 1);
    playTurn(g, [[], [q]]);
    expect(presOf(g, 'FX')).toBe(5);
  });

  it('nessun doppione e i contrari si vedono', () => {
    const vs = CONDITIONS.map((c) => c.v);
    expect(new Set(vs).size).toBe(vs.length);
    const cs = COUNTS.map((c) => c.v);
    expect(new Set(cs).size).toBe(cs.length);
    expect(condConflict('played_2', 'played_3')).toMatch(/non possono/);
    expect(condConflict('played_alone', 'played_2')).toMatch(/non possono/);
    expect(condConflict('played_2', 'moved_now')).toBeNull();
  });
});

describe('conteggi nuovi', () => {
  it('turni con tutti i Dadi spesi, con Dadi avanzati, con 2 o più carte; il turno prima', () => {
    const g = table();
    const fx = place(g, 0, 1, 'FX');
    // turno 1: due carte, Dadi tutti spesi
    let a = hand(g, 0, 'D1');
    let b = hand(g, 0, 'A1');
    g.s.sides[0].charge = 2;
    playTurn(g, [
      [
        { hid: a.hid, zone: 0 },
        { hid: b.hid, zone: 2 },
      ],
      [],
    ]);
    expect(count(g, fx, 'spent_all_turns')).toBe(1);
    expect(count(g, fx, 'turns_2plays')).toBe(1);
    expect(count(g, fx, 'played_last')).toBe(2);
    expect(count(g, fx, 'leftover_last')).toBe(0);
    // turno 2: una carta, avanzano Dadi
    a = hand(g, 0, 'D1');
    g.s.sides[0].charge = 4;
    playTurn(g, [[{ hid: a.hid, zone: 0 }], []]);
    expect(count(g, fx, 'leftover_turns')).toBe(1);
    expect(count(g, fx, 'turns_2plays')).toBe(1);
    expect(count(g, fx, 'played_last')).toBe(1);
    expect(count(g, fx, 'leftover_last')).toBe(3);
    // turno 3: niente
    playTurn(g, [[], []]);
    expect(count(g, fx, 'leftover_turns')).toBe(2);
    expect(count(g, fx, 'played_last')).toBe(0);
  });

  it('rioni con tue carte eliminate, valori diversi di Influenza qui, Costi diversi', () => {
    const g = table();
    const fx = place(g, 0, 1, 'FX');
    eliminate(g, place(g, 0, 0, 'D1'), 1);
    eliminate(g, place(g, 0, 0, 'D2'), 1);
    expect(count(g, fx, 'elim_zones')).toBe(1);
    eliminate(g, place(g, 0, 2, 'D1'), 1);
    expect(count(g, fx, 'elim_zones')).toBe(2);
    place(g, 0, 1, 'D2'); // 3
    place(g, 1, 1, 'D2'); // 3
    place(g, 1, 1, 'D1'); // 2
    expect(count(g, fx, 'diff_pres_here')).toBe(2);
    expect(count(g, fx, 'diff_costs')).toBe(2); // FX 1, D2 2
    place(g, 0, 0, 'D4');
    expect(count(g, fx, 'diff_costs')).toBe(3);
  });

  it('carte con «All’arrivo», carte a cui è stata tolta Influenza, mazzo avversario, carte che hanno rubato', () => {
    const g = table();
    const fx = place(g, 0, 1, 'FX');
    place(g, 0, 0, 'A1');
    const foeA = place(g, 1, 0, 'A1');
    expect(count(g, fx, 'own_arrive')).toBe(1);
    expect(count(g, fx, 'arrive_any')).toBe(2);
    expect(count(g, fx, 'hit_any')).toBe(0);
    changePresence(g, foeA, -1, 0);
    changePresence(g, foeA, -1, 0);
    expect(count(g, fx, 'hit_any')).toBe(1);
    expect(count(g, fx, 'foe_deck')).toBe(3);
    place(g, 1, 2, 'D3');
    playAll(g, 0, [['THIEF', 2]]);
    expect(count(g, fx, 'stealers')).toBe(1);
    expect(count(g, fx, 'hit_any')).toBe(2);
  });

  it('«per ogni» con un conteggio nuovo nel testo e nel gioco', () => {
    const g = table([e('o_per', { count: 'own_moves', amount: 1, cap: 0 })]);
    expect(validateEffects(g.db.cards.FX.effects!)).toBeNull();
    expect(cardPlainText(g.db.cards.FX)).toBe('Sempre: +1 Influenza per ogni volta che una tua carta è stata spostata.');
    const fx = place(g, 0, 1, 'FX');
    const d = place(g, 0, 0, 'D1');
    moveUnit(g, d, 2, 0);
    moveUnit(g, d, 0, 1);
    expect(presOf(g, 'FX')).toBe(5);
    expect(fx).toBeTruthy();
  });
});

describe('mete nuove', () => {
  const OBJ = (goal: string, params: Record<string, number | string> = {}) => [e('objective', { goal, reward: 'self_boost', amount: 3, ...params })];

  it('N tue carte hanno rubato Influenza: la stessa carta conta una volta', () => {
    const g = table(OBJ('stole_n', { n: 2 }), [mk('THIEF2', 1, 1, [e('steal_pres', { target: 'foe_strongest_here', amount: 1, to: 'self' })])]);
    expect(cardPlainText(g.db.cards.FX)).toBe('Obiettivo: Avere almeno 2 tue carte che hanno rubato Influenza → questa carta ha +3 Influenza.');
    hand(g, 0, 'FX');
    place(g, 1, 0, 'D5');
    place(g, 1, 2, 'D5');
    playAll(g, 0, [['THIEF', 0]]);
    expect(done(g, 'FX')).toBe(false);
    // la stessa carta che ruba di nuovo non basta
    const thief = g.s.units.find((u) => u.code === 'THIEF')!;
    noteSteal(g, thief);
    expect(g.s.sides[0].stealers).toEqual([`u${thief.uid}`]);
    playAll(g, 0, [['THIEF2', 2]]);
    expect(done(g, 'FX')).toBe(true);
  });

  it('spostamenti, turni con 2 carte, turni con Dadi avanzati, rioni con eliminate', () => {
    let g = table(OBJ('moves_n', { n: 2 }));
    hand(g, 0, 'FX');
    const d = place(g, 0, 0, 'D1');
    moveUnit(g, d, 1, 0);
    resolveTurn(g, [[], []]);
    expect(done(g, 'FX')).toBe(false);
    moveUnit(g, d, 2, 1);
    resolveTurn(g, [[], []]);
    expect(done(g, 'FX')).toBe(true);

    g = table(OBJ('turns_2plays_n', { n: 1 }));
    hand(g, 0, 'FX');
    playAll(g, 0, [
      ['D1', 0],
      ['D2', 2],
    ]);
    expect(done(g, 'FX')).toBe(true);

    g = table(OBJ('leftover_turns_n', { n: 2 }));
    hand(g, 0, 'FX');
    g.s.sides[0].charge = 2;
    playTurn(g, [[], []]);
    playTurn(g, [[], []]); // il turno 2 ha i suoi Dadi: avanzano
    expect(done(g, 'FX')).toBe(true);

    g = table(OBJ('elim_zones_n', { n: 2 }));
    hand(g, 0, 'FX');
    eliminate(g, place(g, 0, 0, 'D1'), 1);
    eliminate(g, place(g, 0, 0, 'D1'), 1);
    resolveTurn(g, [[], []]);
    expect(done(g, 'FX')).toBe(false);
    eliminate(g, place(g, 0, 1, 'D1'), 1);
    resolveTurn(g, [[], []]);
    expect(done(g, 'FX')).toBe(true);
  });

  it('testi giusti con N = 1 e nel menu dell’EDITOR', () => {
    const goal = TEMPLATES.objective.params.find((p) => p.key === 'goal')!;
    const labels = Object.fromEntries((goal.options ?? []).map((o) => [o.v, o.label]));
    expect(labels.stole_n).toBe('avere almeno N tue carte che hanno rubato Influenza');
    expect(labels.moves_n).toBe('avere tue carte spostate almeno N volte');
    expect(labels.elim_zones_n).toBe('avere tue carte eliminate in almeno N rioni diversi');
    const t = (goalV: string) => TEMPLATES.objective.text({ goal: goalV, n: 1, reward: 'self_boost', amount: 2 });
    expect(t('stole_n')).toMatch(/^Avere almeno una tua carta che ha rubato Influenza/);
    expect(t('moves_n')).toMatch(/^Avere una tua carta spostata almeno una volta →/);
    expect(t('turns_2plays_n')).toMatch(/in un turno/);
    expect(t('leftover_turns_n')).toMatch(/in un turno →/);
    expect(t('elim_zones_n')).toMatch(/^Avere una tua carta eliminata →/);
  });
});

describe('Costo in mano', () => {
  it('costa meno per ogni carta giocata nel turno prima', () => {
    const g = table([e('h_cost_per', { count: 'played_last', per: -1 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe('In mano: Costa 1 in meno per ogni carta che hai giocato nel turno prima.');
    const h = hand(g, 0, 'FX');
    g.s.sides[0].playedLast = 2;
    const fx = place(g, 0, 1, 'D5');
    expect(playCost(g, 0, { ...h, code: 'D5' }, 1)).toBe(5);
    expect(playCost(g, 0, h, 1)).toBe(0);
    expect(fx).toBeTruthy();
  });

  it('costa N se nel turno prima è stata spostata una carta', () => {
    const g = table([e('h_cost_if', { cost: 0, cond: 'moved_last' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe('In mano: Costa 0 se nel turno prima è stata spostata una carta.');
  });
});
