// «Crea più ricco»: carte a caso con un filtro (dalla riserva o da tutto il catalogo), Costo 0, Influenza in più o
// presa da un'altra carta (quella dell'innesco, quella colpita prima), carte messe in gioco in più rioni, dalla parte
// dell'avversario, con il loro «All'arrivo», e un N che cresce con un conteggio (turni iniziati in vantaggio).
import { describe, expect, it } from 'vitest';
import { addToHand, changePresence, discardFromHand, presenceOf } from '../src/engine/core';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { TEMPLATES } from '../src/engine/effects/templates';
import { playTurn, resolveTurn } from '../src/engine/game';
import type { CardDef, EffectSpec, G } from '../src/engine/types';
import { dbWith, game, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const text = (fx: EffectSpec[]) => cardPlainText(mk('X', 1, 1, fx));

const MORE: CardDef[] = [
  mk('D2', 2, 3),
  mk('D3', 3, 5),
  mk('D4', 4, 6),
  mk('D5', 5, 4),
  { ...mk('EV', 2, 0, [e('draw', { n: 1 })]), kind: 'event' },
  mk('RK', 1, 1),
  mk('AR', 2, 2, [e('give', { target: 'self', amount: 3 })]),
];
dbWith(MORE);

/** Una partita con FX (Costo 1, Influenza 4) solo da giocare, mani vuote. */
function table(fx: EffectSpec[], seed = 1): G {
  const g = game(dbWith([...MORE, mk('FX', 1, 4, fx)]), { seed });
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
const play = (g: G, zone = 1) => resolveTurn(g, [[playFromHand(g, 0, 'FX', zone)], []]);
const handOf = (g: G) => g.s.sides[0].hand;
const cost = (g: G, code: string) => g.db.cards[code].cost;

describe('Carte a caso con un filtro, in mano', () => {
  it('una carta a caso del catalogo con Costo 2 (personaggi ed Eventi)', () => {
    const fx = [e('create', { n: 1, filter: 'pick', rs: 'all', cf: 'cost_eq', cn: 2 })];
    expect(text(fx)).toBe("All'arrivo: Aggiunge alla tua mano una carta a caso del catalogo con Costo 2.");
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const g = table(fx, seed);
      play(g);
      expect(handOf(g)).toHaveLength(1);
      expect(cost(g, handOf(g)[0].code)).toBe(2);
      seen.add(handOf(g)[0].code);
    }
    expect(seen).toEqual(new Set(['D2', 'AR', 'EV']));
  });

  it('solo personaggi; con meno Costo e meno Influenza', () => {
    const fx = [e('create', { n: 2, filter: 'pick', rs: 'all', ck: 'character', cf: 'cost_ge', cn: 4, costMod: -2, pres: -2 })];
    expect(text(fx)).toBe("All'arrivo: Aggiunge alla tua mano 2 personaggi a caso del catalogo con Costo 4 o più (costano 2 in meno, −2 Influenza).");
    const g = table(fx);
    play(g);
    expect(handOf(g).map((h) => h.code).every((c) => ['D4', 'D5'].includes(c))).toBe(true);
    expect(handOf(g).map((h) => [h.costMod, h.presMod])).toEqual([
      [-2, -2],
      [-2, -2],
    ]);
  });

  it('i campi compaiono solo quando servono', () => {
    const def = (k: string) => TEMPLATES.create.params.find((d) => d.key === k)!;
    expect(def('cf').showIf!({ filter: 'pick' })).toBe(true);
    expect(def('cf').showIf!({ filter: 'any' })).toBe(false);
    expect(def('rs').showIf!({ filter: 'any' })).toBe(true);
    expect(def('rs').showIf!({ filter: 'card' })).toBe(false);
    expect(def('cg').showIf!({ filter: 'pick', cf: 'cost_eq' })).toBe(true);
    expect(def('cg').showIf!({ filter: 'pick', cf: 'ongoing' })).toBe(false);
    expect(def('costMod').showIf!({ cset: 'zero' })).toBe(false);
  });

  it('i modelli di prima scrivono e fanno lo stesso', () => {
    expect(text([e('create', { n: 1, filter: 'any', costMod: -1 })])).toBe("All'arrivo: Aggiunge alla tua mano una carta a caso della riserva (costa 1 in meno).");
    expect(text([e('create', { filter: 'opening', costMod: -1 })])).toBe("All'arrivo: Aggiunge alla tua mano una copia di ogni carta della tua mano iniziale (costano 1 in meno).");
    expect(text([e('summon', { from: 'deck_cheapest', where: 'here' })])).toBe("All'arrivo: Mette in gioco qui la carta più economica del tuo mazzo, senza il suo «All'arrivo».");
  });
});

describe('Costo 0 e «Altrimenti»', () => {
  const fx: EffectSpec[] = [
    e('create', { n: 2, filter: 'card', code: 'D3', cset: 'zero', cond: 'moved_last' }),
    e('create', { n: 2, filter: 'card', code: 'D3' }, { link: 'else' }),
  ];
  it('testo', () => {
    expect(cardPlainText(mk('X', 1, 1, fx))).toBe(
      "All'arrivo: Se nel turno prima è stata spostata una carta, aggiunge alla tua mano 2 copie di «D3» (costano 0). Altrimenti, aggiunge alla tua mano 2 copie di «D3».",
    );
  });
  it('senza spostamenti nel turno prima: Costo pieno', () => {
    const g = table(fx);
    play(g);
    expect(handOf(g).map((h) => h.costMod)).toEqual([0, 0]);
  });
});

describe("L'Influenza della carta creata", () => {
  it('uguale al Costo della carta esiliata prima (con «Se lo fai»)', () => {
    const fx: EffectSpec[] = [
      e('deck_remove', { side: 'own', which: 'top', k: 1, how: 'exile' }),
      e('create', { n: 2, filter: 'card', code: 'RK', ps: 'from_prev_cost' }, { link: 'then' }),
    ];
    const known = new Set(['RK']);
    expect(validateEffects(fx, undefined, known)).toBeNull();
    expect(validateEffects([fx[0], { ...fx[1], link: undefined }], undefined, known)).toMatch(/Se lo fai/);
    expect(cardPlainText(mk('X', 1, 1, fx))).toBe(
      "All'arrivo: Esilia la carta in cima al tuo mazzo. Se lo fai, aggiunge alla tua mano 2 copie di «RK», con Influenza scritta uguale al Costo della carta colpita dall'effetto prima.",
    );
    const g = table(fx);
    g.s.sides[0].deck = ['D4', 'D2'];
    play(g);
    expect(handOf(g).map((h) => [h.code, h.presMod])).toEqual([
      ['RK', 3],
      ['RK', 3],
    ]);
  });

  it('la stessa della carta scartata (una volta per partita)', () => {
    const fx = [e('create', { n: 1, filter: 'card', code: 'RK', ps: 'ev_pres' }, { on: 'own_discard', limit: 'game' })];
    expect(text(fx)).toBe("Quando scarti una carta (una volta per partita): Aggiunge alla tua mano «RK», con la stessa Influenza di quella carta.");
    const g = table(fx);
    place(g, 0, 1, 'FX');
    const h = addToHand(g, 0, 'D3')!;
    h.presMod = 1;
    discardFromHand(g, 0, h.hid, 0);
    expect(handOf(g).map((x) => [x.code, x.presMod])).toEqual([['RK', 5]]);
    const h2 = addToHand(g, 0, 'D4')!;
    discardFromHand(g, 0, h2.hid, 0);
    expect(handOf(g)).toHaveLength(1);
  });

  it('in più quanta ne ha guadagnata questa carta', () => {
    const fx = [e('create', { n: 1, filter: 'pick', rs: 'all', ck: 'character', cf: 'cost_eq', cn: 3, ps: 'ev_amount' }, { on: 'self_gained' })];
    expect(text(fx)).toBe(
      "Quando guadagna Influenza: Aggiunge alla tua mano un personaggio a caso del catalogo con Costo 3, con altrettanta Influenza in più.",
    );
    const g = table(fx);
    const u = place(g, 0, 1, 'FX');
    changePresence(g, u, 2, 0);
    expect(handOf(g).map((x) => [x.code, x.presMod])).toEqual([['D3', 2]]);
  });
});

describe('Mettere in gioco carte create', () => {
  it('un personaggio a caso con Costo 2 in ogni rione', () => {
    const fx = [e('summon', { from: 'pick', rs: 'all', cf: 'cost_eq', cn: 2, where: 'all' })];
    expect(text(fx)).toBe("All'arrivo: Mette in gioco in ogni rione un personaggio a caso del catalogo con Costo 2, senza il suo «All'arrivo».");
    const g = table(fx);
    play(g);
    // Solo personaggi con Costo 2 (l'Evento «EV» no).
    const made = g.s.units.filter((u) => u.data.created === 1);
    expect(made.map((u) => u.zone).sort()).toEqual([0, 1, 2]);
    expect(made.every((u) => u.side === 0 && ['D2', 'AR'].includes(u.code!))).toBe(true);
  });

  it('una carta precisa in ogni altro rione', () => {
    const fx = [e('summon', { from: 'card', code: 'RK', where: 'others' })];
    expect(text(fx)).toBe("All'arrivo: Mette in gioco in ogni altro rione «RK», senza il suo «All'arrivo».");
    const g = table(fx);
    play(g);
    expect(g.s.units.filter((u) => u.code === 'RK').map((u) => u.zone).sort()).toEqual([0, 2]);
  });

  it("dalla parte dell'avversario, qui", () => {
    const fx = [e('summon', { from: 'card', code: 'RK', where: 'here', side: 'foe' })];
    expect(text(fx)).toBe("All'arrivo: Mette in gioco qui «RK» dalla parte dell'avversario, senza il suo «All'arrivo».");
    const g = table(fx);
    play(g);
    const rk = g.s.units.find((u) => u.code === 'RK')!;
    expect([rk.side, rk.zone]).toEqual([1, 1]);
  });

  it("con il suo «All'arrivo» e Influenza in più", () => {
    const fx = [e('summon', { from: 'card', code: 'AR', where: 'here', arrive: 'yes', pres: 1 })];
    expect(text(fx)).toBe("All'arrivo: Mette in gioco qui «AR», con +1 Influenza, con il suo «All'arrivo».");
    const g = table(fx);
    play(g);
    expect(presenceOf(g, g.s.units.find((u) => u.code === 'AR')!)).toBe(6);
  });

  it('il Costo cresce di 1 per ogni turno iniziato in vantaggio', () => {
    const fx = [e('summon', { from: 'pick', rs: 'all', cf: 'cost_eq', cn: 1, cg: 'led_starts', where: 'other' })];
    expect(text(fx)).toBe(
      "All'arrivo: Mette in gioco in un altro rione a caso un personaggio a caso del catalogo con Costo 1 (il numero cresce di 1 per ogni turno iniziato conducendo più rioni dell'avversario), senza il suo «All'arrivo».",
    );
    const g = table(fx);
    g.s.sides[0].ledStarts = 2;
    play(g);
    expect(g.s.units.filter((u) => u.zone !== 1).map((u) => u.code)).toEqual(['D3']);
  });

  it('il gioco conta i turni iniziati in vantaggio', () => {
    const g = table([]);
    place(g, 0, 0, 'D3');
    playTurn(g, [[], []]);
    expect(g.s.sides[0].ledStarts).toBe(1);
    expect(g.s.sides[1].ledStarts).toBeUndefined();
  });
});
