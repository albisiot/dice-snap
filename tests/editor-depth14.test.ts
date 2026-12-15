// Pezzo H: Costo in mano con condizioni e conteggi nuovi, regole su dove e quante carte si giocano.
import { describe, expect, it } from 'vitest';
import { chooseBotPlays } from '../src/engine/bot';
import { changePresence, changeSide, computeBoard, eliminate, findUnit, moveUnit, putIntoPlay, returnToHand } from '../src/engine/core';
import { playCost, resolveTurn, startTurn, validatePlays, zoneBlock } from '../src/engine/game';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { TEMPLATES } from '../src/engine/effects/templates';
import type { CardDef, EffectSpec, G, Play, Side } from '../src/engine/types';
import { dbWith, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });

const MORE: CardDef[] = [
  mk('D1', 1, 2),
  mk('D2', 2, 3),
  mk('D3', 3, 5),
  mk('D4', 4, 6),
  mk('D5', 5, 1),
  mk('L0', 1, 0),
  mk('L1', 2, 1),
  mk('AR', 1, 1, [e('give', { target: 'self', amount: 3 })]),
  mk('MV', 1, 1, [e('movable', { mode: 'once' })]),
  { ...mk('EV', 1, 0, [e('draw', { n: 1 })]), kind: 'event' },
];

function table(fx: EffectSpec[], cost = 1, pres = 2) {
  const g = game(dbWith([...MORE, mk('FX', cost, pres, fx)]));
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
/** Gioca una carta dalla mano e chiude il turno. */
const play = (g: G, code = 'FX', zone = 1, side: Side = 0) => {
  const p = playFromHand(g, side, code, zone);
  resolveTurn(g, side === 0 ? [[p], []] : [[], [p]]);
  return g.s.units.filter((u) => u.code === code && u.side === side).at(-1)!;
};
const pres = (g: G, uid: number) => computeBoard(g).pres.get(uid);
const rich = (g: G) => {
  g.s.sides[0].charge = 20;
  g.s.sides[1].charge = 20;
};

describe('Costo in mano: conteggi nuovi', () => {
  it('per ogni altra carta della tua mano con Costo 4 o più', () => {
    const g = table([e('h_cost_per', { count: 'hand_f', cfh: 'cost_ge', cn: 4, per: -1 })], 5);
    expect(cardPlainText(g.db.cards.FX)).toMatch(/Costa 1 in meno per ogni altra carta con Costo 4 o più nella tua mano\.$/);
    const fx = hand(g, 0, 'FX');
    expect(playCost(g, 0, fx, 0)).toBe(5);
    hand(g, 0, 'D4');
    hand(g, 0, 'D5');
    hand(g, 0, 'D1');
    expect(playCost(g, 0, fx, 0)).toBe(3);
  });

  it('per ogni tua carta in gioco con 6 Influenza o più', () => {
    const g = table([e('h_cost_per', { count: 'own_f', cf: 'pres_ge', cn: 6, per: -2 })], 5);
    expect(cardPlainText(g.db.cards.FX)).toMatch(/Costa 2 in meno per ogni tua carta in gioco con 6 Influenza o più\.$/);
    const fx = hand(g, 0, 'FX');
    place(g, 0, 0, 'D3');
    place(g, 1, 0, 'D4');
    expect(playCost(g, 0, fx, 0)).toBe(5);
    const d4 = place(g, 0, 2, 'D4');
    expect(playCost(g, 0, fx, 0)).toBe(3);
    changePresence(g, d4, -1, 1);
    expect(playCost(g, 0, fx, 0)).toBe(5);
  });

  it('meno il Costo della carta in cima al tuo mazzo', () => {
    const g = table([e('h_cost_per', { count: 'deck_top_cost', per: -1 })], 5);
    expect(cardPlainText(g.db.cards.FX)).toMatch(/Costa 1 in meno per ogni punto di Costo della carta in cima al tuo mazzo\.$/);
    const fx = hand(g, 0, 'FX');
    g.s.sides[0].deck.unshift('D3');
    expect(playCost(g, 0, fx, 0)).toBe(2);
    g.s.sides[0].deck = [];
    expect(playCost(g, 0, fx, 0)).toBe(5);
  });

  it('per ogni carta Spostabile che hai giocato', () => {
    const g = table([e('h_cost_per', { count: 'movable_played', per: -1 })], 4);
    const fx = hand(g, 0, 'FX');
    play(g, 'MV', 0);
    startTurn(g);
    play(g, 'D1', 0);
    expect(playCost(g, 0, fx, 0)).toBe(3);
  });

  it('«Sempre»: le carte con poca Influenza costano meno, mai meno di 1', () => {
    const g = table([e('o_cost', { side: 'own', delta: -1, scope: 'all', cf: 'pres_le', cn: 1, min: 1 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe('Sempre: Le carte con 1 Influenza o meno che giochi costano 1 in meno (mai meno di 1).');
    play(g);
    const l1 = hand(g, 0, 'L1');
    const l0 = hand(g, 0, 'L0');
    const d2 = hand(g, 0, 'D2');
    expect(playCost(g, 0, l1, 0)).toBe(1);
    expect(playCost(g, 0, l0, 0)).toBe(1);
    expect(playCost(g, 0, d2, 0)).toBe(2);
  });

  it('in mano, a fine turno, solo se all’avversario sono avanzati Dadi', () => {
    const fx = [e('x_effect', { when: 'turn_end', where: 'hand', what: 'boost', n: 3, xc: 'foe_leftover' })];
    let g = table(fx);
    expect(cardPlainText(g.db.cards.FX)).toMatch(/A fine turno, se questa carta è nella tua mano e all'avversario sono avanzati Dadi, prende \+3 Influenza\.$/);
    let h = hand(g, 0, 'FX');
    resolveTurn(g, [[], []]);
    expect(h.presMod).toBe(3);

    g = table(fx);
    h = hand(g, 0, 'FX');
    g.s.sides[1].charge = 0;
    resolveTurn(g, [[], []]);
    expect(h.presMod).toBe(0);
  });
});

describe('Dove si gioca una carta', () => {
  const tryAt = (g: G, zone: number, side: Side = 0, code = 'FX') => {
    const h = g.s.sides[side].hand.find((x) => x.code === code) ?? hand(g, side, code);
    return validatePlays(g, side, [{ hid: h.hid, zone }]);
  };

  it('non nel rione 3', () => {
    const g = table([e('h_play_only', { zones: 'not_right' })]);
    expect(cardPlainText(g.db.cards.FX)).toMatch(/Non si gioca nel rione 3\.$/);
    expect(tryAt(g, 2)).not.toBeNull();
    expect(tryAt(g, 0)).toBeNull();
    expect(tryAt(g, 1)).toBeNull();
  });

  it('solo dove stai vincendo (pareggio no)', () => {
    const g = table([e('h_play_only', { zc: 'winning' })]);
    expect(cardPlainText(g.db.cards.FX)).toMatch(/Si gioca solo nei rioni dove stai vincendo\.$/);
    place(g, 0, 0, 'D3');
    place(g, 1, 1, 'D1');
    expect(tryAt(g, 0)).toBeNull();
    expect(tryAt(g, 1)).not.toBeNull();
    expect(tryAt(g, 2)).not.toBeNull();
    // Allo svelamento non si ricontrolla.
    expect(zoneBlock(g, 0, 1, 'FX', true)).toBeNull();
  });

  it('solo dove hai una carta con Costo 1', () => {
    const g = table([e('h_play_only', { zc: 'own_with', zf: 'cost_eq', zn: 1 })]);
    expect(cardPlainText(g.db.cards.FX)).toMatch(/Si gioca solo nei rioni dove hai una carta con Costo 1\.$/);
    place(g, 0, 2, 'D1');
    place(g, 0, 0, 'D2');
    place(g, 1, 1, 'D1');
    expect(tryAt(g, 2)).toBeNull();
    expect(tryAt(g, 0)).not.toBeNull();
    expect(tryAt(g, 1)).not.toBeNull();
  });

  it('solo dove l’avversario ha una carta indebolita', () => {
    const g = table([e('h_play_only', { zc: 'foe_with', zf: 'weakened' })]);
    expect(cardPlainText(g.db.cards.FX)).toMatch(/Si gioca solo nei rioni dove l'avversario ha una carta con meno Influenza di quella scritta\.$/);
    const a = place(g, 1, 0, 'D1');
    place(g, 1, 1, 'L0');
    expect(tryAt(g, 0)).not.toBeNull();
    changePresence(g, a, -3, 0);
    expect(pres(g, a.uid)).toBe(0);
    expect(tryAt(g, 0)).toBeNull();
    expect(tryAt(g, 1)).not.toBeNull();
  });

  it('solo se nel turno prima non hai giocato carte', () => {
    const g = table([e('h_play_only', { pc: 'played_last_none' })]);
    expect(cardPlainText(g.db.cards.FX)).toMatch(/Si gioca solo se nel turno prima non hai giocato carte\.$/);
    expect(tryAt(g, 0)).toBeNull();
    play(g, 'D1', 0);
    startTurn(g);
    expect(tryAt(g, 0)).not.toBeNull();
    resolveTurn(g, [[], []]);
    startTurn(g);
    expect(tryAt(g, 0)).toBeNull();
  });

  it('più regole insieme: dal turno 2, ma non nel rione 1', () => {
    const g = table([e('h_play_only', { zones: 'not_left', fromTurn: 2 })]);
    expect(cardPlainText(g.db.cards.FX)).toMatch(/Si gioca solo dal turno 2, ma non nel rione 1\.$/);
  });
});

describe('Regole «Sempre» su come si gioca', () => {
  it('qui non scattano gli «All’arrivo» delle altre carte, né gli Eventi', () => {
    const g = table([e('o_rule', { mode: 'no_arrive_here' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe("Sempre: Qui non scattano gli «All'arrivo» delle altre carte, né gli Eventi giocati qui.");
    play(g, 'FX', 1);
    startTurn(g);
    const here = play(g, 'AR', 1);
    expect(pres(g, here.uid)).toBe(1);
    startTurn(g);
    const foe = play(g, 'AR', 1, 1);
    expect(pres(g, foe.uid)).toBe(1);
    startTurn(g);
    const there = play(g, 'AR', 0);
    expect(pres(g, there.uid)).toBe(4);
    startTurn(g);
    const before = g.s.sides[0].hand.length;
    play(g, 'EV', 1);
    expect(g.s.sides[0].hand.length).toBe(before);
  });

  it('solo per l’avversario', () => {
    const g = table([e('o_rule', { mode: 'no_arrive_here', who: 'foe' })]);
    play(g, 'FX', 1);
    startTurn(g);
    const mine = play(g, 'AR', 1);
    expect(pres(g, mine.uid)).toBe(4);
    startTurn(g);
    const foe = play(g, 'AR', 1, 1);
    expect(pres(g, foe.uid)).toBe(1);
  });

  it('la prima carta di ogni turno va giocata qui, se si può', () => {
    const g = table([e('o_rule', { mode: 'first_here' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe('Sempre: Ogni giocatore deve giocare qui la prima carta di ogni turno, se può.');
    play(g, 'FX', 2);
    startTurn(g);
    rich(g);
    const a = hand(g, 0, 'D1');
    const b = hand(g, 0, 'D2');
    expect(validatePlays(g, 0, [{ hid: a.hid, zone: 0 }])).toMatch(/la prima carta di questo turno va giocata nel /);
    expect(validatePlays(g, 0, [{ hid: a.hid, zone: 2 }, { hid: b.hid, zone: 0 }])).toBeNull();
    const f = hand(g, 1, 'D1');
    expect(validatePlays(g, 1, [{ hid: f.hid, zone: 1 }])).not.toBeNull();
    // Se lì non c'è posto, la prima carta va dove vuoi.
    for (let i = 0; i < 3; i++) place(g, 0, 2, 'L0');
    expect(validatePlays(g, 0, [{ hid: a.hid, zone: 0 }])).toBeNull();
  });

  it('al massimo una carta per turno, solo per te', () => {
    const g = table([e('o_rule', { mode: 'one_play', lw: 'own', lim: 1 })]);
    expect(cardPlainText(g.db.cards.FX)).toBe('Sempre: Puoi giocare al massimo una carta per turno.');
    play(g, 'FX', 1);
    startTurn(g);
    rich(g);
    const a = hand(g, 0, 'D1');
    const b = hand(g, 0, 'D2');
    expect(validatePlays(g, 0, [{ hid: a.hid, zone: 0 }, { hid: b.hid, zone: 2 }])).toMatch(/al massimo una carta per turno/);
    expect(validatePlays(g, 0, [{ hid: a.hid, zone: 0 }])).toBeNull();
    const c = hand(g, 1, 'D1');
    const d = hand(g, 1, 'D2');
    expect(validatePlays(g, 1, [{ hid: c.hid, zone: 0 }, { hid: d.hid, zone: 2 }])).toBeNull();
  });

  it('il bot rispetta il limite e la prima carta obbligata', () => {
    const g = table([e('o_rule', { mode: 'one_play', lw: 'foe', lim: 1 })]);
    play(g, 'FX', 1);
    startTurn(g);
    rich(g);
    for (const c of ['D1', 'D2', 'D3']) hand(g, 1, c);
    const plan = chooseBotPlays(g, 1, 'normal');
    expect(plan.plays.length).toBeLessThanOrEqual(1);
    expect(validatePlays(g, 1, plan.plays, plan.acts, plan.moves ?? [])).toBeNull();

    const g2 = table([e('o_rule', { mode: 'first_here', who: 'foe' })]);
    play(g2, 'FX', 0);
    startTurn(g2);
    rich(g2);
    for (const c of ['D1', 'D2', 'D3']) hand(g2, 1, c);
    const plan2 = chooseBotPlays(g2, 1, 'normal');
    const first: Play | undefined = plan2.plays[0];
    if (first) expect(first.zone).toBe(0);
    expect(validatePlays(g2, 1, plan2.plays, plan2.acts, plan2.moves ?? [])).toBeNull();
  });

  it('nessun effetto ti chiude un rione', () => {
    const g = table([e('o_rule', { mode: 'free_play' })]);
    expect(cardPlainText(g.db.cards.FX)).toBe('Sempre: Nessun effetto può impedirti di giocare le tue carte in un rione: bastano i posti liberi.');
    const g2 = game(dbWith([...MORE, mk('FX', 1, 2, [e('o_rule', { mode: 'free_play' })]), mk('LK', 1, 1, [e('o_lock', {})])]));
    place(g2, 1, 1, 'LK');
    const a = hand(g2, 0, 'D1');
    expect(validatePlays(g2, 0, [{ hid: a.hid, zone: 1 }])).not.toBeNull();
    place(g2, 0, 0, 'FX');
    expect(validatePlays(g2, 0, [{ hid: a.hid, zone: 1 }])).toBeNull();
    // L'avversario resta libero come prima: la regola vale solo per te.
    const b = hand(g2, 1, 'D1');
    expect(validatePlays(g2, 1, [{ hid: b.hid, zone: 1 }])).toBeNull();
  });

  it('qui si entra e si esce solo spostandosi', () => {
    const g = table([e('o_rule', { mode: 'move_only_here' })]);
    expect(cardPlainText(g.db.cards.FX)).toMatch(/^Sempre: Qui le carte entrano ed escono solo spostandosi/);
    const foe = place(g, 1, 1, 'D2');
    const out = place(g, 0, 0, 'D1');
    const fx = play(g, 'FX', 1);
    startTurn(g);
    const a = hand(g, 0, 'D2');
    expect(validatePlays(g, 0, [{ hid: a.hid, zone: 1 }])).not.toBeNull();
    const b = hand(g, 1, 'D2');
    expect(validatePlays(g, 1, [{ hid: b.hid, zone: 1 }])).not.toBeNull();
    expect(putIntoPlay(g, 0, 1, 'D3', false)).toBeNull();
    expect(eliminate(g, foe, 0)).toBe(false);
    expect(returnToHand(g, fx, 1)).toBe(false);
    expect(changeSide(g, foe, 0)).toBe(false);
    expect(findUnit(g, foe.uid)!.zone).toBe(1);
    // Spostarsi resta possibile, in entrata e in uscita.
    expect(moveUnit(g, out, 1, 0)).toBe(true);
    expect(moveUnit(g, foe, 2, 1)).toBe(true);
    expect(eliminate(g, findUnit(g, foe.uid)!, 0)).toBe(true);
  });
});

describe('EDITOR', () => {
  it('le scelte nuove sono valide e il testo si legge', () => {
    for (const id of ['h_cost_per', 'h_play_only', 'o_cost', 'x_effect', 'o_rule']) {
      const t = TEMPLATES[id];
      const defs = t.params.reduce((a, x) => ({ ...a, [x.key]: x.def }), {} as Record<string, string | number>);
      for (const d of t.params.filter((x) => x.type === 'enum' && !['cond', 'cond2', 'each', 'tf', 'nf', 'hf'].includes(x.key))) {
        for (const o of d.options!) {
          const params = { [d.key]: o.v };
          expect(validateEffects([e(id, params)]), `${id} ${d.key}=${o.v}`).toBeNull();
          expect(t.text({ ...defs, ...params }), `${id} ${d.key}=${o.v}`).not.toMatch(/undefined|NaN|  |\.\.|, ,/);
        }
      }
    }
  });
});
