// Effetti degli Imprevisti: regole del rione, modifiche nell'EDITOR, condivisione.
import { describe, expect, it } from 'vitest';
import { catalogWith } from '../src/data/catalog';
import { cleanThreatMods, threatsWith } from '../src/data/threatMods';
import { THREATS } from '../src/data/threats';
import { chooseBotPlays } from '../src/engine/bot';
import { affinityOf, canMoveInto, computeBoard, findUnit } from '../src/engine/core';
import { buildDb } from '../src/engine/effects/compile';
import { THREAT_TEMPLATES, compileThreat, threatTexts, validateThreatEffects } from '../src/engine/effects/threats';
import { playCost, playTurn, validatePlays, zoneBlock } from '../src/engine/game';
import { playMatch } from '../src/engine/sim';
import type { Ability, CardDef, EffectSpec, Play, Threat, ThreatEffectSpec } from '../src/engine/types';
import { decodeShare, encodeShare } from '../src/ui/share';
import { DECK_A, DECK_B, VANILLA, game, hand, mk, place, playFromHand } from './helpers';

const none: [Play[], Play[]] = [[], []];
const r = (template: string, params: Record<string, number | string> = {}): ThreatEffectSpec => ({ template, params });
const e = (template: string, params: Record<string, number | string> = {}): EffectSpec => ({ template, params });
const ev = (code: string, cost: number, effects: EffectSpec[]): CardDef => ({ ...mk(code, cost, 0, effects), kind: 'event' });

const EXTRA: CardDef[] = [
  mk('K4', 4, 4),
  mk('A9', 1, 2, [], ['str', 'cmb']),
  mk('P3', 1, 3),
  ev('EV1', 1, [e('draw', { n: 1 })]),
];

/** Tre Imprevisti di prova (Q0 nel rione 1, Q1 nel 2, Q2 nel 3) con le regole indicate, più tre di riserva. */
function setup(rules: Partial<Record<0 | 1 | 2, ThreatEffectSpec[]>>, abilities: Ability[] = ['luk']) {
  const threats: Threat[] = [0, 1, 2, 3, 4, 5].map((i) => ({
    id: `Q${i}`,
    name: `Prova ${i}`,
    place: `Luogo ${i}`,
    abilities,
    ...(rules[i as 0 | 1 | 2] ? { effects: rules[i as 0 | 1 | 2] } : {}),
  }));
  const db = buildDb([...VANILLA, ...EXTRA], threats);
  return { db, g: game(db, { threatIds: threats.map((t) => t.id) }) };
}
const presOf = (g: ReturnType<typeof setup>['g'], uid: number) => computeBoard(g).pres.get(uid);

describe('Imprevisti: regole «Sempre»', () => {
  it('Influenza a certe carte, solo nel suo rione e solo da scoperto', () => {
    const { g } = setup({ 0: [r('t_pres', { who: 'cheap', amount: 1 })], 1: [r('t_pres', { who: 'all', amount: -1 })] });
    const cheap = place(g, 0, 0, 'N01');
    const big = place(g, 1, 0, 'K4');
    const other = place(g, 0, 1, 'P3');
    expect(presOf(g, cheap.uid)).toBe(2);
    expect(presOf(g, big.uid)).toBe(4);
    expect(presOf(g, other.uid)).toBe(3); // rione 2 ancora coperto
    playTurn(g, none);
    expect(presOf(g, other.uid)).toBe(2);
    g.s.zones[0].silenced = true; // il rione perde gli effetti: la regola non vale più
    expect(presOf(g, cheap.uid)).toBe(1);
  });

  it('punti sul totale a chi ha più carte; parità a chi ne ha meno', () => {
    const { g } = setup({ 0: [r('t_total', { kind: 'more_cards', amount: 2 })] });
    place(g, 0, 0, 'N01');
    place(g, 0, 0, 'N02');
    place(g, 1, 0, 'N03');
    expect(computeBoard(g).totals[0]).toEqual([4, 1]);

    const t = setup({ 0: [r('t_tie', { kind: 'fewer_cards' })] }).g;
    place(t, 0, 0, 'N13'); // 1 carta: 1
    place(t, 1, 0, 'N01');
    place(t, 0, 0, 'N14'); // 2 carte: 2
    place(t, 1, 0, 'N02'); // 2 carte: 2
    expect(computeBoard(t).leader[0]).toBeNull(); // stesse carte: niente da spareggiare
    const t2 = setup({ 0: [r('t_tie', { kind: 'fewer_cards' })] }).g;
    place(t2, 0, 0, 'P3'); // 1 carta da 3
    place(t2, 1, 0, 'N01');
    place(t2, 1, 0, 'N02');
    place(t2, 1, 0, 'N03'); // 3 carte da 1
    expect(computeBoard(t2).totals[0]).toEqual([3, 3]);
    expect(computeBoard(t2).leader[0]).toBe(0);
  });

  it("l'affinità vale doppio o non conta", () => {
    const dbl = setup({ 0: [r('t_affinity', { mode: 'double' })] }, ['str', 'cmb']).g;
    const u = place(dbl, 0, 0, 'A9');
    expect(affinityOf(dbl, u)).toBe(4);
    expect(presOf(dbl, u.uid)).toBe(6);
    const off = setup({ 0: [r('t_affinity', { mode: 'none' })] }, ['str', 'cmb']).g;
    const v = place(off, 0, 0, 'A9');
    expect(affinityOf(off, v)).toBe(0);
    const plain = setup({}, ['str', 'cmb']).g;
    expect(affinityOf(plain, place(plain, 0, 0, 'A9'))).toBe(2);
  });

  it('le carte qui non si spostano e non arrivano spostate', () => {
    const { g } = setup({ 0: [r('t_pin')] });
    playTurn(g, none); // scopre anche il rione 2
    const a = place(g, 0, 0, 'N01');
    const b = place(g, 0, 1, 'N02');
    expect(canMoveInto(g, a, 1, 0)).toBe(false);
    expect(canMoveInto(g, b, 0, 0)).toBe(false);
    expect(canMoveInto(g, b, 2, 0)).toBe(true);
  });
});

describe('Imprevisti: giocare qui', () => {
  it('costo in più o in meno', () => {
    const { g } = setup({ 0: [r('t_cost', { who: 'costly', amount: 1 })] });
    const k = hand(g, 0, 'K4');
    const n = hand(g, 0, 'N01');
    expect(playCost(g, 0, k, 0)).toBe(5);
    expect(playCost(g, 0, k, 1)).toBe(4);
    expect(playCost(g, 0, n, 0)).toBe(1);
    const cheap = setup({ 0: [r('t_cost', { who: 'all', amount: -2 })] }).g;
    expect(playCost(cheap, 0, hand(cheap, 0, 'N01'), 0)).toBe(0); // mai sotto zero
  });

  it('carte che non si giocano qui (anche per il bot)', () => {
    const { g } = setup({ 0: [r('t_block', { kind: 'events' })], 1: [r('t_block', { kind: 'costly_n', n: 4 })], 2: [r('t_block', { kind: 'cheap_n', n: 1 })] });
    expect(zoneBlock(g, 0, 0, 'EV1')).toMatch(/Prova 0/);
    expect(zoneBlock(g, 0, 0, 'N01')).toBeNull();
    playTurn(g, none);
    playTurn(g, none);
    expect(zoneBlock(g, 0, 1, 'K4')).not.toBeNull();
    expect(zoneBlock(g, 0, 1, 'P3')).toBeNull();
    expect(zoneBlock(g, 0, 2, 'P3')).not.toBeNull();

    const late = setup({ 0: [r('t_block', { kind: 'from_turn', n: 1 })] }).g;
    const p = playFromHand(late, 0, 'N05', 0);
    expect(validatePlays(late, 0, [p])).not.toBeNull();
    for (let i = 0; i < 4; i++) {
      for (const side of [0, 1] as const) {
        const plan = chooseBotPlays(late, side, 'normal');
        expect(plan.plays.every((x) => x.zone !== 0)).toBe(true);
      }
      playTurn(late, [chooseBotPlays(late, 0).plays, chooseBotPlays(late, 1).plays]);
    }
  });
});

describe('Imprevisti: quando si scopre, a fine turno, quando arriva una carta', () => {
  it('quando si scopre: tutti pescano, Dadi in più, una pedina a testa', () => {
    const plain = setup({}).g;
    const { g } = setup({ 1: [r('t_reveal_draw', { n: 1 }), r('t_reveal_dice', { n: 2 })], 2: [r('t_reveal_token', { name: 'ombra', pres: 3 })] });
    playTurn(plain, none);
    playTurn(g, none);
    for (const side of [0, 1] as const) {
      expect(g.s.sides[side].hand.length).toBe(plain.s.sides[side].hand.length + 1);
      expect(g.s.sides[side].charge).toBe(plain.s.sides[side].charge + 2);
    }
    playTurn(g, none);
    const tokens = g.s.units.filter((u) => u.zone === 2 && !u.code);
    expect(tokens.map((u) => [u.side, u.name, u.base])).toEqual([
      [0, 'Ombra', 3],
      [1, 'Ombra', 3],
    ]);
  });

  it('quando si scopre: elimina la più debole di ognuno', () => {
    const { g } = setup({ 1: [r('t_reveal_elim', { which: 'weakest' })] });
    const a = place(g, 0, 1, 'N01');
    const b = place(g, 0, 1, 'P3');
    const c = place(g, 1, 1, 'K4');
    playTurn(g, none);
    expect(findUnit(g, a.uid)).toBeUndefined();
    expect(findUnit(g, b.uid)).toBeDefined();
    expect(findUnit(g, c.uid)).toBeUndefined();
  });

  it('a fine turno: −1 alla più forte di ognuno, per sempre', () => {
    const { g } = setup({ 0: [r('t_end_pres', { which: 'strongest', amount: -1 })] });
    const a = place(g, 0, 0, 'N01');
    const b = place(g, 0, 0, 'K4');
    const c = place(g, 1, 0, 'P3');
    playTurn(g, none);
    expect([presOf(g, a.uid), presOf(g, b.uid), presOf(g, c.uid)]).toEqual([1, 3, 2]);
    playTurn(g, none);
    expect([presOf(g, a.uid), presOf(g, b.uid), presOf(g, c.uid)]).toEqual([1, 2, 1]);
  });

  it('a fine turno: un Dado in più a chi è indietro', () => {
    const plain = setup({}).g;
    const { g } = setup({ 0: [r('t_end_lead', { who: 'trailing', what: 'dice' })] });
    for (const x of [plain, g]) place(x, 0, 0, 'P3');
    playTurn(plain, none);
    playTurn(g, none);
    expect(g.s.sides[1].charge).toBe(plain.s.sides[1].charge + 1);
    expect(g.s.sides[0].charge).toBe(plain.s.sides[0].charge);
  });

  it('quando giochi qui peschi una carta, una volta per turno; o la carta prende +1', () => {
    const plain = setup({}).g;
    const { g } = setup({ 0: [r('t_arrive', { what: 'draw' })] });
    for (const x of [plain, g]) {
      const p1 = playFromHand(x, 0, 'N05', 0);
      const p2 = playFromHand(x, 0, 'N06', 0);
      playTurn(x, [[p1, p2], []]);
    }
    expect(g.s.sides[0].hand.length).toBe(plain.s.sides[0].hand.length + 1);
    expect(g.s.sides[1].hand.length).toBe(plain.s.sides[1].hand.length);

    const boost = setup({ 0: [r('t_arrive', { what: 'pres', amount: 1 })] }).g;
    const u = place(boost, 1, 0, 'N01');
    const w = place(boost, 1, 1, 'N02');
    expect([presOf(boost, u.uid), presOf(boost, w.uid)]).toEqual([2, 1]);
  });

  it('due regole insieme si sommano', () => {
    const fx = compileThreat({ effects: [r('t_pres', { who: 'all', amount: 1 }), r('t_cost', { who: 'all', amount: 1 })] })!;
    expect(fx.pres).toBeTypeOf('function');
    expect(fx.cost).toBeTypeOf('function');
    const { g } = setup({ 0: [r('t_pres', { who: 'all', amount: 1 }), r('t_cost', { who: 'all', amount: 1 })] });
    expect(playCost(g, 0, hand(g, 0, 'N01'), 0)).toBe(2);
    expect(presOf(g, place(g, 0, 0, 'N02').uid)).toBe(2);
  });
});

describe('Imprevisti: controlli, modifiche, condivisione', () => {
  it('ogni modello ha un testo e i valori fuori regola si rifiutano', () => {
    for (const t of THREAT_TEMPLATES) expect(threatTexts({ effects: [r(t.id)] })[0].length).toBeGreaterThan(10);
    expect(validateThreatEffects([])).toBeNull();
    expect(validateThreatEffects([r('t_pres', { who: 'cheap', amount: 2 }), r('t_pin')])).toBeNull();
    expect(validateThreatEffects([r('t_pin'), r('t_tie'), r('t_affinity'), r('t_low')])).toMatch(/Al massimo 3/);
    expect(validateThreatEffects([r('t_pin'), r('t_pin')])).toMatch(/due volte/);
    expect(validateThreatEffects([r('t_boh')])).toMatch(/sconosciuto/);
    expect(validateThreatEffects([r('t_pres', { amount: 9 })])).toMatch(/fra -3 e 3/);
    expect(validateThreatEffects([r('t_pres', { amount: 0 })])).toMatch(/0 non fa niente/);
    expect(validateThreatEffects([r('t_pres', { amount: 1.5 })])).toMatch(/intero/);
    expect(validateThreatEffects([r('t_pres', { who: 'tutti' })])).toMatch(/non ammesso/);
    expect(validateThreatEffects([r('t_pres', { boh: 1 })])).toMatch(/sconosciuto/);
    expect(validateThreatEffects('t_pin')).not.toBeNull();
  });

  it('gli Imprevisti ufficiali hanno regole valide, e una partita resta ripetibile', () => {
    for (const t of THREATS) expect(validateThreatEffects(t.effects ?? [])).toBeNull();
    expect(THREATS.filter((t) => t.effects?.length).length).toBe(18);
    const db = buildDb(catalogWith().cards, THREATS);
    const codes = Object.keys(db.cards);
    const decks: [string[], string[]] = [codes.slice(0, 12), codes.slice(12, 24)];
    for (const seed of [3, 11, 27]) {
      const a = playMatch(db, decks, seed).result;
      const b = playMatch(db, decks, seed).result;
      expect(a).toEqual(b);
    }
  });

  it('threatsWith applica le modifiche valide e scarta le altre', () => {
    const { threats, errors } = threatsWith({
      T01: { abilities: ['luk', 'mag'], effects: [r('t_pin')] },
      T02: { effects: [] },
      T03: { abilities: ['luk', 'luk'] },
      T04: { effects: [r('t_pres', { amount: 7 })] },
      T99: { effects: [] },
      T05: 'no',
    });
    const by = (id: string) => threats.find((t) => t.id === id)!;
    expect(by('T01').abilities).toEqual(['luk', 'mag']);
    expect(by('T01').effects).toEqual([r('t_pin')]);
    expect(by('T02').effects).toBeUndefined();
    expect(by('T03').abilities).toEqual(THREATS[2].abilities);
    expect(by('T04').effects).toEqual(THREATS[3].effects);
    expect(by('T05')).toEqual(THREATS[4]);
    expect(errors.length).toBe(4);
    expect(errors.join(' ')).toMatch(/T99/);
    expect(threats.length).toBe(THREATS.length);
    expect(THREATS[0].abilities).toEqual(['res', 'tec']); // l'originale non cambia
    // Le modifiche valgono in partita.
    const db = buildDb([...VANILLA], threats);
    const g = game(db, { threatIds: ['T01', 'T02', 'T03', 'T04', 'T05', 'T06'], decks: [DECK_A, DECK_B] });
    const u = place(g, 0, 0, 'N01');
    expect(canMoveInto(g, u, 1, 0)).toBe(false);
  });

  it('gli Imprevisti modificati viaggiano nel link; quelli non validi si scartano', async () => {
    const code = await encodeShare({ v: 1, threats: { T06: { effects: [r('t_reveal_draw', { n: 2 })] }, T07: { abilities: ['luk'] } } });
    const { payload, discarded } = await decodeShare(code);
    expect(payload.threats).toEqual({ T06: { effects: [r('t_reveal_draw', { n: 2 })] }, T07: { abilities: ['luk'] } });
    expect(discarded).toEqual([]);
    const bad = cleanThreatMods({ T06: { effects: [r('t_reveal_draw', { n: 5 })] }, Z1: {}, T08: { abilities: ['luk'] } });
    expect(Object.keys(bad.mods)).toEqual(['T08']);
    expect(bad.discarded.length).toBe(2);
    const bad2 = await decodeShare(await encodeShare({ v: 1, threats: { T06: { effects: 'x' } } as never, deck: { name: 'M', cards: DECK_A } }));
    expect(bad2.payload.threats).toBeUndefined();
    expect(bad2.discarded.length).toBe(1);
  });
});
