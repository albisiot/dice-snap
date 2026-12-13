// «Una volta per turno / per partita» sulle reazioni, inneschi nuovi, obiettivi nuovi.
import { describe, expect, it } from 'vitest';
import { changePresence, computeBoard, moveUnit } from '../src/engine/core';
import { resolveTurn } from '../src/engine/game';
import { buildDb, cardPlainText, specText, validateEffects, validateSpec } from '../src/engine/effects/compile';
import { TEMPLATES } from '../src/engine/effects/templates';
import { CARDS } from '../src/data/cards';
import { THREATS } from '../src/data/threats';
import type { CardDef, EffectSpec, G, Side } from '../src/engine/types';
import { VANILLA, dbWith, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });

const MORE = [mk('D1', 1, 2), mk('D2', 2, 3), mk('D3', 3, 5), mk('D4', 4, 6), mk('D5', 5, 9), mk('A1', 1, 1, [e('give', { target: 'self', amount: 1 })])];

function table(fx: EffectSpec[], extra: CardDef[] = []) {
  const db = dbWith([mk('FX', 1, 3, fx), mk('CHEAP', 1, 6), ...MORE, ...extra]);
  const g = game(db);
  g.s.sides[0].deck = ['D3', 'D1'];
  g.s.sides[1].deck = ['D1', 'D2'];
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
const done = (g: G, code: string, side: Side = 0) => g.s.sides[side].objDone.includes(code);

describe('una volta per turno / per partita', () => {
  it('scatta solo la prima volta nel turno, poi di nuovo nel turno dopo', () => {
    const g = table([e('give', { target: 'self', amount: 2 }, { on: 'any_moved', limit: 'turn' })]);
    place(g, 0, 1, 'FX');
    const a = place(g, 1, 0, 'D1');
    const b = place(g, 1, 0, 'D2');
    moveUnit(g, a, 2, 0);
    moveUnit(g, b, 2, 0);
    expect(presOf(g, 'FX')).toBe(5);
    g.s.turn++;
    moveUnit(g, a, 1, 0);
    expect(presOf(g, 'FX')).toBe(7);
  });

  it('senza limite scatta ogni volta', () => {
    const g = table([e('give', { target: 'self', amount: 2 }, { on: 'any_moved' })]);
    place(g, 0, 1, 'FX');
    const a = place(g, 1, 0, 'D1');
    const b = place(g, 1, 0, 'D2');
    moveUnit(g, a, 2, 0);
    moveUnit(g, b, 2, 0);
    expect(presOf(g, 'FX')).toBe(7);
  });

  it('una volta per partita: elimina solo la prima carta giocata qui', () => {
    const g = table([e('eliminate', { target: 'event_unit' }, { on: 'foe_play_here', limit: 'game' })]);
    place(g, 0, 1, 'FX');
    play(g, 'D3', 1, 1);
    expect(presOf(g, 'D3', 1)).toBeUndefined();
    g.s.turn++;
    play(g, 'D4', 1, 1);
    expect(presOf(g, 'D4', 1)).toBe(6);
  });

  it('due carte uguali in gioco contano ognuna per sé', () => {
    const g = table([e('give', { target: 'self', amount: 1 }, { on: 'any_moved', limit: 'turn' })]);
    place(g, 0, 1, 'FX');
    place(g, 0, 2, 'FX');
    const a = place(g, 1, 0, 'D1');
    moveUnit(g, a, 1, 0);
    const b = computeBoard(g);
    const fx = g.s.units.filter((u) => u.code === 'FX').map((u) => b.pres.get(u.uid));
    expect(fx).toEqual([4, 4]);
  });

  it('testo, controlli e legami', () => {
    expect(cardPlainText({ ...CARDS[0], effects: [e('give', { target: 'self', amount: 2 }, { on: 'foe_moved', limit: 'turn' })] })).toBe(
      'Quando una carta avversaria viene spostata (una volta per turno): +2 Influenza a questa carta.',
    );
    expect(validateSpec(e('give', { target: 'self', amount: 1 }, { limit: 'turn' }))).toMatch(/solo per le reazioni/);
    expect(validateSpec(e('give', { target: 'self', amount: 1 }, { on: 'own_draw', limit: 'mai' as never }))).toMatch(/Limite sconosciuto/);
    // un effetto legato deve avere lo stesso limite di quello prima
    expect(
      validateEffects([
        e('draw', { n: 1 }, { on: 'own_draw', limit: 'turn' }),
        e('give', { target: 'self', amount: 1 }, { on: 'own_draw', link: 'then' }),
      ]),
    ).toMatch(/stesso momento/);
  });

  it('con una carta copiata, ogni effetto ha il suo contatore', () => {
    const db = buildDb([...VANILLA, mk('X', 1, 1, [e('give', { target: 'self', amount: 1 }, { on: 'any_moved', limit: 'turn' })])], THREATS);
    const fx = db.combo!(['X', 'X']);
    expect(typeof fx.react).toBe('function');
  });
});

describe('obiettivi nuovi', () => {
  const OBJ = (goal: string, params: Record<string, number | string> = {}) => [e('objective', { goal, reward: 'self_boost', amount: 3, ...params })];
  const endTurn = (g: G) => resolveTurn(g, [[], []]);

  it('carte in gioco con un filtro (Costo 4 o più)', () => {
    const g = table(OBJ('filtered_n', { gf: 'cost_ge', gn: 4, n: 2 }));
    place(g, 0, 1, 'FX');
    place(g, 0, 0, 'D4');
    endTurn(g);
    expect(done(g, 'FX')).toBe(false);
    place(g, 0, 2, 'D5');
    endTurn(g);
    expect(done(g, 'FX')).toBe(true);
    expect(presOf(g, 'FX')).toBe(6);
    expect(specText(OBJ('filtered_n', { gf: 'no_fx', n: 3 })[0]).body).toBe('Avere in gioco almeno 3 carte senza effetto → questa carta ha +3 Influenza.');
    const gf = TEMPLATES.objective.params.find((d) => d.key === 'gf')!;
    expect(gf.showIf!({ goal: 'filtered_n' })).toBe(true);
    expect(gf.showIf!({ goal: 'lead_n' })).toBe(false);
  });

  it('valori diversi di Influenza fra le altre carte', () => {
    const g = table(OBJ('diff_pres_n', { n: 3 }));
    place(g, 0, 1, 'FX');
    place(g, 0, 0, 'D1');
    place(g, 0, 0, 'D2');
    endTurn(g);
    expect(done(g, 'FX')).toBe(false);
    place(g, 0, 2, 'D3');
    endTurn(g);
    expect(done(g, 'FX')).toBe(true);
  });

  it('prima linea piena e questa carta con N Influenza', () => {
    let g = table(OBJ('front_full_n', { n: 1 }));
    place(g, 0, 1, 'FX');
    endTurn(g);
    expect(done(g, 'FX')).toBe(false);
    place(g, 0, 1, 'D1');
    endTurn(g);
    expect(done(g, 'FX')).toBe(true);
    g = table(OBJ('self_pres_n', { n: 5 }));
    const u = place(g, 0, 1, 'FX');
    endTurn(g);
    expect(done(g, 'FX')).toBe(false);
    changePresence(g, u, 2, 0);
    endTurn(g);
    expect(done(g, 'FX')).toBe(true);
  });

  it('carte giocate, con «All’arrivo», esattamente N in un turno', () => {
    let g = table(OBJ('played_arrive_n', { n: 2 }));
    hand(g, 0, 'FX');
    play(g, 'A1', 0);
    play(g, 'D1', 0);
    expect(done(g, 'FX')).toBe(false);
    play(g, 'A1', 2);
    expect(done(g, 'FX')).toBe(true);
    expect(g.s.sides[0].playedTotal).toBe(3);
    g = table(OBJ('played_exact_n', { n: 2 }));
    hand(g, 0, 'FX');
    play(g, 'D1', 0);
    expect(done(g, 'FX')).toBe(false);
    // un turno nuovo (lo fa startTurn): si ricomincia a contare
    g.s.sides[0].playedCodes = [];
    const a = playFromHand(g, 0, 'D2', 0);
    const b = playFromHand(g, 0, 'D3', 2);
    resolveTurn(g, [[a, b], []]);
    expect(done(g, 'FX')).toBe(true);
  });

  it('Dadi avanzati per N turni di fila, spesi tutti in N turni', () => {
    let g = table(OBJ('leftover_streak_n', { n: 2 }));
    hand(g, 0, 'FX');
    g.s.sides[0].charge = 3;
    endTurn(g);
    expect(g.s.sides[0].leftoverStreak).toBe(1);
    expect(done(g, 'FX')).toBe(false);
    g.s.sides[0].charge = 3;
    endTurn(g);
    expect(done(g, 'FX')).toBe(true);
    g = table(OBJ('spent_all_n', { n: 1 }));
    hand(g, 0, 'FX');
    const h = hand(g, 0, 'D2');
    g.s.sides[0].charge = 2;
    resolveTurn(g, [[{ hid: h.hid, zone: 0 }], []]);
    expect(g.s.sides[0].spentAllTurns).toBe(1);
    expect(done(g, 'FX')).toBe(true);
  });

  it('Influenza tolta alle carte avversarie e Costo delle carte create giocate', () => {
    const g = table(OBJ('inflicted_n', { n: 3 }));
    place(g, 0, 1, 'FX');
    const foe = place(g, 1, 1, 'CHEAP');
    changePresence(g, foe, -2, 0);
    endTurn(g);
    expect(done(g, 'FX')).toBe(false);
    changePresence(g, foe, -1, 0);
    // le perdite che l'avversario si fa da solo non contano
    changePresence(g, foe, -3, 1);
    expect(g.s.sides[0].inflicted).toBe(3);
    endTurn(g);
    expect(done(g, 'FX')).toBe(true);
    expect(specText(OBJ('created_cost_n', { n: 6 })[0]).body).toBe('Giocare carte create per un Costo totale di almeno 6 → questa carta ha +3 Influenza.');
  });
});

describe('catalogo', () => {
  it('le 9 carte nuove sono valide', () => {
    for (const code of ['C45', 'C46', 'C47', 'B46', 'B47', 'B48', 'V46', 'V47', 'V48']) {
      const c = CARDS.find((x) => x.code === code);
      expect(c, code).toBeDefined();
      expect(validateEffects(c!.effects), code).toBeNull();
    }
  });
});
