// Le 58 carte personalizzate dell'Excel messe nel catalogo (C103–C121, B103–B122, V103–V122).
// 30 hanno la stessa ricetta di exact-cards.data.ts, provata in exact-cards.test.ts e exact-cards2.test.ts;
// qui si controlla che nel catalogo siano rimaste uguali, e si provano in partita le altre 28.
import { describe, expect, it } from 'vitest';
import { CARDS } from '../src/data/catalog';
import { addToHand, addToken, changePresence, computeBoard, discardFromHand, eliminate } from '../src/engine/core';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { botDeckFor } from '../src/engine/bot';
import { handCostAnywhere, resolveTurn, startTurn } from '../src/engine/game';
import type { CardDef, EffectSpec, G, Side, Unit } from '../src/engine/types';
import { EXACT } from './exact-cards.data';
import { dbWith, flat, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
/** Senza affinità: qui contano solo gli effetti. */
const PLAIN = CARDS.map((c) => ({ ...c, stats: flat() }));
const MORE: CardDef[] = [mk('A2', 1, 2), mk('A4', 2, 4), mk('A9', 5, 9), mk('FX', 6, 3, [e('give', { target: 'self', amount: 1 }, { on: 'startTurn' })])];
const DB = dbWith([...PLAIN, ...MORE]);
function table(seed = 1) {
  const g = game(DB, { seed });
  for (const sd of g.s.sides) sd.hand = [];
  return g;
}
const P = (g: G, u: Unit) => computeBoard(g).pres.get(u.uid);
const all = (g: G, code: string, side: Side = 0) => g.s.units.filter((u) => u.code === code && u.side === side);
const find = (g: G, code: string, side: Side = 0) => all(g, code, side).at(-1)!;
const codes = (g: G, side: Side = 0) => g.s.sides[side].hand.map((h) => h.code);
/** Gioca una carta; old: era in mano da prima (non «appena pescata»). */
function play(g: G, code: string, zone = 1, old = false) {
  const p = playFromHand(g, 0, code, zone);
  if (old) g.s.sides[0].hand.find((h) => h.hid === p.hid)!.drawnTurn = g.s.turn - 3;
  resolveTurn(g, [[p], []]);
}
/** Passa un turno intero, attivando le carte indicate. */
function turn(g: G, acts: number[] = []) {
  startTurn(g);
  g.s.sides[0].charge = 99;
  resolveTurn(g, [[], []], [acts, []]);
}
const act = (g: G, u: Unit) => {
  u.arrivedTurn = -1;
  g.s.sides[0].charge = 99;
  resolveTurn(g, [[], []], [[u.uid], []]);
};
/** Gioca una carta creata (senza effetti). */
function playCreated(g: G, zone = 2) {
  const h = addToHand(g, 0, 'A2', { created: true })!;
  g.s.sides[0].charge = 99;
  resolveTurn(g, [[{ hid: h.hid, zone }], []]);
}

describe('le 30 carte già provate sono uguali anche nel catalogo', () => {
  const MAP: Record<string, string> = {
    X01: 'V103', X02: 'B105', X03: 'B107', X04: 'B109', X05: 'B110', X06: 'V106', X07: 'V107', X08: 'B111', X09: 'C113', X10: 'V109', X11: 'V110',
    X12: 'V115', X13: 'B115', X14: 'V116', X15: 'B114', X16: 'V112', X17: 'V119', X18: 'C116', X19: 'C120', X20: 'C121', X21: 'V122', X22: 'V113',
    X23: 'C110', X24: 'C109', X25: 'C108', X26: 'C107', X27: 'B108', X28: 'C104', X29: 'C111', X30: 'V117', X31: 'C118',
  };
  it('stessi effetti, Costo, Influenza e tipo', () => {
    expect(EXACT.map((c) => c.code)).toEqual(Object.keys(MAP));
    for (const x of EXACT) {
      const c = CARDS.find((k) => k.code === MAP[x.code])!;
      const fx = JSON.parse(JSON.stringify(x.effects).replace(/"X\d\d"/g, (m) => `"${MAP[m.slice(1, 4)]}"`));
      expect(c.effects, `${x.code} → ${c.code}`).toEqual(fx);
      expect([c.cost, c.presence, c.kind], c.code).toEqual([x.cost, x.presence, x.kind]);
    }
  });
});

describe('le altre 28 carte in partita', () => {
  it('B103: sposta tutte le carte e prende +1 per ognuna', () => {
    const g = table();
    for (const z of [0, 2]) for (const s of [0, 1] as Side[]) place(g, s, z, 'A2');
    const where = new Map(g.s.units.map((u) => [u.uid, u.zone]));
    play(g, 'B103');
    for (const [uid, z] of where) expect(g.s.units.find((u) => u.uid === uid)!.zone).not.toBe(z);
    expect(P(g, find(g, 'B103'))).toBe(5 + 4);
  });
  it('C103: scartata dà B104 in mano; eliminata lascia C104 al suo posto', () => {
    const g = table();
    const h = hand(g, 0, 'C103');
    discardFromHand(g, 0, h.hid, 0);
    expect(codes(g)).toEqual(['B104']);
    expect(g.s.sides[0].discard).toContain('C103');
    const u = place(g, 0, 2, 'C103');
    eliminate(g, u, 1);
    expect(all(g, 'C103')).toEqual([]);
    expect(find(g, 'C104').zone).toBe(2);
  });
  it('B104: elimina solo una carta avversaria indebolita qui', () => {
    const g = table();
    const [ok, weak] = [place(g, 1, 1, 'A2'), place(g, 1, 1, 'A9')];
    changePresence(g, weak, -1, 0);
    changePresence(g, place(g, 1, 0, 'A9'), -1, 0);
    play(g, 'B104');
    expect(g.s.units.includes(weak)).toBe(false);
    expect(g.s.units.includes(ok)).toBe(true);
    expect(all(g, 'A9', 1).length).toBe(1);
  });
  it('V104: +1 per ogni altra tua carta senza effetto', () => {
    const g = table();
    place(g, 0, 0, 'A2');
    place(g, 0, 2, 'A4');
    place(g, 0, 2, 'FX');
    place(g, 1, 2, 'A2');
    expect(P(g, place(g, 0, 1, 'V104'))).toBe(4);
  });
  it('V105: per ognuno la prima carta del suo mazzo, dalla sua parte', () => {
    const g = table();
    const tops = g.s.sides.map((sd) => sd.deck[0]);
    play(g, 'V105');
    for (const s of [0, 1] as Side[]) {
      expect(all(g, tops[s], s).length).toBe(1);
      expect(g.s.sides[s].deck).not.toContain(tops[s]);
    }
  });
  it('B106: eliminata si rigenera in un altro rione e dà una copia in mano', () => {
    const g = table();
    eliminate(g, place(g, 0, 1, 'B106'), 1);
    expect(all(g, 'B106').length).toBe(1);
    expect(find(g, 'B106').zone).not.toBe(1);
    expect(codes(g)).toEqual(['B106']);
  });
  it('C105: una Scheggia da 0 per parte', () => {
    const g = table();
    play(g, 'C105');
    for (const s of [0, 1]) expect(g.s.units.filter((u) => u.side === s && !u.code && u.zone === 1).map((u) => P(g, u))).toEqual([0]);
  });
  it('C106: torna nel mazzo e la prossima pescata costa 2 in meno; appena pescata costa 1 in meno', () => {
    const g = table();
    const h = hand(g, 0, 'C106');
    expect(handCostAnywhere(g, 0, h)).toBe(1);
    h.drawnTurn = g.s.turn - 2;
    expect(handCostAnywhere(g, 0, h)).toBe(2);
    g.s.sides[0].hand = [];
    g.s.sides[0].deck = Array.from({ length: 6 }, () => 'A9');
    const n = g.s.sides[0].deck.length;
    act(g, place(g, 0, 1, 'C106'));
    expect(all(g, 'C106')).toEqual([]);
    expect(g.s.sides[0].deck.length).toBe(n + 1);
    expect(g.s.sides[0].deck).toContain('C106');
    const next = g.s.sides[0].deck[0];
    startTurn(g);
    expect(g.s.sides[0].hand.map((x) => [x.code, x.costMod])).toEqual([[next, -2]]);
  });
  it('C112: un +1 per ogni carta avversaria indebolita', () => {
    const g = table();
    place(g, 0, 0, 'A2');
    for (const z of [0, 1]) changePresence(g, place(g, 1, z, 'A9'), -1, 0);
    place(g, 1, 2, 'A9');
    play(g, 'C112');
    expect(P(g, find(g, 'A2'))).toBe(4);
  });
  it('V108: porta di qua la più forte e lascia un’Ombra con 6 in meno', () => {
    const g = table();
    place(g, 1, 1, 'A2');
    const big = place(g, 1, 1, 'A9');
    act(g, place(g, 0, 1, 'V108'));
    expect(big.side).toBe(0);
    const ghost = g.s.units.find((u) => u.side === 1 && !u.code)!;
    expect([ghost.zone, P(g, ghost)]).toEqual([1, 3]);
  });
  it('B112: +1 a un’altra tua carta solo quando l’avversario gioca in seconda linea', () => {
    const g = table();
    place(g, 0, 0, 'A2');
    place(g, 0, 1, 'B112');
    const foe = (n: number) => resolveTurn(g, [[], Array.from({ length: n }, () => playFromHand(g, 1, 'A2', 1))]);
    foe(2);
    expect(P(g, find(g, 'A2'))).toBe(2);
    foe(1);
    expect(P(g, find(g, 'A2'))).toBe(3);
  });
  it('V111: +2 a sé e a un’altra; torna nel mazzo il turno dopo solo se appena pescata', () => {
    for (const old of [false, true]) {
      const g = table();
      place(g, 0, 0, 'A2');
      play(g, 'V111', 1, old);
      expect([P(g, find(g, 'V111')), P(g, find(g, 'A2'))]).toEqual([3, 4]);
      turn(g);
      expect(all(g, 'V111').length).toBe(old ? 1 : 0);
      expect(g.s.sides[0].deck.includes('V111') || codes(g).includes('V111')).toBe(!old);
    }
  });
  it('B113: elimina una carta più debole qui, prende +1 e si sposta; altrimenti resta', () => {
    const g = table();
    place(g, 1, 1, 'A9');
    play(g, 'B113');
    expect([P(g, find(g, 'B113')), find(g, 'B113').zone]).toEqual([3, 1]);
    place(g, 0, 1, 'A2');
    turn(g);
    expect(all(g, 'A2')).toEqual([]);
    expect(P(g, find(g, 'B113'))).toBe(4);
    expect(find(g, 'B113').zone).not.toBe(1);
  });
  it('B116: due copie senza effetto; con «Attiva» prendono solo l’Influenza guadagnata', () => {
    const g = table();
    play(g, 'B116');
    const main = all(g, 'B116').find((u) => u.zone === 1)!;
    const twins = all(g, 'B116').filter((u) => u !== main);
    expect(twins.map((u) => [u.zone, u.silenced]).sort()).toEqual([[0, true], [2, true]]);
    changePresence(g, main, 3, 0);
    act(g, main);
    expect(twins.map((u) => P(g, u))).toEqual([5, 5]);
    expect(P(g, main)).toBe(5);
  });
  it('C114: una carta da 3 e una da 4 con +2; appena pescata, anche 2 Costo in meno', () => {
    for (const old of [false, true]) {
      const g = table();
      play(g, 'C114', 1, old);
      expect(g.s.sides[0].hand.map((h) => [DB.cards[h.code].cost, h.costMod, h.presMod, DB.cards[h.code].kind])).toEqual([3, 4].map((n) => [n, old ? 0 : -2, 2, undefined]));
    }
  });
  it('V114: dà V112; appena pescata pesca una carta «appena pescata»', () => {
    for (const old of [false, true]) {
      const g = table();
      g.s.sides[0].deck.push('B119');
      play(g, 'V114', 1, old);
      expect(codes(g)).toEqual(old ? ['V112'] : ['V112', 'B119']);
    }
  });
  it('C115: davanti +2 per ogni turno iniziato in testa; dietro l’Influenza della creata più costosa', () => {
    const g = table();
    g.s.sides[0].ledStarts = 2;
    play(g, 'C115');
    expect(P(g, find(g, 'C115'))).toBe(4 + 4);
    const h = table();
    place(h, 0, 1, 'A9');
    place(h, 0, 1, 'A2');
    for (const c of ['A4', 'A2']) changePresence(h, Object.assign(place(h, 0, 0, c), {}), 1, 0);
    for (const u of h.s.units) if (u.zone === 0) u.data.created = 1;
    const luck = JSON.stringify(h.s.units.map((u) => u.data));
    play(h, 'C115');
    expect(P(h, find(h, 'C115'))).toBe(4 + 5);
    // Nessun trucco: la carta copiata non cambia.
    expect(JSON.stringify(h.s.units.filter((u) => u.code !== 'C115').map((u) => u.data))).toBe(luck);
  });
  it('B117: ruba tutta l’Influenza guadagnata dalla più costosa; appena pescata le toglie anche il testo', () => {
    for (const old of [false, true]) {
      const g = table();
      const rich = place(g, 1, 1, 'FX');
      changePresence(g, rich, 4, 1);
      const cheap = place(g, 1, 1, 'A9');
      changePresence(g, cheap, 5, 1);
      play(g, 'B117', 1, old);
      expect([P(g, find(g, 'B117')), P(g, rich), P(g, cheap)]).toEqual([5, 3, 14]);
      expect(rich.silenced).toBe(!old);
    }
  });
  it('B117: conta anche l’Influenza guadagnata in mano, e senza guadagni non ruba niente', () => {
    const g = table();
    const h = addToHand(g, 1, 'A9', { presMod: 3 })!;
    g.s.sides[1].charge = 99;
    resolveTurn(g, [[], [{ hid: h.hid, zone: 1 }]]);
    play(g, 'B117', 1, true);
    expect([P(g, find(g, 'B117')), P(g, find(g, 'A9', 1))]).toEqual([4, 9]);
    const g2 = table();
    place(g2, 1, 1, 'A9');
    play(g2, 'B117');
    expect([P(g2, find(g2, 'B117')), find(g2, 'A9', 1).silenced]).toEqual([1, true]);
  });
  it('B118: +2 a B119 ovunque, +1 a un’altra carta qui che non è B119', () => {
    const g = table();
    place(g, 0, 1, 'B119');
    place(g, 0, 1, 'A2');
    play(g, 'B118');
    expect([P(g, find(g, 'B119')), P(g, find(g, 'A2'))]).toEqual([4, 3]);
    const g2 = table();
    place(g2, 0, 1, 'B119');
    play(g2, 'B118');
    expect(P(g2, find(g2, 'B119'))).toBe(4);
  });
  it('B119: un martello, o due se appena pescata', () => {
    for (const old of [false, true]) {
      const g = table();
      play(g, 'B119', 1, old);
      expect(codes(g)).toEqual(old ? ['B118'] : ['B118', 'B118']);
    }
  });
  it('B120: ruba 1 dalla mano a ogni carta creata; lo sconto vale anche nei turni dopo, solo se appena pescata', () => {
    for (const old of [false, true]) {
      const g = table();
      play(g, 'B120', 1, old);
      startTurn(g);
      startTurn(g);
      for (const sd of g.s.sides) sd.hand = [];
      const theirs = hand(g, 1, 'A9');
      const mine = hand(g, 0, 'A9');
      playCreated(g);
      expect([theirs.presMod, P(g, find(g, 'B120')), mine.costMod]).toEqual([-1, 3, old ? 0 : -1]);
    }
  });
  it('V118: +2 negli altri rioni; con una creata qui, se appena pescata, +4 anche nei turni dopo', () => {
    for (const old of [false, true]) {
      const g = table();
      play(g, 'V118', 1, old);
      const tot = () => computeBoard(g).totals.map((t) => t[0]);
      expect(tot()).toEqual([2, 0, 2]);
      addToken(g, 0, 1, 'Scheggia', 0);
      startTurn(g);
      expect(tot()).toEqual(old ? [2, 0, 2] : [4, 0, 4]);
    }
  });
  it('B121: a fine turno +1 con una carta creata, −1 senza; appena pescata sempre +1', () => {
    for (const old of [false, true]) {
      const g = table();
      play(g, 'B121', 1, old);
      expect(P(g, find(g, 'B121'))).toBe(old ? 6 : 8);
      startTurn(g);
      playCreated(g);
      expect(P(g, find(g, 'B121'))).toBe(old ? 7 : 9);
      turn(g);
      expect(P(g, find(g, 'B121'))).toBe(old ? 6 : 10);
    }
  });
  it('C117: Ritardo (4), sposta tutte le carte più deboli qui, di chiunque', () => {
    const g = table();
    play(g, 'C117');
    addToken(g, 0, 1, 'Scheggia', 1);
    addToken(g, 1, 1, 'Scheggia', 0);
    const big = place(g, 1, 1, 'A9');
    const small = () => g.s.units.filter((u) => !u.code).map((u) => u.zone);
    for (let i = 0; i < 3; i++) turn(g);
    expect(small()).toEqual([1, 1]);
    turn(g);
    expect(g.s.turn).toBe(5);
    expect(small().every((z) => z !== 1)).toBe(true);
    expect(big.zone).toBe(1);
  });
  it('V121: Ritardo (2), si elimina e riporta qui un’altra carta persa; mai sé stessa', () => {
    const g = table();
    eliminate(g, place(g, 0, 2, 'A9'), 1);
    play(g, 'V121', 0);
    turn(g);
    expect(all(g, 'V121').length).toBe(1);
    turn(g);
    expect(all(g, 'V121')).toEqual([]);
    expect(find(g, 'A9').zone).toBe(0);
    expect(g.s.sides[0].eliminated).toEqual(['V121']);
    // Senza altre carte perse: si elimina e basta.
    const g2 = table();
    play(g2, 'V121', 0);
    turn(g2);
    turn(g2);
    expect(all(g2, 'V121')).toEqual([]);
    expect(g2.s.sides[0].eliminated).toEqual(['V121']);
  });
  it('C119: un Uovo in ogni rione', () => {
    const g = table();
    play(g, 'C119');
    expect(all(g, 'V121').map((u) => u.zone).sort()).toEqual([0, 1, 2]);
  });
  it('C119: le Uova messe in gioco si schiudono dopo due turni, ognuna nel suo rione', () => {
    const g = table();
    for (const c of ['A9', 'A4', 'A2']) eliminate(g, place(g, 0, 1, c), 1);
    play(g, 'C119');
    turn(g);
    expect(all(g, 'V121').length).toBe(3);
    turn(g);
    expect(all(g, 'V121')).toEqual([]);
    const back = g.s.units.filter((u) => u.side === 0 && u.code !== 'C119');
    expect(back.map((u) => u.zone).sort()).toEqual([0, 1, 2]);
  });
  it('V116: se elimina una carta resta dov’è senza crescere; se non può, +3 e si sposta', () => {
    const g = table();
    place(g, 1, 1, 'A9');
    addToken(g, 1, 1, 'Scheggia', 1);
    play(g, 'V116');
    expect(g.s.units.some((u) => !u.code)).toBe(false);
    expect([P(g, find(g, 'V116')), find(g, 'V116').zone]).toEqual([2, 1]);
    turn(g);
    expect(P(g, find(g, 'V116'))).toBe(5);
    expect(find(g, 'V116').zone).not.toBe(1);
  });
  it('V120: Ritardo (3), elimina la più debole in gioco e fa scartare la più debole in mano', () => {
    const g = table();
    const [weak, big] = [place(g, 1, 0, 'A2'), place(g, 1, 1, 'A9')];
    play(g, 'V120');
    turn(g);
    turn(g);
    expect(g.s.units.includes(weak)).toBe(true);
    g.s.sides[1].hand = [];
    g.s.sides[1].deck = [];
    hand(g, 1, 'A9');
    hand(g, 1, 'A2');
    turn(g);
    expect([g.s.units.includes(weak), g.s.units.includes(big)]).toEqual([false, true]);
    expect(codes(g, 1)).toEqual(['A9']);
  });
  it('B122: Ritardo (3), −2 alle carte avversarie qui', () => {
    const g = table();
    const [here, away] = [place(g, 1, 1, 'A9'), place(g, 1, 0, 'A9')];
    play(g, 'B122');
    turn(g);
    turn(g);
    expect(P(g, here)).toBe(9);
    turn(g);
    expect([P(g, here), P(g, away)]).toEqual([7, 9]);
  });
});

describe('le scelte nuove dell’EDITOR usate da queste carte', () => {
  const text = (...fx: EffectSpec[]) => {
    expect(validateEffects(fx)).toBeNull();
    return cardPlainText(mk('X', 1, 1, fx));
  };
  it('testi leggibili', () => {
    expect(text(e('steal_pres', { target: 'foe_strongest_here', how: 'gained' }))).toContain("Ruba tutta l'Influenza guadagnata (oltre a quella scritta) alla carta avversaria più forte qui");
    expect(text(e('deck_add', { what: 'this' }))).toContain('Questa carta torna nel tuo mazzo');
    expect(text(e('d_action', { what: 'add_card', code: 'C01' }))).toContain('Aggiunge alla tua mano «Lampionaia».');
    expect(text(e('give', { target: 'own_all', tf: 'not_named', tfc: 'C01', amount: 1 }))).toContain('che non si chiamano «Lampionaia»');
    expect(text(e('deck_draw', { which: 'random', df: 'quick' }))).toContain('con un effetto «appena pescata»');
    expect(text(e('eliminate', { target: 'self' }))).toContain('Elimina questa carta.');
  });
  it('una carta creata resta creata anche quando torna nel mazzo', () => {
    const g = table();
    const u = place(g, 0, 1, 'C106');
    u.data.created = 1;
    act(g, u);
    expect(g.s.sides[0].deck.filter((c) => c === 'C106').length).toBe(1);
    expect(g.s.sides[0].createdDeck).toContain('C106');
  });
  it('il bot non mette nel mazzo una carta che non può mai giocare', () => {
    const mine = ['C19', 'C20', 'B19', 'B20', 'V19', 'V20', 'C107', 'C111', 'B111', 'B115', 'B117', 'C113'];
    for (let s = 0; s < 300; s++) expect(botDeckFor(DB, mine, s)).not.toContain('B103');
  });
});
