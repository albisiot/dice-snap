// Le carte personalizzate che prima si potevano fare solo semplificate: ognuna deve fare esattamente quello che dice.
import { describe, expect, it } from 'vitest';
import { changePresence, computeBoard, destroyZone, eliminate, exile, findUnit, freeSlots, freshRuntime, fxOf, silence } from '../src/engine/core';
import { createGame, playCost, resolveTurn, startTurn } from '../src/engine/game';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { checkCustomCard } from '../src/data/custom';
import { buildView } from '../src/engine/view';
import { revealFx } from '../src/ui/revealFx';
import { THREATS } from '../src/data/threats';
import type { CardDef, EffectSpec, Frame, G, Side, Unit } from '../src/engine/types';
import { EXACT } from './exact-cards.data';
import { DECK_A, DECK_B, FIXED_THREATS, PLAIN_THREATS, VANILLA, dbWith, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const KILLER = mk('KILL', 1, 1, [e('eliminate', { target: 'foe_strongest_here' }), e('give', { target: 'self', amount: 4 })]);
const MORE: CardDef[] = [
  mk('A2', 1, 2),
  mk('A4', 2, 4),
  mk('A9', 5, 9),
  mk('ARR', 1, 2, [e('give', { target: 'self', amount: 3 })]),
  mk('ACT', 1, 2, [e('give', { target: 'self', amount: 5 }, { on: 'activate' })]),
  mk('START', 1, 1, [e('give', { target: 'self', amount: 1 }, { on: 'startTurn' })]),
  mk('MAKE', 1, 1, [e('create', { n: 1, to: 'own', filter: 'card', code: 'A2' })]),
  mk('TOK', 1, 1, [e('tokens', { where: 'here', pres: 1 })]),
  KILLER,
  { ...mk('BANG', 1, 0, [e('eliminate', { target: 'foe_strongest_here' })]), kind: 'event' },
];

function table(extra: CardDef[] = []) {
  const g = game(dbWith([...EXACT, ...MORE, ...extra]));
  for (const sd of g.s.sides) sd.hand = [];
  return g;
}
const P = (g: G, u: Unit | number) => computeBoard(g).pres.get(typeof u === 'number' ? u : u.uid);
const find = (g: G, code: string, side: Side = 0) => g.s.units.filter((u) => u.code === code && u.side === side).at(-1);
type Card = [code: string, zone: number];
/** Le due parti giocano insieme queste carte, nell'ordine dato. */
function play(g: G, own: Card[], foe: Card[] = [], acts: number[] = [], moves: { uid: number; zone: number }[] = []) {
  const put = (side: Side, list: Card[]) => list.map(([code, zone]) => playFromHand(g, side, code, zone));
  resolveTurn(g, [put(0, own), put(1, foe)], [acts, []], [moves as never, []]);
}
const turn = (g: G, acts: number[] = [], moves: { uid: number; zone: number }[] = []) => {
  startTurn(g);
  g.s.sides[0].charge = 99;
  play(g, [], [], acts, moves);
};
/** Chi si svela per primo: chi conduce più rioni. */
const first = (g: G, side: Side) => {
  for (const z of [0, 2]) changePresence(g, place(g, side, z, 'A2'), 3, side);
};
/** A ogni scelta, la carta con quel codice. */
const choose = (g: G, code: string) => {
  g.decide[0] = (gx, _side, c) => c.options.findIndex((x) => x.uid !== undefined && findUnit(gx, x.uid)?.code === code);
};
const chooseZone = (g: G, text: string) => {
  g.decide[0] = (_g, _side, c) => c.options.findIndex((x) => x.label.includes(text));
};

describe('ogni carta è valida per l’EDITOR', () => {
  it('nessun effetto rifiutato, testo leggibile', () => {
    dbWith([...EXACT, ...MORE]);
    const known = new Set(EXACT.map((c) => c.code));
    for (const c of EXACT) {
      expect(validateEffects(c.effects, c.kind, known), c.code).toBeNull();
      const { card: saved, error } = checkCustomCard(c, { known });
      expect(error, c.code).toBeNull();
      expect(cardPlainText(saved!), c.code).toBe(cardPlainText(c));
      expect(cardPlainText(c), c.code).not.toMatch(/undefined|NaN|\bin la\b|\bdi le\b|\ba la\b/);
    }
  });
});

describe('X01: elimina una carta non ancora svelata', () => {
  it('quella avversaria nello stesso rione non entra in gioco e il suo All’arrivo non scatta', () => {
    const g = table();
    first(g, 0);
    play(g, [['X01', 1]], [['MAKE', 1]]);
    expect(find(g, 'MAKE', 1)).toBeUndefined();
    expect(g.s.sides[1].eliminated).toEqual(['MAKE']);
    expect(g.s.sides[1].hand).toEqual([]);
    expect(g.s.sides[0].foesEliminated).toBe(1);
  });
  it('non tocca quelle di altri rioni né quelle già svelate', () => {
    const g = table();
    first(g, 0);
    play(g, [['A4', 1], ['X01', 1]], [['ARR', 0]]);
    expect(find(g, 'A4')).toBeDefined();
    expect(P(g, find(g, 'ARR', 1)!)).toBe(5);
  });
  it('può colpire anche una tua carta ancora coperta', () => {
    const g = table();
    play(g, [['X01', 1], ['A4', 1]]);
    expect(g.s.sides[0].eliminated).toEqual(['A4']);
  });
});

describe('X02: esilia dalla mano e copia il testo', () => {
  it('prende la carta più a destra, ne ha il testo ma non rifà l’All’arrivo', () => {
    const g = table();
    hand(g, 0, 'A4');
    hand(g, 0, 'ACT');
    // Giocata per prima: in mano restano A4 e ACT.
    const h = g.s.sides[0].hand.slice();
    const p = playFromHand(g, 0, 'X02', 1);
    resolveTurn(g, [[p], []]);
    const u = find(g, 'X02')!;
    expect(g.s.sides[0].hand.map((x) => x.hid)).toEqual([h[0].hid]);
    expect(g.s.sides[0].exiled).toEqual(['ACT']);
    expect(g.s.sides[0].discard).toEqual([]);
    expect(u.extra).toEqual(['ACT']);
    expect(P(g, u)).toBe(3);
    turn(g, [u.uid]);
    expect(P(g, u.uid)).toBe(8);
  });
  it('con la mano vuota non succede niente', () => {
    const g = table();
    play(g, [['X02', 1]]);
    expect(find(g, 'X02')!.extra).toBeUndefined();
  });
});

describe('X03: si sposta e trascina', () => {
  const run = (there: number) => {
    const g = table();
    const u = place(g, 0, 0, 'X03');
    place(g, 1, 0, 'A9');
    for (let i = 0; i < there; i++) place(g, 1, 2, 'A2');
    chooseZone(g, '3');
    startTurn(g);
    turn(g, [u.uid]);
    return { g, u };
  };
  it('con due carte avversarie all’arrivo ne porta una dal rione di partenza', () => {
    const { g, u } = run(2);
    expect(findUnit(g, u.uid)!.zone).toBe(2);
    expect(find(g, 'A9', 1)!.zone).toBe(2);
  });
  it('con una o tre carte no', () => {
    for (const n of [1, 3]) {
      const { g, u } = run(n);
      expect(findUnit(g, u.uid)!.zone).toBe(2);
      expect(find(g, 'A9', 1)!.zone).toBe(0);
    }
  });
});

describe('X04: si unisce, poi torna in mano con l’Influenza della carta eliminata', () => {
  it('un turno dopo la carta è eliminata e X04 è in mano, più forte e più cara', () => {
    const g = table();
    const host = place(g, 0, 1, 'A9');
    play(g, [['X04', 1]]);
    expect(find(g, 'X04')).toBeUndefined();
    expect(P(g, host.uid)).toBe(9);
    turn(g);
    expect(findUnit(g, host.uid)).toBeUndefined();
    expect(g.s.sides[0].eliminated).toEqual(['A9']);
    expect(g.s.sides[0].exiled).toEqual([]);
    const h = g.s.sides[0].hand.find((x) => x.code === 'X04')!;
    expect([h.presMod, h.costMod]).toEqual([9, 1]);
  });
  it('può unirsi anche a una carta avversaria: un turno dopo è eliminata e X04 torna nella tua mano', () => {
    const g = table();
    place(g, 0, 1, 'A2');
    const foe = place(g, 1, 1, 'A9');
    choose(g, 'A9');
    play(g, [['X04', 1]]);
    expect(find(g, 'X04')).toBeUndefined();
    expect(P(g, foe)).toBe(9);
    turn(g);
    expect(g.s.sides[1].eliminated).toEqual(['A9']);
    expect(g.s.sides[0].foesEliminated).toBe(1);
    expect(g.s.sides[1].hand.some((h) => h.code === 'X04')).toBe(false);
    const h = g.s.sides[0].hand.find((x) => x.code === 'X04')!;
    expect([h.presMod, h.costMod]).toEqual([9, 1]);
    expect(find(g, 'A2')).toBeDefined();
  });
  it('il Costo aumenta di 1 ogni volta', () => {
    const g = table();
    place(g, 0, 1, 'A9');
    play(g, [['X04', 1]]);
    turn(g);
    place(g, 0, 1, 'A4');
    startTurn(g);
    g.s.sides[0].charge = 99;
    const h = g.s.sides[0].hand.find((x) => x.code === 'X04')!;
    resolveTurn(g, [[{ hid: h.hid, zone: 1 }], []]);
    turn(g);
    const again = g.s.sides[0].hand.find((x) => x.code === 'X04')!;
    // 9 portati con sé, più i 4 della carta a cui si è unita.
    expect([again.presMod, again.costMod]).toEqual([13, 2]);
  });
});

describe('X05: si rigenera e copia chi l’ha eliminata', () => {
  it('torna in un altro rione, prende il testo e ne usa l’All’arrivo', () => {
    const g = table();
    const u = place(g, 0, 1, 'X05');
    place(g, 1, 0, 'A4');
    place(g, 1, 2, 'A4');
    play(g, [], [['KILL', 1]]);
    const back = find(g, 'X05')!;
    expect(back.uid).not.toBe(u.uid);
    expect(back.zone).not.toBe(1);
    expect(back.extra).toEqual(['KILL']);
    // L'All'arrivo copiato: elimina la carta avversaria più forte lì e prende +4.
    expect(P(g, back)).toBe(6);
    expect(g.s.sides[1].eliminated).toEqual(['A4']);
    expect(g.s.sides[0].eliminated).toEqual([]);
  });
  it('vale anche se l’ha eliminata un Evento; senza un colpevole torna e basta', () => {
    const g = table();
    place(g, 0, 1, 'X05');
    play(g, [], [['BANG', 1]]);
    expect(find(g, 'X05')!.extra).toEqual(['BANG']);
    const g2 = table();
    eliminate(g2, place(g2, 0, 1, 'X05'), 1);
    expect(find(g2, 'X05')!.zone).not.toBe(1);
    expect(find(g2, 'X05')!.extra).toBeUndefined();
  });
  it('se non c’è posto negli altri rioni resta fra le eliminate', () => {
    const g = table();
    const u = place(g, 0, 1, 'X05');
    for (const z of [0, 2]) while (freeSlots(g, 0, z) > 0) place(g, 0, z, 'A2');
    eliminate(g, u, 1);
    expect(find(g, 'X05')).toBeUndefined();
    expect(g.s.sides[0].eliminated).toEqual(['X05']);
  });
});

describe('X06: ottiene abilità a caso', () => {
  const start = (seed: number) =>
    createGame(dbWith([...EXACT, ...MORE]), { decks: [['X06', ...VANILLA.slice(0, 11).map((c) => c.code)], DECK_B], seed, threatIds: FIXED_THREATS });
  it('una a inizio partita, con ogni tipo possibile; la tiene in mano e in gioco', () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const g = start(seed);
      const sd = g.s.sides[0];
      const h = sd.hand.find((x) => x.code === 'X06');
      const x = h ? h.extra : sd.deckMods?.X06?.[0]?.x;
      expect(x, `seme ${seed}`).toHaveLength(1);
      expect(x![0]).toMatch(/^[SIEOAV]:/);
      kinds.add(x![0][0]);
      if (!h) continue;
      sd.charge = 99;
      resolveTurn(g, [[{ hid: h.hid, zone: 1 }], []]);
      const u = find(g, 'X06');
      if (u) expect(u.extra?.[0]).toBe(x![0]);
    }
    expect([...kinds].sort().join('')).toBe('AEIOSV');
  });
  it('ne prende un’altra a fine turno solo se sta perdendo il suo rione', () => {
    const g = table();
    const u = place(g, 0, 1, 'X06');
    turn(g);
    expect(u.extra).toBeUndefined();
    changePresence(g, place(g, 1, 1, 'A9'), 40, 1);
    turn(g);
    expect(u.extra).toHaveLength(1);
    turn(g);
    expect(u.extra!.length).toBeGreaterThanOrEqual(1);
  });
  it('un «All’arrivo» ottenuto in gioco scatta subito', () => {
    const only = mk('Y1', 1, 1, [e('gain_ability', { ab: 'A' }, { on: 'endTurn' })]);
    const cards = [only, mk('Y2', 1, 1, [e('give', { target: 'self', amount: 7 })])];
    const g = game(dbWith(cards));
    const u = place(g, 0, 1, 'Y1');
    turn(g);
    expect(u.extra).toEqual(['A:Y2']);
    expect(P(g, u)).toBe(8);
  });
});

describe('X07: scegli una carta, tua o avversaria', () => {
  it('se è tua fa scattare la sua «Attiva» senza consumarla', () => {
    const g = table();
    const a = place(g, 0, 0, 'ACT');
    const foe = place(g, 1, 0, 'A4');
    choose(g, 'ACT');
    play(g, [['X07', 1]]);
    expect(P(g, a)).toBe(7);
    expect(foe.zone).toBe(0);
    turn(g, [a.uid]);
    expect(P(g, a.uid)).toBe(12);
  });
  it('se è avversaria la porta nel suo rione', () => {
    const g = table();
    const a = place(g, 0, 0, 'ACT');
    const foe = place(g, 1, 0, 'A4');
    choose(g, 'A4');
    play(g, [['X07', 1]]);
    expect(foe.zone).toBe(1);
    expect(P(g, a)).toBe(2);
  });
  it('se è tua ma non ha «Attiva» non si sposta niente', () => {
    const g = table();
    const a = place(g, 0, 0, 'A2');
    place(g, 1, 0, 'A4');
    choose(g, 'A2');
    play(g, [['X07', 1]]);
    expect(a.zone).toBe(0);
    expect(find(g, 'A4', 1)!.zone).toBe(0);
  });
});

describe('X08: evita la prima eliminazione', () => {
  it('resta in gioco con +5, la seconda volta no; e chi la voleva eliminare non l’ha fatto', () => {
    const g = table();
    const u = place(g, 0, 1, 'X08');
    expect(eliminate(g, u, 1)).toBe(false);
    expect(P(g, u)).toBe(12);
    expect(g.s.sides[1].foesEliminated).toBe(0);
    expect(eliminate(g, u, 1)).toBe(true);
    expect(g.s.sides[0].eliminated).toEqual(['X08']);
  });
  it('+6 solo se sta perdendo; esiliarla si può', () => {
    const g = table();
    place(g, 1, 1, 'A9');
    play(g, [['X08', 1], ['X08', 0]]);
    const [a, b] = [1, 0].map((z) => g.s.units.find((u) => u.code === 'X08' && u.zone === z)!);
    expect([P(g, a), P(g, b)]).toEqual([13, 7]);
    expect(exile(g, a, 1)).toBe(true);
  });
  it('senza effetto (silenziata) non resiste', () => {
    const g = table();
    const u = place(g, 0, 1, 'X08');
    silence(g, u, 1);
    expect(eliminate(g, u, 1)).toBe(true);
  });
});

describe('X09: indebolisce il rione che ha lasciato', () => {
  it('−1 a tutte le carte avversarie lì, a nessun’altra', () => {
    const g = table();
    const u = place(g, 0, 0, 'X09');
    const left = [place(g, 1, 0, 'A4'), place(g, 1, 0, 'A9')];
    const other = place(g, 1, 2, 'A4');
    startTurn(g);
    turn(g, [], [{ uid: u.uid, zone: 2 }]);
    expect(u.zone).toBe(2);
    turn(g, [u.uid]);
    expect([...left, other].map((x) => P(g, x))).toEqual([3, 8, 4]);
  });
  it('se non si è mai spostata non fa niente', () => {
    const g = table();
    const u = place(g, 0, 0, 'X09');
    const foe = place(g, 1, 0, 'A4');
    startTurn(g);
    turn(g, [u.uid]);
    expect(P(g, foe)).toBe(4);
  });
});

describe('X10: riempi un rione tre volte', () => {
  it('conta anche lo stesso rione riempito di nuovo; poi +1 in mano e in gioco', () => {
    const g = table();
    const fill = (z: number) => {
      while (freeSlots(g, 0, z) > 0) place(g, 0, z, 'A2');
    };
    fill(0);
    fill(2);
    expect(g.s.sides[0].fills).toBe(2);
    eliminate(g, g.s.units.find((u) => u.zone === 0)!, 1);
    turn(g);
    expect(g.s.sides[0].objDone).toEqual([]);
    fill(0);
    expect(g.s.sides[0].fills).toBe(3);
    hand(g, 0, 'X10');
    turn(g);
    expect(g.s.sides[0].objDone).toEqual(['X10']);
    const h = g.s.sides[0].hand.find((x) => x.code === 'X10')!;
    const inHand = hand(g, 0, 'A4');
    const inPlay = g.s.units.find((u) => u.code === 'A2')!;
    startTurn(g);
    g.s.sides[0].charge = 99;
    resolveTurn(g, [[{ hid: h.hid, zone: 1 }], []]);
    expect(inHand.presMod).toBe(1);
    expect(P(g, inPlay)).toBe(3);
    expect(P(g, find(g, 'X10')!)).toBe(3);
  });
});

describe('X11: sconto e +1 alle carte create, se potenziata', () => {
  it('solo per quelle create da te, solo con più Influenza di quella scritta', () => {
    const g = table();
    const u = place(g, 0, 0, 'X11');
    play(g, [['MAKE', 1]]);
    const made = g.s.sides[0].hand.find((h) => h.code === 'A2')!;
    const normal = hand(g, 0, 'A2');
    expect(playCost(g, 0, made, 1)).toBe(1);
    changePresence(g, u, 1, 0);
    expect([playCost(g, 0, made, 1), playCost(g, 0, normal, 1)]).toEqual([0, 1]);
    startTurn(g);
    g.s.sides[0].charge = 99;
    resolveTurn(g, [[{ hid: made.hid, zone: 1 }, { hid: normal.hid, zone: 1 }], []]);
    expect(g.s.units.filter((x) => x.code === 'A2').map((x) => P(g, x)).sort()).toEqual([2, 3]);
    changePresence(g, u, -3, 1);
    expect(g.s.units.filter((x) => x.code === 'A2').map((x) => P(g, x))).toEqual([2, 2]);
  });
});

describe('X12: la prima carta diventa GIGANTE', () => {
  it('occupa due posti, raddoppia Influenza ed effetto e rifà l’All’arrivo due volte', () => {
    const g = table();
    const u = place(g, 0, 1, 'ARR');
    place(g, 0, 1, 'A2');
    play(g, [['X12', 1]]);
    expect(u.data.large).toBe(1);
    expect(freeSlots(g, 0, 1)).toBe(1);
    // 2 raddoppiata, poi il suo «+3» fatto due volte.
    expect(P(g, u)).toBe(10);
  });
  it('un effetto «A fine turno» e un «Attiva» valgono il doppio da lì in poi', () => {
    const g = table([mk('END', 1, 1, [e('give', { target: 'self', amount: 1 }, { on: 'endTurn' })])]);
    const u = place(g, 0, 1, 'END');
    const a = place(g, 0, 0, 'ACT');
    play(g, [['X12', 1], ['X12', 0]]);
    expect(P(g, u)).toBe(4);
    expect(P(g, a)).toBe(4);
    turn(g, [a.uid]);
    expect(P(g, u)).toBe(6);
    expect(P(g, a)).toBe(14);
  });
  it('una carta raddoppiata copia ancora altri testi (il raddoppio non occupa posto), e chi copia lei non raddoppia', () => {
    const g = table([mk('CPY', 1, 1, [e('copy_fx', { source: 'own_strongest_here' })])]);
    hand(g, 0, 'A4');
    hand(g, 0, 'ACT');
    const u = place(g, 0, 1, 'X02');
    u.extra = ['ARR'];
    changePresence(g, u, 10, 0);
    const p = playFromHand(g, 0, 'X12', 1);
    resolveTurn(g, [[p], []]);
    // L'All'arrivo rifatto due volte esilia due carte e ne copia i testi.
    expect(g.s.sides[0].exiled).toEqual(['ACT', 'A4']);
    expect(u.extra).toEqual(['ARR', 'D:X02', 'D:ARR', 'ACT', 'A4']);
    startTurn(g);
    g.s.sides[0].charge = 99;
    resolveTurn(g, [[playFromHand(g, 0, 'CPY', 1)], []]);
    expect(find(g, 'CPY')!.extra).toEqual(['X02', 'ARR', 'ACT']);
  });
  it('se il rione è pieno raddoppia lo stesso, ma occupa un posto solo', () => {
    const g = table();
    const u = place(g, 0, 1, 'ARR');
    while (freeSlots(g, 0, 1) > 0) place(g, 0, 1, 'A2');
    play(g, [['X12', 1]]);
    expect(u.data.large).toBeUndefined();
    expect(P(g, u)).toBe(10);
  });
});

describe('X13 e X15: GIGANTE e il suo Evento', () => {
  it('occupa due posti e mette X15 in mano', () => {
    const g = table();
    const free = freeSlots(g, 0, 1);
    play(g, [['X13', 1]]);
    expect(P(g, find(g, 'X13')!)).toBe(12);
    expect(freeSlots(g, 0, 1)).toBe(free - 2);
    expect(g.s.sides[0].hand.map((h) => h.code)).toEqual(['X15']);
  });
  it('non si può giocare dove c’è un posto solo', () => {
    const g = table();
    while (freeSlots(g, 0, 1) > 1) place(g, 0, 1, 'A2');
    expect(() => play(g, [['X13', 1]])).toThrow(/non valide/);
  });
  it('X15 elimina due tue carte e la più forte avversaria, e dà l’Influenza di X13 a quella che resta', () => {
    const g = table();
    for (let i = 0; i < 3; i++) place(g, 0, 1, 'A2');
    place(g, 1, 1, 'A4');
    place(g, 1, 1, 'A9');
    play(g, [['X15', 1]]);
    expect(g.s.sides[0].eliminated).toEqual(['A2', 'A2']);
    expect(g.s.sides[1].eliminated).toEqual(['A9']);
    expect(P(g, find(g, 'A2')!)).toBe(14);
  });
  it('se X13 è in gioco conta l’Influenza che ha adesso', () => {
    const g = table();
    changePresence(g, place(g, 0, 0, 'X13'), 8, 0);
    for (let i = 0; i < 3; i++) place(g, 0, 1, 'A2');
    play(g, [['X15', 1]]);
    expect(P(g, find(g, 'A2')!)).toBe(22);
  });
});

describe('X14: elimina a fine turno, altrimenti cresce e si sposta', () => {
  it('con una carta più debole la elimina e resta', () => {
    const g = table();
    const u = place(g, 0, 1, 'X14');
    changePresence(g, u, 1, 0);
    place(g, 1, 1, 'A2');
    turn(g);
    expect(g.s.sides[1].eliminated).toEqual(['A2']);
    expect([u.zone, P(g, u)]).toEqual([1, 3]);
  });
  it('senza carte più deboli prende +3 e cambia rione', () => {
    const g = table();
    const u = place(g, 0, 1, 'X14');
    place(g, 1, 1, 'A2');
    turn(g);
    expect(g.s.sides[1].eliminated).toEqual([]);
    expect(u.zone).not.toBe(1);
    expect(P(g, u)).toBe(5);
  });
});

describe('X16: si unisce e dà l’obiettivo', () => {
  it('la carta ha il testo di X22; arrivata a 5 raddoppia una volta', () => {
    const g = table();
    const u = place(g, 0, 1, 'X16');
    const host = place(g, 0, 0, 'A2');
    place(g, 0, 2, 'A9');
    startTurn(g);
    turn(g, [u.uid]);
    expect(find(g, 'X16')).toBeUndefined();
    expect(host.extra).toEqual(['X22']);
    expect(P(g, host)).toBe(3);
    turn(g);
    expect(P(g, host)).toBe(3);
    changePresence(g, host, 3, 0);
    turn(g);
    expect(P(g, host)).toBe(12);
    turn(g);
    expect(P(g, host)).toBe(12);
  });
  it('una carta con un suo Obiettivo li ha tutti e due', () => {
    const own = mk('OBJ', 1, 1, [e('objective', { goal: 'turn_n', n: 1, reward: 'self_boost', amount: 5 })]);
    const g = table([own]);
    const u = place(g, 0, 1, 'X16');
    const host = place(g, 0, 0, 'OBJ');
    startTurn(g);
    turn(g, [u.uid]);
    expect(host.extra).toEqual(['X22']);
    turn(g);
    expect(P(g, host)).toBe(14);
  });
});

describe('X17: le carte create', () => {
  it('+1 a lei e a chi l’ha creata, sia per una pedina sia per una carta giocata dalla mano', () => {
    const g = table();
    const u = place(g, 0, 0, 'X17');
    play(g, [['TOK', 1], ['MAKE', 1]]);
    expect(P(g, u)).toBe(3);
    expect(P(g, find(g, 'TOK')!)).toBe(2);
    expect(P(g, find(g, 'MAKE')!)).toBe(1);
    const made = g.s.sides[0].hand.find((h) => h.code === 'A2')!;
    startTurn(g);
    g.s.sides[0].charge = 99;
    resolveTurn(g, [[{ hid: made.hid, zone: 2 }], []]);
    expect(P(g, u)).toBe(4);
    expect(P(g, find(g, 'MAKE')!)).toBe(2);
  });
  it('se chi l’ha creata non c’è più, +1 solo a lei; le carte normali e quelle avversarie non contano', () => {
    const g = table();
    const u = place(g, 0, 0, 'X17');
    play(g, [['MAKE', 1]], [['TOK', 1]]);
    expect(P(g, u)).toBe(2);
    eliminate(g, find(g, 'MAKE')!, 1);
    const made = g.s.sides[0].hand.find((h) => h.code === 'A2')!;
    startTurn(g);
    g.s.sides[0].charge = 99;
    resolveTurn(g, [[{ hid: made.hid, zone: 2 }], []]);
    expect(P(g, u)).toBe(3);
  });
});

describe('X18: intoccabile', () => {
  it('nessuno la elimina, la sposta, la indebolisce, la rinforza o la conta', () => {
    const more = [
      mk('Z1', 1, 1, [e('eliminate', { target: 'foe_all_here' })]),
      mk('Z2', 1, 1, [e('take', { target: 'foe_all', amount: 2 })]),
      mk('Z3', 1, 1, [e('give', { target: 'own_all', amount: 2 })]),
      mk('Z4', 1, 1, [e('o_buff', { scope: 'all', amount: 3, filter: 'all' })]),
      mk('Z5', 1, 1, [e('give', { target: 'self', amount: 1, each: 'own_here' })]),
    ];
    const g = table(more);
    const u = place(g, 0, 1, 'X18');
    play(g, [['Z3', 1], ['Z4', 0], ['Z5', 1]], [['Z1', 1], ['Z2', 0]]);
    expect(findUnit(g, u.uid)).toBeDefined();
    expect(P(g, u)).toBe(3);
  });
  it('gli Imprevisti la saltano: tocca alla più debole fra le altre', () => {
    const t = { ...THREATS[0], id: 'TZ', effects: [{ template: 't_end_pres', params: { which: 'weakest', amount: -2 } }] };
    const g = createGame(dbWith([...EXACT, ...MORE], [...PLAIN_THREATS, t]), { decks: [DECK_A, DECK_B], seed: 1, threatIds: ['TZ', ...FIXED_THREATS.slice(1)] });
    const u = place(g, 0, 0, 'X18');
    const a = place(g, 0, 0, 'A9');
    turn(g);
    expect([P(g, u), P(g, a)]).toEqual([3, 7]);
  });
  it('non si può scegliere, nemmeno se è l’unica; se il rione viene distrutto esce dal gioco', () => {
    const g = table([mk('Z6', 1, 1, [e('eliminate', { target: 'foe_choose_any' }), e('give', { target: 'self', amount: 4 }, { link: 'else' })])]);
    const u = place(g, 1, 1, 'X18');
    play(g, [['Z6', 1]]);
    expect(findUnit(g, u.uid)).toBeDefined();
    expect(P(g, find(g, 'Z6')!)).toBe(5);
    destroyZone(g, 1);
    expect(findUnit(g, u.uid)).toBeUndefined();
  });
  it('vale comunque per i totali del rione', () => {
    const g = table();
    place(g, 0, 1, 'X18');
    expect(computeBoard(g).totals[1][0]).toBeGreaterThanOrEqual(3);
  });
});

describe('X19: restituisce la penalità con Ritardo (1)', () => {
  it('toglie la stessa Influenza a una carta avversaria qui, un turno dopo', () => {
    const g = table();
    const u = place(g, 0, 1, 'X19');
    const foe = place(g, 1, 1, 'A9');
    startTurn(g);
    changePresence(g, u, -3, 1);
    play(g, []);
    expect(P(g, foe)).toBe(9);
    turn(g);
    expect(P(g, foe)).toBe(6);
  });
});

describe('X20: torna più forte e usa un All’arrivo a caso', () => {
  it('un turno dopo rientra con il doppio dell’Influenza che aveva', () => {
    const g = game(dbWith([EXACT.find((c) => c.code === 'X20')!, mk('Y2', 1, 1, [e('give', { target: 'self', amount: 7 })])]));
    const u = place(g, 0, 1, 'X20');
    changePresence(g, u, 2, 0);
    startTurn(g);
    eliminate(g, u, 1);
    play(g, []);
    expect(find(g, 'X20')).toBeUndefined();
    turn(g);
    // (3 + 2) × 2, poi l'unico «All'arrivo» del catalogo: +7.
    expect(P(g, find(g, 'X20')!)).toBe(17);
    expect(g.s.sides[0].eliminated).toEqual([]);
  });
});

describe('X21: va nel rione col totale più basso e raddoppia i più deboli', () => {
  it('un turno dopo si sposta e raddoppia tutte le carte a pari merito', () => {
    const g = table();
    changePresence(g, place(g, 0, 0, 'A9'), 20, 0);
    changePresence(g, place(g, 1, 1, 'A9'), 20, 1);
    const weak = [place(g, 1, 2, 'A2'), place(g, 0, 2, 'A2')];
    const strong = place(g, 1, 2, 'A4');
    play(g, [['X21', 0]]);
    const u = find(g, 'X21')!;
    turn(g);
    expect(u.zone).toBe(2);
    expect([...weak, strong, u].map((x) => P(g, x))).toEqual([4, 4, 4, 3]);
  });
  it('se è già lì non si muove, ma raddoppia lo stesso (anche sé stessa, se è la più debole)', () => {
    const g = table();
    for (const z of [0, 2]) changePresence(g, place(g, 1, z, 'A9'), 20, 1);
    place(g, 1, 1, 'A4');
    play(g, [['X21', 1]]);
    const u = find(g, 'X21')!;
    turn(g);
    expect(u.zone).toBe(1);
    expect(P(g, u)).toBe(6);
  });
});

describe('come si vedono in partita', () => {
  /** Le animazioni di ogni passo del turno, con il fotogramma da cui vengono. */
  const watch = (g: G, fn: () => void) => {
    g.rt.frames = [];
    fn();
    const frames = g.rt.frames!;
    g.rt.frames = null;
    const view = (f: Frame) => buildView({ s: f.state, db: g.db, decide: g.decide, rt: freshRuntime(true) }, 0);
    return frames.slice(1).map((f, i) => ({ f, fx: revealFx(view(frames[i]), view(f), f, frames[i].state) }));
  };
  const badges = (steps: ReturnType<typeof watch>, uid: number) => steps.flatMap((s) => s.fx.units.get(uid)?.badges.map((b) => b.t) ?? []);
  const unitView = (g: G, uid: number) => buildView(g, 0).zones.flatMap((z) => [...z.units[0], ...z.units[1]]).find((u) => u.uid === uid)!;

  it('la carta eliminata prima di essere svelata si vede un attimo nel suo rione', () => {
    const g = table();
    first(g, 0);
    const steps = watch(g, () => play(g, [['X01', 1]], [['A9', 1]]));
    const ghosts = steps.flatMap((s) => s.fx.ghosts);
    expect(ghosts.map((x) => [x.u.code, x.u.side, x.u.zone, x.u.pres, x.fx.main])).toEqual([['A9', 1, 1, 9, 'elim']]);
  });
  it('GIGANTE ed effetto raddoppiato: segni durante lo svelamento e nella vista', () => {
    const g = table();
    const u = place(g, 0, 1, 'ACT');
    const steps = watch(g, () => play(g, [['X12', 1]]));
    expect(badges(steps, u.uid)).toEqual(expect.arrayContaining(['⬛ GIGANTE', '✧ Effetto ×2']));
    const v = unitView(g, u.uid);
    expect([v.large, v.twice, v.extra]).toEqual([true, true, []]);
  });
  it('un’abilità ottenuta dice da che carta viene e quale parte è, in gioco e in mano', () => {
    const g = game(dbWith([mk('Y1', 1, 1, [e('gain_ability', { ab: 'A' }, { on: 'endTurn' })]), mk('Y2', 1, 1, [e('give', { target: 'self', amount: 7 })])]));
    const u = place(g, 0, 1, 'Y1');
    const steps = watch(g, () => turn(g));
    expect(badges(steps, u.uid)).toContain('✧ Nuovo effetto');
    expect(unitView(g, u.uid).extra).toEqual([{ code: 'Y2', part: 'A', label: "Y2 (solo «All'arrivo»)" }]);
    const h = hand(g, 0, 'Y1');
    h.extra = ['A:Y2', 'A:Y2', 'Y2'];
    expect(buildView(g, 0).hand.at(-1)!.extra.map((x) => x.label)).toEqual(["Y2 (solo «All'arrivo») (×2)", 'Y2']);
  });
});

describe('X22 e le carte combinate', () => {
  it('ogni carta combinata ha un effetto compilato', () => {
    const g = table();
    for (const c of EXACT) if (c.kind !== 'event') expect(fxOf(g, place(table(), 0, 1, c.code)), c.code).toBeDefined();
    expect(g.s.turn).toBe(1);
  });
});
