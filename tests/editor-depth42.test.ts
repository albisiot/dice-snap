// Imprevisti creati più ricchi: due condizioni insieme, conteggi, reazioni a chi viene eliminato o si sposta, e Imprevisti
// che diventano un altro.
import { describe, expect, it } from 'vitest';
import { cleanThreatMods, dropThreatRules, mergeThreats, ruleRefs, threatsWith, withRuleRefs, type ThreatOverrides } from '../src/data/threatMods';
import { eliminate, moveUnit, presenceOf } from '../src/engine/core';
import { threatEffectText, threatIdle, tidyThreatEffects, validateThreatEffects } from '../src/engine/effects/threats';
import { playTurn } from '../src/engine/game';
import type { Play, Threat, ThreatEffectSpec } from '../src/engine/types';
import { PLAIN_THREATS, dbWith, game, mk, place } from './helpers';

const none: [Play[], Play[]] = [[], []];
const r = (template: string, params: Record<string, number | string> = {}): ThreatEffectSpec => ({ template, params });
const ok = (x: ThreatEffectSpec) => {
  expect(validateThreatEffects([x])).toBeNull();
  return threatEffectText(x);
};
/** Una partita con l'Imprevisto U00 (queste regole) nel primo rione, già scoperto. */
function on(rules: ThreatEffectSpec[], more: Threat[] = []) {
  expect(validateThreatEffects(rules)).toBeNull();
  const t: Threat = { id: 'U00', name: 'Prova', place: 'Qui', abilities: [], effects: rules };
  return game(dbWith([mk('B5', 1, 5), mk('C4', 4, 4)], [...PLAIN_THREATS, t, ...more]), { threatIds: ['U00', 'T06', 'T07', 'T01', 'T03', 'T04'] });
}

describe('Due condizioni e conteggi', () => {
  it('«e anche» e «oppure»', () => {
    const both = r('t_cards', { act: 'pres', amount: 2, which: 'all', tc: 'cards_ge', tk: 2, tf: 'costly', tj: 'and', uc: 'from_turn', ut: 2 });
    expect(ok(both)).toBe('Se qui ci sono almeno 2 carte con Costo 4 o più e dal turno 2 in poi: a fine turno, +2 Influenza a ogni carta qui.');
    const g = on([both]);
    const u = place(g, 0, 0, 'C4');
    place(g, 1, 0, 'C4');
    playTurn(g, none); // turno 1: non ancora
    expect(presenceOf(g, u)).toBe(4);
    playTurn(g, none);
    expect(presenceOf(g, u)).toBe(6);
    const either = r('t_pres', { who: 'all', amount: 1, tc: 'only_turn', tt: 6, tj: 'or', uc: 'any_ge', uk: 1, uf: 'costly' });
    expect(ok(either)).toBe('Solo nel turno 6 oppure se qui un giocatore ha almeno una carta con Costo 4 o più: qui ogni carta ha +1 Influenza.');
    const h = on([either]);
    const a = place(h, 0, 0, 'B5');
    expect(presenceOf(h, a)).toBe(5);
    place(h, 1, 0, 'C4');
    expect(presenceOf(h, a)).toBe(6);
  });

  it('dice quando le due condizioni non servono', () => {
    const w = (p: Record<string, number | string>) => threatIdle(r('t_cards', { tc: 'from_turn', tt: 4, tj: 'and', ...p }));
    expect(w({ uc: 'upto_turn', ut: 3 })).toContain('non possono essere vere insieme');
    expect(w({ uc: 'from_turn', ut: 4 })).toContain('uguali');
    expect(w({ uc: 'upto_turn', ut: 5 })).toBeNull();
    expect(w({ tj: 'or', uc: 'cards_ge', uk: 0 })).toContain('sempre vera');
    expect(threatIdle(r('t_cards', { tc: 'cards_ge', tk: 4, tj: 'and', uc: 'cards_le', uk: 3 }))).toContain('non possono essere vere insieme');
  });

  it('«per ogni…», con un massimo', () => {
    const x = r('t_pres', { who: 'all', amount: 1, per: 'mates', pf: 'cheap', px: 2 });
    expect(ok(x)).toBe('Qui ogni carta ha +1 Influenza per ogni altra carta con Costo 2 o meno dello stesso giocatore qui (al massimo 2 volte).');
    const g = on([x]);
    const u = place(g, 0, 0, 'B5');
    expect(presenceOf(g, u)).toBe(5);
    place(g, 0, 0, 'N01');
    place(g, 0, 0, 'N02');
    expect(presenceOf(g, u)).toBe(7);
    place(g, 0, 0, 'N03');
    expect(presenceOf(g, u)).toBe(7);
    expect(ok(r('t_cards', { act: 'pres', amount: -1, which: 'strongest', per: 'gone' }))).toBe('A fine turno, −1 Influenza alla carta più forte qui di ogni giocatore per ogni carta eliminata nella partita (al massimo 5 volte).');
  });
});

describe('Quando una carta viene eliminata o si sposta', () => {
  it('chi perde una carta qui pesca; altrove non succede niente', () => {
    const x = r('t_players', { when: 'elim', act: 'draw', of: 'it', n: 1 });
    expect(ok(x)).toBe('Quando una carta qui viene eliminata, quel giocatore pesca una carta.');
    const g = on([x]);
    const [a, b] = [place(g, 1, 0, 'N01'), place(g, 1, 1, 'N02')];
    const n = g.s.sides[1].hand.length;
    eliminate(g, b, 0);
    expect(g.s.sides[1].hand.length).toBe(n);
    eliminate(g, a, 0);
    expect(g.s.sides[1].hand.length).toBe(n + 1);
  });

  it('non reagisce a quello che fa lui: una eliminazione ne porta una sola', () => {
    const g = on([r('t_cards', { when: 'elim', act: 'elim', which: 'weakest', of: 'any' })]);
    const [a] = [place(g, 0, 0, 'N01'), place(g, 0, 0, 'N02'), place(g, 1, 0, 'N03'), place(g, 1, 0, 'N04')];
    eliminate(g, a, 1);
    expect(g.s.units.filter((u) => u.zone === 0)).toHaveLength(2);
  });

  it('la carta che si sposta qui', () => {
    const x = r('t_cards', { when: 'move', which: 'it', act: 'pres', amount: 3, f: 'cost_le', wn: 2 });
    expect(ok(x)).toBe('Quando si sposta qui una carta con Costo 2 o meno, +3 Influenza a quella carta.');
    const g = on([x]);
    const u = place(g, 0, 1, 'N01');
    const v = place(g, 0, 1, 'C4');
    moveUnit(g, u, 0, 0);
    moveUnit(g, v, 0, 0);
    expect([presenceOf(g, u), presenceOf(g, v)]).toEqual([4, 4]);
  });

  it('«quella carta» solo con i momenti giusti', () => {
    expect(validateThreatEffects([r('t_cards', { which: 'it', when: 'elim' })])).toContain('vale solo con');
    expect(validateThreatEffects([r('t_cards', { which: 'it', when: 'move' })])).toBeNull();
    expect(validateThreatEffects([r('t_players', { of: 'it', when: 'elim' })])).toBeNull();
  });
});

describe('Diventa un altro Imprevisto', () => {
  const calm: Threat = { id: 'U01', name: 'Calma', place: 'Là', abilities: [], special: true, effects: [r('t_pres', { who: 'all', amount: 3 })] };
  it('uno preciso, con le sue regole', () => {
    const x = r('t_become', { when: 'end', to: 'pick', tid: 'U01', tc: 'from_turn', tt: 2 });
    const g = on([x], [calm]);
    expect(ok(x)).toBe('Dal turno 2 in poi: a fine turno, questo Imprevisto diventa «Calma» (con le sue regole e i suoi talenti).');
    const u = place(g, 0, 0, 'B5');
    playTurn(g, none);
    expect(g.s.threats[0].id).toBe('U00');
    playTurn(g, none);
    expect(g.s.threats[0].id).toBe('U01');
    expect(presenceOf(g, u)).toBe(8);
    expect(g.s.reserve.some((t) => t.id === 'U00')).toBe(true);
    expect(threatIdle(x, 'U01')).toContain('stesso');
  });

  it('uno di riserva', () => {
    const g = on([r('t_become', { when: 'elim', to: 'reserve' })]);
    const next = g.s.reserve[0].id;
    eliminate(g, place(g, 0, 0, 'N01'), 1);
    expect(g.s.threats[0].id).toBe(next);
  });

  it('i codici si seguono quando si manda, si unisce o si cancella', () => {
    const made: ThreatOverrides = {
      U00: { name: 'Uno', place: 'A', abilities: [], effects: [r('t_become', { tid: 'U01' })] },
      U01: { name: 'Due', place: 'B', abilities: [], effects: [r('t_become', { tid: 'U00', when: 'start' })] },
      U02: { name: 'Tre', place: 'C', abilities: [], effects: [] },
    };
    expect(threatsWith(made).errors).toEqual([]);
    expect(cleanThreatMods(made).discarded).toEqual([]);
    expect(Object.keys(withRuleRefs(['U00'], made))).toEqual(['U00', 'U01']);
    const m = mergeThreats({ U00: { name: 'Mio', place: 'Z', abilities: [], effects: [] } }, withRuleRefs(['U00'], made));
    expect(m.map).toEqual({ U00: 'U01', U01: 'U02' });
    expect([ruleRefs(m.mods.U01.effects), ruleRefs(m.mods.U02.effects)]).toEqual([['U02'], ['U01']]);
    // Mandati di nuovo: sono già tuoi, anche se i codici sono diversi.
    expect(mergeThreats(m.mods, withRuleRefs(['U00'], made)).added).toEqual([]);
    expect(dropThreatRules(made, 'U01').U00.effects).toEqual([]);
    const { U01: _gone, ...left } = made;
    expect(threatsWith(left).errors).toHaveLength(1);
    threatsWith({});
  });
});

it('le regole di prima si salvano uguali', () => {
  const old = [r('t_cards', { when: 'end', act: 'pres', amount: 1, which: 'all', of: 'each', f: 'none', tc: 'cards_ge', tk: 2 })];
  expect(threatEffectText(old[0])).toBe('Se qui ci sono almeno 2 carte: a fine turno, +1 Influenza a ogni carta qui.');
  expect(tidyThreatEffects(old)).toEqual(old);
});
