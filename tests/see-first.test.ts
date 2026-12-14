// I due casi rari: vedere la giocata avversaria prima della propria e «il prossimo turno è l'ultimo per giocare qui».
import { describe, expect, it } from 'vitest';
import { chooseBothPlans, chooseBotPlays, type BotLevel, type BotPlan } from '../src/engine/bot';
import { addMark } from '../src/engine/core';
import { specText } from '../src/engine/effects/compile';
import { resolveTurn, seesFirst, startTurn, validatePlays, zoneClosing } from '../src/engine/game';
import { peekPlan } from '../src/engine/view';
import type { EffectSpec, G, Side } from '../src/engine/types';
import { dbWith, game, mk, place, playFromHand } from './helpers';

const last = (params: Record<string, string> = {}): EffectSpec => ({ template: 'last_play', params: { zone: 'here', who: 'all', ...params } });
const see = (when = 'next'): EffectSpec => ({ template: 'see_first', params: { when } });

const db = dbWith([
  mk('LST', 1, 1, [last()]),
  mk('LSF', 1, 1, [last({ who: 'foe' })]),
  mk('LSN', 1, 1, [last({ zone: 'neighbors' })]),
  mk('SEE', 1, 1, [see()]),
  mk('SEP', 1, 1, [see('perm')]),
  mk('BIG', 1, 10),
  mk('MID', 1, 3),
  mk('COV', 1, 1, [{ template: 'o_cover', params: {} }]),
  mk('NOP', 1, 1, [{ template: 'o_rule', params: { mode: 'no_play_here' } }]),
]);

/** Una giocata di prova con la mano svuotata prima (le mani si riempiono passando i turni). */
function fresh(g: G, side: Side, code: string, zone: number) {
  g.s.sides[side].hand.length = 0;
  return playFromHand(g, side, code, zone);
}

/** Gioca una carta per un lato e chiude il turno (l'altro lato non gioca). */
function turnWith(g: G, side: Side, code: string, zone: number) {
  const p = fresh(g, side, code, zone);
  resolveTurn(g, side === 0 ? [[p], []] : [[], [p]]);
  startTurn(g);
}
const pass = (g: G) => {
  resolveTurn(g, [[], []]);
  startTurn(g);
};

describe('«Il prossimo turno è l’ultimo per giocare qui»', () => {
  it('testo della carta', () => {
    expect(specText(last()).body).toBe("Il prossimo turno è l'ultimo in cui si possono giocare carte qui.");
    expect(specText(last({ who: 'foe', zone: 'others' })).body).toBe("Il prossimo turno è l'ultimo in cui l'avversario può giocare carte negli altri rioni.");
  });

  it('nel turno dopo si gioca ancora, poi il rione resta chiuso a tutti fino alla fine', () => {
    const g = game(db);
    turnWith(g, 0, 'LST', 0); // turno 1
    expect(g.s.turn).toBe(2);
    expect(zoneClosing(g, 0, 0)).toBe('last');
    expect(zoneClosing(g, 1, 0)).toBe('last');
    expect(zoneClosing(g, 0, 1)).toBeNull();
    expect(validatePlays(g, 0, [fresh(g, 0, 'N05', 0)])).toBeNull();
    pass(g); // turno 2
    for (const side of [0, 1] as Side[]) {
      expect(validatePlays(g, side, [fresh(g, side, 'MID', 0)])).toMatch(/chiude/);
      expect(validatePlays(g, side, [fresh(g, side, 'MID', 1)])).toBeNull();
      expect(zoneClosing(g, side, 0)).toBe('now');
    }
    while (g.s.phase !== 'over') {
      expect(validatePlays(g, 1, [fresh(g, 1, 'BIG', 0)])).toMatch(/chiude/);
      pass(g);
    }
  });

  it('solo per l’avversario: chi ha giocato la carta può ancora giocare qui', () => {
    const g = game(db);
    turnWith(g, 0, 'LSF', 2);
    expect(zoneClosing(g, 1, 2)).toBe('last');
    expect(zoneClosing(g, 0, 2)).toBeNull();
    pass(g);
    expect(validatePlays(g, 1, [fresh(g, 1, 'MID', 2)])).toMatch(/chiude/);
    expect(validatePlays(g, 0, [fresh(g, 0, 'MID', 2)])).toBeNull();
  });

  it('nei rioni vicini: dal centro chiude i due rioni di lato', () => {
    const g = game(db);
    turnWith(g, 0, 'LSN', 1);
    pass(g);
    expect(validatePlays(g, 0, [fresh(g, 0, 'MID', 0)])).toMatch(/chiude/);
    expect(validatePlays(g, 0, [fresh(g, 0, 'MID', 2)])).toMatch(/chiude/);
    expect(validatePlays(g, 0, [fresh(g, 0, 'MID', 1)])).toBeNull();
  });

  it('giocata al penultimo turno vale solo per l’ultimo; all’ultimo non cambia niente', () => {
    const g = game(db);
    while (g.s.turn < g.s.lastTurn - 1) pass(g);
    turnWith(g, 0, 'LST', 0);
    expect(g.s.turn).toBe(g.s.lastTurn);
    expect(zoneClosing(g, 0, 0)).toBeNull();
    expect(validatePlays(g, 0, [fresh(g, 0, 'MID', 0)])).toBeNull();
  });

  it('«🔒 chiuso al prossimo turno» e le carte che chiudono il rione finché restano', () => {
    const g = game(db);
    addMark(g, { kind: 'no_play', side: null, zone: 1, from: g.s.turn + 1, until: g.s.turn + 1 });
    expect(zoneClosing(g, 0, 1)).toBe('next');
    place(g, 1, 2, 'NOP');
    expect(zoneClosing(g, 0, 2)).toBe('now');
    expect(zoneClosing(g, 1, 2)).toBe('now');
    // Una chiusura solo per le carte economiche non conta come rione chiuso.
    addMark(g, { kind: 'no_play', side: null, zone: 0, from: g.s.turn, until: g.s.turn, maxCost: 2 });
    expect(zoneClosing(g, 0, 0)).toBeNull();
  });
});

describe('«Vedi la giocata avversaria prima della tua»', () => {
  it('testo della carta', () => {
    expect(specText(see()).body).toBe("Nel prossimo turno vedi le carte che gioca l'avversario, e dove, prima di scegliere le tue.");
    expect(specText(see('perm')).body).toBe("In ogni turno successivo vedi le carte che gioca l'avversario, e dove, prima di scegliere le tue.");
  });

  it('vale nel turno dopo l’arrivo, o in tutti i turni successivi', () => {
    let g = game(db);
    expect(seesFirst(g, 0)).toBe(false);
    turnWith(g, 0, 'SEE', 0);
    expect(seesFirst(g, 0)).toBe(true);
    expect(seesFirst(g, 1)).toBe(false);
    pass(g);
    expect(seesFirst(g, 0)).toBe(false);

    g = game(db);
    turnWith(g, 1, 'SEP', 0);
    while (g.s.phase !== 'over') {
      expect(seesFirst(g, 1)).toBe(true);
      pass(g);
    }
    expect(seesFirst(g, 1)).toBe(false); // a partita finita non si sceglie più niente
  });

  it('se ce l’hanno tutti e due nello stesso turno, si annulla', () => {
    const g = game(db);
    const a = playFromHand(g, 0, 'SEE', 0);
    const b = playFromHand(g, 1, 'SEE', 1);
    resolveTurn(g, [[a], [b]]);
    startTurn(g);
    expect(seesFirst(g, 0)).toBe(false);
    expect(seesFirst(g, 1)).toBe(false);
  });

  it('il bot che la vede evita il rione già perso e si ripete uguale', () => {
    const g = game(db);
    const big = playFromHand(g, 0, 'BIG', 0);
    playFromHand(g, 1, 'MID', 0);
    g.s.sides[1].charge = 1;
    const blind = chooseBotPlays(g, 1, 'normal');
    const mid = (p: BotPlan) => p.plays.find((x) => g.s.sides[1].hand.find((h) => h.hid === x.hid)?.code === 'MID');
    expect(mid(blind)?.zone).toBe(0);
    const known: BotPlan = { plays: [big], acts: [] };
    const told = chooseBotPlays(g, 1, 'normal', known);
    expect(mid(told)?.zone).not.toBe(0);
    expect(chooseBotPlays(g, 1, 'normal', known)).toEqual(told);
    for (const lv of ['easy', 'hard'] as BotLevel[]) {
      const p = chooseBotPlays(g, 1, lv, known);
      expect(validatePlays(g, 1, p.plays, p.acts, p.moves ?? [])).toBeNull();
    }
  });

  it('fra due bot sceglie per secondo chi vede prima, sapendo la giocata dell’altro', () => {
    const g = game(db);
    turnWith(g, 1, 'SEE', 0);
    const calls: { side: Side; known?: BotPlan }[] = [];
    const [p0, p1] = chooseBothPlans(g, ['normal', 'normal'], (gg, side, lv, known) => {
      calls.push({ side, known });
      return chooseBotPlays(gg, side, lv, known);
    });
    expect(calls.map((c) => c.side)).toEqual([0, 1]);
    expect(calls[1].known).toEqual(p0);
    expect(calls[0].known).toBeUndefined();
    expect(p1).toEqual(chooseBotPlays(g, 1, 'normal', p0));
    expect(validatePlays(g, 1, p1.plays, p1.acts, p1.moves ?? [])).toBeNull();
  });

  it('la vista mostra le carte in arrivo; quelle che resteranno coperte si vedono come «?»', () => {
    const g = game(db);
    place(g, 1, 2, 'COV');
    const a = playFromHand(g, 1, 'MID', 0);
    const b = playFromHand(g, 1, 'BIG', 2);
    const peek = peekPlan(g, 0, { plays: [a, b], acts: [] });
    expect(peek.random).toBe(false);
    expect(peek.cards).toEqual([
      { hid: a.hid, zone: 0, code: 'MID', event: false },
      { hid: b.hid, zone: 2, code: null, event: false },
    ]);
    addMark(g, { kind: 'force', side: 1, from: g.s.turn, until: g.s.turn, mode: 'random' });
    expect(peekPlan(g, 0, { plays: [a], acts: [] })).toEqual({ cards: [], acts: [], moves: [], random: true });
  });
});
