// Condizioni che contano le carte scelte da te: «se hai almeno 2 altre carte della banda dei Bari in gioco».
import { describe, expect, it } from 'vitest';
import { computeBoard } from '../src/engine/core';
import { cardPlainText, validateEffects, validateSpec } from '../src/engine/effects/compile';
import { CMP_COUNTS, COUNTS, cmpLabel, count, whileText } from '../src/engine/effects/helpers';
import { TEMPLATES, condKey } from '../src/engine/effects/templates';
import { playTurn } from '../src/engine/game';
import type { EffectSpec, G } from '../src/engine/types';
import { dbWith, game, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, more: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...more });
type Cmp = Record<string, number | string>;
const pick = (more: Cmp): Cmp => ({ cond: 'count_cmp', qk: 'pick', qc: 'ge', qn: 1, ...more });
const up = (more: Cmp) => [e('give', { target: 'self', amount: 5, ...pick(more) })];
const text = (more: Cmp) => cardPlainText(mk('FX', 1, 1, up(more)));

/** L'Influenza di FX giocata nel primo rione. */
function play(more: Cmp, prepare: (g: G) => void) {
  const fx = up(more);
  expect(validateEffects(fx)).toBeNull();
  const g = game(dbWith([mk('FX', 1, 1, fx), { ...mk('BA', 2, 3), faction: 'villain' as const }, { ...mk('CU', 5, 3), faction: 'hero' as const }]));
  prepare(g);
  const p = playFromHand(g, 0, 'FX', 0);
  playTurn(g, [[p], []]);
  return computeBoard(g).pres.get(g.s.units.find((x) => x.code === 'FX')!.uid)!;
}

describe('Condizioni che contano le carte scelte', () => {
  it('«se hai almeno 2 altre carte della banda dei Bari in gioco»', () => {
    const c = { qpf: 'band_villain', qn: 2 };
    expect(text(c)).toBe("All'arrivo: Se hai almeno 2 altre carte della banda dei Bari in gioco, +5 Influenza a questa carta.");
    expect(play(c, (g) => void place(g, 0, 1, 'BA'))).toBe(1);
    expect(play(c, (g) => void (place(g, 0, 1, 'BA'), place(g, 0, 2, 'BA')))).toBe(6);
    expect(play(c, (g) => void (place(g, 0, 1, 'BA'), place(g, 0, 2, 'CU'), place(g, 1, 2, 'BA')))).toBe(1);
  });

  it('«se l\'avversario ha almeno una carta con Costo 5 o più qui»', () => {
    const c = { qpw: 'foe', qpz: 'here', qpf: 'cost_ge', qpn: 5 };
    expect(text(c)).toBe("All'arrivo: Se l'avversario ha almeno una carta con Costo 5 o più qui, +5 Influenza a questa carta.");
    expect(play(c, (g) => void place(g, 1, 1, 'CU'))).toBe(1);
    expect(play(c, (g) => void place(g, 1, 0, 'BA'))).toBe(1);
    expect(play(c, (g) => void place(g, 1, 0, 'CU'))).toBe(6);
  });

  it('«se non hai carte con Costo 1 nel mazzo iniziale»', () => {
    const c = { qpz: 'start_deck', qpf: 'cost_eq', qpn: 1, qc: 'eq', qn: 0 };
    expect(text(c)).toBe("All'arrivo: Se non hai carte con Costo 1 nel mazzo iniziale, +5 Influenza a questa carta.");
    expect(play(c, (g) => void (g.s.sides[0].startDeck = ['BA', 'CU']))).toBe(6);
    expect(play(c, (g) => void (g.s.sides[0].startDeck = ['BA', 'FX']))).toBe(1);
  });

  it('con il nome di una carta, due filtri e contro un altro conteggio', () => {
    const named = { qpf: 'named', qpfc: 'C01', qpf2: 'cost_le', qpf2n: 3, qpw: 'any' };
    expect(condKey(pick(named))).toBe('cnt~pick:any:any:named@C01+cost_le=3:3~ge~1');
    const cmp = { qpf: 'band_villain', qc: 'gt', qw: 'foe_any' };
    expect(text(cmp)).toBe("All'arrivo: Se le tue altre carte della banda dei Bari in gioco sono più delle carte avversarie in gioco, +5 Influenza a questa carta.");
    expect(play(cmp, (g) => void place(g, 0, 1, 'BA'))).toBe(6);
    expect(play(cmp, (g) => void (place(g, 0, 1, 'BA'), place(g, 1, 1, 'BA')))).toBe(1);
    const same = up({ qpf: 'cost_le', qpn: 2, qpf2: 'cost_le', qpf2n: 2 });
    expect(validateEffects(same)).toMatch(/filtri sono uguali/);
  });

  it('si legge bene con ogni confronto, negli Eventi e con «a condizione»', () => {
    const l = (who: string, where: string, op: string, n: number, f = 'none') => cmpLabel(`cnt~pick:${who}:${where}:${f}:3~${op}~${n}`);
    expect(l('own', 'hand', 'le', 1)).toBe('se hai al massimo una carta in mano');
    expect(l('any', 'any', 'ge', 1, 'cost_ge')).toBe("se c'è almeno una carta con Costo 3 o più in gioco, tua o avversaria");
    expect(l('any', 'any', 'ge', 3)).toBe('se ci sono almeno 3 carte in gioco, tue o avversarie');
    expect(l('foe', 'deck', 'lt', 1, 'event')).toBe("se l'avversario non ha carte che sono Eventi nel mazzo");
    expect(l('own', 'here', 'gt', 0)).toBe("se hai almeno un'altra carta qui");
    expect(whileText('cnt~pick:own:any:band_villain:3~ge~2')).toBe('finché questa carta è in gioco e hai almeno 2 altre carte della banda dei Bari in gioco');
    const ev = { ...mk('EV', 1, 0, [e('draw', { n: 1, ...pick({ qpf: 'band_villain', qn: 2 }) })]), kind: 'event' as const };
    expect(cardPlainText(ev)).toContain('Se hai almeno 2 carte della banda dei Bari in gioco, peschi');
  });

  it('ogni conteggio «per ogni…» si può anche confrontare', () => {
    const known = new Set(CMP_COUNTS.map((c) => c.v));
    // Il turno ha già le sue condizioni («dal turno 3 in poi»).
    expect(COUNTS.map((c) => c.v).filter((v) => !known.has(v))).toEqual(['turn']);
    const g = game(dbWith([mk('FX', 1, 1, [])]));
    const u = place(g, 0, 0, 'FX');
    for (const c of CMP_COUNTS) {
      if (c.v === 'pick') continue;
      expect(Number.isFinite(count(g, u, c.v)), c.v).toBe(true);
      expect(/^(il|lo|la|i|gli|le|l')/.test(c.label), c.label).toBe(true);
    }
    expect(new Set(CMP_COUNTS.map((c) => c.label)).size).toBe(CMP_COUNTS.length);
  });

  it('i campi compaiono solo quando servono e la seconda condizione resta', () => {
    const t = TEMPLATES.give;
    const seen = (p: Cmp) => t.params.filter((d) => !d.showIf || d.showIf(p)).map((d) => d.key);
    expect(seen({ cond: 'always' })).not.toContain('qpw');
    expect(seen(pick({ qpf: 'cost_ge' }))).toEqual(expect.arrayContaining(['qpw', 'qpz', 'qpf', 'qpn', 'qpf2']));
    expect(validateSpec(up({ qpf: 'boh' })[0])).toMatch(/non ammesso/);
    expect(text({ qpf: 'band_villain', qn: 2, cond2: 'winning_here' })).toContain('Se hai almeno 2 altre carte della banda dei Bari in gioco e se stai vincendo questo rione');
  });
});
