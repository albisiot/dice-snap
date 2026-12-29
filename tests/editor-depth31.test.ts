// Effetti nuovi: lo Scudo, le regole dei rioni («vince chi ha meno», «vale doppio») e lo scambio delle mani.
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/engine/config';
import { addToHand, changePresence, computeBoard, eliminate, leadWorth, worthNeeded } from '../src/engine/core';
import { scoreFor } from '../src/engine/deciders';
import { cardPlainText, specError } from '../src/engine/effects/compile';
import { THREAT_TEMPLATES } from '../src/engine/effects/threats';
import { playTurn, resolveTurn, zoneResult } from '../src/engine/game';
import type { EffectSpec, G, Threat } from '../src/engine/types';
import { buildView } from '../src/engine/view';
import { dbWith, game, mk, place, playFromHand, PLAIN_THREATS } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const text = (fx: EffectSpec[]) => cardPlainText(mk('X', 1, 1, fx));
const OTHER = [mk('BIG', 5, 6), mk('MID', 3, 4), mk('LOW', 1, 2)];
function table(fx: EffectSpec[] = [], threats: Threat[] = PLAIN_THREATS): G {
  const g = game(dbWith([...OTHER, mk('FX', 1, 1, fx)], threats));
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}

describe('Scudo', () => {
  it('assorbe tutta la prossima perdita, poi non c\'è più', () => {
    const g = table([e('shield', { target: 'self', n: 1 })]);
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 0)], []]);
    const u = g.s.units.find((x) => x.code === 'FX')!;
    expect(u.data.shield).toBe(1);
    expect(buildView(g, 0).zones[0].units[0][0].shield).toBe(1);
    expect(changePresence(g, u, -5, 1)).toBe(0);
    expect(u.bonus).toBe(0);
    expect(u.data.shield).toBeUndefined();
    changePresence(g, u, -1, 1);
    expect(u.bonus).toBe(-1);
  });

  it('più Scudi parano più perdite, fino a 5; i guadagni non li consumano', () => {
    const g = table([e('shield', { target: 'own_all_here', n: 3 })]);
    const big = place(g, 0, 0, 'BIG');
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 0)], []]);
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 0)], []]);
    expect(big.data.shield).toBe(5);
    changePresence(g, big, 2, 0);
    expect([big.bonus, big.data.shield]).toEqual([2, 5]);
  });

  it("non ferma l'eliminazione, e chi voleva togliere Influenza «non l'ha fatto»", () => {
    const g = table([e('take', { target: 'foe_strongest_here', amount: 2 }), e('give', { target: 'self', amount: 4 }, { link: 'then' })]);
    const big = place(g, 1, 0, 'BIG');
    big.data.shield = 1;
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 0)], []]);
    const fx = g.s.units.find((x) => x.code === 'FX')!;
    expect([big.bonus, big.data.shield, fx.bonus]).toEqual([0, undefined, 0]);
    big.data.shield = 1;
    eliminate(g, big, 0);
    expect(g.s.units).not.toContain(big);
  });

  it('reazione «quando il suo Scudo assorbe una perdita» e filtro «con uno Scudo»', () => {
    const g = table([e('give', { target: 'self', amount: 3 }, { on: 'self_shield' })]);
    const u = place(g, 0, 0, 'FX');
    u.data.shield = 1;
    changePresence(g, u, -2, 1);
    expect(u.bonus).toBe(3);
    const g2 = table([e('give', { target: 'own_all_here', amount: 1, tf: 'shielded' })]);
    const [a, b] = [place(g2, 0, 0, 'BIG'), place(g2, 0, 0, 'MID')];
    a.data.shield = 1;
    resolveTurn(g2, [[playFromHand(g2, 0, 'FX', 0)], []]);
    expect([a.bonus, b.bonus]).toEqual([1, 0]);
  });
});

describe('Vince chi ha meno', () => {
  const LOW = [e('o_zone_rule', { rule: 'low', where: 'here' })];

  it('il rione è di chi ha meno, e «se stai vincendo» lo sa', () => {
    const g = table(LOW);
    place(g, 0, 0, 'FX');
    place(g, 1, 0, 'BIG');
    place(g, 1, 1, 'BIG');
    expect(computeBoard(g).leader).toEqual([0, 1, null]);
    const g2 = table([e('o_zone_rule', { rule: 'low', where: 'here' }), e('give', { target: 'self', amount: 1, cond: 'winning_here' }, { on: 'activate', onCost: 0 })]);
    place(g2, 0, 0, 'FX');
    place(g2, 1, 0, 'BIG');
    expect(buildView(g2, 0).zones[0].leader).toBe(0);
    expect(buildView(g2, 0).zones[0].low).toBe(true);
  });

  it('vale anche se il rione è vuoto da un lato; due regole uguali non si annullano', () => {
    const g = table(LOW);
    place(g, 1, 0, 'BIG');
    place(g, 1, 0, 'FX');
    place(g, 1, 0, 'FX');
    expect(computeBoard(g).leader[0]).toBe(0);
  });

  it('una regola che dipende da «stai vincendo» non si insegue', () => {
    const g = table([e('o_zone_rule', { rule: 'low', where: 'here' }, {})]);
    const spec = e('o_zone_rule', { rule: 'low', where: 'here', cond: 'winning_here' });
    const g2 = table([spec]);
    place(g2, 0, 0, 'FX');
    place(g2, 1, 0, 'BIG');
    expect(() => computeBoard(g2)).not.toThrow();
    expect(g.s.units).toHaveLength(0);
  });
});

describe('Rione che vale doppio', () => {
  it('vale 2 nel conto finale: 2 contro 2 decide l\'Influenza totale', () => {
    const g = table([e('o_zone_rule', { rule: 'double', where: 'here' })]);
    place(g, 0, 0, 'FX');
    place(g, 1, 1, 'BIG');
    place(g, 1, 2, 'BIG');
    const b = computeBoard(g);
    expect([leadWorth(b, 0), leadWorth(b, 1), worthNeeded(b)]).toEqual([2, 2, 3]);
    const r = zoneResult(g);
    expect(r).toMatchObject({ winner: 1, reason: 'total', worth: [2, 1, 1] });
    // Con un altro rione arriva a 3 su 4.
    place(g, 0, 1, 'BIG');
    place(g, 0, 1, 'BIG');
    expect(zoneResult(g)).toMatchObject({ winner: 0, reason: 'zones' });
  });

  it('senza regole il risultato non cambia forma', () => {
    const g = table();
    place(g, 0, 0, 'BIG');
    expect(Object.keys(zoneResult(g)).sort()).toEqual(['reason', 'sum', 'totals', 'winner', 'zones']);
    expect(computeBoard(g).rules).toBeUndefined();
  });

  it('il bot dà più peso al rione doppio e rovescia quello dove vince chi ha meno', () => {
    const score = (rule: string | null, zone: number) => {
      const g = table(rule ? [e('o_zone_rule', { rule, where: 'here' })] : []);
      place(g, 0, zone, 'FX');
      place(g, 0, zone, 'MID');
      return scoreFor(g, 0);
    };
    expect(score('double', 0)).toBeGreaterThan(score(null, 0) + 0.5);
    expect(score('low', 0)).toBeLessThan(0);
  });
});

describe('Regole di rione negli Imprevisti', () => {
  it('valgono da quando si scoprono', () => {
    const threats = PLAIN_THREATS.map((t) => (t.id === 'T02' ? { ...t, effects: [e('t_low'), e('t_double')] } : t));
    const g = table([], threats);
    place(g, 1, 0, 'BIG');
    expect(g.s.revealed[0]).toBe(true);
    const b = computeBoard(g);
    expect([b.leader[0], b.rules?.worth[0]]).toEqual([0, 2]);
    g.s.zones[0].silenced = true;
    expect(computeBoard(g).leader[0]).toBe(1);
  });

  it('i testi', () => {
    const t = (id: string) => THREAT_TEMPLATES.find((x) => x.id === id)!.text({});
    expect(t('t_low')).toBe('Qui vince chi ha meno Influenza.');
    expect(t('t_double')).toBe('Questo rione vale doppio: chi lo vince ne conquista 2.');
  });
});

describe('Scambio delle mani', () => {
  const codes = (g: G, side: 0 | 1) => g.s.sides[side].hand.map((h) => h.code).sort();

  it('le mani passano intere, con le modifiche; ognuno sa che cosa ha dato', () => {
    const g = table([e('swap_hands', { what: 'all' })]);
    addToHand(g, 0, 'LOW')!.costMod = -1;
    addToHand(g, 1, 'BIG');
    addToHand(g, 1, 'MID');
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 0)], []]);
    expect(codes(g, 0)).toEqual(expect.arrayContaining(['BIG', 'MID']));
    expect(codes(g, 0)).not.toContain('LOW');
    expect(g.s.sides[1].hand.find((h) => h.code === 'LOW')?.costMod).toBe(-1);
    expect(g.s.sides[1].seen.at(-1)?.codes?.sort()).toEqual(['BIG', 'MID']);
  });

  it('N carte a caso: tante quante ne hanno tutti e due', () => {
    const g = table([e('swap_hands', { what: 'n', n: 3 })]);
    addToHand(g, 0, 'LOW');
    for (let i = 0; i < 4; i++) addToHand(g, 1, 'BIG');
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 0)], []]);
    expect(codes(g, 1).filter((c) => c === 'LOW')).toHaveLength(1);
    expect(codes(g, 0).filter((c) => c === 'BIG')).toHaveLength(1);
  });

  it('nessuna carta si perde e nessuna mano supera il massimo', () => {
    for (let mine = 0; mine < CONFIG.handLimit; mine++) {
      const g = table([e('swap_hands', { what: 'all' })]);
      for (let i = 0; i < mine; i++) addToHand(g, 0, 'LOW');
      for (let i = 0; i < CONFIG.handLimit; i++) addToHand(g, 1, 'BIG');
      const play = playFromHand(g, 0, 'FX', 0);
      resolveTurn(g, [[play], []]);
      const all = [...codes(g, 0), ...codes(g, 1)];
      expect([mine, all.filter((c) => c === 'LOW').length, all.filter((c) => c === 'BIG').length]).toEqual([mine, mine, CONFIG.handLimit]);
      expect(Math.max(g.s.sides[0].hand.length, g.s.sides[1].hand.length)).toBeLessThanOrEqual(CONFIG.handLimit);
    }
  });
});

describe('Testi e partite intere', () => {
  it('i testi delle carte', () => {
    expect(text([e('shield', { target: 'self', n: 1 })])).toBe("All'arrivo: Uno Scudo a questa carta: la prossima volta che perde Influenza, non la perde.");
    expect(text([e('shield', { target: 'own_all_here', n: 2 })])).toContain('le prossime 2 volte che perdono Influenza, non la perdono.');
    expect(text([e('o_zone_rule', { rule: 'low', where: 'here' })])).toBe('Sempre: In questo rione vince chi ha meno Influenza.');
    expect(text([e('o_zone_rule', { rule: 'double', where: 'here' })])).toBe('Sempre: Questo rione vale doppio: chi lo vince ne conquista 2.');
    expect(text([e('o_zone_rule', { rule: 'double', where: 'neighbors' })])).toBe('Sempre: I rioni vicini valgono doppio: chi li vince ne conquista 2.');
    expect(text([e('swap_hands', { what: 'all' })])).toBe("All'arrivo: Tu e l'avversario vi scambiate le mani.");
    expect(text([e('swap_hands', { what: 'n', n: 2 })])).toContain('vi scambiate 2 carte a caso della mano.');
    expect(specError(e('swap_hands', { what: 'all' }, { on: 'discard' }))).toBeNull();
  });

  it('una partita intera con tutti gli effetti nuovi finisce', () => {
    const g = table([e('shield', { target: 'self', n: 1 }), e('swap_hands', { what: 'all' }), e('o_zone_rule', { rule: 'low', where: 'others' }), e('o_zone_rule', { rule: 'double', where: 'here' })]);
    for (let i = 0; i < 12 && (g.s.phase as string) !== 'over'; i++) playTurn(g, [[playFromHand(g, 0, 'FX', i % 3)], []]);
    expect(g.s.phase).toBe('over');
  });
});
