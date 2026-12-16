// Pezzo L: condizioni, conteggi e filtri. «Per ogni carta scelta da te» (di chi, dove, con quale filtro),
// condizioni che confrontano un conteggio con un numero, «oppure» fra due condizioni, nuove condizioni
// (Dadi spesi nei turni prima, cima dei mazzi), filtri «Attiva», «con un effetto», Spostabili e spostate in
// questo turno, bonus ai rioni solo dove vale una condizione, Dadi in più dell'avversario.
import { describe, expect, it } from 'vitest';
import { addToHand, computeBoard, moveUnit, presenceOf } from '../src/engine/core';
import { cardPlainText, validateSpec } from '../src/engine/effects/compile';
import { cond, unitPasses } from '../src/engine/effects/helpers';
import { TEMPLATES } from '../src/engine/effects/templates';
import { playTurn, resolveTurn } from '../src/engine/game';
import type { CardDef, EffectSpec, G, Unit } from '../src/engine/types';
import { dbWith, game, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const text = (fx: EffectSpec[]) => cardPlainText(mk('X', 1, 1, fx));

const MORE: CardDef[] = [
  mk('D1', 1, 2),
  mk('D3', 3, 5),
  mk('D4', 4, 6),
  mk('D5', 5, 1),
  mk('AC', 2, 2, [e('draw', { n: 1 }, { on: 'activate', onCost: 1 })]),
  mk('MV', 2, 2, [e('movable', { mode: 'each' })]),
];

/** Una partita con FX (Costo 1, Influenza 4) solo da giocare, mani vuote. */
function table(fx: EffectSpec[], seed = 1): G {
  const g = game(dbWith([...MORE, mk('FX', 1, 4, fx)]), { seed });
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
const play = (g: G, zone = 1) => resolveTurn(g, [[playFromHand(g, 0, 'FX', zone)], []]);
const fxUnit = (g: G) => g.s.units.find((u) => u.code === 'FX')!;
const pres = (g: G, u: Unit) => presenceOf(g, u);

describe('Per ogni carta scelta da te', () => {
  it('tue carte con Costo 5 o più, qui e nella tua mano', () => {
    const fx = [e('gain_per', { count: 'pick', kw: 'own', kz: 'here_hand', kf: 'cost_ge', kn: 5, amount: 2 })];
    expect(text(fx)).toBe("All'arrivo: +2 Influenza per ogni tua altra carta con Costo 5 o più qui o nella tua mano.");
    const g = table(fx);
    place(g, 0, 1, 'D5'); // qui, Costo 5
    place(g, 0, 0, 'D5'); // altro rione: non conta
    addToHand(g, 0, 'D5');
    addToHand(g, 0, 'D4');
    play(g);
    expect(pres(g, fxUnit(g))).toBe(4 + 2 * 2);
  });

  it('nel rione a destra; di chiunque nei rioni vicini', () => {
    const right = [e('gain_per', { count: 'pick', kw: 'own', kz: 'right', kf: 'none', amount: 1 })];
    expect(text(right)).toBe("All'arrivo: +1 Influenza per ogni tua altra carta nel rione a destra.");
    const g = table(right);
    place(g, 0, 2, 'D1');
    place(g, 0, 2, 'D3');
    place(g, 0, 0, 'D1');
    play(g, 1);
    expect(pres(g, fxUnit(g))).toBe(6);

    const near = [e('gain_per', { count: 'pick', kw: 'any', kz: 'near', kf: 'none', amount: 1 })];
    expect(text(near)).toBe("All'arrivo: +1 Influenza per ogni carta nei rioni vicini, tua o avversaria.");
    const h = table(near);
    place(h, 0, 0, 'D1');
    place(h, 1, 2, 'D1');
    place(h, 1, 1, 'D1');
    play(h, 1);
    expect(pres(h, fxUnit(h))).toBe(6);
  });

  it('anche «Sempre» e «Ripeti per ogni…»', () => {
    const fx = [e('o_per', { count: 'pick', kw: 'foe', kz: 'any', kf: 'cost_le', kn: 1, amount: 1 })];
    expect(text(fx)).toBe('Sempre: +1 Influenza per ogni carta avversaria con Costo 1 o meno in gioco.');
    const g = table(fx);
    place(g, 1, 0, 'D1');
    place(g, 1, 2, 'D1');
    place(g, 1, 2, 'D3');
    const u = place(g, 0, 1, 'FX');
    expect(pres(g, u)).toBe(6);

    const rep = [e('give', { target: 'self', amount: 1, each: 'pick', kw: 'own', kz: 'hand', kf: 'none' })];
    expect(text(rep)).toMatch(/una volta per ogni carta nella tua mano\.$/);
    const h = table(rep);
    addToHand(h, 0, 'D1');
    addToHand(h, 0, 'D3');
    play(h);
    expect(pres(h, fxUnit(h))).toBe(6);
  });

  it('i campi compaiono solo con «carta scelta da te»', () => {
    const kz = TEMPLATES.gain_per.params.find((d) => d.key === 'kz')!;
    expect(kz.showIf!({ count: 'pick' })).toBe(true);
    expect(kz.showIf!({ count: 'hand' })).toBe(false);
    expect(TEMPLATES.give.params.find((d) => d.key === 'kz')!.showIf!({ each: 'pick' })).toBe(true);
  });
});

describe('Condizione su un conteggio', () => {
  it('se il Costo totale delle tue altre carte in gioco è esattamente 8', () => {
    const fx = [e('give', { target: 'self', amount: 3, cond: 'count_cmp', qk: 'cost_any', qc: 'eq', qn: 8 })];
    expect(text(fx)).toBe("All'arrivo: Se il Costo totale delle tue altre carte in gioco è esattamente 8, +3 Influenza a questa carta.");
    const yes = table(fx);
    place(yes, 0, 0, 'D3');
    place(yes, 0, 2, 'D5');
    play(yes);
    expect(pres(yes, fxUnit(yes))).toBe(7);
    const no = table(fx);
    place(no, 0, 0, 'D4');
    play(no);
    expect(pres(no, fxUnit(no))).toBe(4);
  });

  it('almeno, al massimo; la seconda condizione non offre il conteggio', () => {
    expect(text([e('give', { target: 'self', amount: 1, cond: 'count_cmp', qk: 'own_boosted', qc: 'ge', qn: 1 })])).toMatch(
      /^All'arrivo: Se le tue altre carte con più Influenza di quella scritta sono almeno 1, /,
    );
    const g = table([e('give', { target: 'self', amount: 2, cond: 'count_cmp', qk: 'hand', qc: 'le', qn: 1 })]);
    addToHand(g, 0, 'D1');
    play(g);
    expect(pres(g, fxUnit(g))).toBe(6);
    const c2 = TEMPLATES.give.params.find((d) => d.key === 'cond2')!;
    expect(c2.options!.some((o) => o.v === 'count_cmp')).toBe(false);
    expect(validateSpec(e('give', { target: 'self', amount: 1, cond: 'count_cmp', qk: 'cost_any', qc: 'eq', qn: 21 }))).not.toBeNull();
  });
});

describe('Due condizioni con «oppure»', () => {
  const fx = [e('give', { target: 'self', amount: 2, cond: 'discarded_any', cond2: 'own_elim_any', cj: 'or' })];
  it('testo e controllo', () => {
    expect(text(fx)).toBe(
      "All'arrivo: Se hai scartato almeno una carta in questa partita oppure se una tua carta è stata eliminata in questa partita, +2 Influenza a questa carta.",
    );
    // Con «oppure» due condizioni opposte vanno bene; con «e anche» no.
    expect(validateSpec(e('give', { target: 'self', amount: 1, cond: 'center', cond2: 'edge', cj: 'or' }))).toBeNull();
    expect(validateSpec(e('give', { target: 'self', amount: 1, cond: 'center', cond2: 'edge', cj: 'and' }))).not.toBeNull();
    expect(validateSpec(e('give', { target: 'self', amount: 1, cond: 'center', cond2: 'center', cj: 'or' }))).not.toBeNull();
  });

  it('basta una delle due', () => {
    const one = table(fx);
    one.s.sides[0].eliminated = ['D1'];
    play(one);
    expect(pres(one, fxUnit(one))).toBe(6);
    const none = table(fx);
    play(none);
    expect(pres(none, fxUnit(none))).toBe(4);
  });
});

describe('Nuove condizioni', () => {
  it('Dadi spesi tutti nel turno prima, o in ogni turno prima', () => {
    const g = table([]);
    const u = place(g, 0, 1, 'D1');
    g.s.turn = 3;
    g.s.sides[0].spentAllLast = 2;
    g.s.sides[0].spentAllTurns = 1;
    expect(cond(g, u, 'spent_all_last')).toBe(true);
    expect(cond(g, u, 'spent_all_every')).toBe(false);
    g.s.sides[0].spentAllTurns = 2;
    expect(cond(g, u, 'spent_all_every')).toBe(true);
    g.s.sides[0].spentAllLast = 1;
    expect(cond(g, u, 'spent_all_last')).toBe(false);
  });

  it('a fine turno il gioco ricorda il turno in cui hai speso tutti i Dadi', () => {
    const g = table([]);
    const hc = addToHand(g, 0, 'D1')!;
    expect(g.s.sides[0].charge).toBe(1);
    playTurn(g, [[{ hid: hc.hid, zone: 0 }], []]);
    expect(g.s.sides[0].spentAllLast).toBe(1);
    expect(g.s.sides[1].spentAllLast).toBeUndefined();
  });

  it('le prime 3 carte del tuo mazzo hanno più Influenza', () => {
    const g = table([]);
    const u = place(g, 0, 1, 'D1');
    g.s.sides[0].deck = ['D4', 'D3', 'D1', 'D5'];
    g.s.sides[1].deck = ['D1', 'D1', 'D5', 'D4'];
    expect(cond(g, u, 'deck3_more')).toBe(true);
    g.s.sides[1].deck = ['D4', 'D4', 'D1'];
    expect(cond(g, u, 'deck3_more')).toBe(false);
  });
});

describe('Nuovi filtri', () => {
  it('con un effetto «Attiva», con un effetto, Spostabili', () => {
    const g = table([]);
    const ac = place(g, 0, 0, 'AC');
    const mv = place(g, 0, 0, 'MV');
    const plain = place(g, 0, 2, 'D1');
    const p = (x: Unit) => presenceOf(g, x);
    expect([ac, mv, plain].map((u) => unitPasses(g, u, 'activate', 0, p))).toEqual([true, false, false]);
    expect([ac, mv, plain].map((u) => unitPasses(g, u, 'has_fx', 0, p))).toEqual([true, true, false]);
    expect([ac, mv, plain].map((u) => unitPasses(g, u, 'movable', 0, p))).toEqual([false, true, false]);
    // In mano e nel mazzo: «Solo carte…» delle carte da copiare
    expect(validateSpec(e('copy_fx', { source: 'foe_strongest_here', sf: 'activate' }))).toBeNull();
  });

  it('+1 a fine turno alle tue carte spostate in questo turno', () => {
    const fx = [e('give', { target: 'own_all', amount: 1, tf: 'moved_turn' }, { on: 'endTurn' })];
    expect(text(fx)).toBe('A fine turno: +1 Influenza a tutte le tue altre carte spostate in questo turno.');
    const g = table(fx);
    place(g, 0, 1, 'FX');
    const a = place(g, 0, 0, 'D1');
    const b = place(g, 0, 0, 'D3');
    moveUnit(g, a, 2, 0);
    resolveTurn(g, [[], []]);
    expect([pres(g, a), pres(g, b)]).toEqual([3, 5]);
  });
});

describe('Totale dei rioni solo dove vale una condizione', () => {
  it('+6 ai rioni vicini dove hai almeno 2 carte, tutte di Costo diverso', () => {
    const fx = [e('o_zone_total', { where: 'neighbors', side: 'own', amount: 6, zw: 'costs_diff' })];
    expect(text(fx)).toBe('Sempre: Il tuo totale nei rioni vicini, dove hai almeno 2 carte, tutte di Costo diverso, ha +6.');
    const g = table(fx);
    place(g, 0, 1, 'FX');
    place(g, 0, 0, 'D1');
    place(g, 0, 0, 'D3'); // rione 0: Costi 1 e 3 → sì
    place(g, 0, 2, 'D1');
    place(g, 0, 2, 'D1'); // rione 2: Costi uguali → no
    const t = computeBoard(g).totals;
    expect(t[0][0]).toBe(2 + 5 + 6);
    expect(t[2][0]).toBe(2 + 2);
  });
});

describe('Dadi in più dell’avversario', () => {
  it('la prossima volta non li riceve', () => {
    const fx = [e('dice_bonus', { mode: 'cancel' })];
    expect(text(fx)).toBe("All'arrivo: La prossima volta che l'avversario dovrebbe iniziare un turno con Dadi in più, non li riceve.");
    const g = table(fx);
    g.s.sides[1].chargeNext[3] = 2;
    playTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    expect(g.s.sides[1].charge).toBe(2); // turno 2: niente Dadi in più, non succede nulla
    expect(g.s.sides[1].cancelBonus).toBe(1);
    playTurn(g, [[], []]);
    expect(g.s.sides[1].charge).toBe(3); // turno 3: i 2 in più non arrivano
    expect(g.s.sides[1].cancelBonus).toBe(0);
  });

  it('gli ruba i Dadi in più di questo turno', () => {
    const fx = [e('dice_bonus', { mode: 'steal', n: 2 })];
    expect(text(fx)).toBe("All'arrivo: Se in questo turno l'avversario ha Dadi in più, gliene rubi fino a 2.");
    const g = table(fx);
    g.s.sides[1].charge = g.s.turn + 1;
    play(g);
    expect(g.s.sides[1].charge).toBe(g.s.turn);
    expect(g.s.sides[0].charge).toBe(100);
  });
});
