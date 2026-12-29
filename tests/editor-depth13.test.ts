// Pezzo G: effetti a tempo («nel prossimo turno», «alla fine del prossimo turno») e «Spostabile» data ad altre carte.
import { describe, expect, it } from 'vitest';
import { computeBoard, findUnit } from '../src/engine/core';
import { canMoveNow, playCost, resolveTurn, startTurn, validatePlays } from '../src/engine/game';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { TEMPLATES } from '../src/engine/effects/templates';
import type { CardDef, EffectSpec, G, Side } from '../src/engine/types';
import { dbWith, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });

const MORE = [mk('D1', 1, 2), mk('D2', 2, 3), mk('D3', 3, 5), mk('D4', 4, 6), mk('D5', 5, 1)];

function table(fx: EffectSpec[], pres = 2) {
  const extra: CardDef[] = [mk('FX', 1, pres, fx)];
  const g = game(dbWith([...MORE, ...extra]));
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
/** Gioca FX dalla mano e chiude il turno. */
const play = (g: G, code = 'FX', zone = 1, side: Side = 0) => {
  const p = playFromHand(g, side, code, zone);
  resolveTurn(g, side === 0 ? [[p], []] : [[], [p]]);
  return g.s.units.find((u) => u.code === code && u.side === side)!;
};
const next = (g: G, moves: { uid: number; zone: number }[] = []) => {
  resolveTurn(g, [[], []], [[], []], [moves, []]);
  startTurn(g);
};
const pres = (g: G, uid: number) => computeBoard(g).pres.get(uid);

describe('«Spostabile» data a una carta', () => {
  it('nel prossimo turno questa carta è Spostabile, poi non più', () => {
    const g = table([e('give_movable', { target: 'self' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Nel prossimo turno questa carta è Spostabile: puoi spostarla tu in un altro rione.");
    const fx = play(g);
    expect(canMoveNow(g, fx)).toBe(false);
    startTurn(g);
    expect(canMoveNow(g, fx)).toBe(true);
    next(g);
    expect(canMoveNow(g, findUnit(g, fx.uid)!)).toBe(false);
  });

  it('usata nel prossimo turno: la carta si sposta prima delle giocate', () => {
    const g = table([e('give_movable', { target: 'self' })]);
    const fx = play(g);
    startTurn(g);
    next(g, [{ uid: fx.uid, zone: 2 }]);
    expect(findUnit(g, fx.uid)!.zone).toBe(2);
    expect(canMoveNow(g, findUnit(g, fx.uid)!)).toBe(false);
  });

  it('per il resto della partita, due volte: le tue altre carte qui', () => {
    const g = table([e('give_movable', { target: 'own_all_here', dur: 'perm', mode: 'twice' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "All'arrivo: Le tue altre carte qui diventano Spostabili: puoi spostarle tu in un altro rione due volte ciascuna, prima che si svelino le tue carte.",
    );
    const a = place(g, 0, 1, 'D1');
    const b = place(g, 0, 0, 'D2');
    play(g);
    startTurn(g);
    expect(canMoveNow(g, a)).toBe(true);
    expect(canMoveNow(g, b)).toBe(false);
    next(g, [{ uid: a.uid, zone: 0 }]);
    expect(canMoveNow(g, findUnit(g, a.uid)!)).toBe(true);
    next(g, [{ uid: a.uid, zone: 2 }]);
    expect(findUnit(g, a.uid)!.zone).toBe(2);
    expect(canMoveNow(g, findUnit(g, a.uid)!)).toBe(false);
  });

  it('«Spostabile» due volte per partita', () => {
    const g = table([e('movable', { mode: 'twice' })]);
    const fx = play(g);
    startTurn(g);
    next(g, [{ uid: fx.uid, zone: 0 }]);
    next(g, [{ uid: fx.uid, zone: 2 }]);
    expect(findUnit(g, fx.uid)!.zone).toBe(2);
    expect(canMoveNow(g, findUnit(g, fx.uid)!)).toBe(false);
  });
});

describe('«Sempre»: le tue altre carte sono Spostabili', () => {
  it('solo quelle qui, una volta per turno; senza effetto non vale più', () => {
    const g = table([e('o_movable', { scope: 'here' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      'Sempre: Le tue altre carte qui sono Spostabili: puoi spostarle tu in un altro rione, una volta per turno ciascuna.',
    );
    const a = place(g, 0, 1, 'D1');
    const b = place(g, 0, 0, 'D2');
    const fx = play(g);
    startTurn(g);
    expect(canMoveNow(g, a)).toBe(true);
    expect(canMoveNow(g, b)).toBe(false);
    expect(canMoveNow(g, fx)).toBe(false);
    next(g, [{ uid: a.uid, zone: 2 }]);
    // Spostata fuori dal rione della carta che la rende Spostabile: non lo è più.
    expect(canMoveNow(g, findUnit(g, a.uid)!)).toBe(false);
    const c = place(g, 0, 1, 'D3');
    startTurn(g);
    expect(canMoveNow(g, c)).toBe(true);
    findUnit(g, fx.uid)!.silenced = true;
    expect(canMoveNow(g, c)).toBe(false);
  });
});

describe('un rione aperto agli spostamenti', () => {
  it('nel prossimo turno le tue carte possono spostarsi qui, e solo qui', () => {
    const g = table([e('move_window', { who: 'own' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "All'arrivo: Nel prossimo turno puoi spostare qui una o più tue carte dagli altri rioni, come se fossero Spostabili.",
    );
    const a = place(g, 0, 0, 'D1');
    const foe = place(g, 1, 0, 'D1');
    play(g);
    startTurn(g);
    expect(canMoveNow(g, a)).toBe(true);
    expect(canMoveNow(g, foe)).toBe(false);
    expect(validatePlays(g, 0, [], [], [{ uid: a.uid, zone: 2 }])).toMatch(/può spostarsi solo nel /);
    expect(validatePlays(g, 0, [], [], [{ uid: a.uid, zone: 1 }])).toBeNull();
    next(g, [{ uid: a.uid, zone: 1 }]);
    expect(findUnit(g, a.uid)!.zone).toBe(1);
    const b = place(g, 0, 0, 'D2');
    startTurn(g);
    expect(canMoveNow(g, b)).toBe(false);
  });

  it('per tutti e due: anche l’avversario può spostare qui le sue', () => {
    const g = table([e('move_window', { who: 'both' })]);
    const foe = place(g, 1, 2, 'D1');
    play(g);
    startTurn(g);
    expect(canMoveNow(g, foe)).toBe(true);
    expect(validatePlays(g, 1, [], [], [{ uid: foe.uid, zone: 1 }])).toBeNull();
  });
});

describe('Costi per un turno', () => {
  it('le carte in mano costano meno solo nel prossimo turno', () => {
    const g = table([e('hand_cost', { which: 'all', delta: -2, dur: 'next' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Le carte nella tua mano costano 2 in meno solo nel prossimo turno.");
    const p = playFromHand(g, 0, 'FX', 1);
    const h = hand(g, 0, 'D4');
    resolveTurn(g, [[p], []]);
    expect(playCost(g, 0, h, 0)).toBe(4);
    startTurn(g);
    expect(playCost(g, 0, h, 0)).toBe(2);
    next(g);
    expect(playCost(g, 0, h, 0)).toBe(4);
    expect(h.tmpCost).toBeUndefined();
  });

  it('nel prossimo turno tutte le carte costano al massimo N, per tutti e due', () => {
    const g = table([e('cost_next', { who: 'both', mode: 'cap', cap: 3 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Nel prossimo turno tutte le carte giocate costano al massimo 3.");
    const mine = hand(g, 0, 'D5');
    const theirs = hand(g, 1, 'D4');
    const low = hand(g, 1, 'D2');
    play(g);
    startTurn(g);
    expect(playCost(g, 0, mine, 0)).toBe(3);
    expect(playCost(g, 1, theirs, 2)).toBe(3);
    expect(playCost(g, 1, low, 2)).toBe(2);
    next(g);
    expect(playCost(g, 0, mine, 0)).toBe(5);
  });

  it('solo le tue carte di Costo 1, solo qui', () => {
    const g = table([e('cost_next', { who: 'own', delta: -1, nf: 'cost_eq', nn: 1, scope: 'here' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("All'arrivo: Nel prossimo turno le carte con Costo 1 che giochi qui costano 1 in meno.");
    const one = hand(g, 0, 'D1');
    const two = hand(g, 0, 'D2');
    play(g);
    startTurn(g);
    expect(playCost(g, 0, one, 1)).toBe(0);
    expect(playCost(g, 0, one, 0)).toBe(1);
    expect(playCost(g, 0, two, 1)).toBe(2);
  });
});

describe('«Alla fine del prossimo turno»', () => {
  const fx = [e('give', { target: 'self', amount: 4, cond: 'own_played_here' }, { on: 'nextEnd' })];

  it('scatta una volta, alla fine del turno dopo l’arrivo, se hai giocato qui', () => {
    const g = table(fx);
    expect(cardPlainText(g.db.cards.FX)).toBe(
      "Alla fine del prossimo turno: Se hai giocato un'altra carta qui in quel turno, +4 Influenza a questa carta.",
    );
    expect(validateEffects(fx)).toBeNull();
    const u = play(g);
    expect(pres(g, u.uid)).toBe(2);
    startTurn(g);
    play(g, 'D1', 1);
    expect(pres(g, u.uid)).toBe(6);
    startTurn(g);
    play(g, 'D2', 1);
    expect(pres(g, u.uid)).toBe(6);
  });

  it('niente se non hai giocato qui; «se non hai giocato» al contrario', () => {
    let g = table(fx);
    let u = play(g);
    startTurn(g);
    play(g, 'D1', 0);
    expect(pres(g, u.uid)).toBe(2);

    g = table([e('give', { target: 'self', amount: 3, cond: 'own_not_played_here' }, { on: 'nextEnd' })]);
    u = play(g);
    startTurn(g);
    play(g, 'D1', 0);
    expect(pres(g, u.uid)).toBe(5);
  });

  it('un Evento non può averlo', () => {
    expect(validateEffects([e('draw', { n: 1 }, { on: 'nextEnd' })], 'event')).not.toBeNull();
  });
});

describe('EDITOR', () => {
  it('i modelli nuovi accettano ogni scelta e il testo si legge', () => {
    for (const id of ['give_movable', 'o_movable', 'move_window', 'cost_next', 'hand_cost', 'movable']) {
      const t = TEMPLATES[id];
      const defs = t.params.reduce((a, x) => ({ ...a, [x.key]: x.def }), {} as Record<string, string | number>);
      for (const d of t.params.filter((x) => x.type === 'enum' && !['cond', 'cond2', 'each', 'tf', 'nf', 'hf'].includes(x.key))) {
        // «la stessa carta» vale solo legata all'effetto prima.
        for (const o of d.options!.filter((x) => x.v !== 'prev_unit' && x.v !== 'prev_zone')) {
          const params = { [d.key]: o.v };
          expect(validateEffects([e(id, params)]), `${id} ${d.key}=${o.v}`).toBeNull();
          expect(t.text({ ...defs, ...params }), `${id} ${d.key}=${o.v}`).not.toMatch(/undefined|NaN|  |\.\./);
        }
      }
    }
  });
});
