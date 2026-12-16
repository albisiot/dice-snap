// Pezzo K: bersagli precisi. «Quante carte» (N carte diverse), nuovi bersagli (negli altri rioni, la prima o
// l'ultima arrivata qui, l'ultima giocata, l'ultima spostata), filtri rispetto a questa carta e «con l'Influenza
// più alta», e più bersagli per eliminare, riportare in mano, fondere e copiare l'Influenza.
import { describe, expect, it } from 'vitest';
import { addToHand, moveUnit, presenceOf } from '../src/engine/core';
import { cardPlainText, validateSpec } from '../src/engine/effects/compile';
import { TEMPLATES } from '../src/engine/effects/templates';
import { resolveTurn } from '../src/engine/game';
import type { CardDef, EffectSpec, G, Unit } from '../src/engine/types';
import { dbWith, game, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const text = (fx: EffectSpec[]) => cardPlainText(mk('X', 1, 1, fx));

const MORE: CardDef[] = [mk('D1', 1, 2), mk('D2', 2, 3), mk('D3', 3, 5), mk('D4', 4, 6), mk('D5', 5, 1), mk('D6', 1, 6)];

/** Una partita con FX (Costo 1, Influenza 4) solo da giocare, mani vuote e tabellone vuoto. */
function table(fx: EffectSpec[], seed = 1, pres = 4): G {
  const g = game(dbWith([...MORE, mk('FX', 1, pres, fx)]), { seed });
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
const play = (g: G, zone = 1) => resolveTurn(g, [[playFromHand(g, 0, 'FX', zone)], []]);
const pres = (g: G, u: Unit) => presenceOf(g, u);
const alive = (g: G, u: Unit) => g.s.units.some((x) => x.uid === u.uid);
const fxUnit = (g: G) => g.s.units.find((u) => u.code === 'FX')!;

describe('Quante carte: N carte diverse', () => {
  it('+3 a 2 altre tue carte a caso: due carte diverse, mai la stessa due volte', () => {
    const fx = [e('give', { target: 'own_random_any', tk: 2, amount: 3 })];
    expect(text(fx)).toBe("All'arrivo: +3 Influenza a 2 altre tue carte a caso.");
    for (const seed of [1, 2, 3, 4, 5]) {
      const g = table(fx, seed);
      const us = [place(g, 0, 0, 'D1'), place(g, 0, 0, 'D2'), place(g, 0, 2, 'D3')];
      play(g);
      const up = us.filter((u) => pres(g, u) === g.db.cards[u.code!].presence + 3);
      expect(up.length).toBe(2);
    }
  });

  it('con un filtro: solo le carte create', () => {
    const fx = [e('give', { target: 'own_random_any', tk: 4, amount: 1, tf: 'created' })];
    expect(text(fx)).toBe("All'arrivo: +1 Influenza a 4 altre tue carte a caso create da un effetto.");
    const g = table(fx);
    const made = [place(g, 0, 0, 'D1'), place(g, 0, 2, 'D2')];
    for (const u of made) u.data.created = 1;
    const plain = place(g, 0, 0, 'D3');
    play(g);
    for (const u of made) expect(pres(g, u)).toBe(g.db.cards[u.code!].presence + 1);
    expect(pres(g, plain)).toBe(5);
  });

  it('le 2 carte avversarie più forti perdono Influenza', () => {
    const fx = [e('take', { target: 'foe_strongest_any', tk: 2, amount: 2 })];
    expect(text(fx)).toBe("All'arrivo: −2 Influenza alle 2 carte avversarie più forti.");
    const g = table(fx);
    const a = place(g, 1, 0, 'D4'); // 6
    const b = place(g, 1, 2, 'D3'); // 5
    const c = place(g, 1, 1, 'D2'); // 3
    play(g);
    expect([pres(g, a), pres(g, b), pres(g, c)]).toEqual([4, 3, 3]);
  });

  it('il campo compare solo per i bersagli che si possono contare (da 1 a 4)', () => {
    const tk = TEMPLATES.give.params.find((d) => d.key === 'tk')!;
    expect(tk.showIf!({ target: 'own_random_any' })).toBe(true);
    expect(tk.showIf!({ target: 'self' })).toBe(false);
    expect(TEMPLATES.eliminate.params.some((d) => d.key === 'tk')).toBe(true);
    expect(TEMPLATES.draw.params.some((d) => d.key === 'tk')).toBe(false);
    expect(validateSpec(e('give', { target: 'own_random_any', tk: 4, amount: 1 }))).toBeNull();
    expect(validateSpec(e('give', { target: 'own_random_any', tk: 5, amount: 1 }))).not.toBeNull();
    // Con 1 il testo resta quello di sempre.
    expect(text([e('give', { target: 'own_random_any', tk: 1, amount: 2 })])).toBe("All'arrivo: +2 Influenza a un'altra tua carta a caso.");
  });
});

describe('Nuovi bersagli', () => {
  it('la tua carta più forte negli altri rioni', () => {
    const fx = [e('give', { target: 'own_strongest_else', amount: 2 })];
    expect(text(fx)).toBe("All'arrivo: +2 Influenza alla tua carta più forte negli altri rioni.");
    const g = table(fx);
    const here = place(g, 0, 1, 'D4');
    const weak = place(g, 0, 0, 'D1');
    const strong = place(g, 0, 2, 'D3');
    play(g);
    expect([pres(g, here), pres(g, weak), pres(g, strong)]).toEqual([6, 2, 7]);
  });

  it('la prima e l’ultima altra tua carta arrivata qui', () => {
    const first = table([e('eliminate', { target: 'own_first_here' })]);
    const a = place(first, 0, 1, 'D1');
    const b = place(first, 0, 1, 'D2');
    play(first);
    expect([alive(first, a), alive(first, b)]).toEqual([false, true]);
    expect(text([e('eliminate', { target: 'own_first_here' })])).toBe("All'arrivo: Elimina la tua prima altra carta arrivata qui.");

    const last = table([e('give', { target: 'own_last_here', amount: 2 })]);
    const c = place(last, 0, 1, 'D1');
    const d = place(last, 0, 1, 'D2');
    place(last, 0, 0, 'D3');
    play(last);
    expect([pres(last, c), pres(last, d)]).toEqual([2, 5]);
  });

  it('l’ultima carta arrivata qui, di chiunque', () => {
    const g = table([e('take', { target: 'any_last_here', amount: 1 })]);
    const mine = place(g, 0, 1, 'D2');
    const foe = place(g, 1, 1, 'D3');
    play(g);
    expect([pres(g, mine), pres(g, foe)]).toEqual([3, 4]);
  });

  it('l’ultima altra carta che hai giocato (anche in un altro rione)', () => {
    const fx = [e('give', { target: 'own_last_played', amount: 3 })];
    expect(text(fx)).toBe("All'arrivo: +3 Influenza all'ultima altra carta che hai giocato.");
    const g = table(fx);
    const old = place(g, 0, 2, 'D1');
    old.data.played = 1;
    const recent = place(g, 0, 0, 'D2');
    recent.data.played = 1;
    const notPlayed = place(g, 0, 1, 'D3'); // messa in gioco da un effetto: non «giocata»
    play(g);
    expect([pres(g, old), pres(g, recent), pres(g, notPlayed)]).toEqual([2, 6, 5]);
  });

  it('l’ultima tua carta spostata', () => {
    const fx = [e('give', { target: 'own_last_moved', amount: 2 })];
    expect(text(fx)).toBe("All'arrivo: +2 Influenza all'ultima tua carta spostata.");
    const g = table(fx);
    const a = place(g, 0, 0, 'D1');
    const b = place(g, 0, 0, 'D2');
    moveUnit(g, b, 2, 0);
    moveUnit(g, a, 2, 0);
    play(g);
    expect([pres(g, a), pres(g, b)]).toEqual([4, 3]);
    // Nessuna carta spostata: niente bersaglio.
    const none = table(fx);
    const c = place(none, 0, 0, 'D1');
    play(none);
    expect(pres(none, c)).toBe(2);
  });
});

describe('Filtri rispetto a questa carta', () => {
  it('elimina una carta avversaria qui con meno Influenza di questa carta', () => {
    const fx = [e('eliminate', { target: 'foe_strongest_here', tf: 'weaker_self' })];
    expect(text(fx)).toBe("All'arrivo: Elimina la carta avversaria più forte qui con meno Influenza di questa carta.");
    const g = table(fx); // FX ha 4
    const big = place(g, 1, 1, 'D3'); // 5
    const mid = place(g, 1, 1, 'D2'); // 3
    const small = place(g, 1, 1, 'D1'); // 2
    play(g);
    expect([alive(g, big), alive(g, mid), alive(g, small)]).toEqual([true, false, true]);
  });

  it('una reazione solo per le carte con più Influenza di questa', () => {
    const fx = [e('give', { target: 'event_unit', amount: 2 }, { on: 'own_play_here', ef: 'stronger_self' })];
    expect(validateSpec(fx[0])).toBeNull();
    expect(validateSpec(e('give', { target: 'event_unit', amount: 2 }, { on: 'own_play_here', ef: 'top_pres' }))).toMatch(/sconosciuto/);
    const g = game(dbWith([...MORE, mk('FX', 1, 4, fx)]));
    g.s.sides[0].hand = [];
    g.s.sides[1].hand = [];
    place(g, 0, 1, 'FX');
    resolveTurn(g, [[playFromHand(g, 0, 'D3', 1), playFromHand(g, 0, 'D2', 1)], []]);
    const d3 = g.s.units.find((u) => u.code === 'D3')!;
    const d2 = g.s.units.find((u) => u.code === 'D2')!;
    expect([pres(g, d3), pres(g, d2)]).toEqual([7, 3]);
  });

  it('«Sempre»: +3 alle tue carte con l’Influenza più alta, anche a pari merito', () => {
    const fx = [e('o_buff', { scope: 'all', amtOf: 'n', amount: 3, filter: 'all', tf: 'top_pres' })];
    expect(text(fx)).toBe("Sempre: Le tue altre carte con l'Influenza più alta ovunque hanno +3 Influenza.");
    const g = table(fx);
    place(g, 0, 1, 'FX');
    const a = place(g, 0, 0, 'D4'); // 6
    const b = place(g, 0, 2, 'D6'); // 6
    const c = place(g, 0, 0, 'D3'); // 5
    expect([pres(g, a), pres(g, b), pres(g, c)]).toEqual([9, 9, 5]);
  });

  it('come bersaglio: tutte le tue carte con l’Influenza più alta', () => {
    const g = table([e('give', { target: 'own_all', amount: 1, tf: 'top_pres' })]);
    const a = place(g, 0, 0, 'D3'); // 5
    const b = place(g, 0, 2, 'D3'); // 5
    const c = place(g, 0, 0, 'D2'); // 3
    play(g);
    expect([pres(g, a), pres(g, b), pres(g, c)]).toEqual([6, 6, 3]);
  });
});

describe('Più bersagli per eliminare, riportare, fondere e copiare', () => {
  it('elimina tutte le carte in gioco con Costo 1 (tue e avversarie)', () => {
    const fx = [e('eliminate', { target: 'all_any', tf: 'cost_eq', tn: 1 })];
    expect(text(fx)).toBe("All'arrivo: Elimina tutte le altre carte in gioco con Costo 1.");
    const g = table(fx);
    const a = place(g, 0, 0, 'D1');
    const b = place(g, 1, 2, 'D6');
    const c = place(g, 1, 2, 'D2');
    play(g);
    expect([alive(g, a), alive(g, b), alive(g, c), alive(g, fxUnit(g))]).toEqual([false, false, true, true]);
  });

  it('elimina la tua carta più debole negli altri rioni', () => {
    const g = table([e('eliminate', { target: 'own_weakest_else' })]);
    const here = place(g, 0, 1, 'D5'); // 1, ma qui
    const weak = place(g, 0, 0, 'D1'); // 2
    const other = place(g, 0, 2, 'D2'); // 3
    play(g);
    expect([alive(g, here), alive(g, weak), alive(g, other)]).toEqual([true, false, true]);
  });

  it('riporta in mano tutte le tue carte con Costo 1, ovunque', () => {
    const fx = [e('return_board', { target: 'own_all', tf: 'cost_eq', tn: 1 })];
    expect(text(fx)).toBe("All'arrivo: Riporta in mano tutte le tue altre carte con Costo 1.");
    const g = table(fx);
    place(g, 0, 0, 'D1');
    place(g, 0, 2, 'D6');
    place(g, 0, 2, 'D3');
    play(g);
    expect(g.s.sides[0].hand.map((h) => h.code).sort()).toEqual(['D1', 'D6']);
    expect(g.s.units.filter((u) => u.side === 0).map((u) => u.code).sort()).toEqual(['D3', 'FX']);
  });

  it('si unisce con la tua carta più economica qui', () => {
    const fx = [e('fuse', { target: 'own_cheapest_here', text: 'no' })];
    expect(text(fx)).toMatch(/^All'arrivo: Si unisce con la tua altra carta più economica qui/);
    const g = table(fx);
    const cheap = place(g, 0, 1, 'D6'); // Costo 1, Influenza 6
    place(g, 0, 1, 'D3');
    play(g);
    expect(alive(g, cheap)).toBe(false);
    expect(pres(g, fxUnit(g))).toBe(10);
  });

  it('copia l’Influenza dell’ultima carta che hai giocato', () => {
    const fx = [e('copy_pres', { source: 'own_last_played', mode: 'equal' })];
    expect(text(fx)).toBe("All'arrivo: La sua Influenza diventa uguale a quella dell'ultima altra carta che hai giocato.");
    const g = table(fx);
    const u = place(g, 0, 0, 'D4');
    u.data.played = 1;
    play(g);
    expect(pres(g, fxUnit(g))).toBe(6);
  });

  it('copia l’Influenza di una carta avversaria in prima linea', () => {
    const fx = [e('copy_pres', { source: 'foe_strongest_here', tf: 'front', mode: 'equal' })];
    expect(text(fx)).toBe("All'arrivo: La sua Influenza diventa uguale a quella della carta avversaria più forte qui in prima linea.");
    const g = table(fx);
    place(g, 1, 1, 'D2'); // 3, prima linea
    place(g, 1, 1, 'D1'); // 2, prima linea
    place(g, 1, 1, 'D4'); // 6, seconda linea
    play(g);
    expect(pres(g, fxUnit(g))).toBe(3);
  });

  it('la carta più a sinistra della mano', () => {
    expect(text([e('hand_boost', { which: 'first', amount: 3 })])).toMatch(/la carta più a sinistra/);
    const g = table([]);
    addToHand(g, 0, 'D1');
    expect(g.s.sides[0].hand[0].code).toBe('D1');
  });
});
