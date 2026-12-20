// Meccaniche del file dei poteri: una per ogni pezzo che mancava all'EDITOR.
// La finestra della pesca («appena pescata»), «Costa N in meno», i conteggi sul mazzo (anche quello iniziale),
// il doppio della propria Influenza, «se è arrivata nel turno prima», «Quando una tua carta viene spostata»,
// «la N-esima carta giocata in questo turno», l'obbligo di giocare qui la prima carta, le copie nel mazzo con +N,
// le carte del mazzo che prendono l'Influenza di questa, il totale dei rioni con un «All'arrivo», −N Costo in mano,
// lo scambio della carta più debole col mazzo e l'«All'arrivo» ripetuto di N carte diverse.
// Tre carte rese uguali: «Mette in gioco» a inizio partita, una tua carta in un rione diverso da quello di quella carta,
// lo sconto solo sulla prima carta così di ogni turno.
import { describe, expect, it } from 'vitest';
import { addToHand, boostHand, changePresence, computeBoard, deckModAt, eliminate, moveUnit } from '../src/engine/core';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { forcedModes, handCostAnywhere, planCosts, resolveTurn, startTurn, validatePlays } from '../src/engine/game';
import type { CardDef, EffectSpec, G } from '../src/engine/types';
import { buildView } from '../src/engine/view';
import { DECK_A, DECK_B, dbWith, game, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const text = (fx: EffectSpec[]) => cardPlainText(mk('X', 1, 1, fx));

const MORE: CardDef[] = [mk('D2', 2, 3), mk('D3', 3, 5), mk('D5', 5, 4), mk('AR', 1, 1, [e('give', { target: 'self', amount: 2 })])];

function table(fx: EffectSpec[], cost = 1, seed = 1): G {
  const g = game(dbWith([...MORE, mk('FX', cost, 4, fx)]), { seed });
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
const play = (g: G, zone = 1, code = 'FX') => resolveTurn(g, [[playFromHand(g, 0, code, zone)], []]);
const tot = (g: G, z: number, side: 0 | 1) => computeBoard(g).totals[z][side];
const pres = (g: G, code: string) => computeBoard(g).pres.get(g.s.units.find((u) => u.code === code)!.uid);
const old = <T extends { arrivedTurn: number }>(g: G, u: T) => {
  u.arrivedTurn = g.s.turn - 1;
  return u;
};

describe('La finestra della pesca e «Costa N in meno»', () => {
  const quick = [e('give', { target: 'self', amount: 3, cond: 'drawn_fresh' })];
  const cheap = [e('h_cost_if', { how: 'less', cost: 2, cond: 'drawn_fresh' })];

  it('scrive il testo giusto', () => {
    expect(validateEffects(quick)).toBeNull();
    expect(validateEffects(cheap)).toBeNull();
    expect(text(cheap)).toContain("Costa 2 in meno se l'hai giocata appena pescata (nel turno in cui l'hai pescata, o in quello dopo se l'hai pescata mentre il turno si risolveva).");
    expect(text([e('h_cost_if', { cost: 2, cond: 'moved_last' })])).toContain('Costa 2 se nel turno prima');
  });

  it('+3 se la giochi nel turno in cui la peschi, niente se l\'hai pescata prima', () => {
    let g = table(quick);
    play(g);
    expect(pres(g, 'FX')).toBe(7);
    g = table(quick);
    const p = playFromHand(g, 0, 'FX', 1);
    g.s.sides[0].hand.find((h) => h.hid === p.hid)!.drawnTurn = g.s.turn - 1;
    resolveTurn(g, [[p], []]);
    expect(pres(g, 'FX')).toBe(4);
  });

  it('pescata mentre il turno si risolve: vale ancora nel turno dopo, non in quello dopo ancora', () => {
    const g = table(cheap, 5);
    g.rt.resolving = true;
    const hc = addToHand(g, 0, 'FX')!;
    g.rt.resolving = false;
    expect(hc.lateDraw).toBe(true);
    startTurn(g);
    expect(handCostAnywhere(g, 0, hc)).toBe(3);
    startTurn(g);
    expect(handCostAnywhere(g, 0, hc)).toBe(5);
    // Pescata a inizio turno: lo sconto vale solo in quel turno.
    const fresh = addToHand(g, 0, 'FX')!;
    expect(fresh.lateDraw).toBeUndefined();
    expect(handCostAnywhere(g, 0, fresh)).toBe(3);
    startTurn(g);
    expect(handCostAnywhere(g, 0, fresh)).toBe(5);
  });
});

describe('Conteggi sul mazzo, anche quello iniziale', () => {
  it('+1 per ogni carta del mazzo iniziale con un filtro, o del mazzo di adesso', () => {
    const start = [e('o_per', { count: 'pick', kw: 'own', kz: 'start_deck', kf: 'cost_le', kn: 1, amount: 1 })];
    expect(validateEffects(start)).toBeNull();
    expect(text(start)).toContain('+1 Influenza per ogni carta con Costo 1 o meno nel tuo mazzo iniziale.');
    let g = table(start);
    play(g);
    expect(pres(g, 'FX')).toBe(4 + 12);
    const now = [e('o_per', { count: 'pick', kw: 'own', kz: 'deck', kf: 'none', amount: 1 })];
    expect(text(now)).toContain('per ogni carta nel tuo mazzo.');
    g = table(now);
    play(g);
    expect(pres(g, 'FX')).toBe(4 + g.s.sides[0].deck.length);
  });
});

describe('Il doppio della propria Influenza, a una condizione', () => {
  const pred = [e('o_cond', { how: 'double', cond: 'only_card' })];
  it('raddoppia finché è la tua unica carta qui', () => {
    expect(validateEffects(pred)).toBeNull();
    expect(text(pred)).toContain('Ha il doppio della sua Influenza se è la tua unica carta qui');
    const g = table(pred);
    play(g);
    expect(pres(g, 'FX')).toBe(8);
    place(g, 0, 1, 'D2');
    expect(pres(g, 'FX')).toBe(4);
    // Un N fisso resta com'era.
    expect(text([e('o_cond', { amount: 3, cond: 'back_line' })])).toContain('+3 Influenza se è in seconda linea.');
  });
});

describe('«Se è arrivata nel turno prima»', () => {
  const over = [e('s_charge', { n: 1, cond: 'winning_here', cond2: 'arrived_last', cj: 'and' })];
  it('+1 Dado solo nel turno dopo l\'arrivo, se conduci il rione', () => {
    expect(validateEffects(over)).toBeNull();
    expect(text(over)).toContain('Se stai vincendo questo rione e se è arrivata nel turno prima, +1 Dado in questo turno.');
    const g = table(over);
    const c = table([]);
    play(g);
    play(c);
    startTurn(g);
    startTurn(c);
    expect(g.s.sides[0].charge).toBe(c.s.sides[0].charge + 1);
    resolveTurn(g, [[], []]);
    resolveTurn(c, [[], []]);
    startTurn(g);
    startTurn(c);
    expect(g.s.sides[0].charge).toBe(c.s.sides[0].charge);
  });
});

describe('«Quando una tua carta viene spostata»', () => {
  const sub = [e('give', { target: 'event_unit', amount: 2 }, { on: 'own_moved' })];
  it('+2 alla tua carta spostata (anche questa), niente alle avversarie', () => {
    expect(validateEffects(sub)).toBeNull();
    expect(text(sub)).toContain('Quando una tua carta viene spostata (anche questa): +2 Influenza a quella carta.');
    const g = table(sub);
    const fx = old(g, place(g, 0, 0, 'FX'));
    const d = old(g, place(g, 0, 0, 'D2'));
    const foe = old(g, place(g, 1, 0, 'D3'));
    moveUnit(g, d, 1, 0);
    moveUnit(g, foe, 2, 1);
    moveUnit(g, fx, 2, 0);
    expect([d.bonus, foe.bonus, fx.bonus]).toEqual([2, 0, 2]);
  });
});

describe('La N-esima carta giocata in questo turno', () => {
  const forge = [e('give', { target: 'event_unit', amount: 3 }, { on: 'own_play_any', ef: 'play_nth', en: 2 })];
  it('+3 solo alla seconda carta che giochi nel turno', () => {
    expect(validateEffects(forge)).toBeNull();
    expect(text(forge)).toContain("Quando giochi un'altra carta che è la seconda giocata in questo turno: +3 Influenza a quella carta.");
    const g = table(forge);
    old(g, place(g, 0, 1, 'FX'));
    resolveTurn(g, [[playFromHand(g, 0, 'D2', 0), playFromHand(g, 0, 'D3', 2)], [playFromHand(g, 1, 'D5', 0)]]);
    expect(pres(g, 'D2')).toBe(3);
    expect(pres(g, 'D3')).toBe(8);
    expect(pres(g, 'D5')).toBe(4);
    // Nel turno dopo si riparte da capo.
    startTurn(g);
    resolveTurn(g, [[playFromHand(g, 0, 'D5', 0), playFromHand(g, 0, 'AR', 2)], []]);
    expect(g.s.units.find((u) => u.code === 'AR')!.bonus).toBe(5); // +2 suo, +3 perché è la seconda
  });
});

describe('La prima carta del prossimo turno va giocata qui', () => {
  const taunt = [e('force_play', { mode: 'here' })];
  it('sposta la prima carta avversaria in questo rione, se può', () => {
    expect(validateEffects(taunt)).toBeNull();
    expect(text(taunt)).toContain("Nel prossimo turno l'avversario deve giocare qui la sua prima carta, se può.");
    const g = table(taunt);
    play(g, 2);
    startTurn(g);
    expect(forcedModes(g, 1)).toContain('here');
    expect(buildView(g, 0).foeForcedZone).toBe(2);
    expect(buildView(g, 1).forcedZone).toBe(2);
    resolveTurn(g, [[], [playFromHand(g, 1, 'D2', 0)]]);
    expect(g.s.units.find((u) => u.code === 'D2')!.zone).toBe(2);
    expect(g.s.log.some((l) => l.text.includes('come era obbligata a fare'))).toBe(true);
    // Il turno dopo l'obbligo non c'è più.
    startTurn(g);
    expect(forcedModes(g, 1)).not.toContain('here');
  });
});

describe('Copie nel mazzo con +N e carte del mazzo che prendono l\'Influenza di questa', () => {
  it('mescola una copia con +2 Influenza nel tuo mazzo', () => {
    const fx = [e('deck_add', { what: 'self', n: 1, side: 'own', where: 'top', pm: 2 })];
    expect(validateEffects(fx)).toBeNull();
    expect(text(fx)).toContain('Mette una copia di questa carta (+2 Influenza) in cima al tuo mazzo.');
    const g = table(fx);
    play(g);
    expect(g.s.sides[0].deck[0]).toBe('FX');
    expect(deckModAt(g, 0, 0).p).toBe(2);
    expect(g.s.sides[0].createdDeck).toContain('FX');
  });

  it('la prima carta del mazzo prende l\'Influenza di questa carta', () => {
    const fx = [e('deck_buff', { side: 'own', which: 'top', df: 'character', k: 1, what: 'pres_up', amtOf: 'self' })];
    expect(validateEffects(fx)).toBeNull();
    expect(text(fx)).toContain("dove X è l'Influenza di questa carta");
    const g = table(fx);
    play(g);
    expect(deckModAt(g, 0, 0).p).toBe(4);
  });
});

describe('Il totale dei rioni dove hai un «All\'arrivo», e −N Costo in mano', () => {
  it('+4 al tuo totale solo nei rioni con una tua carta con un «All\'arrivo»', () => {
    const fx = [e('o_zone_total', { where: 'all', side: 'own', amount: 4, zw: 'own_arrive' })];
    expect(validateEffects(fx)).toBeNull();
    expect(text(fx)).toContain("dove hai almeno una carta con un «All'arrivo», ha +4.");
    const g = table(fx);
    play(g);
    place(g, 0, 0, 'AR');
    place(g, 0, 2, 'D2');
    expect([tot(g, 0, 0), tot(g, 1, 0), tot(g, 2, 0)]).toEqual([1 + 4, 4, 3]);
  });

  it('+1 Influenza a una carta in mano, che costa anche 1 in meno', () => {
    const fx = [e('hand_boost', { which: 'all', amount: 1, n2: 1 })];
    expect(validateEffects(fx)).toBeNull();
    expect(text(fx)).toContain('quelle carte costano anche 1 in meno');
    const g = table(fx);
    const d = addToHand(g, 0, 'D2')!;
    play(g);
    expect([d.presMod, d.costMod]).toEqual([1, -1]);
  });
});

describe('Scambio della più debole col mazzo e «All\'arrivo» ripetuto di N carte diverse', () => {
  it('la tua carta più debole in gioco torna nel mazzo e al suo posto entra la prima del mazzo', () => {
    const fx = [e('swap_cards', { mode: 'deck_weakest', pick: 'top' })];
    expect(validateEffects(fx)).toBeNull();
    expect(text(fx)).toContain('La tua carta più debole in gioco (anche questa) torna nel tuo mazzo e al suo posto entra la prima carta del mazzo');
    const g = table(fx);
    const top = g.s.sides[0].deck[0];
    place(g, 0, 0, 'D2');
    place(g, 0, 2, 'D3');
    play(g);
    expect(g.s.units.some((u) => u.code === 'D2')).toBe(false);
    expect(g.s.sides[0].deck).toContain('D2');
    expect(g.s.units.find((u) => u.code === top)!.zone).toBe(0);
  });

  it("ripete l'«All'arrivo» di 2 tue carte diverse", () => {
    const fx = [e('repeat_arrive', { target: 'own_random_any', tk: 2 })];
    expect(validateEffects(fx)).toBeNull();
    expect(text(fx)).toContain("Ripete l'«All'arrivo» di 2 altre tue carte a caso.");
    const g = table(fx);
    const ars = [place(g, 0, 0, 'AR'), place(g, 0, 0, 'AR'), place(g, 0, 2, 'AR')];
    play(g);
    expect(ars.map((u) => u.bonus).sort()).toEqual([0, 2, 2]);
  });
});

describe('Ogni volta che guadagna Influenza, +1 in più (anche in mano)', () => {
  const fx = [e('give', { target: 'self', amount: 1 }, { on: 'self_gained' }), e('x_effect', { when: 'self_gained', where: 'both', what: 'boost', n: 1 })];
  it('prende +1 una volta sola per ogni aumento, in gioco e in mano', () => {
    expect(validateEffects(fx)).toBeNull();
    const g = table(fx);
    const u = old(g, place(g, 0, 1, 'FX'));
    changePresence(g, u, 2, 0);
    expect(u.bonus).toBe(3);
    const hc = addToHand(g, 0, 'FX')!;
    boostHand(g, 0, hc, 2);
    expect(hc.presMod).toBe(3);
  });
});

describe('Tre carte rese uguali', () => {
  it('a inizio partita mette in gioco una carta in un rione a caso (mai «qui»)', () => {
    const fx = [e('summon', { from: 'card', code: 'D2', where: 'random', side: 'own', arrive: 'no' }, { on: 'gameStart' })];
    const db = dbWith([...MORE, mk('GS', 1, 1, fx)]);
    expect(validateEffects(fx, undefined, new Set(Object.keys(db.cards)))).toBeNull();
    expect(text(fx)).toContain('Inizio partita: Mette in gioco in un rione a caso');
    expect(validateEffects([e('summon', { from: 'card', code: 'D2', where: 'here' }, { on: 'gameStart' })], undefined, new Set(Object.keys(db.cards)))).toContain('a inizio partita questa carta non è in un rione');
    const g = game(db, { decks: [[...DECK_A.slice(1), 'GS'], DECK_B] });
    const d = g.s.units.filter((u) => u.code === 'D2');
    expect(d.length).toBe(1);
    expect(d[0].side).toBe(0);
    expect(g.s.turn).toBe(1);
    // Stessa partita, stesso risultato.
    const g2 = game(db, { decks: [[...DECK_A.slice(1), 'GS'], DECK_B] });
    expect(g2.s.units.find((u) => u.code === 'D2')!.zone).toBe(d[0].zone);
  });

  it('quando una tua carta viene eliminata, +2 a una tua carta in un rione diverso dal suo', () => {
    const fx = [e('give', { target: 'own_random_evelse', amount: 2 }, { on: 'own_eliminated' })];
    expect(validateEffects(fx)).toBeNull();
    expect(text(fx)).toContain('+2 Influenza a una tua carta a caso in un rione diverso da quello di quella carta.');
    const g = table(fx);
    const me = old(g, place(g, 0, 0, 'FX'));
    const near = old(g, place(g, 0, 0, 'D2'));
    const far = old(g, place(g, 0, 2, 'D3'));
    const other = old(g, place(g, 0, 0, 'D5'));
    eliminate(g, near, 1);
    expect([me.bonus, other.bonus, far.bonus]).toEqual([0, 0, 2]);
  });

  it('la prima carta con Costo pari che giochi in ogni turno costa 1 in meno, le altre no', () => {
    const fx = [e('o_cost', { side: 'own', delta: -1, scope: 'all', cf: 'cost_even', first: 'first' })];
    expect(validateEffects(fx)).toBeNull();
    expect(text(fx)).toContain('La prima carta con Costo pari che giochi in ogni turno costa 1 in meno.');
    expect(text([e('o_cost', { side: 'own', delta: -1, scope: 'all', cf: 'cost_even' })])).toContain('Le carte con Costo pari che giochi costano 1 in meno.');
    const g = table(fx);
    old(g, place(g, 0, 1, 'FX'));
    const a = addToHand(g, 0, 'D2')!;
    const b = addToHand(g, 0, 'D2')!;
    const c = addToHand(g, 0, 'D3')!;
    const two = [{ hid: a.hid, zone: 0 }, { hid: b.hid, zone: 2 }];
    expect(planCosts(g, 0, two)).toEqual([1, 2]);
    expect(planCosts(g, 0, [{ hid: c.hid, zone: 0 }, { hid: a.hid, zone: 2 }])).toEqual([3, 1]);
    // I Dadi contano lo sconto una volta sola.
    g.s.sides[0].charge = 2;
    expect(validatePlays(g, 0, two)).not.toBeNull();
    g.s.sides[0].charge = 3;
    expect(validatePlays(g, 0, two)).toBeNull();
    resolveTurn(g, [two, []]);
    expect(g.s.sides[0].spent).toBe(3);
    // Nel turno dopo lo sconto torna.
    startTurn(g);
    const d = addToHand(g, 0, 'D2')!;
    expect(planCosts(g, 0, [{ hid: d.hid, zone: 0 }])).toEqual([1]);
  });
});
