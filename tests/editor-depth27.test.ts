// Meccaniche grandi del secondo file di carte, una alla volta.
// «Ferma il totale di un rione»: il totale resta al valore di adesso e da lì in poi non cambia più.
// «Copia un'altra carta» in mano: Costo preciso, metà dell'Influenza, copia temporanea (esce dal gioco se non la giochi in tempo).
// «Indebolisce le carte avversarie» su una sola carta e con l'Influenza di questa carta; «Inverte l'Influenza» di questa carta.
// «Si unisce» prendendo il testo due volte (i suoi effetti contano doppio).
// «Obbliga le giocate finché è in gioco»: per esempio la prima carta di ogni turno la gioca il caso.
// «Mette in gioco» al posto di ogni carta colpita dall'effetto prima; «Elimina» le carte nei rioni vicini.
// «Ha gli «A fine turno» di altre carte»; «Copia l'effetto» di tutte le tue altre carte (per esempio i loro «All'arrivo»).
// «Quando il suo testo cambia», «Rimette il testo originale», le carte con il testo cambiato e la quantità che cresce.
// «Protegge» dalla perdita dell'effetto e «Cambia il Costo di carte in gioco».
// «Pesca la carta colpita», «se questa carta ha più Influenza della carta colpita» e «rifà il suo «All'arrivo»» quando giochi quella carta.
// Dieci carte rifinite: unione che poi usa l'«All'arrivo», «Spostabile» con condizione, mete e ricompense nuove,
// unione al contrario anche da eliminata, Dadi avanzati consumati, protezione dalla sola eliminazione, filtro con i «Sempre».
import { describe, expect, it } from 'vitest';
import { addToHand, addToken, changePresence, computeBoard, destroyZone, eliminate, exile, fuseInto, moveUnit, returnToHand, silence } from '../src/engine/core';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { count } from '../src/engine/effects/helpers';
import { forcedModes, moveRights, resolveTurn, startTurn } from '../src/engine/game';
import type { CardDef, EffectSpec, G } from '../src/engine/types';
import { buildView } from '../src/engine/view';
import { dbWith, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const text = (fx: EffectSpec[]) => cardPlainText(mk('X', 1, 1, fx));

const MORE: CardDef[] = [mk('D2', 2, 3), mk('D3', 3, 5), mk('D5', 5, 4)];

function table(fx: EffectSpec[], seed = 1): G {
  const g = game(dbWith([...MORE, mk('FX', 1, 4, fx)]), { seed });
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
const play = (g: G, zone = 1, code = 'FX') => resolveTurn(g, [[playFromHand(g, 0, code, zone)], []]);
const tot = (g: G, z: number, side: 0 | 1) => computeBoard(g).totals[z][side];
const freeze = (who = 'mine', where = 'here') => [e('freeze_total', { who, where })];

describe('Ferma il totale di un rione', () => {
  it('scrive il testo giusto per ogni scelta', () => {
    for (const who of ['mine', 'foe', 'both']) for (const where of ['here', 'others', 'all']) expect(validateEffects(freeze(who, where))).toBeNull();
    expect(text(freeze())).toContain('Il tuo totale in questo rione resta fermo al valore di adesso: da qui in poi non cambia più, qualunque cosa succeda.');
    expect(text(freeze('foe'))).toContain("Il totale dell'avversario in questo rione resta fermo");
    expect(text(freeze('both'))).toContain('I totali di tutti e due i giocatori in questo rione restano fermi al valore di adesso: da qui in poi non cambiano più');
    expect(text(freeze('mine', 'others'))).toContain('I tuoi totali negli altri rioni restano fermi');
    expect(text(freeze('foe', 'all'))).toContain("I totali dell'avversario in ogni rione restano fermi");
  });

  it('il tuo totale qui resta al valore di quando arriva, anche se arrivano carte o cambia l\'Influenza', () => {
    const g = table(freeze());
    const d = place(g, 0, 1, 'D2');
    play(g);
    expect(tot(g, 1, 0)).toBe(7); // 3 + 4 di questa carta
    place(g, 0, 1, 'D3');
    changePresence(g, d, 5, null);
    expect(tot(g, 1, 0)).toBe(7);
    // Negli altri rioni e per l'avversario tutto cambia come sempre.
    place(g, 0, 0, 'D3');
    place(g, 1, 1, 'D5');
    expect(tot(g, 0, 0)).toBe(5);
    expect(tot(g, 1, 1)).toBe(4);
    expect(g.s.log.some((l) => l.text.includes('resta fermo a 7'))).toBe(true);
  });

  it('chi conduce il rione si decide con il totale fermo', () => {
    const g = table(freeze());
    play(g);
    expect(tot(g, 1, 0)).toBe(4);
    place(g, 1, 1, 'D2'); // 3: conduci tu
    expect(computeBoard(g).leader[1]).toBe(0);
    place(g, 0, 1, 'D3'); // non conta più
    place(g, 1, 1, 'D2'); // 6: conduce l'avversario
    expect(computeBoard(g).leader[1]).toBe(1);
  });

  it('ferma il totale dell\'avversario, o quelli di tutti e due', () => {
    let g = table(freeze('foe'));
    place(g, 1, 1, 'D5');
    play(g);
    expect(tot(g, 1, 1)).toBe(4);
    place(g, 1, 1, 'D3');
    expect(tot(g, 1, 1)).toBe(4);
    place(g, 0, 1, 'D3');
    expect(tot(g, 1, 0)).toBe(9); // il tuo cambia ancora

    g = table(freeze('both'));
    place(g, 1, 1, 'D2');
    play(g);
    place(g, 0, 1, 'D3');
    place(g, 1, 1, 'D3');
    expect([tot(g, 1, 0), tot(g, 1, 1)]).toEqual([4, 3]);
  });

  it('«gli altri rioni» e «ogni rione»', () => {
    let g = table(freeze('mine', 'others'));
    place(g, 0, 0, 'D2');
    play(g);
    place(g, 0, 0, 'D3');
    place(g, 0, 2, 'D3');
    place(g, 0, 1, 'D3');
    expect([tot(g, 0, 0), tot(g, 1, 0), tot(g, 2, 0)]).toEqual([3, 9, 0]);

    g = table(freeze('mine', 'all'));
    play(g);
    for (const z of [0, 1, 2]) place(g, 0, z, 'D3');
    expect([tot(g, 0, 0), tot(g, 1, 0), tot(g, 2, 0)]).toEqual([0, 4, 0]);
  });

  it('resta fermo nei turni dopo; un rione distrutto non vale niente lo stesso', () => {
    const g = table(freeze());
    play(g);
    startTurn(g);
    resolveTurn(g, [[], []]);
    place(g, 0, 1, 'D3');
    expect(tot(g, 1, 0)).toBe(4);
    destroyZone(g, 1);
    expect(tot(g, 1, 0)).toBe(0);
  });

  it('il tabellone lo mostra, e le carte coperte non fanno più «+?» su quel totale', () => {
    const g = table(freeze());
    play(g);
    const cov = place(g, 0, 1, 'D3');
    cov.data.covered = 1;
    const foeView = buildView(g, 1).zones[1];
    expect(foeView.frozen).toEqual([true, false]);
    expect(foeView.totals[0]).toBe(4);
    expect(foeView.hiddenFoe).toBe(false);
    expect(buildView(g, 0).zones[0].frozen).toEqual([false, false]);
  });
});

describe('Copia in mano: Costo preciso, metà Influenza, temporanea', () => {
  const loki = [e('copy_card', { source: 'event_unit', dest: 'hand', ch: 'set', cset: 1, ph: 'half', temp: 'yes' }, { on: 'own_draw' })];
  /** Una carta in gioco che copia ogni carta che peschi; il mazzo ha solo D3 (Costo 3, Influenza 5). */
  function lokiTable(fx = loki): G {
    const g = table(fx);
    place(g, 0, 1, 'FX');
    g.s.sides[0].deck = ['D3', 'D3'];
    return g;
  }

  it('scrive il testo giusto', () => {
    expect(validateEffects(loki)).toBeNull();
    expect(text(loki)).toContain(`(costa 1, con metà della sua Influenza, per eccesso). È temporanea: se non la giochi nel primo turno in cui puoi, esce dal gioco.`);
    expect(text([e('copy_card', { source: 'event_unit', dest: 'hand', costMod: -1, presMod: 2 }, { on: 'own_draw' })])).toContain('(costa 1 in meno, +2 Influenza).');
  });

  it('la copia costa 1, ha metà Influenza per eccesso e, se non la giochi, a fine turno esce dal gioco', () => {
    const g = lokiTable();
    startTurn(g);
    const copy = g.s.sides[0].hand.find((h) => h.created)!;
    expect(copy.code).toBe('D3');
    expect(3 + copy.costMod).toBe(1);
    expect(5 + copy.presMod).toBe(3);
    expect(copy.tempTurn).toBe(g.s.turn);
    expect(buildView(g, 0).hand.find((h) => h.hid === copy.hid)!.tempTurn).toBe(g.s.turn);
    resolveTurn(g, [[], []]);
    expect(g.s.sides[0].hand.some((h) => h.hid === copy.hid)).toBe(false);
    expect(g.s.sides[0].hand.some((h) => h.code === 'D3' && !h.created)).toBe(true); // la carta pescata resta
    expect(g.s.sides[0].exiled).toContain('D3');
    expect(g.s.log.some((l) => l.text.includes('temporanea, non è stata giocata in tempo'))).toBe(true);
  });

  it('se la giochi nel turno giusto entra in gioco normalmente', () => {
    const g = lokiTable();
    startTurn(g);
    const copy = g.s.sides[0].hand.find((h) => h.created)!;
    g.s.sides[0].charge = 1;
    resolveTurn(g, [[{ hid: copy.hid, zone: 0 }], []]);
    const u = g.s.units.find((x) => x.code === 'D3' && x.zone === 0)!;
    expect(u).toBeDefined();
    expect(computeBoard(g).pres.get(u.uid)).toBe(3);
    expect(g.s.sides[0].exiled).not.toContain('D3');
  });

  it('una copia temporanea che arriva durante lo svelamento si può giocare nel turno dopo', () => {
    const f = [e('copy_card', { source: 'self', dest: 'hand', temp: 'yes' })];
    const g = table(f);
    play(g);
    const copy = g.s.sides[0].hand.find((h) => h.code === 'FX')!;
    expect(copy.tempTurn).toBe(g.s.turn + 1);
    startTurn(g);
    expect(g.s.sides[0].hand.some((h) => h.hid === copy.hid)).toBe(true);
    resolveTurn(g, [[], []]);
    expect(g.s.sides[0].hand.some((h) => h.hid === copy.hid)).toBe(false);
  });

  it('senza le opzioni nuove la copia resta come prima (modifiche di Costo e Influenza, non temporanea)', () => {
    const g = lokiTable([e('copy_card', { source: 'event_unit', dest: 'hand', costMod: -1, presMod: 2 }, { on: 'own_draw' })]);
    startTurn(g);
    const copy = g.s.sides[0].hand.find((h) => h.created)!;
    expect([copy.costMod, copy.presMod, copy.tempTurn]).toEqual([-1, 2, undefined]);
    addToHand(g, 0, 'D2', { temp: true });
    expect(g.s.sides[0].hand.at(-1)!.tempTurn).toBe(g.s.turn);
  });
});

describe('Una sola carta avversaria, quanto l\'Influenza di questa carta; inverte questa carta', () => {
  const negFx = [
    e('o_debuff', { scope: 'here', k: 'top', amtOf: 'self', dir: 'up', cond: 'front_line' }),
    e('invert_pres', { target: 'self', cond: 'back_line' }),
  ];
  function negTable(fx = negFx): G {
    const g = game(dbWith([...MORE, mk('NEG', 4, -10, fx)]), { seed: 1 });
    g.s.sides[0].hand = [];
    g.s.sides[1].hand = [];
    return g;
  }
  const presOf = (g: G, u: { uid: number }) => computeBoard(g).pres.get(u.uid);

  it('scrive il testo giusto', () => {
    expect(validateEffects(negFx)).toBeNull();
    const t = text(negFx);
    expect(t).toContain('Sempre: Se è in prima linea, la carta avversaria con più Influenza qui (a parità, la prima arrivata) ha +X Influenza, dove X è l\'Influenza di questa carta (se X è negativa, la perde).');
    expect(t).toContain("inverte l'Influenza di questa carta: se è positiva diventa negativa, e viceversa.");
    expect(text([e('o_debuff', { scope: 'here', amtOf: 'self', dir: 'down' })])).toContain('Le carte avversarie qui hanno −X Influenza, dove X è l\'Influenza di questa carta (se X è negativa, la prendono).');
    expect(text([e('o_debuff', { scope: 'here', k: 'low', amount: 2 })])).toContain('La carta avversaria con meno Influenza qui (a parità, la prima arrivata) ha −2 Influenza.');
  });

  it('in prima linea: la carta avversaria più forte qui prende −10 (le altre no)', () => {
    const g = negTable();
    const neg = place(g, 0, 1, 'NEG');
    const weak = place(g, 1, 1, 'D5'); // 4
    const strong = place(g, 1, 1, 'D3'); // 5
    const far = place(g, 1, 0, 'D3');
    expect(presOf(g, neg)).toBe(-10); // scritta −10: conta −10
    expect(presOf(g, strong)).toBe(0);
    expect(presOf(g, weak)).toBe(4);
    expect(presOf(g, far)).toBe(5);
  });

  it('a parità prende la prima arrivata', () => {
    const g = negTable([e('o_debuff', { scope: 'here', k: 'top', amount: 2 })]);
    place(g, 0, 1, 'NEG');
    const first = place(g, 1, 1, 'D2');
    const second = place(g, 1, 1, 'D2');
    expect([presOf(g, first), presOf(g, second)]).toEqual([1, 3]);
  });

  it('in seconda linea: all\'arrivo inverte la sua Influenza (da −10 a +10) e il «Sempre» non vale', () => {
    const g = negTable();
    place(g, 0, 1, 'D2');
    place(g, 0, 1, 'D2');
    const foe = place(g, 1, 1, 'D3');
    resolveTurn(g, [[playFromHand(g, 0, 'NEG', 1)], []]);
    const neg = g.s.units.find((u) => u.code === 'NEG')!;
    expect(presOf(g, neg)).toBe(10);
    expect(presOf(g, foe)).toBe(5);
    expect(computeBoard(g).totals[1][0]).toBe(16);
  });

  it('con «in meno» e l\'Influenza di questa carta toglie quella; senza le opzioni nuove resta come prima', () => {
    let g = table([e('o_debuff', { scope: 'here', amtOf: 'self', dir: 'down' })]);
    const a = place(g, 1, 1, 'D3');
    const b = place(g, 1, 1, 'D5');
    play(g);
    expect([presOf(g, a), presOf(g, b)]).toEqual([1, 0]); // −4 a tutte e due

    g = table([e('o_debuff', { scope: 'here', amount: 1 })]);
    const c = place(g, 1, 1, 'D3');
    const d = place(g, 1, 1, 'D5');
    play(g);
    expect([presOf(g, c), presOf(g, d)]).toEqual([4, 3]);
  });
});

describe('Si unisce prendendo due copie del testo', () => {
  const OB = mk('OB', 2, 3, [e('o_buff', { scope: 'here', amount: 1 })]);
  const hiveFx = [
    e('fuse', { target: 'own_random_any', text: 'twice' }),
    e('summon', { from: 'self_copy', where: 'here', side: 'own', arrive: 'no' }, { on: 'startTurn' }),
    e('return_board', { target: 'self', costMod: 2 }, { on: 'startTurn' }),
  ];
  function hiveTable(fx = hiveFx): G {
    const g = game(dbWith([...MORE, OB, mk('HIVE', 1, -5, fx)]), { seed: 1 });
    g.s.sides[0].hand = [];
    g.s.sides[1].hand = [];
    return g;
  }
  const presOf = (g: G, u: { uid: number }) => computeBoard(g).pres.get(u.uid);

  it('scrive il testo giusto', () => {
    expect(validateEffects(hiveFx)).toBeNull();
    const t = text(hiveFx);
    expect(t).toContain("Si unisce con un'altra tua carta a caso: ne prende l'Influenza e due copie del testo (i suoi effetti contano doppio)");
    expect(t).toContain('costa 2 in più');
  });

  it('i «Sempre» della carta unita contano due volte, e la scheda mostra «(×2)»', () => {
    const g = hiveTable();
    place(g, 0, 0, 'OB');
    resolveTurn(g, [[playFromHand(g, 0, 'HIVE', 1)], []]);
    const hive = g.s.units.find((u) => u.code === 'HIVE')!;
    expect(g.s.units.some((u) => u.code === 'OB')).toBe(false);
    expect(hive.extra).toEqual(['OB', 'OB']);
    expect(presOf(g, hive)).toBe(-2); // −5 + 3 dell'unione
    const d = place(g, 0, 1, 'D2');
    expect(presOf(g, d)).toBe(5); // 3 + 1 + 1
    const uv = buildView(g, 0).zones[1].units[0].find((x) => x.uid === hive.uid)!;
    expect(uv.extra.map((x) => x.label)).toEqual(['OB (×2)']);
  });

  it('con «sì» resta una copia sola; mai più di due copie dello stesso testo', () => {
    let g = hiveTable([e('fuse', { target: 'own_random_any', text: 'yes' })]);
    place(g, 0, 0, 'OB');
    resolveTurn(g, [[playFromHand(g, 0, 'HIVE', 1)], []]);
    let d = place(g, 0, 1, 'D2');
    expect(presOf(g, d)).toBe(4);

    // Unione a mano: OB (che ha già preso il testo di D3) dentro Hive, che aveva già OB una volta.
    g = hiveTable([e('fuse', { target: 'own_random_any', text: 'twice' })]);
    const a = place(g, 0, 0, 'OB');
    a.extra = ['D3'];
    const hive = place(g, 0, 1, 'HIVE');
    hive.extra = ['OB'];
    expect(fuseInto(g, hive, a, 2)).toBe(true);
    expect(hive.extra).toEqual(['OB', 'OB', 'D3', 'D3']);
  });

  it('a inizio turno: una copia qui e l\'originale torna in mano a +2 di Costo', () => {
    const g = hiveTable();
    place(g, 0, 0, 'OB');
    resolveTurn(g, [[playFromHand(g, 0, 'HIVE', 1)], []]);
    startTurn(g);
    const here = g.s.units.filter((u) => u.code === 'HIVE');
    expect(here.length).toBe(1);
    expect(here[0].zone).toBe(1);
    expect(here[0].extra ?? []).toEqual([]); // la copia ha solo il testo di Hive
    const back = g.s.sides[0].hand.find((h) => h.code === 'HIVE')!;
    expect(back.costMod).toBe(2);
  });
});

describe('Obbliga le giocate finché è in gioco', () => {
  const force = (mode = 'first', who = 'own', extra: Record<string, string> = {}) => [e('o_force', { mode, who, ...extra })];
  const mine = (g: G, side: 0 | 1 = 0) => g.s.units.filter((u) => u.side === side && u.code !== 'FX');

  it('scrive il testo giusto per ogni scelta', () => {
    for (const mode of ['first', 'random', 'must', 'elsewhere']) for (const who of ['own', 'foe', 'all']) {
      expect(validateEffects(force(mode, who))).toBeNull();
      expect(text(force(mode, who)).length).toBeGreaterThan(20);
    }
    expect(text(force())).toContain('Sempre: Ogni turno la tua prima carta la gioca il caso: una carta a caso della tua mano, in un rione a caso, anche se non ne scegli nessuna. Le altre le scegli tu.');
    expect(text(force('first', 'foe'))).toContain("la prima carta dell'avversario la gioca il caso");
    expect(text(force('must', 'all'))).toContain('ogni giocatore deve giocare almeno una carta');
  });

  it('se non scegli nessuna carta, ne gioca una il caso', () => {
    const g = table(force());
    place(g, 0, 1, 'FX');
    hand(g, 0, 'D2');
    hand(g, 0, 'D3');
    g.s.sides[0].charge = 9;
    expect(forcedModes(g, 0)).toEqual(['first']);
    expect(forcedModes(g, 1)).toEqual([]);
    expect(buildView(g, 0).forced).toEqual(['first']);
    expect(buildView(g, 0).foeForced).toEqual([]);
    resolveTurn(g, [[], []]);
    expect(mine(g).length).toBe(1);
    expect(['D2', 'D3']).toContain(mine(g)[0].code);
    expect(g.s.log.some((l) => l.text.includes('la gioca il caso: una carta a caso'))).toBe(true);
  });

  it('la prima carta scelta la cambia il caso; le altre restano dove le hai messe', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const g = table(force(), seed);
      place(g, 0, 1, 'FX');
      const a = playFromHand(g, 0, 'D2', 0);
      const b = playFromHand(g, 0, 'D3', 2);
      hand(g, 0, 'D5');
      resolveTurn(g, [[a, b], []]);
      const cards = mine(g);
      expect(cards.length).toBe(2);
      expect(cards.some((u) => u.code === 'D3' && u.zone === 2)).toBe(true);
      expect(cards.filter((u) => u.code !== 'D3').every((u) => u.code === 'D2' || u.code === 'D5')).toBe(true);
    }
  });

  it("«per l'avversario» vale solo per l'avversario, e la condizione lo spegne", () => {
    let g = table(force('first', 'foe'));
    place(g, 0, 1, 'FX');
    expect(forcedModes(g, 0)).toEqual([]);
    expect(forcedModes(g, 1)).toEqual(['first']);
    g = table(force('first', 'own', { cond: 'winning_here' }));
    place(g, 0, 1, 'FX');
    expect(forcedModes(g, 0)).toEqual(['first']);
    place(g, 1, 1, 'D3'); // 5 contro 4: non stai più vincendo qui
    expect(forcedModes(g, 0)).toEqual([]);
  });

  it('Phalanx of One: la ricetta è valida', () => {
    const fx = [
      e('o_force', { mode: 'first', who: 'own' }),
      e('set_text', { target: 'own_all_here', into: 'self', cond: 'winning_here' }, { on: 'startTurn' }),
    ];
    expect(validateEffects(fx)).toBeNull();
    expect(text(fx)).toContain('Ogni turno la tua prima carta la gioca il caso');
  });
});

describe('Al posto di ogni carta colpita, e «Elimina» nei rioni vicini', () => {
  const ultron = [
    e('o_buff', { scope: 'neighbors', amount: 2, tf: 'front', cond: 'front_line' }),
    e('eliminate', { target: 'own_neighbors', tf: 'front', cond: 'back_line' }),
    e('summon', { from: 'card', code: 'DRONE', where: 'prev_zones', side: 'own', arrive: 'no' }, { link: 'then' }),
    e('give', { target: 'prev_unit', amount: 1, each: 'prev_hits' }, { link: 'then' }),
  ];
  function ultronTable(): G {
    const g = game(dbWith([...MORE, mk('DRONE', 1, 1), mk('FX', 3, 0, ultron)]), { seed: 1 });
    g.s.sides[0].hand = [];
    g.s.sides[1].hand = [];
    return g;
  }
  const presOf = (g: G, u: { uid: number }) => computeBoard(g).pres.get(u.uid);

  it('scrive il testo giusto e vuole il legame «Se lo fai»', () => {
    const real = ultron.map((x) => (x.template === 'summon' ? { ...x, params: { ...x.params, code: 'C01' } } : x));
    expect(validateEffects(real)).toBeNull();
    const t = text(real);
    expect(t).toContain('Se è in seconda linea, elimina le tue carte nei rioni vicini');
    expect(t).toMatch(/Se lo fai, mette in gioco .+ al posto di ogni carta colpita dall'effetto prima \(nel suo rione\), senza il suo «All'arrivo»\./);
    expect(validateEffects([e('summon', { from: 'card', code: 'C01', where: 'prev_zones' })])).toContain('«Se lo fai»');
  });

  it('in seconda linea: elimina le tue carte in prima linea nei rioni vicini e mette un drone al posto di ognuna', () => {
    const g = ultronTable();
    const a = place(g, 0, 0, 'D2');
    const b = place(g, 0, 0, 'D5');
    const back = place(g, 0, 0, 'D3'); // seconda linea: resta
    const c = place(g, 0, 2, 'D2');
    const foe = place(g, 1, 0, 'D3'); // avversaria: resta
    place(g, 0, 1, 'D2');
    place(g, 0, 1, 'D2');
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    for (const u of [a, b, c]) expect(g.s.units.includes(u)).toBe(false);
    expect(g.s.units.includes(back)).toBe(true);
    expect(g.s.units.includes(foe)).toBe(true);
    const drones = g.s.units.filter((u) => u.code === 'DRONE');
    expect(drones.map((u) => u.zone).sort()).toEqual([0, 0, 2]);
    // +1 per ogni carta colpita: 1 + 3.
    for (const d of drones) expect(presOf(g, d)).toBe(4);
  });

  it('in prima linea: niente eliminazioni, le tue carte in prima linea nei rioni vicini hanno +2', () => {
    const g = ultronTable();
    const a = place(g, 0, 0, 'D2');
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    expect(g.s.units.includes(a)).toBe(true);
    expect(g.s.units.some((u) => u.code === 'DRONE')).toBe(false);
    expect(presOf(g, a)).toBe(5);
  });

  it('senza carte da eliminare non mette nessun drone', () => {
    const g = ultronTable();
    place(g, 0, 1, 'D2');
    place(g, 0, 1, 'D2');
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    expect(g.s.units.some((u) => u.code === 'DRONE')).toBe(false);
  });
});

describe('Gli «A fine turno» di altre carte, e la copia da tutte le tue altre carte', () => {
  const team = (c: CardDef, t: string): CardDef => ({ ...c, team: t });
  const legion = [
    e('copy_fx', { source: 'own_all', sf: 'team_of', sfc: 'MA', mode: 'arrive' }),
    e('o_borrow', { who: 'own_all', tf: 'team_of', tfc: 'MA', what: 'all' }),
    e('o_borrow', { who: 'own_all', tf: 'team_of', tfc: 'MA', what: 'end' }),
  ];
  // Due mutanti e un'altra carta, con gli stessi effetti: All'arrivo +2 a sé, Sempre +1 alle altre qui, A fine turno +1 a sé.
  const mfx = [
    e('give', { target: 'self', amount: 2 }),
    e('o_buff', { scope: 'here', amount: 1 }),
    e('give', { target: 'self', amount: 1 }, { on: 'endTurn' }),
  ];
  function legionTable(fx = legion): G {
    const g = game(
      dbWith([...MORE, team(mk('MA', 2, 1, mfx), 'Mutanti'), team(mk('MB', 2, 1, mfx), 'Mutanti'), team(mk('NO', 2, 1, mfx), 'Altri'), mk('LEG', 6, 7, fx)]),
      { seed: 1 },
    );
    g.s.sides[0].hand = [];
    g.s.sides[1].hand = [];
    return g;
  }
  const presOf = (g: G, u: { uid: number }) => computeBoard(g).pres.get(u.uid);

  it('scrive il testo giusto', () => {
    const real = legion.map((x) => ({ ...x, params: { ...x.params, ...(x.params.sfc ? { sfc: 'C01' } : {}), ...(x.params.tfc ? { tfc: 'C01' } : {}) } }));
    expect(validateEffects(real)).toBeNull();
    const t = text(real);
    expect(t).toContain("Fa scattare come suoi gli «All'arrivo» di tutte le tue altre carte");
    expect(t).toContain('Ha anche gli effetti «A fine turno» delle tue altre carte in gioco');
    expect(t).toContain('a fine turno li fa come suoi');
    expect(text([e('copy_fx', { source: 'own_all_here', mode: 'text' })])).toContain('Ottiene anche i testi di ogni tua altra carta qui (al massimo 3)');
  });

  it("all'arrivo fa scattare gli «All'arrivo» di tutti i tuoi mutanti, non delle altre carte", () => {
    const g = legionTable([legion[0]]);
    place(g, 0, 0, 'MA');
    place(g, 0, 2, 'MB');
    place(g, 0, 0, 'NO');
    resolveTurn(g, [[playFromHand(g, 0, 'LEG', 1)], []]);
    const leg = g.s.units.find((u) => u.code === 'LEG')!;
    expect(leg.bonus).toBe(4); // +2 da MA e +2 da MB, niente da NO
  });

  it("due carte così non si fanno scattare a vicenda all'infinito", () => {
    const g = legionTable([e('copy_fx', { source: 'own_all', mode: 'arrive' })]);
    const other = place(g, 0, 0, 'LEG');
    place(g, 0, 2, 'MA');
    resolveTurn(g, [[playFromHand(g, 0, 'LEG', 1)], []]);
    const leg = g.s.units.find((u) => u.code === 'LEG' && u !== other)!;
    expect(leg.bonus).toBe(2); // solo l'«All'arrivo» di MA; quello dell'altra carta copia, ma dentro una copia non scatta
  });

  it('a fine turno fa come suoi gli «A fine turno» dei mutanti, senza prenderne i «Sempre»', () => {
    const g = legionTable([legion[2]]);
    place(g, 0, 0, 'MA');
    place(g, 0, 2, 'MB');
    place(g, 0, 1, 'NO');
    const leg = place(g, 0, 1, 'LEG');
    const d = place(g, 0, 1, 'D2');
    // Prima della fine del turno: D2 ha solo il +1 di NO (LEG non ha i «Sempre» dei mutanti).
    expect(presOf(g, d)).toBe(4);
    resolveTurn(g, [[], []]);
    expect(leg.bonus).toBe(2); // +1 dall'«A fine turno» di MA e +1 da quello di MB
    expect(presOf(g, d)).toBe(4);
  });

  it('con tutti e tre gli effetti: «Sempre» e «A fine turno» dei mutanti insieme', () => {
    const g = legionTable();
    place(g, 0, 0, 'MA');
    place(g, 0, 2, 'MB');
    resolveTurn(g, [[playFromHand(g, 0, 'LEG', 1)], []]);
    const leg = g.s.units.find((u) => u.code === 'LEG')!;
    expect(leg.bonus).toBe(6); // +4 dagli «All'arrivo», +2 dagli «A fine turno»
    const d = place(g, 0, 1, 'D2');
    expect(presOf(g, d)).toBe(5); // 3 + 1 + 1 dai «Sempre» di MA e MB
  });
});

describe('Quando il suo testo cambia, e il testo originale', () => {
  const dream = [
    e('o_per', { count: 'text_changed', amount: 1, dir: 'up', grow: 'text' }),
    e('restore_text', { target: 'self' }, { on: 'self_text' }),
  ];
  const setter = [e('set_text', { target: 'foe_strongest_here', into: 'card', code: 'D2' })];
  function dreamTable(): G {
    const g = game(dbWith([...MORE, mk('DQ', 6, 8, dream), mk('SET', 1, 1, setter), mk('BK', 7, 10, [e('give', { target: 'self', amount: 3 }, { on: 'self_text' })])]), { seed: 1 });
    g.s.sides[0].hand = [];
    g.s.sides[1].hand = [];
    return g;
  }
  const presOf = (g: G, u: { uid: number }) => computeBoard(g).pres.get(u.uid);

  it('scrive il testo giusto', () => {
    expect(validateEffects(dream)).toBeNull();
    const t = text(dream);
    expect(t).toContain('Sempre: +1 Influenza per ogni carta in gioco con il testo cambiato (sostituito, tolto o con un testo in più). Ogni volta che il testo di questa carta cambia, la quantità per ogni carta cresce di 1.');
    expect(t).toContain("Quando il suo testo cambia (sostituito, tolto o con un testo in più): Rimette il testo originale di questa carta");
  });

  it('conta le carte in gioco con il testo sostituito, tolto o con un testo in più', () => {
    const g = dreamTable();
    const a = place(g, 0, 0, 'D2');
    const b = place(g, 1, 1, 'D3');
    const c = place(g, 0, 2, 'D5');
    expect(count(g, a, 'text_changed')).toBe(0);
    a.text = 'D3';
    silence(g, b, 0);
    c.extra = ['D2'];
    expect(count(g, a, 'text_changed')).toBe(3);
  });

  it('quando gli cambiano il testo lo rimette, e il bonus per carta cresce di 1', () => {
    const g = dreamTable();
    const dq = place(g, 0, 1, 'DQ');
    const mute = place(g, 1, 0, 'D3');
    silence(g, mute, 0);
    expect(presOf(g, dq)).toBe(9); // 8 + 1 × 1 carta cambiata
    // L'avversario gli sostituisce il testo: lo rimette subito.
    resolveTurn(g, [[], [playFromHand(g, 1, 'SET', 1)]]);
    expect(dq.text).toBeUndefined();
    expect(dq.data.textHits).toBe(1);
    expect(g.s.log.some((l) => l.text.includes('ha di nuovo il suo testo'))).toBe(true);
    expect(presOf(g, dq)).toBe(10); // 8 + 2 × 1
    // Gli tolgono l'effetto: lo riprende, e la quantità sale ancora.
    silence(g, dq, 1);
    expect(dq.silenced).toBe(false);
    expect(presOf(g, dq)).toBe(11); // 8 + 3 × 1
  });

  it("scatta dal testo stampato anche se l'effetto è stato tolto", () => {
    const g = dreamTable();
    const bk = place(g, 0, 1, 'BK');
    silence(g, bk, 1);
    expect(bk.silenced).toBe(true);
    expect(bk.bonus).toBe(3);
    const u = place(g, 0, 0, 'D2');
    const into = place(g, 0, 2, 'BK');
    // Un testo in più con l'unione conta come cambio di testo.
    expect(fuseInto(g, into, u, true)).toBe(true);
    expect(into.bonus).toBe(6); // +3 dall'unione (l'Influenza di D2) e +3 perché il testo è cambiato
    expect(into.data.textHits).toBe(1);
  });

  it('«Rimette il testo originale» non fa niente a una carta con il suo testo', () => {
    const g = table([e('restore_text', { target: 'own_all_here' })]);
    const d = place(g, 0, 1, 'D2');
    play(g);
    expect(d.text).toBeUndefined();
    expect(g.s.log.some((l) => l.text.includes('ha di nuovo il suo testo'))).toBe(false);
  });
});

describe("Il testo che non si toglie e il Costo in gioco", () => {
  const bucky = [
    e('o_protect', { who: 'self', from: 'silence', by: 'any' }),
    e('o_per', { count: 'own_here', amount: 1, dir: 'down' }),
    e('give', { target: 'self', amount: 3 }, { on: 'self_text' }),
    e('cost_unit', { target: 'self', dir: 'down', amount: 2 }, { on: 'self_text' }),
  ];
  function buckyTable(): G {
    const g = game(dbWith([...MORE, mk('BK', 7, 10, bucky), mk('SET', 1, 1, [e('set_text', { target: 'foe_strongest_here', into: 'card', code: 'D2' })])]), { seed: 1 });
    g.s.sides[0].hand = [];
    g.s.sides[1].hand = [];
    return g;
  }
  const presOf = (g: G, u: { uid: number }) => computeBoard(g).pres.get(u.uid);

  it('scrive il testo giusto', () => {
    expect(validateEffects(bucky)).toBeNull();
    const t = text(bucky);
    expect(t).toContain("Questa carta non può perdere l'effetto.");
    expect(t).toContain('+3 Influenza a questa carta.');
    expect(t).toContain('Il Costo di questa carta scende di 2 (conta per gli effetti che guardano il Costo e se torna in mano).');
  });

  it("non perde l'effetto, e non conta come testo cambiato", () => {
    const g = buckyTable();
    const bk = place(g, 0, 1, 'BK');
    silence(g, bk, 1);
    expect(bk.silenced).toBe(false);
    expect(bk.data.textHits ?? 0).toBe(0);
    expect(bk.bonus).toBe(0);
    expect(g.s.log.some((l) => l.text.includes("non può perdere l'effetto"))).toBe(true);
  });

  it("«tutto questo» non para la perdita dell'effetto; «solo l'avversario» lascia fare a te", () => {
    const g = game(
      dbWith([...MORE, mk('PA', 2, 2, [e('o_protect', { who: 'self', from: 'all', by: 'any' })]), mk('PF', 2, 2, [e('o_protect', { who: 'own_here', from: 'silence', by: 'foe' })])]),
      { seed: 1 },
    );
    const all = place(g, 0, 0, 'PA');
    silence(g, all, 1);
    expect(all.silenced).toBe(true);
    place(g, 0, 2, 'PF');
    const mate = place(g, 0, 2, 'D2');
    silence(g, mate, 1);
    expect(mate.silenced).toBe(false);
    silence(g, mate, 0);
    expect(mate.silenced).toBe(true);
  });

  it('quando gli cambiano il testo prende +3 e costa 2 in meno, anche tornando in mano', () => {
    const g = buckyTable();
    const bk = place(g, 0, 1, 'BK');
    place(g, 0, 1, 'D2');
    place(g, 0, 1, 'D3');
    expect(presOf(g, bk)).toBe(8); // 10 − 2 altre carte qui
    resolveTurn(g, [[], [playFromHand(g, 1, 'SET', 1)]]);
    expect(bk.text).toBe('D2');
    expect(bk.bonus).toBe(3);
    expect(bk.costMod).toBe(-2);
    expect(presOf(g, bk)).toBe(13); // col testo di D2 non ha più il −1: 10 + 3
    expect(returnToHand(g, bk, 0)).toBe(true);
    expect(g.s.sides[0].hand.find((h) => h.code === 'BK')?.costMod).toBe(-2);
  });

  it('il Costo cambiato in gioco conta per «la più economica»; lo sconto avuto in mano no', () => {
    const g = table([e('cost_unit', { target: 'foe_strongest_here', dir: 'down', amount: 2 }), e('give', { target: 'foe_cheapest_here', amount: 2 })]);
    const a = place(g, 1, 1, 'D2');
    const b = place(g, 1, 1, 'D3');
    a.costMod = -2; // uno sconto che aveva in mano: non cambia il suo Costo in gioco
    play(g);
    expect(b.data.costShift).toBe(-2);
    expect(b.bonus).toBe(2); // D3 ora costa 1, meno di D2 (2)
    expect(a.bonus).toBe(0);
  });

  it('«Cambia il Costo di carte in gioco» può anche alzarlo', () => {
    const fx = [e('cost_unit', { target: 'foe_strongest_here', dir: 'up', amount: 1 })];
    expect(validateEffects(fx)).toBeNull();
    expect(text(fx)).toContain('sale di 1');
    const g = table(fx);
    const foe = place(g, 1, 1, 'D3');
    play(g);
    expect(foe.costMod).toBe(1);
    expect(g.s.log.some((l) => l.text.includes('costa 1 in più'))).toBe(true);
  });
});

describe("Pesca la carta colpita e rifà l'«All'arrivo» quando la giochi", () => {
  const fx = [
    e('deck_buff', { side: 'own', which: 'top', df: 'character', k: 1, what: 'mute' }),
    e('give', { target: 'self', amtOf: 'prev' }, { link: 'then' }),
    e('deck_draw', { side: 'own', which: 'prev_deck', cond: 'prev_weaker' }, { link: 'then' }),
    e('rerun_prev', {}, { link: 'then' }),
  ];
  function faustTable(pres: number): G {
    const g = game(dbWith([...MORE, mk('FA', 2, pres, fx)]), { seed: 1 });
    g.s.sides[0].hand = [];
    g.s.sides[1].hand = [];
    g.s.sides[0].deck = ['D3', 'D5', 'D2', 'D3'];
    g.s.sides[0].deckMods = {};
    return g;
  }

  it('scrive il testo giusto', () => {
    expect(validateEffects(fx)).toBeNull();
    const t = text(fx);
    expect(t).toContain("peschi la carta colpita dall'effetto prima (se è ancora nel mazzo)");
    expect(t.toLowerCase()).toContain('se questa carta ha più influenza della carta colpita');
    expect(t).toContain("questa carta, se è ancora in gioco, rifà il suo «All'arrivo»");
    expect(validateEffects([e('rerun_prev')])).toContain("la carta colpita dall'effetto prima");
  });

  it('pesca il personaggio se ha più Influenza, e quando lo giochi rifà tutto', () => {
    const g = faustTable(4);
    resolveTurn(g, [[playFromHand(g, 0, 'FA', 1)], []]);
    const fa = g.s.units.find((u) => u.code === 'FA')!;
    expect(fa.bonus).toBe(5); // l'Influenza di D3
    const drawn = g.s.sides[0].hand.find((h) => h.code === 'D3');
    expect(drawn?.muted).toBe(true);
    expect(drawn?.chain?.[0]?.tid).toBe('@arrive');
    expect(g.s.sides[0].deck[0]).toBe('D5');
    g.s.sides[0].charge = 99;
    resolveTurn(g, [[{ hid: drawn!.hid, zone: 0 }], []]);
    const d3 = g.s.units.find((u) => u.code === 'D3' && u.side === 0)!;
    expect(d3.silenced).toBe(true); // giocata senza effetto
    expect(fa.bonus).toBe(9); // + l'Influenza di D5
    expect(g.s.log.some((l) => l.text.includes("rifà il suo «All'arrivo»"))).toBe(true);
    const next = g.s.sides[0].hand.find((h) => h.code === 'D5');
    expect(next?.muted).toBe(true);
    expect(next?.chain?.[0]?.tid).toBe('@arrive');
  });

  it('con meno Influenza non pesca: la carta resta nel mazzo, senza testo e senza catena', () => {
    const g = faustTable(-6);
    resolveTurn(g, [[playFromHand(g, 0, 'FA', 1)], []]);
    const fa = g.s.units.find((u) => u.code === 'FA')!;
    expect(fa.bonus).toBe(5);
    expect(g.s.sides[0].hand.some((h) => h.code === 'D3')).toBe(false);
    expect(g.s.sides[0].deck[0]).toBe('D3');
    expect(g.s.sides[0].deckMods?.D3?.[0]?.t).toBe('');
    expect(g.s.sides[0].deckMods?.D3?.[0]?.ch).toBeUndefined();
  });

  it('se la carta di prima non è più in gioco, non rifà niente', () => {
    const g = faustTable(4);
    resolveTurn(g, [[playFromHand(g, 0, 'FA', 1)], []]);
    const fa = g.s.units.find((u) => u.code === 'FA')!;
    g.s.units = g.s.units.filter((u) => u !== fa);
    const drawn = g.s.sides[0].hand.find((h) => h.code === 'D3')!;
    g.s.sides[0].charge = 99;
    resolveTurn(g, [[{ hid: drawn.hid, zone: 0 }], []]);
    expect(g.s.log.some((l) => l.text.includes("rifà il suo «All'arrivo»"))).toBe(false);
    expect(g.s.sides[0].hand.some((h) => h.code === 'D5')).toBe(false);
  });

  it('un effetto legato su questa carta non cancella «la carta colpita» di prima', () => {
    const g = table([
      e('give', { target: 'foe_strongest_here', amount: 1 }),
      e('give', { target: 'self', amount: 1 }, { link: 'then' }),
      e('give', { target: 'prev_unit', amount: 2 }, { link: 'then' }),
    ]);
    const foe = place(g, 1, 1, 'D3');
    play(g);
    expect(foe.bonus).toBe(3);
  });
});

describe('Dieci carte rifinite', () => {
  const R = {
    rama: [e('copy_fx', { source: 'catalog_random', sk: 3, sf: 'arrive', mode: 'arrive' })],
    odin: [e('fuse', { target: 'own_strongest_here', tf: 'arrive', text: 'yes', rearr: 2 })],
    heim: [
      e('give', { target: 'self', amount: 2, each: 'pick', kw: 'own', kz: 'any', kf: 'moved_turn' }, { on: 'endTurn' }),
      e('give', { target: 'self', amount: 2, cond: 'self_moved_turn' }, { on: 'endTurn' }),
    ],
    sam: [
      e('movable', { mode: 'each', cond: 'front_line' }),
      e('give', { target: 'own_front', amount: 1, cond: 'back_line' }, { on: 'endTurn' }),
      e('move_own', { target: 'prev_unit', dest: 'random' }, { on: 'endTurn', link: 'then' }),
    ],
    spot: [e('objective', { goal: 'moved_cards_n', n: 2, reward: 'self_next' })],
    aran: [e('fuse_into', { target: 'own_random_here', text: 'yes' }, { on: 'self_eliminated' })],
    wond: [e('gain_per', { count: 'leftover', amount: 2, use: 'spend' }, { on: 'activate', onCost: 0 })],
    darw: [e('o_protect', { who: 'self', from: 'destroy', by: 'any' })],
    byte: [e('o_movable', { scope: 'here', tf: 'boosted', pc: 'board' })],
    slow: [e('objective', { goal: 'hordes_n', n: 2, reward: 'horde', amount: 5 })],
  };
  const ARR = mk('AR', 1, 1, [e('give', { target: 'self', amount: 2 })]);
  const BUFF = mk('BU', 1, 1, [e('o_buff', { scope: 'here', amount: 2 })]);
  function board(extra: CardDef[], seed = 1): G {
    const g = game(dbWith([...MORE, ARR, BUFF, ...extra]), { seed });
    g.s.sides[0].hand = [];
    g.s.sides[1].hand = [];
    return g;
  }
  const old = <T extends { arrivedTurn: number }>(g: G, u: T) => {
    u.arrivedTurn = g.s.turn - 1;
    return u;
  };

  it('scrive il testo giusto per tutte e dieci', () => {
    for (const fx of Object.values(R)) expect(validateEffects(fx)).toBeNull();
    expect(text(R.rama)).toContain("Fa scattare come suoi gli «All'arrivo» di 3 carte a caso del catalogo");
    expect(text(R.odin)).toContain("Poi usa come suo l'«All'arrivo» di quella carta due volte.");
    expect(text(R.heim)).toContain('Se questa carta si è spostata in questo turno, +2 Influenza a questa carta.');
    expect(text(R.sam)).toContain('Spostabile (se è in prima linea): puoi spostarla tu');
    expect(text(R.spot)).toContain('Avere almeno 2 tue carte diverse spostate in questa partita → questa carta si trasforma nella sua forma successiva (anche se è in mano).');
    expect(text(R.aran)).toContain("Si unisce in un'altra tua carta a caso qui: quella carta prende l'Influenza di questa e il suo testo");
    expect(text(R.wond)).toContain('Consuma tutti i Dadi che ti sono avanzati in questo turno: +2 Influenza per ognuno.');
    expect(text(R.darw)).toContain('Questa carta non può essere eliminata.');
    expect(text(R.byte)).toContain('con più Influenza di quella scritta (contando anche i «Sempre»)');
    expect(text(R.slow)).toContain('Avere in gioco almeno 2 tue Orde (pedine «Orda») → Orda +5.');
    expect(validateEffects([e('tokens', { n: 1, pres: 0, where: 'here', side: 'own', name: 'Orda' })])).toBeNull();
  });

  it("Odin: prima si unisce, poi usa due volte come suo l'«All'arrivo» della carta unita", () => {
    const g = board([mk('OD', 6, 8, R.odin)]);
    const ar = place(g, 0, 1, 'AR');
    resolveTurn(g, [[playFromHand(g, 0, 'OD', 1)], []]);
    const od = g.s.units.find((u) => u.code === 'OD')!;
    expect(g.s.units.includes(ar)).toBe(false);
    expect(computeBoard(g).pres.get(od.uid)).toBe(13); // 8 + 1 dell'alleato + 2 + 2
    const texts = g.s.log.map((l) => l.text);
    const fused = texts.findIndex((t) => t.includes('si unisce con'));
    const used = texts.flatMap((t, i) => (t.includes("usa come suo l'«All'arrivo» di") ? [i] : []));
    expect(used.length).toBe(2);
    expect(fused).toBeGreaterThanOrEqual(0);
    expect(fused).toBeLessThan(used[0]);
  });

  it('Heimdall: a fine turno +2 per ogni tua carta spostata, lui compreso', () => {
    const g = board([mk('HD', 4, 2, R.heim)]);
    const hd = old(g, place(g, 0, 0, 'HD'));
    const d = old(g, place(g, 0, 0, 'D2'));
    moveUnit(g, d, 1, 0);
    moveUnit(g, hd, 2, 0);
    expect(hd.bonus).toBe(0); // niente subito
    resolveTurn(g, [[], []]);
    expect(hd.bonus).toBe(4);
    startTurn(g);
    resolveTurn(g, [[], []]);
    expect(hd.bonus).toBe(4); // nel turno dopo nessuno si è spostato
  });

  it('Sam Wilson: Spostabile solo mentre è in prima linea', () => {
    const g = board([mk('SW', 3, 4, R.sam)]);
    const sw = old(g, place(g, 0, 1, 'SW'));
    expect(moveRights(g, sw).some((r) => r.kind === 'own')).toBe(true);
    const g2 = board([mk('SW', 3, 4, R.sam)]);
    old(g2, place(g2, 0, 1, 'D2'));
    old(g2, place(g2, 0, 1, 'D3'));
    const back = old(g2, place(g2, 0, 1, 'SW'));
    expect(moveRights(g2, back).some((r) => r.kind === 'own')).toBe(false);
  });

  it('Spot: con 2 tue carte diverse spostate si trasforma, anche in mano e subito a fine turno', () => {
    const spot = { ...mk('SP', 2, 2, R.spot), next: 'SB' };
    const g = board([spot, mk('SB', 5, 6)]);
    const a = old(g, place(g, 0, 0, 'D2'));
    const b = old(g, place(g, 0, 0, 'D3'));
    hand(g, 0, 'SP');
    moveUnit(g, a, 1, 0);
    moveUnit(g, a, 2, 0); // la stessa carta due volte conta una volta sola
    resolveTurn(g, [[], []]);
    expect(g.s.sides[0].hand.some((h) => h.code === 'SB')).toBe(false);
    startTurn(g);
    moveUnit(g, b, 1, 0);
    resolveTurn(g, [[], []]);
    expect(g.s.sides[0].hand.some((h) => h.code === 'SB')).toBe(true);
    expect(g.s.sides[0].hand.some((h) => h.code === 'SP')).toBe(false);
    expect(g.s.sides[0].discard.includes('SP')).toBe(false);
    // In gioco si trasforma al suo posto.
    const g2 = board([spot, mk('SB', 5, 6)]);
    const sp = place(g2, 0, 1, 'SP');
    moveUnit(g2, old(g2, place(g2, 0, 0, 'D2')), 2, 0);
    moveUnit(g2, old(g2, place(g2, 0, 0, 'D3')), 2, 0);
    resolveTurn(g2, [[], []]);
    expect(sp.code).toBe('SB');
  });

  it("Arancini: quando viene eliminata si unisce in un'altra tua carta qui, con Influenza e testo", () => {
    const g = board([mk('RA', 2, 3, R.aran)]);
    const ra = place(g, 0, 1, 'RA');
    const d = place(g, 0, 1, 'D2');
    changePresence(g, ra, 2, 0);
    expect(eliminate(g, ra, 1)).toBe(true);
    expect(d.bonus).toBe(5); // 3 + 2
    expect(d.extra).toContain('RA');
    expect(g.s.sides[0].eliminated.includes('RA')).toBe(false);
    expect(g.s.sides[0].exiled.includes('RA')).toBe(true);
    expect(g.s.log.some((l) => l.text.includes('si unisce con'))).toBe(true);
  });

  it('Wonder Man: consuma i Dadi avanzati e prende +2 per ognuno', () => {
    const g = board([mk('WM', 4, 2, R.wond), mk('LO', 1, 1, [e('give', { target: 'self', amount: 1, cond: 'leftover' }, { on: 'endTurn' })])]);
    const wm = old(g, place(g, 0, 1, 'WM'));
    const lo = old(g, place(g, 0, 0, 'LO'));
    g.s.sides[0].charge = 3;
    resolveTurn(g, [[], []], [[wm.uid], []]);
    expect(wm.bonus).toBe(6);
    expect(g.s.sides[0].leftover).toBe(0);
    expect(lo.bonus).toBe(0); // per «se ti sono avanzati Dadi» non ne restano
    expect(g.s.sides[0].spentAllTurns).toBe(1);
    expect(g.s.log.some((l) => l.text.includes('consuma 3 Dadi avanzati'))).toBe(true);
  });

  it("Darwin: non può essere eliminata, ma l'esilio sì; «eliminazione ed esilio» para tutte e due", () => {
    const g = board([mk('DW', 3, 3, R.darw), mk('BO', 3, 3, [e('o_protect', { who: 'self', from: 'eliminate', by: 'any' })])]);
    const dw = place(g, 0, 1, 'DW');
    expect(eliminate(g, dw, 1)).toBe(false);
    expect(eliminate(g, dw, 0)).toBe(false);
    expect(exile(g, dw, 1)).toBe(true);
    const bo = place(g, 0, 2, 'BO');
    expect(eliminate(g, bo, 1)).toBe(false);
    expect(exile(g, bo, 1)).toBe(false);
  });

  it('Spider-Byte: con «con i Sempre» conta anche i bonus dei «Sempre»', () => {
    const g = board([mk('SY', 4, 5, R.byte), mk('SZ', 4, 5, [e('o_movable', { scope: 'here', tf: 'boosted' })])]);
    place(g, 0, 1, 'SY');
    place(g, 0, 1, 'BU');
    const d = old(g, place(g, 0, 1, 'D2'));
    expect(moveRights(g, d).some((r) => r.kind === 'aura')).toBe(true);
    const g2 = board([mk('SY', 4, 5, R.byte), mk('SZ', 4, 5, [e('o_movable', { scope: 'here', tf: 'boosted' })])]);
    place(g2, 0, 1, 'SZ');
    place(g2, 0, 1, 'BU');
    const d2 = old(g2, place(g2, 0, 1, 'D2'));
    expect(moveRights(g2, d2).some((r) => r.kind === 'aura')).toBe(false);
  });

  it('Slow Service: con 2 Orde in gioco, Orda +5 alla prima', () => {
    const g = board([mk('SS', 4, 6, R.slow)]);
    hand(g, 0, 'SS');
    const h1 = addToken(g, 0, 0, 'Orda', 0)!;
    resolveTurn(g, [[], []]);
    expect(h1.bonus).toBe(0);
    startTurn(g);
    const h2 = addToken(g, 0, 2, 'Orda', 0)!;
    resolveTurn(g, [[], []]);
    expect(h1.bonus + h2.bonus).toBe(5);
    expect(h1.bonus).toBe(5);
  });
});
