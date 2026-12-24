// Carte Evento e quarto effetto.
import { describe, expect, it } from 'vitest';
import { computeBoard, putIntoPlay } from '../src/engine/core';
import { resolveTurn, validatePlays } from '../src/engine/game';
import { buildView } from '../src/engine/view';
import { cardPlainText, cardTexts, validateCardNumbers, validateEffects } from '../src/engine/effects/compile';
import { applyOverrides, CARDS } from '../src/data/catalog';
import type { CardDef, EffectSpec, G, Side } from '../src/engine/types';
import { dbWith, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const ev = (code: string, cost: number, effects: EffectSpec[]): CardDef => ({ ...mk(code, cost, 0, effects), kind: 'event' });

const EXTRA = [
  ev('EV_HIT', 1, [e('take', { target: 'foe_all_here', amount: 2 })]),
  ev('EV_GIVE', 1, [e('give', { target: 'own_all_here', amount: 1 })]),
  ev('EV_DRAW', 1, [e('draw', { n: 1 })]),
  mk('D3', 3, 5),
  mk('NEXT', 1, 1, [e('next_card', { who: 'own', mode: 'boost', amount: 3, scope: 'any', span: 'next' })]),
  mk('RE_OWN', 1, 2, [e('give', { target: 'self', amount: 2 }, { on: 'own_event' })]),
  mk('RE_FOE', 1, 2, [e('give', { target: 'self', amount: 1 }, { on: 'foe_event' })]),
  mk('RE_PLAY', 1, 2, [e('give', { target: 'self', amount: 5 }, { on: 'own_play_here' })]),
  mk('CHEAPEV', 1, 1, [e('hand_cost', { which: 'all', hf: 'event', delta: -1, side: 'own' })]),
  mk('FETCH', 1, 1, [e('deck_draw', { side: 'own', which: 'top', df: 'event', k: 1 })]),
  mk('IFEV', 1, 1, [e('give', { target: 'self', amount: 4, cond: 'event_turn' }, { on: 'endTurn' })]),
  mk('GOAL', 1, 1, [e('objective', { goal: 'events_n', n: 2, reward: 'self_boost', amount: 3 })]),
  mk('TWICE', 1, 1, [e('o_double_arrive')]),
];

function table() {
  const g = game(dbWith(EXTRA));
  for (const sd of g.s.sides) {
    sd.hand = [];
    sd.deck = ['N25', 'N26', 'N27'];
  }
  return g;
}
const playEv = (g: G, code: string, zone = 1, side: Side = 0) => {
  const p = playFromHand(g, side, code, zone);
  resolveTurn(g, side === 0 ? [[p], []] : [[], [p]]);
};
const presOf = (g: G, code: string, side: Side = 0) => {
  const u = g.s.units.find((x) => x.code === code && x.side === side);
  return u ? computeBoard(g).pres.get(u.uid) : undefined;
};

describe('Eventi', () => {
  it('fa il suo effetto nel rione scelto, non resta in gioco e va negli scarti', () => {
    const g = table();
    place(g, 1, 1, 'D3');
    place(g, 1, 0, 'N01');
    playEv(g, 'EV_HIT', 1);
    expect(presOf(g, 'D3', 1)).toBe(3);
    expect(presOf(g, 'N01', 1)).toBe(1);
    expect(g.s.units.some((u) => u.code === 'EV_HIT')).toBe(false);
    expect(g.s.sides[0].discard).toContain('EV_HIT');
    expect(g.s.sides[0].eventsPlayed).toBe(1);
    expect(computeBoard(g).totals[1][0]).toBe(0);
  });

  it('non occupa posti: si gioca anche in un rione pieno', () => {
    const g = table();
    for (let i = 0; i < 4; i++) place(g, 0, 1, `N0${i + 1}`);
    const h1 = hand(g, 0, 'EV_GIVE');
    const h2 = hand(g, 0, 'D3');
    g.s.sides[0].charge = 9;
    expect(validatePlays(g, 0, [{ hid: h1.hid, zone: 1 }])).toBeNull();
    expect(validatePlays(g, 0, [{ hid: h2.hid, zone: 1 }])).toMatch(/posti/);
    resolveTurn(g, [[{ hid: h1.hid, zone: 1 }], []]);
    expect(presOf(g, 'N01')).toBe(2);
  });

  it('non colpisce sé stesso: «le tue carte qui» sono quelle in gioco', () => {
    const g = table();
    place(g, 0, 1, 'N01');
    playEv(g, 'EV_GIVE', 1);
    expect(presOf(g, 'N01')).toBe(2);
    expect(cardPlainText(g.db.cards.EV_GIVE)).toBe('Quando la giochi: +1 Influenza alle tue carte qui.');
  });

  it('«la prossima carta» lo salta e aspetta il personaggio', () => {
    const g = table();
    putIntoPlay(g, 0, 0, 'NEXT', true);
    playEv(g, 'EV_DRAW', 1);
    g.s.sides[0].playedCodes = [];
    playEv(g, 'D3', 2);
    expect(presOf(g, 'D3')).toBe(8);
  });

  it('inneschi: «Quando giochi un Evento» sì, «Quando giochi un’altra carta qui» no', () => {
    const g = table();
    place(g, 0, 1, 'RE_OWN');
    place(g, 0, 1, 'RE_PLAY');
    place(g, 1, 1, 'RE_FOE');
    playEv(g, 'EV_DRAW', 1);
    expect(presOf(g, 'RE_OWN')).toBe(4);
    expect(presOf(g, 'RE_PLAY')).toBe(2);
    expect(presOf(g, 'RE_FOE', 1)).toBe(3);
  });

  it('i rioni chiusi o distrutti valgono anche per gli Eventi', () => {
    const g = table();
    g.s.zones[2].destroyed = true;
    const h = hand(g, 0, 'EV_DRAW');
    g.s.sides[0].charge = 9;
    expect(validatePlays(g, 0, [{ hid: h.hid, zone: 2 }])).toMatch(/distrutto/);
  });

  it('messo in gioco da un effetto: agisce (o, senza «All’arrivo», va negli scarti)', () => {
    const g = table();
    place(g, 1, 0, 'D3');
    expect(putIntoPlay(g, 0, 0, 'EV_HIT', true)).toBeNull();
    expect(presOf(g, 'D3', 1)).toBe(3);
    expect(putIntoPlay(g, 0, 0, 'EV_HIT', false)).toBeNull();
    expect(presOf(g, 'D3', 1)).toBe(3);
    expect(g.s.sides[0].discard.filter((c) => c === 'EV_HIT').length).toBe(2);
  });

  it('«gli All’arrivo qui scattano due volte» vale anche per gli Eventi', () => {
    const g = table();
    place(g, 0, 1, 'TWICE');
    place(g, 1, 1, 'D3');
    playEv(g, 'EV_HIT', 1);
    expect(presOf(g, 'D3', 1)).toBe(1);
  });

  it('filtro «solo Eventi», condizione e obiettivo', () => {
    const g = table();
    const a = hand(g, 0, 'EV_DRAW');
    const b = hand(g, 0, 'D3');
    putIntoPlay(g, 0, 0, 'CHEAPEV', true);
    expect(a.costMod).toBe(-1);
    expect(b.costMod).toBe(0);
    g.s.sides[0].deck = ['N25', 'EV_HIT', 'N26'];
    putIntoPlay(g, 0, 0, 'FETCH', true);
    expect(g.s.sides[0].hand.some((h) => h.code === 'EV_HIT')).toBe(true);

    const g2 = table();
    place(g2, 0, 0, 'IFEV');
    hand(g2, 0, 'GOAL');
    playEv(g2, 'EV_DRAW', 1);
    expect(presOf(g2, 'IFEV')).toBe(5);
    expect(g2.s.sides[0].objDone).not.toContain('GOAL');
    g2.s.sides[0].playedCodes = [];
    playEv(g2, 'EV_DRAW', 1);
    expect(g2.s.sides[0].objDone).toContain('GOAL');
  });

  it('nello svelamento si vede nel suo rione, poi sparisce', () => {
    const g = table();
    g.rt.frames = [];
    playEv(g, 'EV_DRAW', 2);
    const f = g.rt.frames.find((x) => x.state.showEvent);
    expect(f?.state.showEvent).toEqual({ side: 0, zone: 2, code: 'EV_DRAW' });
    expect(f?.text).toMatch(/Evento EV_DRAW/);
    expect(g.s.showEvent).toBeUndefined();
    expect(buildView({ ...g, s: f!.state }, 0).zones[2].event).toEqual({ side: 0, code: 'EV_DRAW' });
    expect(buildView(g, 0).zones[2].event).toBeNull();
  });
});

describe('controlli sugli Eventi', () => {
  it('niente Influenza, niente «Sempre» né reazioni, niente «questa carta», almeno un «Quando la giochi»', () => {
    expect(validateCardNumbers(1, 2, 'event')).toMatch(/Evento/);
    expect(validateCardNumbers(1, 0, 'event')).toBeNull();
    expect(validateEffects([e('draw', { n: 1 })], 'event')).toBeNull();
    expect(validateEffects([e('o_double_arrive')], 'event')).toMatch(/non resta in gioco/);
    expect(validateEffects([e('give', { target: 'self', amount: 1 }, { on: 'own_draw' })], 'event')).toMatch(/non resta in gioco/);
    expect(validateEffects([e('give', { target: 'self', amount: 2 })], 'event')).toMatch(/questa carta/);
    expect(validateEffects([e('copy_self')], 'event')).toBeNull();
    expect(validateEffects([e('gs_in_hand')], 'event')).toMatch(/Quando la giochi/);
    expect(validateEffects([e('gs_in_hand'), e('draw', { n: 1 })], 'event')).toBeNull();
  });

  it('il testo: «Quando la giochi» al posto di «All’arrivo»', () => {
    const c = ev('X', 1, [e('draw', { n: 1 }), e('take', { target: 'foe_strongest_here', amount: 2 }, { link: 'then' })]);
    expect(cardTexts(c).map((t) => t.label)).toEqual(['Quando la giochi']);
    expect(cardPlainText(c)).toBe('Quando la giochi: Peschi una carta. Se lo fai, −2 Influenza alla carta avversaria più forte qui.');
  });

  it("l'EDITOR può farne un Evento (e tornare indietro) solo con effetti adatti", () => {
    const base = [mk('P1', 2, 4, [e('draw', { n: 1 })]), mk('P2', 2, 4, [e('o_double_arrive')]), ev('E1', 1, [e('draw', { n: 1 })])];
    const { cards, errors } = applyOverrides(base, {
      P1: { kind: 'event' },
      P2: { kind: 'event' },
      E1: { kind: 'character', presence: 3 },
    });
    expect(cards[0]).toMatchObject({ kind: 'event', presence: 0 });
    expect(cards[1].kind).toBeUndefined();
    expect(cards[1].presence).toBe(4);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/P2/);
    expect(cards[2].kind).toBeUndefined();
    expect(cards[2].presence).toBe(3);
    // un Evento resta a 0 Influenza anche se la modifica dice altro
    const only = applyOverrides(base, { E1: { presence: 5, cost: 2 } });
    expect(only.errors).toHaveLength(0);
    expect(only.cards[2]).toMatchObject({ kind: 'event', presence: 0, cost: 2 });
  });
});

describe('quarto effetto', () => {
  it('4 effetti sono ammessi e funzionano tutti, 5 no', () => {
    const four = [
      e('give', { target: 'self', amount: 1 }),
      e('give', { target: 'self', amount: 1 }, { on: 'endTurn' }),
      e('give', { target: 'self', amount: 1 }, { on: 'own_event' }),
      e('draw', { n: 1 }),
    ];
    expect(validateEffects(four)).toBeNull();
    // Fino a 6 effetti: con 7 no.
    expect(validateEffects([...four, e('draw', { n: 1 }), e('draw', { n: 1 })])).toBeNull();
    expect(validateEffects([...four, e('draw', { n: 1 }), e('draw', { n: 1 }), e('draw', { n: 1 })])).toMatch(/6 effetti/);
    const g = game(dbWith([...EXTRA, mk('F4', 1, 1, four)]));
    g.s.sides[0].hand = [];
    g.s.sides[0].deck = ['N25', 'N26', 'N27'];
    const p = playFromHand(g, 0, 'F4', 1);
    resolveTurn(g, [[p], []]);
    expect(presOf(g, 'F4')).toBe(3);
    expect(g.s.sides[0].hand.length).toBe(1);
    g.s.sides[0].playedCodes = [];
    playEv(g, 'EV_DRAW', 1);
    expect(presOf(g, 'F4')).toBe(5);
  });

  it('nel catalogo: 10 Eventi e 3 carte con 4 effetti, tutti validi', () => {
    const events = CARDS.filter((c) => c.kind === 'event');
    expect(events.map((c) => c.code).sort()).toEqual(['B114', 'B49', 'B50', 'C108', 'C109', 'C48', 'C49', 'V115', 'V49', 'V50']);
    for (const c of events) {
      expect(c.presence, c.code).toBe(0);
      expect(validateEffects(c.effects, 'event'), c.code).toBeNull();
    }
    for (const code of ['C50', 'B51', 'V51']) {
      const c = CARDS.find((x) => x.code === code)!;
      expect(c.effects).toHaveLength(4);
      expect(validateEffects(c.effects), code).toBeNull();
    }
  });
});
