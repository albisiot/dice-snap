// Due condizioni sullo stesso effetto: scatta solo se sono vere tutte e due.
import { describe, expect, it } from 'vitest';
import { computeBoard } from '../src/engine/core';
import { cardTexts, specText, validateEffects, validateSpec, withDefaults } from '../src/engine/effects/compile';
import { condConflict, condLabel, joinCond } from '../src/engine/effects/helpers';
import { TEMPLATES, TEMPLATE_LIST } from '../src/engine/effects/templates';
import { canActivateNow, handCostAnywhere, resolveTurn } from '../src/engine/game';
import type { EffectSpec, G, Side } from '../src/engine/types';
import { dbWith, game, hand, mk, place, playFromHand } from './helpers';

const give2: EffectSpec = { template: 'give', params: { target: 'self', amount: 2, cond: 'center', cond2: 'no_foe_here' } };
const db = dbWith([
  mk('M01', 1, 2, [give2]),
  mk('M02', 1, 1, [{ template: 'o_cond', params: { amount: 3, cond: 'center', cond2: 'only_card' } }]),
  mk('M03', 1, 1, [{ template: 'give', params: { target: 'self', amount: 1, cond: 'center', cond2: 'turn4' }, on: 'activate', onCost: 0 }]),
  mk('M04', 5, 5, [{ template: 'h_cost_if', params: { cost: 0, cond: 'trailing', cond2: 'last_turn' } }]),
  mk('M05', 1, 9),
]);

const presOf = (g: G, code: string, side: Side = 0) => computeBoard(g).pres.get(g.s.units.find((u) => u.code === code && u.side === side)!.uid);
const play = (g: G, code: string, zone: number) => resolveTurn(g, [[playFromHand(g, 0, code, zone)], []]);

describe('due condizioni: in partita', () => {
  it("«All'arrivo»: +2 solo nel rione centrale e senza carte avversarie", () => {
    let g = game(db);
    play(g, 'M01', 1);
    expect(presOf(g, 'M01')).toBe(4);

    g = game(db);
    play(g, 'M01', 0); // rione di lato
    expect(presOf(g, 'M01')).toBe(2);

    g = game(db);
    place(g, 1, 1, 'M05'); // centrale, ma con una carta avversaria
    play(g, 'M01', 1);
    expect(presOf(g, 'M01')).toBe(2);
  });

  it('«Sempre»: +3 solo nel centro e se è la sua unica carta lì', () => {
    const g = game(db);
    place(g, 0, 1, 'M02');
    expect(presOf(g, 'M02')).toBe(4);
    place(g, 0, 1, 'M05');
    expect(presOf(g, 'M02')).toBe(1);
    const g2 = game(db);
    place(g2, 0, 0, 'M02');
    expect(presOf(g2, 'M02')).toBe(1);
  });

  it('«Attiva» si può usare solo quando sono vere tutte e due', () => {
    const g = game(db);
    const mid = place(g, 0, 1, 'M03');
    const side = place(g, 0, 0, 'M03');
    expect(canActivateNow(g, mid)).toBe(false); // turno 1
    g.s.turn = 4;
    expect(canActivateNow(g, mid)).toBe(true);
    expect(canActivateNow(g, side)).toBe(false); // non è al centro
  });

  it('«Costa N» con due condizioni: costa 0 solo se sei indietro e nell\'ultimo turno', () => {
    const g = game(db);
    const hc = hand(g, 0, 'M04');
    place(g, 1, 0, 'M05');
    place(g, 1, 1, 'M05');
    expect(handCostAnywhere(g, 0, hc)).toBe(5); // indietro, ma non è l'ultimo turno
    g.s.turn = g.s.lastTurn;
    expect(handCostAnywhere(g, 0, hc)).toBe(0);
    const g2 = game(db);
    const hc2 = hand(g2, 0, 'M04');
    g2.s.turn = g2.s.lastTurn;
    expect(handCostAnywhere(g2, 0, hc2)).toBe(5); // ultimo turno, ma non sei indietro
  });
});

describe('due condizioni: testo e controlli', () => {
  it('ogni modello con una condizione ne ha anche una seconda, subito dopo (o dopo i campi del conteggio)', () => {
    for (const t of TEMPLATE_LIST) {
      const i = t.params.findIndex((d) => d.key === 'cond');
      if (i < 0) {
        expect(t.params.some((d) => d.key === 'cond2')).toBe(false);
        continue;
      }
      // Subito dopo la prima: «vale se è vera / non è vera», e i campi del confronto fra conteggi (qp…: le carte scelte da contare).
      const j = t.params.findIndex((d) => d.key === 'cond2');
      expect([['cnot'], ['cnot', 'qk', 'qc', 'qw', 'qn']]).toContainEqual(t.params.slice(i + 1, j).map((d) => d.key).filter((k) => !k.startsWith('qp')));
      expect(t.params[j].key).toBe('cond2');
      expect(t.params[j].def).toBe('always');
      expect(t.params.slice(j + 1, j + 3).map((d) => d.key)).toEqual(['cnot2', 'cj']);
    }
    // vecchie carte senza «cond2»: valgono come prima
    expect(withDefaults(TEMPLATES.give, { cond: 'center' }).cond2).toBe('always');
  });

  it('il testo si legge bene', () => {
    expect(specText(give2).body).toBe('Se è nel rione centrale e se qui non ci sono carte avversarie, +2 Influenza a questa carta.');
    expect(specText({ template: 'give', params: { target: 'self', amount: 2, cond: 'only_turn_3', cond2: 'winning_here' } }).body).toBe(
      'Nel turno 3, se stai vincendo questo rione, +2 Influenza a questa carta.',
    );
    expect(specText({ template: 'o_cond', params: { amount: 3, cond: 'winning_here', cond2: 'front_line' } }).body).toBe(
      '+3 Influenza se stai vincendo questo rione e se è in prima linea.',
    );
    expect(specText({ template: 'h_cost_if', params: { cost: 2, cond: 'trailing', cond2: 'last_turn' } }).body).toBe(
      "Costa 2 nell'ultimo turno, se conduci meno rioni dell'avversario.",
    );
    // la seconda senza la prima non conta
    expect(specText({ template: 'give', params: { target: 'self', amount: 2, cond: 'always', cond2: 'center' } }).body).toBe('+2 Influenza a questa carta.');
    expect(joinCond('always', 'center')).toBe('always');
    expect(condLabel('turn4&turn_even')).toBe('dal turno 4 in poi e nei turni pari');
  });

  it('«Se lo fai» con «se la carta colpita…» come seconda condizione', () => {
    const fx: EffectSpec[] = [
      { template: 'eliminate', params: { target: 'foe_weakest_here' } },
      { template: 'give', params: { target: 'self', amount: 3, cond: 'center', cond2: 'prev_costly' }, link: 'then' },
    ];
    expect(validateEffects(fx)).toBeNull();
    expect(cardTexts(mk('M09', 3, 3, fx)).map((t) => t.body)).toEqual([
      'Elimina la carta avversaria più debole qui. Se la carta colpita costa 4 o più e se è nel rione centrale, +3 Influenza a questa carta.',
    ]);
    // senza il legame «Se lo fai» non si può guardare la carta colpita
    expect(validateEffects([fx[0], { ...fx[1], link: undefined }])).toMatch(/Se lo fai/);
  });

  it('rifiuta due condizioni uguali o che non possono essere vere insieme', () => {
    const v = (cond: string, cond2: string) => validateSpec({ template: 'give', params: { target: 'self', amount: 1, cond, cond2 } });
    expect(v('center', 'front_line')).toBeNull();
    expect(v('center', 'center')).toMatch(/uguali/);
    expect(v('winning_here', 'losing_here')).toMatch(/insieme/);
    expect(v('center', 'edge')).toMatch(/insieme/);
    expect(v('only_turn_2', 'only_turn_5')).toMatch(/insieme/);
    expect(v('only_turn_2', 'turn_odd')).toMatch(/insieme/);
    expect(v('only_turn_3', 'turn4')).toMatch(/insieme/);
    expect(v('only_turn_5', 'turn4')).toBeNull();
    expect(v('always', 'center')).toBeNull();
    expect(v('center', 'non_esiste')).toMatch(/Valore non ammesso/);
    expect(condConflict('turn_even', 'only_turn_4')).toBeNull();
  });
});
