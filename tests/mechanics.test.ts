import { describe, expect, it } from 'vitest';
import { computeBoard, findUnit, isFrontLine, putIntoPlay } from '../src/engine/core';
import { canMoveNow, playTurn, resolveTurn, startTurn, validatePlays } from '../src/engine/game';
import { newMatch, replay } from '../src/engine/match';
import { buildView } from '../src/engine/view';
import { CARDS } from '../src/data/cards';
import { THREATS } from '../src/data/threats';
import { STARTER_DECK } from '../src/data/catalog';
import type { EffectSpec, G, Play, Side } from '../src/engine/types';
import { DECK_A, DECK_B, dbWith, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const none: [Play[], Play[]] = [[], []];

/** Tavolo di prova: A ha N01 (1) nel rione 2; B ha BIG (6) e N13 (1) nel rione 2, MID (4) nel rione 1. */
function table(fx: EffectSpec[], more: ReturnType<typeof mk>[] = []) {
  const db = dbWith([mk('FX', 1, 3, fx), mk('BIG', 1, 6), mk('MID', 1, 4), ...more]);
  const g = game(db);
  place(g, 0, 1, 'N01');
  place(g, 1, 1, 'BIG');
  place(g, 1, 1, 'N13');
  place(g, 1, 0, 'MID');
  return g;
}
const playFx = (g: G, zone = 1, side: Side = 0) => {
  const p = playFromHand(g, side, 'FX', zone);
  resolveTurn(g, side === 0 ? [[p], []] : [[], [p]]);
};
const presOf = (g: G, code: string, side: Side) => {
  const b = computeBoard(g);
  const u = g.s.units.find((x) => (x.code ?? x.name) === code && x.side === side);
  return u ? b.pres.get(u.uid) : undefined;
};

describe('Influenza impostata, copiata, scambiata, rubata, divisa', () => {
  it('Imposta: la carta avversaria più forte qui scende a 3; «scritta» toglie i bonus', () => {
    let g = table([e('set_pres', { target: 'foe_strongest_here', mode: 'set', n: 3 })]);
    playFx(g);
    expect(presOf(g, 'BIG', 1)).toBe(3);
    g = table([e('set_pres', { target: 'own_strongest_here', mode: 'base' })]);
    g.s.units.find((u) => u.code === 'N01')!.bonus = 4;
    playFx(g);
    expect(presOf(g, 'N01', 0)).toBe(1);
  });

  it('Copia: prende la stessa Influenza della carta più forte qui (di chiunque)', () => {
    const g = table([e('copy_pres', { source: 'any_strongest_here', mode: 'equal' })]);
    playFx(g);
    expect(presOf(g, 'FX', 0)).toBe(6);
  });

  it('Scambia: le due carte si scambiano l’Influenza', () => {
    const g = table([e('swap_pres', { target: 'foe_strongest_here' })]);
    playFx(g);
    expect(presOf(g, 'FX', 0)).toBe(6);
    expect(presOf(g, 'BIG', 1)).toBe(3);
  });

  it('Ruba: prende solo quanto toglie davvero e lo dà alla carta indicata', () => {
    let g = table([e('steal_pres', { target: 'foe_strongest_here', amount: 2, to: 'self' })]);
    playFx(g);
    expect(presOf(g, 'BIG', 1)).toBe(4);
    expect(presOf(g, 'FX', 0)).toBe(5);
    g = table([e('steal_pres', { target: 'foe_weakest_here', amount: 3, to: 'own_weakest_here' })]);
    playFx(g);
    expect(presOf(g, 'N13', 1)).toBe(0);
    expect(presOf(g, 'N01', 0)).toBe(2); // N13 aveva solo 1
  });

  it('Divide: dà tutta la sua Influenza alle tue altre carte qui e resta a 0', () => {
    const g = table([e('spread_pres', { to: 'own_all_here' })]);
    playFx(g);
    expect(presOf(g, 'FX', 0)).toBe(0);
    expect(presOf(g, 'N01', 0)).toBe(4);
  });
});

describe('mano e mazzo', () => {
  it('Imposta il Costo della carta più costosa in mano; scambia Costo e Influenza', () => {
    let g = table([e('set_cost', { which: 'costly', side: 'own', mode: 'set', n: 1 })], [mk('EXP', 5, 9)]);
    const h = hand(g, 0, 'EXP');
    playFx(g);
    expect(5 + g.s.sides[0].hand.find((x) => x.hid === h.hid)!.costMod).toBe(1);
    g = table([e('set_cost', { which: 'costly', side: 'own', mode: 'swap' })], [mk('EXP', 5, 2)]);
    const h2 = hand(g, 0, 'EXP');
    playFx(g);
    const after = g.s.sides[0].hand.find((x) => x.hid === h2.hid)!;
    expect([5 + after.costMod, 2 + after.presMod]).toEqual([2, 5]);
  });

  it('Scarti dalla tua mano', () => {
    const g = table([e('discard_own', { n: 2, which: 'random' })]);
    const before = g.s.sides[0].hand.length;
    playFx(g);
    expect(g.s.sides[0].hand.length).toBe(before - 2);
    expect(g.s.sides[0].discard.length).toBe(2);
  });

  it('Toglie Dadi all’avversario nel prossimo turno', () => {
    const g = table([e('drain', { n: 1, when: 'next' })]);
    playFx(g);
    startTurn(g);
    expect(g.s.sides[1].charge).toBe(g.s.turn - 1);
    expect(g.s.sides[0].charge).toBe(g.s.turn);
  });

  it('Copie in mano e nel mazzo sono «create», e lo restano quando le peschi', () => {
    let g = table([e('copy_card', { source: 'foe_strongest_here', dest: 'hand' })]);
    playFx(g);
    const copy = g.s.sides[0].hand.find((h) => h.code === 'BIG')!;
    expect(copy.created).toBe(true);
    expect(buildView(g, 0).hand.find((h) => h.hid === copy.hid)!.created).toBe(true);

    g = table([e('deck_add', { what: 'self', n: 2, side: 'own', where: 'top' })]);
    playFx(g);
    expect(g.s.sides[0].deck.slice(0, 2)).toEqual(['FX', 'FX']);
    startTurn(g);
    const drawn = g.s.sides[0].hand[g.s.sides[0].hand.length - 1];
    expect([drawn.code, drawn.created]).toEqual(['FX', true]);
    expect(g.s.sides[0].createdDeck).toEqual(['FX']);
  });

  it('Riordina e consuma i mazzi', () => {
    let g = table([e('deck_order', { mode: 'top_costly' })], [mk('EXP', 5, 9)]);
    g.s.sides[0].deck.splice(3, 0, 'EXP');
    playFx(g);
    expect(g.s.sides[0].deck[0]).toBe('EXP');
    g = table([e('deck_order', { mode: 'mill_foe', n: 2 })]);
    const left = g.s.sides[1].deck.length;
    playFx(g);
    expect(g.s.sides[1].deck.length).toBe(left - 2);
    expect(g.s.sides[1].discard.length).toBe(2);
  });

  it('Inizio partita: copie nel tuo mazzo e Dadi in più nel primo turno', () => {
    const db = dbWith([mk('GSC', 1, 1, [e('gs_effect', { mode: 'copies', n: 2 })]), mk('GSD', 1, 1, [e('gs_effect', { mode: 'charge', n: 1 })])]);
    const g = game(db, { decks: [[...DECK_A.slice(0, 10), 'GSC', 'GSD'], DECK_B] });
    const all = [...g.s.sides[0].deck, ...g.s.sides[0].hand.map((h) => h.code)];
    expect(all.filter((c) => c === 'GSC').length).toBe(3);
    expect(all.length).toBe(14);
    expect(g.s.sides[0].charge).toBe(2);
  });
});

describe('tabellone', () => {
  it('Copia il testo: la carta ha anche il «Sempre» dell’altra', () => {
    const g = table([e('copy_fx', { source: 'own_strongest_here', mode: 'text' })], [mk('AUR', 1, 5, [e('o_buff', { scope: 'here', amount: 1 })])]);
    place(g, 0, 1, 'AUR');
    playFx(g);
    const fx = g.s.units.find((u) => u.code === 'FX')!;
    expect(fx.extra).toEqual(['AUR']);
    expect(presOf(g, 'N01', 0)).toBe(3); // +1 da AUR e +1 dal testo copiato
    expect(buildView(g, 0).zones[1].units[0].find((u) => u.uid === fx.uid)!.extra.map((x) => x.label)).toEqual(['AUR']);
  });

  it('Fa scattare come suo l’«All’arrivo» di un’altra carta', () => {
    const g = table([e('copy_fx', { source: 'own_strongest_here', mode: 'arrive' })], [mk('GRO', 1, 5, [e('give', { target: 'self', amount: 2 })])]);
    place(g, 0, 1, 'GRO');
    playFx(g);
    expect(presOf(g, 'FX', 0)).toBe(5);
    expect(presOf(g, 'GRO', 0)).toBe(5);
  });

  it('Copia in gioco: la copia entra qui senza «All’arrivo» ed è creata', () => {
    const g = table([e('copy_card', { source: 'foe_strongest_here', dest: 'here' })]);
    playFx(g);
    const copy = g.s.units.find((u) => u.code === 'BIG' && u.side === 0)!;
    expect(copy.zone).toBe(1);
    expect(copy.data.created).toBeTruthy();
  });

  it('Riporta in mano una tua carta con +2 Influenza', () => {
    const g = table([e('return_board', { target: 'own_weakest_here', presMod: 2 })]);
    playFx(g);
    expect(g.s.units.some((u) => u.code === 'N01')).toBe(false);
    expect(g.s.sides[0].hand.find((h) => h.code === 'N01')!.presMod).toBe(2);
  });

  it('Passa dalla parte dell’avversario', () => {
    const g = table([e('give_side', { target: 'self' })]);
    playFx(g);
    const fx = g.s.units.find((u) => u.code === 'FX')!;
    expect([fx.side, fx.owner]).toEqual([1, 0]);
  });

  it('Cambia l’Imprevisto di questo rione con uno di riserva', () => {
    const g = table([e('threat_change', { mode: 'replace', where: 'here' })]);
    const old = g.s.threats[1].id;
    const next = g.s.reserve[0].id;
    playFx(g);
    expect(g.s.threats[1].id).toBe(next);
    expect(g.s.reserve.some((t) => t.id === old)).toBe(true);
  });

  it('Ripete l’«All’arrivo» delle tue altre carte qui, senza ripetizioni a catena', () => {
    const db = dbWith([
      mk('GRO', 1, 1, [e('give', { target: 'self', amount: 2 })]),
      mk('REP', 1, 1, [e('repeat_arrive', { target: 'own_all_here' })]),
      mk('RE2', 1, 1, [e('repeat_arrive', { target: 'own_all_here' })]),
    ]);
    const g = game(db);
    place(g, 0, 0, 'GRO'); // senza «All'arrivo»
    place(g, 0, 0, 'RE2');
    const p = playFromHand(g, 0, 'REP', 0);
    resolveTurn(g, [[p], []]);
    expect(presOf(g, 'GRO', 0)).toBe(3); // una sola ripetizione: RE2 ripetuta non ripete a sua volta
  });

  it('«All’arrivo» due volte per le tue altre carte qui', () => {
    const db = dbWith([mk('DBL', 1, 1, [e('o_double_arrive')]), mk('GRO', 1, 1, [e('give', { target: 'self', amount: 2 })])]);
    const g = game(db);
    place(g, 0, 0, 'DBL');
    const p = playFromHand(g, 0, 'GRO', 0);
    resolveTurn(g, [[p], []]);
    expect(presOf(g, 'GRO', 0)).toBe(5);
  });

  it('Unione: prende Influenza e testo, l’altra carta esce dal gioco', () => {
    const g = table([e('fuse', { target: 'own_weakest_here', text: 'yes' })], [mk('AUR', 1, 2, [e('o_buff', { scope: 'here', amount: 1 })])]);
    place(g, 0, 1, 'AUR');
    place(g, 0, 1, 'N02');
    playFx(g);
    // la più debole è N01 (1) o N02 (1): una sola esce
    const left = g.s.units.filter((u) => u.side === 0 && u.zone === 1).map((u) => u.code);
    expect(left.length).toBe(3);
    expect(g.s.sides[0].exiled.length).toBe(1);
    // prende l'Influenza attuale dell'altra carta: 1 + 1 dal «Sempre» di AUR
    const fx = g.s.units.find((u) => u.code === 'FX')!;
    expect(fx.base + fx.bonus).toBe(5);
  });

  it('Orda: la prima crea la pedina in un altro rione, le altre la fanno crescere', () => {
    const db = dbWith([mk('HRD', 1, 1, [e('horde', { amount: 3 })])]);
    const g = game(db);
    let p = playFromHand(g, 0, 'HRD', 1);
    resolveTurn(g, [[p], []]);
    const orda = g.s.units.find((u) => !u.code && u.name === 'Orda')!;
    expect(orda.zone).not.toBe(1);
    expect(presOf(g, 'Orda', 0)).toBe(3);
    startTurn(g);
    p = playFromHand(g, 0, 'HRD', 2);
    resolveTurn(g, [[p], []]);
    expect(g.s.units.filter((u) => u.name === 'Orda').length).toBe(1);
    expect(presOf(g, 'Orda', 0)).toBe(6);
  });

  it('Scambia con la mano: torna in mano ed entra la carta più costosa, senza «All’arrivo»', () => {
    const g = table([e('swap_cards', { mode: 'hand_here' })], [mk('EXP', 5, 9, [e('give', { target: 'self', amount: 5 })])]);
    hand(g, 0, 'EXP');
    playFx(g);
    expect(g.s.units.some((u) => u.code === 'FX')).toBe(false);
    expect(g.s.sides[0].hand.some((h) => h.code === 'FX')).toBe(true);
    expect(presOf(g, 'EXP', 0)).toBe(9);
  });

  it('Porta qui un’altra tua carta', () => {
    const g = table([e('move_own', { target: 'own_random_any', dest: 'here' })]);
    place(g, 0, 2, 'N02');
    playFx(g, 0);
    // N01 o N02 arriva nel rione 1
    expect(g.s.units.filter((u) => u.side === 0 && u.zone === 0).length).toBe(2);
  });
});

describe('linee, carte create e turni', () => {
  it('Prima linea: le prime due carte arrivate; «davanti a questa» è nella stessa colonna', () => {
    const db = dbWith([mk('BCK', 1, 1, [e('give', { target: 'own_front', amount: 2 })]), mk('FRT', 1, 1, [e('o_cond', { amount: 3, cond: 'front_line' })])]);
    const g = game(db);
    const a = place(g, 0, 0, 'N01');
    const b = place(g, 0, 0, 'FRT');
    place(g, 0, 0, 'N02');
    expect([isFrontLine(g, a), isFrontLine(g, b)]).toEqual([true, true]);
    expect(presOf(g, 'FRT', 0)).toBe(4);
    const p = playFromHand(g, 0, 'BCK', 0); // quarto posto: dietro a FRT
    resolveTurn(g, [[p], []]);
    expect(presOf(g, 'FRT', 0)).toBe(6);
    expect(isFrontLine(g, g.s.units.find((u) => u.code === 'BCK')!)).toBe(false);
  });

  it('Conta le carte create: copie e pedine', () => {
    const db = dbWith([mk('DOL', 1, 1, [e('o_per', { count: 'created_any', amount: 2 })])]);
    const g = game(db);
    place(g, 0, 0, 'DOL');
    putIntoPlay(g, 0, 1, 'N05', false, { created: true });
    place(g, 0, 2, 'N06');
    expect(presOf(g, 'DOL', 0)).toBe(3);
  });

  it('«Nel turno N»: l’effetto scatta solo in quel turno', () => {
    const db = dbWith([mk('T2', 1, 1, [e('give', { target: 'self', amount: 4, cond: 'only_turn_2' })])]);
    let g = game(db);
    let p = playFromHand(g, 0, 'T2', 0);
    resolveTurn(g, [[p], []]);
    expect(presOf(g, 'T2', 0)).toBe(1);
    g = game(db);
    playTurn(g, none);
    p = playFromHand(g, 0, 'T2', 0);
    resolveTurn(g, [[p], []]);
    expect(presOf(g, 'T2', 0)).toBe(5);
  });
});

describe('Spostabile: spostamenti decisi dal giocatore', () => {
  const db = dbWith([mk('MOV', 1, 2, [e('movable', { mode: 'once' })]), mk('EVR', 1, 2, [e('movable', { mode: 'each' })])]);

  it('dal turno dopo l’arrivo, una volta per partita; prima delle carte e conta i posti', () => {
    const g = game(db);
    const p = playFromHand(g, 0, 'MOV', 0);
    resolveTurn(g, [[p], []]);
    const u = g.s.units.find((x) => x.code === 'MOV')!;
    expect(canMoveNow(g, u)).toBe(false);
    expect(validatePlays(g, 0, [], [], [{ uid: u.uid, zone: 2 }])).not.toBeNull();
    startTurn(g);
    expect(canMoveNow(g, u)).toBe(true);
    expect(buildView(g, 0).zones[0].units[0][0].canMove).toBe(true);
    expect(validatePlays(g, 0, [], [], [{ uid: u.uid, zone: 0 }])).not.toBeNull(); // stesso rione
    expect(validatePlays(g, 0, [], [], [{ uid: u.uid, zone: 2 }])).toBeNull();
    // il rione di arrivo pieno: 3 carte già lì + lo spostamento + una carta giocata = 5 posti
    for (const c of ['N01', 'N02', 'N03']) place(g, 0, 2, c);
    const h = hand(g, 0, 'N04');
    g.s.sides[0].charge = 9;
    expect(validatePlays(g, 0, [{ hid: h.hid, zone: 2 }], [], [{ uid: u.uid, zone: 2 }])).not.toBeNull();
    expect(validatePlays(g, 0, [{ hid: h.hid, zone: 0 }], [], [{ uid: u.uid, zone: 2 }])).toBeNull();
    resolveTurn(g, [[{ hid: h.hid, zone: 0 }], []], [[], []], [[{ uid: u.uid, zone: 2 }], []]);
    expect(findUnit(g, u.uid)!.zone).toBe(2);
    expect(g.s.units.find((x) => x.code === 'N04')!.zone).toBe(0);
    startTurn(g);
    expect(canMoveNow(g, findUnit(g, u.uid)!)).toBe(false);
  });

  it('«una volta per turno» si può rifare il turno dopo', () => {
    const g = game(db);
    const p = playFromHand(g, 0, 'EVR', 0);
    resolveTurn(g, [[p], []]);
    const u = g.s.units.find((x) => x.code === 'EVR')!;
    playTurn(g, none, [[], []]);
    playTurn(g, none, [[], []], [[{ uid: u.uid, zone: 1 }], []]);
    expect(findUnit(g, u.uid)!.zone).toBe(1);
    expect(canMoveNow(g, findUnit(g, u.uid)!)).toBe(true);
    playTurn(g, none, [[], []], [[{ uid: u.uid, zone: 2 }], []]);
    expect(findUnit(g, u.uid)!.zone).toBe(2);
  });

  it('la partita salvata con gli spostamenti si rigioca uguale', () => {
    const cards = [...CARDS];
    const deck = [...STARTER_DECK.filter((c) => c !== 'V31').slice(0, 11), 'V31'];
    // gioca V31 appena possibile, poi la sposta; prova semi diversi finché la pesca in tempo
    const attempt = (seed: number) => {
      const rec = newMatch(cards, THREATS, deck, 'normal', seed);
      let g = replay(rec);
      let uid: number | null = null;
      for (let t = 0; t < 6 && g.s.phase !== 'over'; t++) {
        const h = g.s.sides[0].hand.find((x) => x.code === 'V31');
        const plays: Play[] = h && g.s.sides[0].charge >= 2 && uid === null ? [{ hid: h.hid, zone: 0 }] : [];
        const u = g.s.units.find((x) => x.code === 'V31' && x.side === 0);
        const moves = u && canMoveNow(g, u) ? [{ uid: u.uid, zone: u.zone === 0 ? 1 : 0 }] : [];
        if (validatePlays(g, 0, plays, [], moves)) moves.length = 0;
        rec.turns.push({ plays, acts: [], moves, answers: [], bot: { plays: [], acts: [] } });
        g = replay(rec);
        if (plays.length) uid = g.s.units.find((x) => x.code === 'V31' && x.side === 0)?.uid ?? null;
      }
      return rec;
    };
    let rec = attempt(1);
    for (let seed = 2; seed < 30 && !rec.turns.some((t) => (t.moves?.length ?? 0) > 0); seed++) rec = attempt(seed);
    expect(rec.turns.some((t) => (t.moves?.length ?? 0) > 0)).toBe(true);
    const a = replay(rec);
    const b = replay(rec);
    expect(JSON.stringify(a.s)).toBe(JSON.stringify(b.s));
  });
});
