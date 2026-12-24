// Le ultime carte dell'Excel: fino a 6 effetti, ripetizioni su carte sempre diverse, rioni fissi, Influenza sotto zero,
// bersagli e filtri nuovi, copie dei «Sempre», testi e forme successive, regole e tempi, e le meccaniche nuove
// (colpi caricati, araldo, personaggi segnati, carte segnate, fusione col mazzo, gioco a caso dalla mano).
import { describe, expect, it } from 'vitest';
import { addToHand, boostHand, computeBoard, deckModAt, discardFromHand, drawCard, eliminate, fxOf, handBonus, moveUnit, presenceOf, putIntoPlay } from '../src/engine/core';
import { CARDS } from '../src/data/cards';
import { applyOverrides } from '../src/data/catalog';
import { checkCustomCard } from '../src/data/custom';
import { cardPlainText, validateCardNumbers, validateEffects } from '../src/engine/effects/compile';
import { forcedModes, resolveTurn, startTurn } from '../src/engine/game';
import { newMatch, replay, trySetup } from '../src/engine/match';
import { THREATS } from '../src/data/threats';
import { buildView } from '../src/engine/view';
import { TEMPLATES } from '../src/engine/effects/templates';
import type { CardDef, EffectSpec, G, Unit } from '../src/engine/types';
import { dbWith, game, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const text = (fx: EffectSpec[]) => cardPlainText(mk('X', 1, 1, fx));

const MORE: CardDef[] = [mk('D2', 2, 3), mk('D3', 3, 5), mk('D5', 5, 4)];
dbWith(MORE);

function table(fx: EffectSpec[], seed = 1, extra: CardDef[] = []): G {
  const g = game(dbWith([...MORE, ...extra, mk('FX', 1, 4, fx)]), { seed });
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
const play = (g: G, zone = 1, code = 'FX') => resolveTurn(g, [[playFromHand(g, 0, code, zone)], []]);
const fxUnit = (g: G) => g.s.units.find((u) => u.code === 'FX')!;
const pres = (g: G, u: Unit) => presenceOf(g, u);

describe('Numeri e limiti', () => {
  it('fino a 6 effetti per carta', () => {
    const six = Array.from({ length: 6 }, () => e('give', { target: 'self', amount: 1 }));
    expect(validateEffects(six)).toBeNull();
    expect(validateEffects([...six, e('give')])).toMatch(/6 effetti/);
  });

  it('«Ripeti per ogni…» su carte sempre diverse', () => {
    const f = [e('take', { target: 'foe_random_any', amount: 1, each: 'own_here', eachDiff: 'yes' })];
    expect(validateEffects(f)).toBeNull();
    expect(text(f)).toMatch(/su carte sempre diverse\.$/);
    for (const seed of [1, 2, 3, 4]) {
      const g = table(f, seed);
      for (const c of ['N01', 'N02', 'N03']) place(g, 0, 1, c);
      const foes = ['D3', 'D3', 'D3'].map((c, z) => place(g, 1, z, c));
      play(g);
      expect(foes.map((u) => pres(g, u))).toEqual([4, 4, 4]);
    }
  });

  it("un'Influenza scritta sotto 0 resta sotto 0 in gioco", () => {
    expect(validateCardNumbers(1, -9)).toBeNull();
    expect(validateCardNumbers(1, -11)).toMatch(/−10/);
    const g = table([], 1, [mk('NEG', 1, -9)]);
    const u = place(g, 1, 0, 'NEG');
    place(g, 1, 0, 'N01');
    expect(pres(g, u)).toBe(-9);
    // Il totale di un rione non scende sotto 0.
    expect(computeBoard(g).totals[0][1]).toBe(0);
    place(g, 1, 0, 'D3');
    place(g, 1, 0, 'D3');
    expect(computeBoard(g).totals[0][1]).toBe(2);
  });

  it('rioni fissi: mette in gioco nel terzo rione e conta le carte del primo', () => {
    const f = [e('summon', { from: 'card', code: 'D2', where: 'zone2', side: 'foe', arrive: 'no' })];
    expect(text(f)).toContain('nel terzo rione');
    const g = table(f);
    play(g, 0);
    expect(g.s.units.find((u) => u.code === 'D2')!.zone).toBe(2);
    const g2 = table([e('give', { target: 'self', amount: 1, each: 'pick', kw: 'any', kz: 'zone0', kf: 'none' })]);
    place(g2, 1, 0, 'N01');
    place(g2, 0, 0, 'N02');
    play(g2, 2);
    expect(pres(g2, fxUnit(g2))).toBe(6);
  });
});

describe('Bersagli e filtri', () => {
  it('Spostabile nel prossimo turno e +1 la prima volta che si sposta', () => {
    const f = [e('give_movable', { target: 'self', dur: 'next', mb: 1 })];
    expect(text(f)).toContain('La prima volta che si sposta ottiene +1 Influenza.');
    const g = table(f);
    play(g, 0);
    const u = fxUnit(g);
    moveUnit(g, u, 1, 0);
    moveUnit(g, u, 2, 0);
    expect(pres(g, u)).toBe(5);
  });

  it("riporta l'ultima carta spostata nel rione da cui si era spostata", () => {
    const g = table([e('move_own', { target: 'own_last_moved', dest: 'back' })]);
    const d2 = place(g, 0, 0, 'D2');
    moveUnit(g, d2, 2, 0);
    play(g, 1);
    expect(d2.zone).toBe(0);
  });

  it('si unisce con una tua carta creata ovunque e prende +2 in più', () => {
    const f = [e('fuse', { target: 'own_random_any', tf: 'created', text: 'no', bonus: 2 }, { on: 'endTurn' })];
    expect(validateEffects(f)).toBeNull();
    const g = table(f);
    putIntoPlay(g, 0, 2, 'D2', false, { created: true });
    place(g, 0, 0, 'D3');
    play(g, 1);
    expect(pres(g, fxUnit(g))).toBe(4 + 3 + 2);
    expect(g.s.units.some((u) => u.code === 'D2')).toBe(false);
    expect(g.s.units.some((u) => u.code === 'D3')).toBe(true);
  });

  it('cambia la cima del mazzo e, quando giochi quella carta, ripete l’effetto', () => {
    const f = [e('deck_buff', { side: 'own', which: 'top', k: 1, what: 'pres_up', n: 1, n2: 1, chain: 'yes' })];
    expect(text(f)).toContain('Quando giochi quella carta, ripete questo effetto.');
    const g = table(f);
    g.s.sides[0].deck = ['D2', 'D3', 'N01'];
    play(g, 1);
    startTurn(g);
    // D2 è pescata a inizio turno: è in mano con +1 Influenza, −1 Costo e l'effetto legato.
    const hc = g.s.sides[0].hand.find((h) => h.code === 'D2')!;
    expect(hc).toMatchObject({ presMod: 1, costMod: -1 });
    expect(hc.chain?.length).toBe(1);
    g.s.sides[0].charge = 99;
    resolveTurn(g, [[{ hid: hc.hid, zone: 0 }], []]);
    // Giocata D2, l'effetto si ripete sulla nuova cima del mazzo (D3).
    expect(g.s.sides[0].deck[0]).toBe('D3');
    expect(deckModAt(g, 0, 0)).toMatchObject({ p: 1, c: -1 });
    expect(deckModAt(g, 0, 0).ch?.length).toBe(1);
  });

  it('riporta in mano le tue carte qui: costano 1 in meno solo nel prossimo turno', () => {
    const f = [e('return_board', { target: 'own_all_here', costMod: -1, cdur: 'next', presMod: 0 })];
    expect(text(f)).toContain('costa 1 in meno nel prossimo turno');
    const g = table(f);
    place(g, 0, 1, 'D2');
    play(g, 1);
    const hc = g.s.sides[0].hand.find((h) => h.code === 'D2')!;
    expect(hc.costMod).toBe(0);
    expect(hc.tmpCost).toEqual([{ d: -1, from: 2, until: 2 }]);
  });

  it('«Giudica»: +1 alle tue carte, −1 alle avversarie', () => {
    const f = [e('judge', { n: 4, amount: 1, where: 'any' })];
    expect(text(f)).toBe("All'arrivo: Giudica 4 altre carte a caso in gioco, tue o avversarie: +1 Influenza a quelle tue, −1 Influenza a quelle avversarie.");
    const g = table(f);
    const mine = [place(g, 0, 0, 'D2'), place(g, 0, 2, 'D2')];
    const foes = [place(g, 1, 0, 'D3'), place(g, 1, 1, 'D3')];
    play(g, 1);
    expect(mine.map((u) => pres(g, u))).toEqual([4, 4]);
    expect(foes.map((u) => pres(g, u))).toEqual([4, 4]);
  });

  it('mette in gioco una carta dalla mano in ogni altro rione', () => {
    const f = [e('put_from', { src: 'hand', which: 'first', n: 1, hf: 'cost_pair', hn: 3, where: 'others', pres: 0, arrive: 'no', cover: 'no' })];
    expect(text(f)).toContain('In ogni altro rione mette in gioco');
    const g = table(f, 1, [mk('C3', 3, 2), mk('C4', 4, 2)]);
    addToHand(g, 0, 'C3');
    addToHand(g, 0, 'D2');
    addToHand(g, 0, 'C4');
    play(g, 1);
    const zones = g.s.units.filter((u) => u.code === 'C3' || u.code === 'C4').map((u) => u.zone).sort();
    expect(zones).toEqual([0, 2]);
  });

  it("+2 a un'altra tua carta a caso in ogni rione (non a questa)", () => {
    const g = table([e('give', { target: 'own_random_other_each', amount: 2 })]);
    const a = place(g, 0, 0, 'N01');
    play(g, 1);
    expect(pres(g, a)).toBe(3);
    expect(pres(g, fxUnit(g))).toBe(4);
  });

  it('copia dalla tua parte le carte avversarie più forti giocate in questo turno, nel loro rione', () => {
    const f = [e('copy_card', { source: 'foe_top_new', dest: 'its_zone' }, { on: 'endTurn' })];
    expect(validateEffects(f)).toBeNull();
    const g = table(f);
    const ph = addToHand(g, 1, 'D3')!;
    const ph2 = addToHand(g, 1, 'D2')!;
    g.s.sides[1].charge = 99;
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], [{ hid: ph.hid, zone: 2 }, { hid: ph2.hid, zone: 0 }]]);
    const copies = g.s.units.filter((u) => u.side === 0 && u.code === 'D3');
    expect(copies.map((u) => u.zone)).toEqual([2]);
  });

  it('copia il testo solo di personaggi', () => {
    const f = [e('copy_fx', { source: 'deck_random', sf: 'none', mode: 'text', ch: 'yes' })];
    expect(text(f)).toContain('(solo personaggi)');
    const ev = mk('EV', 1, 0, [e('draw', { n: 1 })]);
    ev.kind = 'event';
    const g = table(f, 1, [ev, mk('WF', 1, 1, [e('give', { target: 'self', amount: 1 }, { on: 'endTurn' })])]);
    g.s.sides[0].deck = ['EV', 'EV', 'WF', 'EV'];
    play(g, 1);
    expect(fxUnit(g).extra).toEqual(['WF']);
  });
});

describe('Copie, testi e forme', () => {
  it('ha tutti i «Sempre» delle carte avversarie, anche le regole', () => {
    const foeRule = mk('FR', 2, 2, [e('o_buff', { scope: 'here', amtOf: 'n', amount: 2, filter: 'all' })]);
    const f = [e('o_borrow', { who: 'foe_all', what: 'all' })];
    expect(text(f)).toBe('Sempre: Ha anche tutti gli effetti «Sempre» delle carte avversarie in gioco.');
    const g = table(f, 1, [foeRule]);
    place(g, 1, 0, 'FR');
    const fx = place(g, 0, 1, 'FX');
    const mate = place(g, 0, 1, 'N01');
    expect(pres(g, mate)).toBe(3);
    expect(pres(g, fx)).toBe(4);
    // Senza la carta avversaria non ha più niente.
    eliminate(g, g.s.units.find((u) => u.code === 'FR')!, 0);
    expect(pres(g, mate)).toBe(1);
  });

  it('ottiene solo i «Sempre» di una carta (senza i suoi altri effetti)', () => {
    const both = mk('BO', 2, 2, [e('o_buff', { scope: 'here', amtOf: 'n', amount: 1, filter: 'all' }), e('give', { target: 'self', amount: 5 }, { on: 'endTurn' })]);
    const g = table([e('copy_fx', { source: 'own_strongest_here', mode: 'ongoing' })], 1, [both]);
    place(g, 0, 1, 'BO');
    play(g, 1);
    const fx = fxUnit(g);
    expect(fx.extra).toEqual(['S:BO']);
    expect(fxOf(g, fx)?.ongoing).toBeTruthy();
    expect(buildView(g, 0).zones[1].units[0].find((u) => u.code === 'FX')?.extra.map((x) => x.label)).toEqual(['BO (solo «Sempre»)']);
  });

  it('dalla mano: quando guadagna Influenza aggiunge un personaggio a caso con lo stesso aumento', () => {
    const f = [e('x_effect', { when: 'self_gained', where: 'hand', what: 'create_rand', rs: 'all', cf: 'cost_eq', cn: 2, same: 'yes' })];
    expect(validateEffects(f)).toBeNull();
    expect(text(f)).toContain('con le Influenza che ha guadagnato questa carta');
    const g = table(f);
    const hc = addToHand(g, 0, 'FX')!;
    boostHand(g, 0, hc, 2);
    const added = g.s.sides[0].hand[1];
    expect(g.db.cards[added.code].cost).toBe(2);
    expect(added.presMod).toBe(2);
  });

  it('alla pesca prende il testo della carta in fondo al mazzo avversario', () => {
    const f = [e('hand_text', { which: 'self', into: 'foe_deck_bottom' }, { on: 'draw' })];
    expect(validateEffects(f)).toBeNull();
    expect(text(f)).toContain("Sostituisce il testo di questa carta con quello della carta in fondo al mazzo dell'avversario.");
    const g = table(f);
    g.s.sides[1].deck.push('D5');
    g.s.sides[0].deck.unshift('FX');
    const hc = drawCard(g, 0)!;
    expect(hc.textOf).toBe('D5');
  });

  it('le carte del mazzo prendono il testo di una carta che costa N in più', () => {
    const f = [e('deck_buff', { side: 'own', which: 'all', what: 'text_up', n: 2 })];
    expect(text(f)).toContain('che costa 2 in più');
    const g = table(f);
    g.s.sides[0].deck = ['N01', 'N02'];
    play(g, 1);
    startTurn(g);
    // N01 è pescata a inizio turno: ha il testo di una carta di Costo 3.
    const hc = g.s.sides[0].hand.find((h) => h.code === 'N01')!;
    expect(g.db.cards[hc.textOf!].cost).toBe(3);
    expect(g.db.cards[deckModAt(g, 0, 0).t!].cost).toBe(3);
  });

  it('trasforma le tue altre carte qui in carte che costano esattamente 1 in più', () => {
    const g = table([e('transform', { target: 'own_all_here', into: 'cost_plus', dn: 1 })]);
    const a = place(g, 0, 1, 'N01');
    play(g, 1);
    expect(a.code).not.toBe('N01');
    expect(g.db.cards[a.code!].cost).toBe(2);
    expect(fxUnit(g).code).toBe('FX');
  });

  it('trasforma una tua carta nella sua forma successiva', () => {
    const g = table([e('transform', { target: 'own_random_here', into: 'next' })], 1, [{ ...mk('BS', 1, 1), next: 'D3' }]);
    const a = place(g, 0, 1, 'BS');
    play(g, 1);
    expect(a.code).toBe('D3');
  });

  it('forma successiva: nel mazzo, e allo scarto torna in mano trasformata', () => {
    const next = mk('NX', 3, 7);
    const base = { ...mk('BS', 2, 2, [e('d_action', { what: 'next_form' })]), next: 'NX' };
    const blank = { ...mk('BL', 1, 1), next: 'NX' };
    const g = table([e('deck_xform', { side: 'own', which: 'all', df: 'no_fx', into: 'next' }, { on: 'gameStart' })], 1, [next, base, blank]);
    g.s.sides[0].deck = ['BL', 'D2'];
    g.db.fx.FX.gameStart!(g, 0, 'FX');
    expect(g.s.sides[0].deck).toEqual(['NX', 'D2']);
    const hc = addToHand(g, 0, 'BS')!;
    discardFromHand(g, 0, hc.hid, 0);
    expect(g.s.sides[0].hand.map((h) => h.code)).toEqual(['NX']);
    expect(g.s.sides[0].discard).not.toContain('BS');
  });

  it('forma successiva: si salva nelle carte create e nelle modifiche', () => {
    const [a, b] = [CARDS[0].code, CARDS[1].code];
    const raw = { ...mk('X01', 1, 1), name: 'Prova', next: a };
    expect(checkCustomCard(raw).card?.next).toBe(a);
    expect(checkCustomCard({ ...raw, next: 'ZZZ' }).card?.next).toBeUndefined();
    expect(checkCustomCard({ ...raw, next: 'X01' }).card?.next).toBeUndefined();
    const out = applyOverrides(CARDS, { [b]: { next: a } });
    expect(out.errors).toHaveLength(0);
    expect(out.cards.find((c) => c.code === b)!.next).toBe(a);
    expect(applyOverrides(CARDS, { [b]: { next: b } }).errors.length).toBe(1);
  });
});

describe('Regole e tempi', () => {
  it('«Sempre»: +2 alle carte create nella tua mano (e le tengono quando le giochi)', () => {
    const f = [e('o_hand_buff', { amount: 2, hf: 'created' })];
    expect(text(f)).toBe('Sempre: Le carte create nella tua mano hanno +2 Influenza (e la tengono quando le giochi).');
    const g = table(f);
    place(g, 0, 0, 'FX');
    const made = addToHand(g, 0, 'D2', { created: true })!;
    const plain = addToHand(g, 0, 'D3')!;
    expect(handBonus(g, 0, made)).toBe(2);
    expect(handBonus(g, 0, plain)).toBe(0);
    expect(buildView(g, 0).hand.find((h) => h.hid === made.hid)!.presMod).toBe(2);
    g.s.sides[0].charge = 99;
    resolveTurn(g, [[{ hid: made.hid, zone: 1 }], []]);
    expect(pres(g, g.s.units.find((u) => u.code === 'D2')!)).toBe(5);
  });

  it('«Sempre»: +1 alle tue altre carte qui per ogni turno in cui hai scartato', () => {
    const g = table([e('o_buff', { scope: 'here', amtOf: 'count', amount: 1, per: 'discard_turns', filter: 'all' })]);
    place(g, 0, 1, 'FX');
    const mate = place(g, 0, 1, 'N01');
    g.s.sides[0].discardTurns = 3;
    expect(pres(g, mate)).toBe(4);
  });

  it('«più forte di questa» con l’Influenza di inizio turno: +3 e si sposta lo stesso', () => {
    const f = [
      e('give', { target: 'self', amount: 3, cond: 'foe_played_stronger' }, { on: 'endTurn' }),
      e('move_self', { dest: 'foe_new_stronger', win: 'yes', drag: 'none' }, { on: 'endTurn' }),
    ];
    const g = table(f);
    const fx = place(g, 0, 0, 'FX');
    fx.arrivedTurn = 0;
    const ph = addToHand(g, 1, 'D3')!;
    g.s.sides[1].charge = 99;
    resolveTurn(g, [[], [{ hid: ph.hid, zone: 2 }]]);
    expect(pres(g, fx)).toBe(7);
    expect(fx.zone).toBe(2);
    expect(fx.data.snapB).toBeUndefined();
  });

  it('A fine turno, una volta per partita, se il lato qui è pieno raddoppia; altrimenti +1', () => {
    const f = [
      e('double', { target: 'self', cond: 'full_here' }, { on: 'endTurn', limit: 'game' }),
      e('give', { target: 'self', amount: 1 }, { on: 'endTurn', link: 'else' }),
    ];
    expect(validateEffects(f)).toBeNull();
    expect(text(f)).toBe(
      "A fine turno: Se hai tutti i posti pieni qui, raddoppia l'Influenza di questa carta (una volta per partita). Altrimenti, +1 Influenza a questa carta.",
    );
    const g = table(f);
    play(g, 1);
    const fx = fxUnit(g);
    expect(pres(g, fx)).toBe(5);
    for (const c of ['N01', 'N02', 'N03']) place(g, 0, 1, c);
    startTurn(g);
    resolveTurn(g, [[], []]);
    expect(pres(g, fx)).toBe(10);
    startTurn(g);
    resolveTurn(g, [[], []]);
    expect(pres(g, fx)).toBe(11);
  });

  it('−7 divisa a caso, un punto alla volta, fra le carte avversarie', () => {
    const f = [e('take', { target: 'foe_all', amount: 7, how: 'spread' })];
    expect(text(f)).toBe("All'arrivo: −7 Influenza in tutto, un punto alla volta a una carta a caso fra tutte le carte avversarie.");
    const g = table(f);
    const foes = [place(g, 1, 0, 'D3'), place(g, 1, 2, 'D3')];
    play(g, 1);
    expect(foes.reduce((a, u) => a + u.bonus, 0)).toBe(-7);
  });

  it('per ogni rione, mescola una carta nel mazzo di chi lo sta perdendo', () => {
    const f = [e('deck_add', { what: 'card', code: 'D2', n: 1, side: 'zone_losers', where: 'top' })];
    expect(text(f)).toBe("All'arrivo: Per ogni rione, mette in cima «D2» nel mazzo di chi lo sta perdendo.");
    const g = table(f);
    place(g, 1, 0, 'D3');
    place(g, 0, 2, 'D3');
    play(g, 1);
    // Rione 1: perdi tu; rione 2: perde l'avversario (FX); rione 3: perde l'avversario.
    expect(g.s.sides[0].hand.filter((h) => h.code === 'D2').length + g.s.sides[0].deck.filter((c) => c === 'D2').length).toBe(1);
    expect(g.s.sides[1].hand.filter((h) => h.code === 'D2').length + g.s.sides[1].deck.filter((c) => c === 'D2').length).toBe(2);
  });

  it('esilia questa carta per riportare qui la tua carta eliminata più forte, raddoppiata', () => {
    const f = [e('exile', { target: 'self' }), e('revive', { from: 'eliminated', which: 'strong', where: 'here', pm: 'double', arrive: 'no' })];
    expect(validateEffects(f)).toBeNull();
    const g = table(f);
    for (let i = 0; i < 4; i++) place(g, 0, 1, i === 0 ? 'N01' : 'N02');
    eliminate(g, place(g, 0, 0, 'D3'), 1);
    eliminate(g, g.s.units.find((u) => u.code === 'N01')!, 1);
    play(g, 1);
    expect(g.s.units.some((u) => u.code === 'FX')).toBe(false);
    expect(g.s.sides[0].exiled).toContain('FX');
    const back = g.s.units.find((u) => u.code === 'D3')!;
    expect(back.zone).toBe(1);
    expect(pres(g, back)).toBe(10);
  });

  it('a fine turno si scarta da sola dalla mano', () => {
    const f = [e('x_effect', { when: 'turn_end', what: 'discard_self' })];
    expect(text(f)).toContain('A fine turno, se questa carta è nella tua mano, la scarti.');
    const g = table(f);
    addToHand(g, 0, 'FX');
    resolveTurn(g, [[], []]);
    expect(g.s.sides[0].hand.some((h) => h.code === 'FX')).toBe(false);
    expect(g.s.sides[0].discard).toContain('FX');
  });

  it('in questo turno i tuoi «A fine turno» scattano due volte', () => {
    const g = table([e('end_twice', {})], 1, [mk('ET', 1, 1, [e('give', { target: 'self', amount: 1 }, { on: 'endTurn' })])]);
    const et = place(g, 0, 0, 'ET');
    play(g, 1);
    expect(pres(g, et)).toBe(3);
    startTurn(g);
    resolveTurn(g, [[], []]);
    expect(pres(g, et)).toBe(4);
  });

  it('fa scattare gli «Attiva» delle tue altre carte qui senza usarli', () => {
    const act = mk('AC', 1, 1, [e('give', { target: 'self', amount: 2 }, { on: 'activate', onCost: 0 })]);
    const g = table([e('activate_others', { scope: 'here' })], 1, [act]);
    const a = place(g, 0, 1, 'AC');
    play(g, 1);
    expect(pres(g, a)).toBe(3);
    expect(a.data.actUsed).toBeUndefined();
  });
});

describe('Meccaniche nuove', () => {
  it('finché è in mano, nei turni pari le tue carte le gioca il caso', () => {
    const g = table([e('h_autoplay', { when: 'even' })]);
    addToHand(g, 0, 'FX');
    g.s.turn = 1;
    expect(forcedModes(g, 0)).not.toContain('random');
    g.s.turn = 2;
    expect(forcedModes(g, 0)).toContain('random');
    expect(forcedModes(g, 1)).not.toContain('random');
  });

  it('…oppure le gioca il bot al posto tuo', () => {
    const f = [e('h_autoplay', { when: 'even', who: 'bot' })];
    expect(text(f)).toBe('In mano: Finché è nella tua mano, nei turni pari le tue carte le gioca il bot al posto tuo (anche questa).');
    const g = table(f);
    addToHand(g, 0, 'FX');
    g.s.turn = 2;
    expect(forcedModes(g, 0)).toEqual(['bot']);
    g.s.turn = 3;
    expect(forcedModes(g, 0)).toEqual([]);
    // La giocata arriva già scelta dal bot: il turno la tiene e lo scrive nel registro.
    g.s.turn = 2;
    const d2 = addToHand(g, 0, 'D2')!;
    g.s.sides[0].charge = 99;
    resolveTurn(g, [[{ hid: d2.hid, zone: 1 }], []]);
    expect(g.s.units.some((u) => u.code === 'D2')).toBe(true);
    expect(g.s.log.some((l) => JSON.stringify(l).includes('le gioca il bot'))).toBe(true);
  });

  it('segna personaggi del mazzo a tua scelta (il bot sceglie i più deboli)', () => {
    const f = [e('mark_deck', { n: 2, pick: 'choose' }, { on: 'gameStart' })];
    expect(text(f)).toBe('Inizio partita: Segna altri 2 personaggi a tua scelta del tuo mazzo (per «trasforma le carte segnate»).');
    const g = table([], 1, [mk('MK', 1, 1, f)]);
    g.s.sides[0].deck = ['D3', 'D2', 'N01', 'MK'];
    const asked: string[][] = [];
    g.decide = [
      (_g, _s, ch) => {
        asked.push(ch.options.map((o) => o.label));
        return ch.options.length - 1; // la più forte
      },
      g.decide[1],
    ];
    g.db.fx.MK.gameStart!(g, 0, 'MK');
    expect(asked[0]).toEqual(['N01 (Costo 1, Influenza 1)', 'D2 (Costo 2, Influenza 3)', 'D3 (Costo 3, Influenza 5)']);
    expect(asked[1]).toEqual(['N01 (Costo 1, Influenza 1)', 'D2 (Costo 2, Influenza 3)']);
    const marked = (gg: G) => gg.s.sides[0].deck.filter((_, i) => (deckModAt(gg, 0, i).mk ?? []).includes('MK'));
    expect(marked(g).sort()).toEqual(['D2', 'D3']);
    // Con il bot: i più deboli.
    const g2 = table([], 1, [mk('MK', 1, 1, f)]);
    g2.s.sides[0].deck = ['D3', 'D2', 'N01', 'MK'];
    g2.db.fx.MK.gameStart!(g2, 0, 'MK');
    expect(marked(g2).sort()).toEqual(['D2', 'N01']);
  });

  it('le scelte di inizio partita le fai tu, prima del primo turno, e restano nella partita salvata', () => {
    const mkCard = { ...mk('X01', 1, 1, [e('mark_deck', { n: 2, pick: 'choose' }, { on: 'gameStart' })]), name: 'Segnatrice' };
    const cards = [...CARDS, mkCard];
    const deck = [...CARDS.filter((c) => c.kind !== 'event').slice(0, 11).map((c) => c.code), 'X01'];
    const rec = newMatch(cards, THREATS, deck, 'normal', 7);
    const first = trySetup(rec);
    expect(first.ok).toBe(false);
    if (first.ok) return;
    expect(first.choice.title).toBe('Segnatrice: quale personaggio del mazzo segnare? (1 di 2)');
    const second = trySetup({ ...rec, start: [0] });
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.choice.title).toContain('(2 di 2)');
    const done = { ...rec, start: [0, 0] };
    expect(trySetup(done).ok).toBe(true);
    const g = replay(done);
    const sd = g.s.sides[0];
    const all = [...sd.deck.map((_, i) => deckModAt(g, 0, i).mk ?? []), ...sd.hand.map((h) => h.mk ?? [])];
    expect(all.filter((m) => m.includes('X01')).length).toBe(2);
    // Le partite salvate prima (senza «start») le prepara ancora il bot.
    const { start: _s, ...old } = rec;
    expect(trySetup(old).ok).toBe(true);
  });

  it('si unisce con carte del mazzo finché non ha guadagnato almeno N', () => {
    const f = [e('fuse_deck', { n: 6, which: 'top' })];
    const g = table(f);
    g.s.sides[0].deck = ['N01', 'D3', 'D2', 'D5'];
    play(g, 1);
    // Si uniscono N01 (1) e D3 (5): 6 bastano.
    expect(pres(g, fxUnit(g))).toBe(4 + 6);
    expect(g.s.sides[0].exiled).toEqual(['N01', 'D3']);
    expect(g.s.sides[0].deck).toEqual(['D2', 'D5']);
  });

  it('araldo: il prossimo personaggio che giochi; +2 se vinci il suo rione', () => {
    const f = [e('herald', {}), e('give', { target: 'self', amount: 2, cond: 'herald_win' }, { on: 'endTurn' })];
    expect(validateEffects(f)).toBeNull();
    const g = table(f);
    play(g, 0);
    expect(g.s.sides[0].heraldFor?.FX).toBe(-1);
    const fx = fxUnit(g);
    expect(pres(g, fx)).toBe(4);
    resolveTurn(g, [[playFromHand(g, 0, 'D3', 2)], []]);
    expect(g.s.sides[0].heraldFor?.FX).toBe(g.s.units.find((u) => u.code === 'D3')!.uid);
    expect(pres(g, fx)).toBe(6);
  });

  it('i prossimi personaggi che peschi sono segnati: giocati tutti, si uniscono in questa carta', () => {
    const f = [e('tag_draws', { n: 2 }, { on: 'gameStart' })];
    const g = table(f);
    g.s.sides[0].deck = ['D2', 'D3', 'FX', 'N01'];
    g.db.fx.FX.gameStart!(g, 0, 'FX');
    const a = drawCard(g, 0)!;
    const b = drawCard(g, 0)!;
    expect([a.tag, b.tag]).toEqual(['FX', 'FX']);
    g.s.sides[0].charge = 99;
    resolveTurn(g, [[{ hid: a.hid, zone: 0 }], []]);
    g.s.sides[0].charge = 99;
    resolveTurn(g, [[{ hid: b.hid, zone: 2 }], []]);
    const fx = fxUnit(g);
    expect(fx.zone).toBe(2);
    expect(pres(g, fx)).toBe(4 + 3 + 5);
    expect(g.s.units.some((u) => u.code === 'D2' || u.code === 'D3')).toBe(false);
  });

  it('segna carte del mazzo e poi le trasforma (mazzo e mano) in copie di questa', () => {
    const g = table([e('xform_marked', {})], 1, [mk('MK', 1, 1, [e('mark_deck', { n: 2 }, { on: 'gameStart' })])]);
    g.s.sides[0].deck = ['D2', 'D3', 'N01'];
    // FX segna 2 carte (come se fosse nel mazzo a inizio partita).
    const ghost = { ...place(g, 0, 0, 'N02'), code: 'FX' };
    g.s.units = g.s.units.filter((u) => u.uid !== ghost.uid);
    TEMPLATES.mark_deck.act!({ n: 2, df: 'none', dn: 3 })(g, ghost as Unit);
    const marked = g.s.sides[0].deck.filter((_, i) => (g.s.sides[0].deckMods?.[g.s.sides[0].deck[i]]?.[0]?.mk ?? []).includes('FX'));
    expect(marked.length).toBe(2);
    drawCard(g, 0);
    play(g, 1);
    const all = [...g.s.sides[0].deck, ...g.s.sides[0].hand.map((h) => h.code)];
    expect(all.filter((c) => c === 'FX').length).toBe(2);
  });

  it('colpi caricati: carica quando giochi una carta pescata in questo turno, poi si contano', () => {
    const f = [
      e('x_effect', { when: 'own_play_fresh', where: 'both', what: 'charge' }),
      e('take', { target: 'foe_random_any', amount: 1, each: 'charges' }),
    ];
    expect(validateEffects(f)).toBeNull();
    expect(text(f)).toContain('Quando giochi una carta pescata in questo turno');
    const g = table(f);
    g.s.sides[0].deck = ['FX', 'D2', 'D3', 'N01'];
    const d2 = g.s.sides[0].hand.length;
    expect(d2).toBe(0);
    drawCard(g, 0); // FX in mano
    const fresh = drawCard(g, 0)!; // D2, pescata ora
    fresh.drawnTurn = g.s.turn;
    g.s.sides[0].charge = 99;
    resolveTurn(g, [[{ hid: fresh.hid, zone: 0 }], []]);
    expect(g.s.sides[0].charges?.FX).toBe(1);
    const foe = place(g, 1, 2, 'D3');
    const hcFx = g.s.sides[0].hand.find((h) => h.code === 'FX')!;
    g.s.sides[0].charge = 99;
    resolveTurn(g, [[{ hid: hcFx.hid, zone: 1 }], []]);
    expect(pres(g, foe)).toBe(4);
  });
});

// Le carte del catalogo restano valide con i modelli nuovi.
describe('Testi e controlli', () => {
  it('ogni modello nuovo ha un testo senza buchi', () => {
    for (const id of ['judge', 'end_twice', 'activate_others', 'fuse_deck', 'herald', 'tag_draws', 'mark_deck', 'xform_marked', 'o_hand_buff', 'h_autoplay']) {
      const t = TEMPLATES[id];
      expect(t, id).toBeTruthy();
      const defs = t.params.reduce((a, x) => ({ ...a, [x.key]: x.def }), {} as Record<string, string | number>);
      expect(t.text(defs), id).not.toMatch(/undefined|NaN|  |\.\./);
    }
  });
});
