// EDITOR: reazioni al comando di un rione, a chi viene eliminato da questa carta, al lato avversario pieno e alle carte create;
// Imprevisti con le azioni delle carte, una condizione e più filtri.
import { describe, expect, it } from 'vitest';
import { catalogWith } from '../src/data/catalog';
import { validateThreat } from '../src/data/threatMods';
import { THREATS } from '../src/data/threats';
import { addToken, computeBoard, eliminate, findUnit } from '../src/engine/core';
import { buildDb, specText, validateEffects } from '../src/engine/effects/compile';
import { THREAT_TEMPLATES, THREAT_TEMPLATE_MAP, threatEffectText, threatIdle, threatWithDefaults, tidyThreatEffects, validateThreatEffects } from '../src/engine/effects/threats';
import { playCost, playTurn, zoneBlock } from '../src/engine/game';
import { playMatch } from '../src/engine/sim';
import { renderLog } from '../src/engine/view';
import type { CardDef, EffectSpec, Play, Threat, ThreatEffectSpec } from '../src/engine/types';
import { DECK_A, DECK_B, VANILLA, dbWith, game, hand, mk, place, playFromHand } from './helpers';

const none: [Play[], Play[]] = [[], []];
const e = (template: string, params: Record<string, number | string> = {}, more: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...more });
const r = (template: string, params: Record<string, number | string> = {}): ThreatEffectSpec => ({ template, params });

describe('Reazioni nuove', () => {
  const plus = (on: string, amount = 1) => e('give', { target: 'self', amount }, { on });
  const pres = (g: ReturnType<typeof game>, uid: number) => computeBoard(g).pres.get(uid);

  it('«passi in testa qui» scatta quando il comando cambia, una volta sola', () => {
    const card = mk('LEAD', 1, 1, [plus('lead_here', 2)]);
    const g = game(dbWith([card, mk('B5', 1, 5)]));
    const u = place(g, 0, 0, 'LEAD');
    place(g, 1, 0, 'N13');
    place(g, 1, 0, 'N14'); // 1 a 2: conduce l'avversario
    playTurn(g, none);
    expect(pres(g, u.uid)).toBe(1);
    const p = playFromHand(g, 0, 'B5', 0);
    playTurn(g, [[p], []]); // 6 a 2: passi in testa
    expect(pres(g, u.uid)).toBe(3);
    playTurn(g, none); // conduci ancora: niente di nuovo
    expect(pres(g, u.uid)).toBe(3);
  });

  it('«perdi il comando qui» e quelle di un rione qualsiasi, con le carte «in quel rione»', () => {
    const lose = mk('LOSE', 1, 1, [plus('unlead_here', 1)]);
    const any = mk('ANY', 1, 1, [e('give', { target: 'own_all_here', tz: 'ev_zone', amount: 1 }, { on: 'lead_any' })]);
    expect(validateEffects(any.effects)).toBeNull();
    expect(specText(any.effects[0]).body).toContain('quel rione');
    const g = game(dbWith([lose, any, mk('B5', 1, 5)]));
    const l = place(g, 0, 0, 'LOSE');
    place(g, 0, 2, 'ANY');
    const there = place(g, 0, 1, 'N01');
    const rival = place(g, 1, 1, 'N13');
    playTurn(g, none);
    const base = pres(g, l.uid)!;
    playTurn(g, [[], [playFromHand(g, 1, 'B5', 0)]]); // l'avversario ti passa davanti nel rione 1
    expect(pres(g, l.uid)).toBe(base + 1);
    const was = pres(g, there.uid)!;
    eliminate(g, rival, 0); // ora conduci il rione 2: se ne accorge al primo passo del turno
    playTurn(g, none);
    expect(pres(g, there.uid)).toBe(was + 1);
  });

  it('due carte che si rubano il comando non girano all\'infinito', () => {
    const grab = (c: string) => mk(c, 1, 1, [e('give', { target: 'self', amount: 2 }, { on: 'unlead_here' })]);
    const g = game(dbWith([grab('G1'), grab('G2')]));
    place(g, 0, 0, 'G1');
    place(g, 1, 0, 'G2');
    playTurn(g, [[playFromHand(g, 0, 'N01', 0)], []]);
    playTurn(g, [[], [playFromHand(g, 1, 'N13', 0)]]);
    expect(g.s.units.filter((u) => u.code?.startsWith('G'))).toHaveLength(2);
  });

  it('«questa carta elimina un\'altra carta» conta solo le sue, non quelle di un\'altra tua carta', () => {
    const killer = mk('KILL', 1, 1, [e('eliminate', { target: 'foe_weakest_here' }), plus('self_kills', 3)]);
    const other = mk('KILL2', 1, 1, [e('eliminate', { target: 'foe_weakest_here' })]);
    const g = game(dbWith([killer, other]));
    place(g, 1, 0, 'N13');
    place(g, 1, 0, 'N14');
    playTurn(g, [[playFromHand(g, 0, 'KILL', 0)], []]);
    const u = g.s.units.find((x) => x.code === 'KILL')!;
    expect(pres(g, u.uid)).toBe(4);
    playTurn(g, [[playFromHand(g, 0, 'KILL2', 0)], []]);
    expect(g.s.units.filter((x) => x.side === 1)).toHaveLength(0);
    expect(pres(g, u.uid)).toBe(4);
  });

  it('il lato avversario che si riempie e le carte create dall\'avversario', () => {
    const full = mk('FULL', 1, 1, [plus('foe_side_full', 2)]);
    const made = mk('MADE', 1, 1, [e('take', { target: 'event_unit', amount: 1 }, { on: 'foe_created_in' })]);
    const g = game(dbWith([full, made]));
    const f = place(g, 0, 0, 'FULL');
    place(g, 0, 0, 'MADE');
    for (const c of ['N13', 'N14', 'N15']) place(g, 1, 0, c);
    expect(pres(g, f.uid)).toBe(1);
    addToken(g, 1, 0, 'Gregario', 3);
    expect(pres(g, f.uid)).toBe(3); // quarto posto pieno
    const token = g.s.units.find((u) => !u.code)!;
    expect(pres(g, token.uid)).toBe(2); // la pedina creata perde 1
  });
});

/** Tre Imprevisti di prova con le regole indicate, più tre di riserva. */
const EXTRA: CardDef[] = [
  mk('K4', 4, 4, [], ['mag']),
  mk('B5', 1, 5),
  mk('ARR', 1, 1, [e('give', { target: 'self', amount: 2 })]),
  mk('SHY', 2, 2, [e('give', { target: 'self', amount: 1 }, { on: 'startTurn' })]),
];
function setup(rules: Partial<Record<0 | 1 | 2, ThreatEffectSpec[]>>) {
  for (const list of Object.values(rules)) expect(validateThreatEffects(list)).toBeNull();
  const threats: Threat[] = [0, 1, 2, 3, 4, 5].map((i) => ({ id: `Q${i}`, name: `Prova ${i}`, place: `Luogo ${i}`, abilities: ['luk'], ...(rules[i as 0] ? { effects: rules[i as 0] } : {}) }));
  return game(buildDb([...VANILLA, ...EXTRA], threats), { threatIds: threats.map((t) => t.id) });
}
const codes = (g: ReturnType<typeof game>, side: 0 | 1, zone = 0) => g.s.units.filter((u) => u.side === side && u.zone === zone).map((u) => u.code);

describe('Imprevisti: azioni sulle carte', () => {
  it('«Dal turno 3 in poi: a fine turno, elimina la carta più debole qui»', () => {
    const rule = r('t_cards', { when: 'end', act: 'elim', which: 'weakest', of: 'each', tc: 'from_turn', tt: 3 });
    expect(threatEffectText(rule)).toBe('Dal turno 3 in poi: a fine turno, elimina la carta più debole qui di ogni giocatore.');
    const g = setup({ 0: [rule] });
    place(g, 0, 0, 'N01');
    place(g, 0, 0, 'B5');
    place(g, 1, 0, 'N13');
    playTurn(g, none);
    playTurn(g, none);
    expect(codes(g, 0)).toEqual(['N01', 'B5']);
    playTurn(g, none);
    expect(codes(g, 0)).toEqual(['B5']);
    expect(codes(g, 1)).toEqual([]);
    // Il registro dice chi è stato.
    expect(renderLog(g, 0).join('\n')).toContain('Imprevisto «Prova 0»: agisce su N01, N13.\nN01 viene eliminata.');
  });

  it('una sola carta di chiunque, filtri e giocatore in testa', () => {
    const g = setup({ 0: [r('t_cards', { when: 'end', act: 'pres', amount: 2, which: 'strongest', of: 'any', f: 'cost_le', wn: 1 })] });
    place(g, 0, 0, 'K4');
    const cheap = place(g, 1, 0, 'N13');
    playTurn(g, none);
    expect(computeBoard(g).pres.get(cheap.uid)).toBe(3); // la 4 costa troppo: tocca alla più forte fra quelle con Costo 1 o meno
    const h = setup({ 0: [r('t_cards', { when: 'end', act: 'elim', which: 'all', of: 'lead' })] });
    place(h, 0, 0, 'B5');
    place(h, 0, 0, 'N01');
    place(h, 1, 0, 'N13');
    playTurn(h, none);
    expect(codes(h, 0)).toEqual([]);
    expect(codes(h, 1)).toEqual(['N13']);
  });

  it('a inizio turno parte dal turno dopo la scoperta; quando si scopre succede una volta', () => {
    const g = setup({ 0: [r('t_cards', { when: 'start', act: 'pres', amount: 1, which: 'all' })], 1: [r('t_cards', { when: 'reveal', act: 'pres', amount: 3, which: 'all' })] });
    const a = place(g, 0, 0, 'N01');
    const b = place(g, 0, 1, 'N02');
    const p = (uid: number) => computeBoard(g).pres.get(uid);
    expect([p(a.uid), p(b.uid)]).toEqual([1, 1]);
    playTurn(g, none);
    expect([p(a.uid), p(b.uid)]).toEqual([2, 4]);
    playTurn(g, none);
    expect([p(a.uid), p(b.uid)]).toEqual([3, 4]);
  });

  it('le altre azioni: Scudo, spostare, rimandare in mano, cambiare lato, togliere e ripetere l\'effetto, esiliare, raddoppiare', () => {
    const run = (act: string, code = 'N01', more: Record<string, number | string> = {}) => {
      const g = setup({ 0: [r('t_cards', { when: 'arrive', act, which: 'it', ...more })] });
      const size = g.s.sides[0].hand.length;
      playTurn(g, [[playFromHand(g, 0, code, 0)], []]);
      const u = g.s.units.find((x) => x.code === code);
      return { g, u, size, pres: u ? computeBoard(g).pres.get(u.uid) : undefined };
    };
    expect(run('shield').u?.data.shield).toBeTruthy();
    expect(run('move').u?.zone).not.toBe(0);
    expect(run('hand').u).toBeUndefined();
    expect(run('hand').g.s.sides[0].hand.some((h) => h.code === 'N01')).toBe(true);
    expect(run('side').u?.side).toBe(1);
    expect(run('silence', 'SHY').u?.silenced).toBe(true);
    expect(run('double', 'B5').pres).toBe(10);
    expect(run('exile').g.s.sides[0].exiled.length + run('exile').g.s.sides[1].exiled.length).toBeGreaterThan(0);
    // L'Imprevisto agisce appena la carta arriva; poi lei fa il suo «All'arrivo» come sempre: in tutto due volte.
    expect(run('again', 'ARR').pres).toBe(5);
    // Con un filtro, solo le carte che lo passano.
    expect(run('pres', 'B5', { amount: -2, f: 'cost_ge', wn: 3 }).pres).toBe(5);
    expect(run('pres', 'K4', { amount: -2, f: 'cost_ge', wn: 3 }).pres).toBe(2);
  });

  it('ai giocatori: pescare, scartare, Dadi, pedine, mano e mazzo', () => {
    const run = (p: Record<string, number | string>, put: [0 | 1, string][] = []) => {
      const g = setup({ 0: [r('t_players', p)] });
      for (const [side, code] of put) place(g, side, 0, code);
      return g;
    };
    const a = run({ when: 'end', act: 'draw', n: 2, of: 'empty' }, [[0, 'N01']]);
    const before = a.s.sides.map((s) => s.deck.length);
    playTurn(a, none); // 1 a testa per il turno nuovo, più 2 a chi non ha carte qui
    expect(a.s.sides.map((s, i) => before[i] - s.deck.length)).toEqual([1, 3]);

    const dice = run({ when: 'end', act: 'drain', n: 1, of: 'lead' }, [[1, 'N13']]);
    playTurn(dice, none);
    expect(dice.s.sides.map((s) => s.charge)).toEqual([2, 1]);
    expect(renderLog(dice, 1).join('\n')).toContain('Imprevisto «Prova 0»: tocca a te.');

    const tok = run({ when: 'end', act: 'token', n: 3, of: 'trail' }, [[0, 'N01']]);
    playTurn(tok, none);
    expect(tok.s.units.filter((u) => !u.code).map((u) => [u.side, u.zone, u.base])).toEqual([[1, 0, 3]]);

    const mill = run({ when: 'end', act: 'mill', n: 2, of: 'each' });
    const deck = mill.s.sides[0].deck.length;
    playTurn(mill, none);
    expect(mill.s.sides[0].deck.length).toBe(deck - 3);

    const strong = run({ when: 'end', act: 'hand', n: 1, of: 'each' });
    const held = strong.s.sides[0].hand.map((h) => h.hid);
    playTurn(strong, none);
    expect(strong.s.sides[0].hand.filter((h) => held.includes(h.hid)).every((h) => h.presMod === 1)).toBe(true);

    const drop = run({ when: 'arrive', act: 'discard', n: 1, of: 'it' });
    playTurn(drop, [[playFromHand(drop, 0, 'N01', 0)], []]);
    expect(drop.s.sides[0].discard).toHaveLength(1);
    expect(drop.s.sides[1].discard).toHaveLength(0);
  });
});

describe('Imprevisti: condizioni e filtri', () => {
  it('la condizione vale anche per le regole «Sempre» e per il costo', () => {
    const g = setup({ 0: [r('t_pres', { who: 'all', amount: 2, tc: 'cards_ge', tk: 2 }), r('t_cost', { who: 'all', amount: -1, tc: 'turn_even' })], 1: [r('t_block', { kind: 'some', who: 'tal_mag', tc: 'from_turn', tt: 3 })] });
    const u = place(g, 0, 0, 'N01');
    expect(computeBoard(g).pres.get(u.uid)).toBe(1);
    const h = hand(g, 0, 'K4');
    expect(playCost(g, 0, h, 0)).toBe(4); // turno 1
    place(g, 1, 0, 'N13');
    expect(computeBoard(g).pres.get(u.uid)).toBe(3);
    playTurn(g, none);
    expect(playCost(g, 0, h, 0)).toBe(3); // turno 2
    expect(zoneBlock(g, 0, 1, 'K4')).toBeNull();
    playTurn(g, none);
    expect(zoneBlock(g, 0, 1, 'K4')).toContain('impedisce');
    expect(zoneBlock(g, 0, 1, 'N01')).toBeNull();
  });

  it('i filtri delle carte valgono anche qui', () => {
    const g = setup({ 0: [r('t_pres', { who: 'cost_ge', wn: 3, amount: 2 })] });
    const big = place(g, 0, 0, 'K4');
    const small = place(g, 0, 0, 'N01');
    expect([big, small].map((u) => computeBoard(g).pres.get(u.uid))).toEqual([6, 1]);
    expect(threatEffectText(r('t_pres', { who: 'cost_ge', wn: 3, amount: 2 }))).toBe('Qui le carte con Costo 3 o più hanno +2 Influenza.');
  });

  it('le regole «Sempre» non possono dipendere da chi conduce, che decidono loro', () => {
    expect(validateThreatEffects([r('t_pres', { who: 'all', amount: 1, tc: 'led' })])).toContain('Valore non ammesso');
    expect(validateThreatEffects([r('t_cards', { tc: 'led' })])).toBeNull();
    expect(THREAT_TEMPLATE_MAP.t_double.params.some((d) => d.key === 'tc')).toBe(false);
  });

  it('le azioni si ripetono con scelte diverse, non uguali; «quella che arriva» vuole «quando arriva»', () => {
    expect(validateThreatEffects([r('t_cards', { act: 'elim' }), r('t_cards', { act: 'shield' }), r('t_players')])).toBeNull();
    expect(validateThreatEffects([r('t_cards'), r('t_cards', { act: 'elim' })])).toContain('due volte, con le stesse scelte');
    expect(validateThreatEffects([r('t_low'), r('t_low')])).toContain('due volte');
    expect(validateThreatEffects([r('t_cards', { which: 'it' })])).toContain('vale solo con');
    expect(validateThreatEffects([r('t_players', { of: 'it', when: 'end' })])).toContain('vale solo con');
    expect(validateThreatEffects([r('t_cards', { which: 'it', when: 'arrive' })])).toBeNull();
    expect(validateThreatEffects([r('t_cards', { act: 'pres', amount: 0 })])).toContain('0 non fa niente');
  });

  it('avvisi: combinazioni che non possono fare niente', () => {
    expect(threatIdle(r('t_reveal_draw', { tc: 'from_turn', tt: 5 }))).toContain('non succede mai');
    expect(threatIdle(r('t_cards', { when: 'start', tc: 'only_turn', tt: 1 }))).toContain('turno 1');
    expect(threatIdle(r('t_players', { act: 'dice', tc: 'last_turn' }))).toContain("Nell'ultimo turno");
    expect(threatIdle(r('t_cards', { of: 'lead', tc: 'tied' }))).toContain('nessuno conduce');
    expect(threatIdle(r('t_cards', { tc: 'from_turn', tt: 1 }))).toContain('sempre vera');
    expect(threatIdle(r('t_cards', { when: 'start', f: 'new' }))).toContain('arrivate in questo turno');
    expect(threatIdle(r('t_total', { tc: 'upto_turn', tt: 3 }))).toContain('per il risultato non conta');
    expect(threatIdle(r('t_total', { tc: 'from_turn', tt: 3 }))).toBeNull();
    expect(threatIdle(r('t_cards', { tc: 'from_turn', tt: 4 }))).toBeNull();
  });

  it('un Imprevisto non toccato si salva uguale, con i campi nuovi solo se servono', () => {
    for (const t of THREATS) {
      expect(validateThreat(t)).toBeNull();
      for (const x of t.effects ?? []) {
        expect(threatIdle(x)).toBeNull();
        const full = { template: x.template, params: threatWithDefaults(THREAT_TEMPLATE_MAP[x.template], x.params) };
        const [tidy] = tidyThreatEffects([full]);
        expect(Object.keys(tidy.params)).not.toContain('tc');
        expect(threatEffectText(tidy)).toBe(threatEffectText(x));
      }
    }
    const [kept] = tidyThreatEffects([r('t_pres', { who: 'cost_le', wn: 5, amount: 1, tc: 'upto_turn', tt: 2, tk: 3 })]);
    expect(kept.params).toEqual({ who: 'cost_le', wn: 5, amount: 1, tc: 'upto_turn', tt: 2 });
  });

  it('ogni regola, con ogni scelta, ha un testo intero e regge partite intere', () => {
    const rules: ThreatEffectSpec[] = [];
    for (const t of THREAT_TEMPLATES)
      for (const d of t.params)
        for (const o of d.options ?? []) {
          const x = r(t.id, { ...threatWithDefaults(t), [d.key]: o.v, ...(o.v === 'it' ? { when: 'arrive' } : {}) });
          expect(validateThreatEffects([x]), `${t.id}.${d.key}.${o.v}`).toBeNull();
          const text = threatEffectText(x);
          expect(text, `${t.id}.${d.key}.${o.v}`).not.toMatch(/undefined|NaN| {2}| [.,]/);
          rules.push(x);
        }
    const { cards } = catalogWith({});
    const all = cards.map((c) => c.code);
    for (let i = 0; i < 12; i++) {
      const pick = (k: number) => rules[(i * 37 + k * 101) % rules.length];
      const threats: Threat[] = [0, 1, 2, 3, 4, 5].map((k) => ({ id: `Q${k}`, name: `Prova ${k}`, place: `Luogo ${k}`, abilities: ['luk'], effects: [pick(k)] }));
      const { g } = playMatch(buildDb([...VANILLA, ...cards], threats), [[...all.slice(i * 6, i * 6 + 10), ...DECK_A.slice(0, 2)], [...all.slice(i * 6 + 90, i * 6 + 100), ...DECK_B.slice(0, 2)]], 50 + i, ['easy', 'easy']);
      expect(g.s.phase).toBe('over');
      for (const u of g.s.units) expect(findUnit(g, u.uid)).toBe(u);
    }
  });
});
