// Gli ultimi gruppi: inneschi nuovi («si unisce», «un'altra tua carta guadagna», «il tuo lato qui si riempie», «una carta
// entra in mano non dal mazzo», «giochi in un altro rione»), «migliora ogni N volte», le destinazioni degli spostamenti,
// regole e Dadi, i rioni interi (scambiati, copiati, distrutti, totale diviso) e i raddoppi e l'Influenza invertita.
import { describe, expect, it } from 'vitest';
import { addToHand, boostHand, canMoveInto, changeDeckCard, changePresence, computeBoard, deckModAt, drawCard, eliminate, fuseInto, moveUnit, presenceOf, returnToHand } from '../src/engine/core';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { playCost, resolveTurn, zoneBlock, zoneClosing } from '../src/engine/game';
import { buildView } from '../src/engine/view';
import type { CardDef, EffectSpec, G, Unit } from '../src/engine/types';
import { dbWith, game, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const text = (fx: EffectSpec[]) => cardPlainText(mk('X', 1, 1, fx));

const MORE: CardDef[] = [mk('D2', 2, 3), mk('D3', 3, 5), mk('D5', 5, 4)];
dbWith(MORE);

function table(fx: EffectSpec[], seed = 1, cost = 1): G {
  const g = game(dbWith([...MORE, mk('FX', cost, 4, fx)]), { seed });
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
const play = (g: G, zone = 1) => resolveTurn(g, [[playFromHand(g, 0, 'FX', zone)], []]);
const fxUnit = (g: G) => g.s.units.find((u) => u.code === 'FX')!;
const fxOfFX = (g: G) => g.db.fx.FX;
const unit = (g: G, code: string, side = 0) => g.s.units.find((u) => u.code === code && u.side === side)!;

describe('Inneschi nuovi', () => {
  it('«Quando si unisce con un\'altra carta»: vale per tutte e due le carte unite', () => {
    const f = [e('charge_next', { n: 1 }, { on: 'self_fused' })];
    expect(validateEffects(f)).toBeNull();
    expect(text(f)).toBe("Quando si unisce con un'altra carta: +1 Dado nel prossimo turno.");
    const g = table(f);
    const fx = place(g, 0, 1, 'FX');
    const d2 = place(g, 0, 1, 'D2');
    fuseInto(g, d2, fx, false); // FX si unisce a D2 e lascia il tabellone
    expect(g.s.sides[0].chargeNext[g.s.turn + 1]).toBe(1);
    const g2 = table(f);
    const into = place(g2, 0, 1, 'FX');
    fuseInto(g2, into, place(g2, 0, 1, 'D2'), false);
    expect(g2.s.sides[0].chargeNext[g2.s.turn + 1]).toBe(1);
  });

  it("«Quando un'altra tua carta guadagna Influenza»: +1 in più a quella carta, senza catene", () => {
    const g = table([e('give', { target: 'event_unit', amount: 1 }, { on: 'own_gained' })]);
    place(g, 0, 1, 'FX');
    const d2 = place(g, 0, 1, 'D2');
    changePresence(g, d2, 2, 0);
    expect(presenceOf(g, d2)).toBe(6);
    expect(presenceOf(g, fxUnit(g))).toBe(4);
  });

  it('«Quando questa carta guadagna Influenza» anche in mano e nel mazzo', () => {
    const f = [e('x_effect', { when: 'self_gained', where: 'both', what: 'boost', n: 2 })];
    expect(validateEffects(f)).toBeNull();
    expect(text(f)).toBe('Dalla mano o dal mazzo: Quando questa carta guadagna Influenza, se questa carta è nella tua mano o nel tuo mazzo, prende +2 Influenza.');
    const g = table(f);
    const hc = addToHand(g, 0, 'FX')!;
    boostHand(g, 0, hc, 1);
    expect(hc.presMod).toBe(3);
    g.s.sides[0].deck.unshift('FX');
    changeDeckCard(g, 0, 0, 0, 1);
    expect(deckModAt(g, 0, 0).p).toBe(3);
  });

  it('…e può aggiungere una carta precisa alla mano', () => {
    const g = table([e('x_effect', { when: 'self_gained', where: 'hand', what: 'create', code: 'D2' })]);
    const hc = addToHand(g, 0, 'FX')!;
    boostHand(g, 0, hc, 1);
    expect(g.s.sides[0].hand.map((h) => h.code)).toEqual(['FX', 'D2']);
  });

  it('«Quando il tuo lato qui si riempie» (una volta per partita): raddoppia', () => {
    const f = [e('double', { target: 'self' }, { on: 'side_full', limit: 'game' })];
    expect(text(f)).toBe("Quando il tuo lato qui si riempie (una volta per partita): Raddoppia l'Influenza di questa carta.");
    const g = table(f);
    const fx = place(g, 0, 1, 'FX');
    place(g, 0, 1, 'N01');
    place(g, 0, 1, 'N02');
    expect(presenceOf(g, fx)).toBe(4);
    const last = place(g, 0, 1, 'N03');
    expect(presenceOf(g, fx)).toBe(8);
    moveUnit(g, last, 2, 0);
    moveUnit(g, last, 1, 0);
    expect(presenceOf(g, fx)).toBe(8);
  });

  it('«Elimina» solo carte con meno Influenza di questa', () => {
    const f = [e('eliminate', { target: 'foe_random_here', weaker: 'yes' })];
    expect(text(f)).toBe("All'arrivo: Elimina una carta avversaria a caso qui con meno Influenza di questa.");
    const g = table(f);
    place(g, 1, 1, 'D3'); // 5
    place(g, 1, 1, 'D2'); // 3
    play(g);
    expect(g.s.units.filter((u) => u.side === 1).map((u) => u.code)).toEqual(['D3']);
  });

  it('«Quando una carta entra nella tua mano non dal tuo mazzo»', () => {
    const g = table([e('give', { target: 'self', amount: 1 }, { on: 'own_hand_in' })]);
    const fx = place(g, 0, 1, 'FX');
    addToHand(g, 0, 'D2');
    drawCard(g, 0);
    expect(presenceOf(g, fx)).toBe(5);
    returnToHand(g, place(g, 0, 0, 'D3'), 0);
    expect(presenceOf(g, fx)).toBe(6);
  });

  it('«Migliora ogni N volte»: dopo 3 volte +2 invece di +1', () => {
    const f = [e('give', { target: 'self', amount: 1 }, { on: 'own_eliminated', grow: 3 })];
    expect(validateEffects(f)).toBeNull();
    expect(text(f)).toBe("Quando un'altra tua carta viene eliminata (migliora di 1 ogni 3 volte): +1 Influenza a questa carta.");
    expect(validateEffects([e('give', { target: 'self', amount: 1 }, { grow: 3 })])).toMatch(/solo per le reazioni/);
    expect(validateEffects([e('give', { target: 'self', amount: 1 }, { on: 'own_eliminated', grow: 3 }), e('draw', { n: 1 }, { on: 'own_eliminated', link: 'then' })])).toMatch(
      /effetti legati/,
    );
    const g = table(f);
    const fx = place(g, 0, 1, 'FX');
    for (const c of ['N01', 'N02', 'N03', 'N04']) eliminate(g, place(g, 0, 0, c), 1);
    expect(presenceOf(g, fx)).toBe(4 + 1 + 1 + 1 + 2);
  });
});

describe('Destinazioni', () => {
  it('segue nel suo rione la carta spostata (una volta per turno) e prende +2', () => {
    const f = [e('move_self', { dest: 'ev_zone' }, { on: 'any_moved', limit: 'turn' }), e('give', { target: 'self', amount: 2 }, { on: 'any_moved', limit: 'turn', link: 'then' })];
    expect(validateEffects(f)).toBeNull();
    const g = table(f);
    const fx = place(g, 0, 0, 'FX');
    const d2 = place(g, 1, 1, 'D2');
    moveUnit(g, d2, 2, 1);
    expect(fx.zone).toBe(2);
    expect(presenceOf(g, fx)).toBe(6);
  });

  it('si sposta e porta con sé una carta avversaria di qui', () => {
    const f = [e('move_self', { dest: 'random', drag: 'foe_random' })];
    expect(text(f)).toBe("All'arrivo: Si sposta in un altro rione a caso e porta con sé una carta avversaria a caso di qui.");
    const g = table(f);
    const d2 = place(g, 1, 1, 'D2');
    play(g, 1);
    const fx = fxUnit(g);
    expect(fx.zone).not.toBe(1);
    expect(d2.zone).toBe(fx.zone);
  });

  it('quando viene spostata, una sua copia nel rione da cui è partita', () => {
    const f = [e('summon', { from: 'self_copy', where: 'ev_from', arrive: 'no' }, { on: 'self_moved' })];
    expect(text(f)).toBe("Quando viene spostata: Mette in gioco nel rione da cui si è spostata una copia di questa carta, senza il suo «All'arrivo».");
    const g = table(f);
    const fx = place(g, 0, 0, 'FX');
    moveUnit(g, fx, 1, 0);
    const copies = g.s.units.filter((u) => u.code === 'FX');
    expect(copies.map((u) => u.zone).sort()).toEqual([0, 1]);
    expect(copies.find((u) => u.zone === 0)!.data.created).toBe(1);
  });

  it('la prima volta che viene spostata, una carta della mano nel rione di prima', () => {
    const g = table([e('put_from', { src: 'hand', which: 'first', where: 'ev_from' }, { on: 'self_moved', limit: 'game' })]);
    const fx = place(g, 0, 0, 'FX');
    addToHand(g, 0, 'D3');
    addToHand(g, 0, 'D2');
    moveUnit(g, fx, 1, 0);
    moveUnit(g, fx, 2, 0);
    expect(unit(g, 'D3').zone).toBe(0);
    expect(g.s.sides[0].hand.map((h) => h.code)).toEqual(['D2']);
  });

  it('a fine partita si sposta dove ti fa vincere (o perdere)', () => {
    const win = table([e('move_self', { dest: 'game_win' }, { on: 'gameEnd' })]);
    const fx = place(win, 0, 0, 'FX');
    place(win, 0, 0, 'D5');
    place(win, 1, 1, 'D2');
    place(win, 1, 2, 'D2');
    fxOfFX(win).gameEnd!(win, fx);
    expect(fx.zone).not.toBe(0);
    expect(computeBoard(win).leader).toEqual([0, fx.zone === 1 ? 0 : 1, fx.zone === 2 ? 0 : 1]);
    const lose = table([e('move_self', { dest: 'game_lose' }, { on: 'gameEnd' })]);
    const fl = place(lose, 0, 1, 'FX'); // 4 contro 3: senza di lei il rione 2 va all'avversario
    place(lose, 0, 0, 'D3');
    place(lose, 1, 1, 'D2');
    place(lose, 1, 2, 'D3');
    fxOfFX(lose).gameEnd!(lose, fl);
    expect(fl.zone).not.toBe(1);
  });

  it('nel rione di una carta più forte giocata dall\'avversario, se così vince quel rione', () => {
    const f = [e('move_self', { dest: 'foe_new_stronger', win: 'yes' }, { on: 'endTurn' })];
    expect(text(f)).toBe("A fine turno: Si sposta nel rione di una carta con più Influenza di questa giocata dall'avversario in questo turno, se così vinci quel rione.");
    const g = table(f);
    const fx = place(g, 0, 0, 'FX');
    place(g, 0, 2, 'D2');
    const d3 = place(g, 1, 2, 'D3');
    d3.data.played = g.s.turn;
    fxOfFX(g).endTurn!(g, fx);
    expect(fx.zone).toBe(2);
  });
});

describe('Regole e Dadi', () => {
  it('«Si gioca solo fino al turno N» e «Non puoi più giocare carte qui»', () => {
    const f = [e('h_play_only', { zones: 'any', toTurn: 3 }), e('o_lock', { who: 'own' })];
    expect(validateEffects(f)).toBeNull();
    expect(text(f)).toBe('In mano: Si gioca solo fino al turno 3. Sempre: Non puoi più giocare carte qui.');
    const g = table(f);
    g.s.turn = 4;
    expect(zoneBlock(g, 0, 0, 'FX')).not.toBeNull();
    g.s.turn = 3;
    expect(zoneBlock(g, 0, 0, 'FX')).toBeNull();
    place(g, 0, 1, 'FX');
    expect(zoneBlock(g, 0, 1, 'N01')).not.toBeNull();
    expect(zoneBlock(g, 1, 1, 'N01')).toBeNull();
  });

  it('«Nessuno può giocare carte con Costo N o più qui» non chiude il rione', () => {
    const f = [e('o_lock', { who: 'both', maxCost: 4, cm: 'ge' })];
    expect(text(f)).toBe('Sempre: Nessuno può giocare carte con Costo 4 o più qui.');
    const g = table(f);
    place(g, 0, 1, 'FX');
    expect(zoneBlock(g, 0, 1, 'D5')).not.toBeNull();
    expect(zoneBlock(g, 1, 1, 'D5')).not.toBeNull();
    expect(zoneBlock(g, 1, 1, 'D3')).toBeNull();
    expect(zoneClosing(g, 1, 1)).toBeNull();
  });

  it('«Questa carta si gioca e si sposta ovunque»', () => {
    const g = game(dbWith([...MORE, mk('FX', 1, 4, [e('o_rule', { mode: 'free_self' })]), mk('LK', 1, 1, [e('o_lock', { moves: 'yes' }), e('o_rule', { mode: 'pin_foe_here' })])]));
    place(g, 1, 1, 'LK');
    expect(zoneBlock(g, 0, 1, 'N01')).not.toBeNull();
    expect(zoneBlock(g, 0, 1, 'FX')).toBeNull();
    const fx = place(g, 0, 0, 'FX');
    expect(canMoveInto(g, fx, 1, 0)).toBe(true);
  });

  it("«Quando giochi un'altra carta in un altro rione» (una volta per turno): +2 a quella carta", () => {
    const g = table([e('give', { target: 'event_unit', amount: 2 }, { on: 'own_play_else', limit: 'turn' })]);
    place(g, 0, 0, 'FX');
    resolveTurn(g, [[playFromHand(g, 0, 'D2', 1), playFromHand(g, 0, 'D3', 2)], []]);
    const bonus = [unit(g, 'D2').bonus, unit(g, 'D3').bonus].sort();
    expect(bonus).toEqual([0, 2]);
  });

  it("Dadi di base pari all'Influenza di questa carta; Dadi persi per sempre", () => {
    const f = [e('charge_perm', { mode: 'set' }), e('charge_perm', { mode: 'lose', n: 1 }, { on: 'endTurn' })];
    expect(validateEffects(f)).toBeNull();
    expect(text(f)).toBe(
      "All'arrivo: I tuoi Dadi di base diventano pari all'Influenza di questa carta (poi crescono di 1 a ogni turno, come sempre). A fine turno: Hai 1 Dado in meno in ogni turno successivo.",
    );
    const g = table(f);
    play(g); // turno 1, Influenza 4: i Dadi di base diventano 4, poi −1 a fine turno
    expect(g.s.sides[0].chargePerm).toBe(4 - 1 - 1);
  });

  it("una carta del mazzo messa qui coperta fino alla fine (anche nel registro)", () => {
    const f = [e('put_from', { src: 'deck', which: 'first', hf: 'cost_le', hn: 3, where: 'here', cover: 'yes' })];
    expect(text(f)).toBe(
      "All'arrivo: Mette in gioco qui la carta in cima al tuo mazzo, fra quelle con Costo 3 o meno, senza il suo «All'arrivo», coperta per l'avversario fino alla fine della partita.",
    );
    const g = table(f);
    g.s.sides[0].deck.unshift('D3');
    play(g, 1);
    const d3 = unit(g, 'D3');
    expect(d3.data.covered).toBe(1);
    const foe = buildView(g, 1);
    expect(foe.zones[1].units[0].some((u) => u.hidden)).toBe(true);
    expect(g.s.log.some((l) => l.text.includes('D3 esce'))).toBe(false);
  });
});

describe('Rioni interi', () => {
  it('scambia di posto gli altri due rioni, con carte e Imprevisti', () => {
    const g = table([e('zones_swap', { which: 'others' })]);
    const d2 = place(g, 0, 0, 'D2');
    const d3 = place(g, 1, 2, 'D3');
    const [t0, t2] = [g.s.threats[0].id, g.s.threats[2].id];
    play(g, 1);
    expect([d2.zone, d3.zone]).toEqual([2, 0]);
    expect([g.s.threats[0].id, g.s.threats[2].id]).toEqual([t2, t0]);
  });

  it("gli altri rioni prendono l'Imprevisto di questo; un Imprevisto preciso fino al turno 5", () => {
    const g = table([e('threat_change', { mode: 'copy' })]);
    play(g, 1);
    expect(new Set(g.s.threats.map((t) => t.id)).size).toBe(1);
    const f = [e('threat_change', { mode: 'pick', tid: 'T05', where: 'here', cond: 'upto_turn_5' })];
    expect(validateEffects(f)).toBeNull();
    expect(text(f)).toMatch(/^All'arrivo: Fino al turno 5, l'Imprevisto di questo rione diventa «.+»\.$/);
    const g2 = table(f);
    play(g2, 1);
    expect(g2.s.threats[1].id).toBe('T05');
    const g3 = table(f);
    g3.s.turn = 6;
    play(g3, 1);
    expect(g3.s.threats[1].id).not.toBe('T05');
  });

  it('distrugge gli altri rioni se vince qui ed è la tua unica carta qui', () => {
    const f = [e('destroy_zone', { which: 'others', cond: 'winning_here', cond2: 'only_card' })];
    expect(validateEffects(f)).toBeNull();
    const g = table(f);
    place(g, 0, 0, 'D2');
    place(g, 1, 2, 'D3');
    play(g, 1);
    expect(g.s.zones.map((z) => z.destroyed)).toEqual([true, false, true]);
    expect(g.s.units.map((u) => u.code)).toEqual(['FX']);
  });

  it('la tua Influenza totale si divide in parti uguali fra i rioni', () => {
    const g = table([e('o_rule', { mode: 'split_total' })]);
    place(g, 0, 0, 'FX'); // 4
    place(g, 0, 1, 'D3'); // 5
    expect(computeBoard(g).totals.map((t) => t[0])).toEqual([3, 3, 3]);
    place(g, 0, 2, 'N01'); // 10: l'avanzo va al centro
    expect(computeBoard(g).totals.map((t) => t[0])).toEqual([3, 4, 3]);
  });

  it('elimina le tue carte negli altri rioni', () => {
    const g = table([e('eliminate', { target: 'own_all_others' })]);
    place(g, 0, 0, 'D2');
    place(g, 0, 2, 'D3');
    place(g, 1, 0, 'D5');
    play(g, 1);
    expect(g.s.units.map((u) => u.code).sort()).toEqual(['D5', 'FX']);
  });
});

describe('Raddoppi e Influenza invertita', () => {
  it('gli aumenti di questa carta valgono doppio (anche i «Sempre»)', () => {
    const g = table([e('o_rule', { mode: 'amp_self' })]);
    const fx = place(g, 0, 1, 'FX');
    changePresence(g, fx, 2, 0);
    expect(presenceOf(g, fx)).toBe(8);
    const g2 = game(dbWith([...MORE, mk('FX', 1, 4, [e('o_rule', { mode: 'amp_self' })]), mk('BF', 1, 1, [e('o_buff', { scope: 'here', amount: 1 })])]));
    const fx2 = place(g2, 0, 1, 'FX');
    place(g2, 0, 1, 'BF');
    expect(presenceOf(g2, fx2)).toBe(6);
  });

  it('le riduzioni alle carte avversarie valgono doppio', () => {
    const g = table([e('o_rule', { mode: 'amp_foe' })]);
    place(g, 0, 1, 'FX');
    const d3 = place(g, 1, 1, 'D3');
    const d2 = place(g, 0, 1, 'D2');
    changePresence(g, d3, -2, 0);
    changePresence(g, d2, -1, 1);
    expect(presenceOf(g, d3)).toBe(1);
    expect(presenceOf(g, d2)).toBe(2);
  });

  it("inverte l'Influenza delle altre carte più deboli qui: può scendere sotto 0", () => {
    const f = [e('invert_pres', { target: 'low_all' })];
    expect(text(f)).toBe("All'arrivo: Inverte l'Influenza delle altre carte con meno Influenza qui (tutte quelle a pari merito): se è positiva diventa negativa, e viceversa.");
    const g = table(f);
    const d2 = place(g, 1, 1, 'D2'); // 3
    const d2b = place(g, 0, 1, 'D2'); // 3
    place(g, 1, 1, 'D3');
    play(g, 1);
    expect(presenceOf(g, d2)).toBe(-3);
    expect(presenceOf(g, d2b)).toBe(-3);
    expect(computeBoard(g).totals[1]).toEqual([4 - 3, 5 - 3]);
    const inv = (u: Unit) => u.data.neg;
    expect(inv(d2)).toBe(1);
  });

  it('le riduzioni di Costo di questa carta valgono doppio', () => {
    const g = table([e('h_cut_double', {})], 1, 4);
    const hc = addToHand(g, 0, 'FX')!;
    hc.costMod = -1;
    expect(playCost(g, 0, hc, 1)).toBe(2);
  });
});

describe('Copie di «All\'arrivo» nelle prove del bot', () => {
  it('una carta che copia una carta che copia non fa girare il bot all\'infinito', () => {
    const cp = [e('copy_fx', { source: 'own_hand_choose', mode: 'arrive', sf: 'arrive' })];
    const g = game(dbWith([...MORE, mk('CP1', 1, 2, cp), mk('CP2', 1, 2, cp), mk('CP3', 1, 2, cp)]));
    g.s.sides[0].hand = [];
    addToHand(g, 0, 'CP2');
    addToHand(g, 0, 'CP3');
    const t = Date.now();
    resolveTurn(g, [[playFromHand(g, 0, 'CP1', 1)], []]);
    expect(Date.now() - t).toBeLessThan(3000);
    expect(g.s.units.some((u) => u.code === 'CP1')).toBe(true);
  });
});
