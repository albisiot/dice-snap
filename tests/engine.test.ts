import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/engine/config';
import { affinityOf, baseOf, computeBoard, emit, findUnit } from '../src/engine/core';
import { playTurn, resolveTurn, validatePlays, zoneResult } from '../src/engine/game';
import { playMatch } from '../src/engine/sim';
import { buildView } from '../src/engine/view';
import { buildDb } from '../src/engine/effects/compile';
import { catalogWith } from '../src/data/catalog';
import { THREATS } from '../src/data/threats';
import { DECK_A, DECK_B, VANILLA, dbWith, game, hand, mk, place, playFromHand } from './helpers';
import type { Play } from '../src/engine/types';

const none: [Play[], Play[]] = [[], []];

describe('preparazione', () => {
  it('12 carte diverse, 3 in mano più la pesca del turno 1, Imprevisti coperti', () => {
    const g = game(dbWith());
    for (const sd of g.s.sides) {
      expect(sd.hand.length).toBe(CONFIG.startingHand + 1);
      expect(sd.deck.length).toBe(CONFIG.deckSize - CONFIG.startingHand - 1);
      const all = [...sd.hand.map((h) => h.code), ...sd.deck];
      expect(new Set(all).size).toBe(12);
    }
    expect(g.s.turn).toBe(1);
    expect(g.s.revealed).toEqual([true, false, false]);
    playTurn(g, none);
    expect(g.s.revealed).toEqual([true, true, false]);
    playTurn(g, none);
    expect(g.s.revealed).toEqual([true, true, true]);
  });

  it('rifiuta mazzi con carte ripetute o di misura sbagliata', () => {
    const db = dbWith();
    expect(() => game(db, { decks: [[...DECK_A.slice(0, 11), DECK_A[0]], DECK_B] })).toThrow();
    expect(() => game(db, { decks: [DECK_A.slice(0, 11), DECK_B] })).toThrow();
  });

  it('due Imprevisti dello stesso luogo non escono insieme', () => {
    const db = dbWith();
    for (let seed = 1; seed <= 40; seed++) {
      const g = game(db, { seed, threatIds: undefined as unknown as string[] });
      const places = [...g.s.threats, ...g.s.reserve].map((t) => t.place);
      expect(new Set(places).size).toBe(places.length);
    }
  });
});

describe('Dadi (Carica)', () => {
  it('Dadi = turno; le giocate oltre i Dadi vengono rifiutate; quelli non spesi si perdono', () => {
    const db = dbWith([mk('X2', 2, 3)]);
    const g = game(db);
    expect(g.s.sides[0].charge).toBe(1);
    const h = hand(g, 0, 'X2');
    expect(validatePlays(g, 0, [{ hid: h.hid, zone: 0 }])).toMatch(/abbastanza/);
    playTurn(g, none);
    expect(g.s.sides[0].charge).toBe(2);
    expect(validatePlays(g, 0, [{ hid: h.hid, zone: 0 }])).toBeNull();
  });
});

describe('posti', () => {
  it('la quinta carta in un rione viene rifiutata', () => {
    const db = dbWith();
    const g = game(db);
    for (let i = 0; i < 4; i++) place(g, 0, 0, DECK_A[11 - i]);
    const p = playFromHand(g, 0, 'N25', 0);
    expect(validatePlays(g, 0, [p])).toMatch(/posti/);
  });

  it('una carta che allo svelamento non trova più posto torna in mano', () => {
    const esca = mk('ESC', 1, 1, [e('tokens', { n: 1, pres: 0, where: 'here', side: 'foe', name: 'Esca' })]);
    const first = mk('FST', 0, 0, [e('reveal_first', {})]);
    const db = dbWith([esca, first]);
    const g = game(db);
    // B si svelerà per primo nel turno 2.
    const pf = playFromHand(g, 1, 'FST', 2);
    playTurn(g, [[], [pf]]);
    for (let i = 0; i < 3; i++) place(g, 0, 0, DECK_A[11 - i]);
    const mine = playFromHand(g, 0, 'N25', 0);
    const theirs = playFromHand(g, 1, 'ESC', 0);
    resolveTurn(g, [[mine], [theirs]]);
    expect(g.s.firstThisTurn).toBe(1);
    expect(g.s.sides[0].hand.some((h) => h.code === 'N25')).toBe(true);
    expect(g.s.units.filter((u) => u.side === 0 && u.zone === 0).map((u) => u.name)).toContain('Esca');
  });
});

describe('ordine di svelamento', () => {
  it('prima chi conduce più rioni', () => {
    const g = game(dbWith());
    place(g, 1, 0, 'N13');
    place(g, 1, 1, 'N14');
    resolveTurn(g, none);
    expect(g.s.firstThisTurn).toBe(1);
  });
  it('a parità decide il generatore (escono entrambi i lati)', () => {
    const firsts = new Set<number>();
    for (let seed = 1; seed < 30; seed++) {
      const g = game(dbWith(), { seed });
      resolveTurn(g, none);
      firsts.add(g.s.firstThisTurn!);
    }
    expect(firsts).toEqual(new Set([0, 1]));
  });
});

describe('affinità', () => {
  it('+1 per abilità richiesta ≥ 8, solo con l’Imprevisto scoperto, massimo +3', () => {
    const strong = mk('STR', 1, 2, [], { str: 9, cmb: 8, int: 9, mag: 8 });
    const quad: (typeof THREATS)[number] = { id: 'Q', name: 'Quadruplo', place: 'Q', abilities: ['str', 'cmb', 'int', 'mag'] };
    const db = buildDb([...VANILLA, strong], [...THREATS, quad]);
    const g = game(db, { threatIds: ['T02', 'T06', 'Q', 'T01', 'T03', 'T04'] });
    const a = place(g, 0, 0, 'STR'); // Forza + Combattimento, scoperto al turno 1
    const b = place(g, 0, 1, 'STR'); // Intelletto + Magia, coperto al turno 1
    const c = place(g, 0, 2, 'STR'); // quattro abilità, coperto
    expect(affinityOf(g, a)).toBe(2);
    expect(affinityOf(g, b)).toBe(0);
    playTurn(g, none);
    expect(affinityOf(g, findUnit(g, b.uid)!)).toBe(2);
    playTurn(g, none);
    expect(affinityOf(g, findUnit(g, c.uid)!)).toBe(3);
    expect(baseOf(g, findUnit(g, c.uid)!)).toBe(5);
  });
});

describe('vittoria', () => {
  it('2 rioni su 3; rione pari di nessuno; poi totale; poi pareggio', () => {
    const big = mk('BIG', 1, 5);
    const db = dbWith([big]);
    let g = game(db);
    place(g, 0, 0, 'BIG');
    place(g, 0, 1, 'N01');
    place(g, 1, 2, 'BIG');
    let r = zoneResult(g);
    expect(r.winner).toBe(0);
    expect(r.reason).toBe('zones');

    g = game(db);
    place(g, 0, 0, 'BIG');
    place(g, 1, 0, 'BIG');
    place(g, 0, 1, 'BIG');
    place(g, 1, 2, 'N13');
    r = zoneResult(g);
    expect(r.zones).toEqual([null, 0, 1]);
    expect(r.winner).toBe(0);
    expect(r.reason).toBe('total');

    g = game(db);
    place(g, 0, 0, 'N01');
    place(g, 1, 1, 'N13');
    r = zoneResult(g);
    expect(r.winner).toBeNull();
    expect(r.reason).toBe('draw');
  });

  it('la partita finisce dopo il turno 6', () => {
    const g = game(dbWith());
    for (let i = 0; i < 6; i++) playTurn(g, none);
    expect(g.s.phase).toBe('over');
    expect(g.s.turn).toBe(6);
  });
});

describe('anti-catena', () => {
  it('due carte che reagiscono l’una all’altra si fermano', () => {
    const ping = mk('PNG', 1, 1, [e('give', { target: 'own_random_here', amount: 1 }, { on: 'self_gained' })]);
    const db = dbWith([ping]);
    const g = game(db);
    const a = place(g, 0, 0, 'PNG');
    place(g, 0, 0, 'PNG');
    a.bonus += 1;
    emit(g, { type: 'gained', unit: a, amount: 1, by: 0, zone: 0, side: 0 });
    const total = computeBoard(g).totals[0][0];
    expect(total).toBeLessThan(10);
  });

  it('due carte «quando giochi un’altra carta» non si inseguono', () => {
    const echo = mk('ECH', 1, 1, [e('tokens', { n: 1, pres: 1, where: 'random', side: 'own', name: 'Gregario' }, { on: 'own_play_any' })]);
    const db = dbWith([echo]);
    const g = game(db);
    place(g, 0, 0, 'ECH');
    place(g, 0, 1, 'ECH');
    const p = playFromHand(g, 0, 'N25', 2);
    resolveTurn(g, [[p], []]);
    expect(g.s.units.filter((u) => u.side === 0).length).toBeLessThanOrEqual(12);
  });
});

describe('determinismo', () => {
  it('stessa preparazione, stesso seme, stesse giocate → stesso stato finale', () => {
    const { cards } = catalogWith();
    const db = buildDb(cards, THREATS);
    const deckA = cards.slice(0, 12).map((c) => c.code);
    const deckB = cards.slice(30, 42).map((c) => c.code);
    const a = playMatch(db, [deckA, deckB], 77);
    const b = playMatch(db, [deckA, deckB], 77);
    expect(JSON.stringify(a.g.s)).toBe(JSON.stringify(b.g.s));
    expect(a.result).toEqual(b.result);
  });
});

describe('vista', () => {
  it('non contiene mai mano, mazzo, Imprevisti coperti né carte coperte dell’avversario', () => {
    const cover = mk('COV', 1, 1, [e('o_cover', {})]);
    const secret = mk('SECRET_X', 1, 7);
    const db = dbWith([cover, secret]);
    const g = game(db);
    place(g, 1, 0, 'COV');
    place(g, 1, 0, 'SECRET_X');
    const v = buildView(g, 0);
    const json = JSON.stringify(v);
    for (const h of g.s.sides[1].hand) expect(json).not.toContain(`"${h.code}"`);
    for (const d of g.s.sides[1].deck) expect(json).not.toContain(`"${d}"`);
    expect(json).not.toContain('SECRET_X');
    expect(v.zones[1].threat).toBeNull();
    expect(v.zones[2].threat).toBeNull();
    expect(v.zones[0].hiddenFoe).toBe(true);
    expect(v.zones[0].totals[1]).toBe(1); // solo la carta che copre
    expect(v.zones[0].leader).toBe('?');
    // A fine partita si scopre tutto.
    for (let i = 0; i < 6; i++) playTurn(g, none);
    expect(JSON.stringify(buildView(g, 0))).toContain('SECRET_X');
  });
});

function e(template: string, params: Record<string, number | string>, extra: object = {}) {
  return { template, params, ...extra };
}
