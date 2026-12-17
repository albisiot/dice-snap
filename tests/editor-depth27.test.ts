// Meccaniche grandi del secondo file di carte, una alla volta.
// «Ferma il totale di un rione»: il totale resta al valore di adesso e da lì in poi non cambia più.
// «Copia un'altra carta» in mano: Costo preciso, metà dell'Influenza, copia temporanea (esce dal gioco se non la giochi in tempo).
import { describe, expect, it } from 'vitest';
import { addToHand, changePresence, computeBoard, destroyZone } from '../src/engine/core';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { resolveTurn, startTurn } from '../src/engine/game';
import type { CardDef, EffectSpec, G } from '../src/engine/types';
import { buildView } from '../src/engine/view';
import { dbWith, game, mk, place, playFromHand } from './helpers';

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
