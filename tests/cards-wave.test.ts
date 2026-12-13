import { describe, expect, it } from 'vitest';
import { computeBoard, discardFromHand, eliminate, findUnit } from '../src/engine/core';
import { createGame, handCostAnywhere, playTurn, resolveTurn, validatePlays } from '../src/engine/game';
import { CARDS } from '../src/data/cards';
import type { G, Play, Side } from '../src/engine/types';
import { DECK_A, DECK_B, FIXED_THREATS, dbWith, game, hand, place, playFromHand } from './helpers';

// Le 36 carte dell'ultima ondata, giocate con le loro regole vere del catalogo.
const db = dbWith(CARDS);
const none: [Play[], Play[]] = [[], []];

const unit = (g: G, code: string, side: Side) => g.s.units.find((u) => u.code === code && u.side === side)!;
const presOf = (g: G, code: string, side: Side) => computeBoard(g).pres.get(unit(g, code, side).uid);
const play = (g: G, side: Side, code: string, zone: number) => {
  const p = playFromHand(g, side, code, zone);
  resolveTurn(g, side === 0 ? [[p], []] : [[], [p]]);
};

describe('ondata nuova: effetti e inneschi che prima non avevano carte', () => {
  it('Gonfaloniera raddoppia anche il «+3 al totale» della Muratrice', () => {
    const g = game(db);
    place(g, 0, 1, 'C53');
    expect(computeBoard(g).totals[1][0]).toBe(2 + 3);
    place(g, 0, 1, 'C59');
    expect(computeBoard(g).totals[1][0]).toBe(2 + 4 + 6);
  });

  it('Veterana Testarda eliminata torna in mano', () => {
    const g = game(db);
    const u = place(g, 0, 1, 'C56');
    eliminate(g, u, 1);
    expect(g.s.sides[0].hand.some((h) => h.code === 'C56')).toBe(true);
    expect(g.s.sides[0].eliminated).not.toContain('C56');
  });

  it('Rigattiere scarta la carta più economica e prende +2', () => {
    const g = game(db);
    const before = g.s.sides[0].hand.length;
    play(g, 0, 'B56', 1);
    expect(g.s.sides[0].hand.length).toBe(before - 1);
    expect(g.s.sides[0].discard.length).toBe(1);
    expect(presOf(g, 'B56', 0)).toBe(6);
  });

  it('Ombra Ricorrente scartata entra in gioco da sola', () => {
    const g = game(db);
    const h = hand(g, 0, 'B57');
    discardFromHand(g, 0, h.hid, 0);
    expect(unit(g, 'B57', 0)).toBeDefined();
    expect(g.s.sides[0].discard).not.toContain('B57');
  });

  it('Portinaia rimanda in mano e incassa +2 per il ritorno', () => {
    const g = game(db);
    place(g, 1, 1, 'N13');
    play(g, 0, 'V59', 1);
    expect(g.s.units.some((u) => u.code === 'N13')).toBe(false);
    expect(g.s.sides[1].hand.some((h) => h.code === 'N13')).toBe(true);
    expect(presOf(g, 'V59', 0)).toBe(5);
  });

  it('Maestra delle Insegne: il suo +2 passa +1 alle altre carte qui', () => {
    const g = game(db);
    place(g, 0, 1, 'N01');
    play(g, 0, 'C62', 1);
    expect(presOf(g, 'C62', 0)).toBe(10);
    expect(presOf(g, 'N01', 0)).toBe(2);
  });

  it('Rapitore di Reclute mette in gioco dalla tua parte una carta del mazzo avversario', () => {
    const g = game(db);
    const foeDeck = g.s.sides[1].deck.length;
    play(g, 0, 'B63', 1);
    expect(g.s.sides[1].deck.length).toBe(foeDeck - 1);
    expect(g.s.units.filter((u) => u.side === 0 && u.zone === 1).length).toBe(2);
  });

  it('Notaio del Nulla: le carte avversarie qui valgono 0', () => {
    const g = game(db);
    place(g, 1, 1, 'N13');
    place(g, 0, 1, 'B62');
    expect(presOf(g, 'N13', 1)).toBe(0);
    // Da solo non vince il rione (vale 0 anche lui): serve almeno un’altra tua carta.
    expect(computeBoard(g).leader[1]).toBeNull();
    place(g, 0, 1, 'N01');
    expect(computeBoard(g).leader[1]).toBe(0);
  });

  it('Saltimbanco si sposta da solo e prende +2', () => {
    const g = game(db);
    play(g, 0, 'V52', 0);
    const u = unit(g, 'V52', 0);
    playTurn(g, none);
    playTurn(g, none, [[], []], [[{ uid: u.uid, zone: 2 }], []]);
    expect(findUnit(g, u.uid)!.zone).toBe(2);
    expect(presOf(g, 'V52', 0)).toBe(4);
  });

  it('Araldo dell’Alba parte sempre nella mano iniziale', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const deck = [...DECK_A.slice(0, 11), 'C51'];
      const g = createGame(db, { decks: [deck, DECK_B], seed, threatIds: FIXED_THREATS });
      expect(g.s.sides[0].hand.some((h) => h.code === 'C51')).toBe(true);
    }
  });

  it('Cavaliera dell’Ultima Ora costa 3 quando conduci meno rioni', () => {
    const g = game(db);
    const h = hand(g, 0, 'C60');
    expect(handCostAnywhere(g, 0, h)).toBe(5);
    place(g, 1, 0, 'N13');
    expect(handCostAnywhere(g, 0, h)).toBe(3);
  });

  it('Banchiera di Strada dà un Dado in più a ogni inizio turno', () => {
    const g = game(db);
    play(g, 0, 'V54', 1);
    playTurn(g, none);
    expect(g.s.sides[0].charge).toBe(g.s.sides[1].charge + 1);
  });

  it('Signora dei Crocicchi chiude i rioni vicini alle carte piccole', () => {
    const g = game(db);
    play(g, 0, 'V61', 1);
    playTurn(g, none);
    const small = hand(g, 1, 'N14');
    const big = hand(g, 1, 'B57');
    g.s.sides[1].charge = 9;
    expect(validatePlays(g, 1, [{ hid: small.hid, zone: 0 }])).not.toBeNull();
    expect(validatePlays(g, 1, [{ hid: small.hid, zone: 2 }])).not.toBeNull();
    expect(validatePlays(g, 1, [{ hid: small.hid, zone: 1 }])).toBeNull();
    expect(validatePlays(g, 1, [{ hid: big.hid, zone: 0 }])).toBeNull();
    playTurn(g, none);
    expect(validatePlays(g, 1, [{ hid: small.hid, zone: 0 }])).toBeNull();
  });
});
