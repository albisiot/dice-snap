// «Lancia un dado»: fasce di risultato, quantità, rilanci, inneschi, controlli dell'EDITOR e il bot che non prevede il lancio.
import { describe, expect, it } from 'vitest';
import { chooseBotPlays } from '../src/engine/bot';
import { cloneG, computeBoard, freshRuntime, rollDie } from '../src/engine/core';
import { answersDecider } from '../src/engine/deciders';
import { cardTexts, specText, validateEffects, validateSpec } from '../src/engine/effects/compile';
import { TEMPLATES } from '../src/engine/effects/templates';
import { resolveTurn } from '../src/engine/game';
import { botPlan, newMatch, replay, tryResolve } from '../src/engine/match';
import { NeedChoice, type CardDef, type EffectSpec, type Frame, type G, type Side } from '../src/engine/types';
import { buildView } from '../src/engine/view';
import { revealFx } from '../src/ui/revealFx';
import { DECK_A, PLAIN_THREATS, VANILLA, dbWith, game, mk, place, playFromHand } from './helpers';

type Params = Record<string, number | string>;
const e = (template: string, params: Params = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const then = (template: string, params: Params = {}): EffectSpec => e(template, params, { link: 'then' });
const band = (a: number, b: number): Params => ({ cond: 'roll_in', rmin: a, rmax: b });
const self = (n: number, p: Params = {}): Params => ({ target: 'self', amount: n, ...p });

/** I dadi escono in quest'ordine: il primo è `face`, il secondo 3, 6, 1, 4, 5, 2 (per `face` da 1 a 6). */
const loaded = (g: G, face: number) => (g.rt.dice = { i: face - 1, n: 0 });
const SECOND = [3, 6, 1, 4, 5, 2];

/** Gioca FX (Influenza 10) nel rione 2, ancora coperto, con il primo dado che dà `face`. */
function roll(effects: EffectSpec[], face: number, others: CardDef[] = [], setup?: (g: G) => void) {
  const g = game(dbWith([mk('FX', 1, 10, effects), ...others]));
  setup?.(g);
  const p = playFromHand(g, 0, 'FX', 1);
  loaded(g, face);
  resolveTurn(g, [[p], []]);
  return g;
}
const pres = (g: G, code = 'FX', side: Side = 0) => computeBoard(g).pres.get(g.s.units.find((u) => u.code === code && u.side === side)!.uid);
const gain = (effects: EffectSpec[], face: number) => pres(roll(effects, face))! - 10;
const FACES = [1, 2, 3, 4, 5, 6];

describe('il risultato del dado', () => {
  it('fasce diverse fanno cose diverse, ognuna guarda il dado', () => {
    const fx = [e('roll'), then('draw', { n: 1, ...band(5, 6) }), then('take', self(2, band(1, 1)))];
    const cards = FACES.map((f) => roll(fx, f).s.sides[0].hand.length);
    expect(cards.map((n) => n - cards[1])).toEqual([0, 0, 0, 0, 1, 1]);
    expect(FACES.map((f) => gain(fx, f))).toEqual([-2, 0, 0, 0, 0, 0]);
  });

  it('dà tanta Influenza quanto il risultato, con un massimo se serve', () => {
    expect(FACES.map((f) => gain([e('roll'), then('give', self(1, { amtOf: 'roll' }))], f))).toEqual([1, 2, 3, 4, 5, 6]);
    expect(FACES.map((f) => gain([e('roll'), then('give', self(1, { amtOf: 'roll', amtMax: 4 }))], f))).toEqual([1, 2, 3, 4, 4, 4]);
  });

  it('pari e dispari, confronti e «una volta per ogni punto»', () => {
    const one = (p: Params) => FACES.map((f) => gain([e('roll'), then('give', self(1, p))], f));
    expect(one({ cond: 'roll_even' })).toEqual([0, 1, 0, 1, 0, 1]);
    expect(one({ cond: 'roll_odd' })).toEqual([1, 0, 1, 0, 1, 0]);
    expect(one({ cond: 'count_cmp', qk: 'roll', qc: 'le', qn: 2 })).toEqual([1, 1, 0, 0, 0, 0]);
    expect(one({ each: 'roll' })).toEqual([1, 2, 3, 4, 5, 6]);
    expect(one({ cond: 'roll_even', cond2: 'roll_in', rmin: 1, rmax: 4 })).toEqual([0, 1, 0, 1, 0, 0]);
  });

  it('«Altrimenti» dopo più fasce vale solo se non ne è scattata nessuna', () => {
    const fx = [e('roll'), then('give', self(3, band(6, 6))), then('give', self(2, band(1, 1))), e('give', self(1), { link: 'else' })];
    expect(FACES.map((f) => gain(fx, f))).toEqual([2, 1, 1, 1, 1, 3]);
  });

  it('due dadi, il più alto, il più basso o la somma; i rilanci automatici', () => {
    const how = (h: string) => FACES.map((f) => gain([e('roll', { how: h }), then('give', self(1, { amtOf: 'roll' }))], f));
    expect(how('best')).toEqual(FACES.map((f, i) => Math.max(f, SECOND[i])));
    expect(how('worst')).toEqual(FACES.map((f, i) => Math.min(f, SECOND[i])));
    expect(how('sum')).toEqual(FACES.map((f, i) => f + SECOND[i]));
    expect(how('again1')).toEqual([3, 2, 3, 4, 5, 6]);
    expect(how('again3')).toEqual([3, 6, 1, 4, 5, 6]);
  });

  it('più lanci di seguito si sommano', () => {
    const fx = [e('roll', { each: 'own_here' }), then('give', self(1, { amtOf: 'roll' }))];
    const g = roll(fx, 2, [], (x) => {
      place(x, 0, 1, 'N01');
      place(x, 0, 1, 'N02');
    });
    expect(pres(g)).toBe(10 + 2 + 6);
    // Senza carte non lancia niente, e chi usa il dado non scatta.
    expect(gain([...fx, then('give', self(1, band(1, 12)))], 2)).toBe(0);
  });

  it('se il lancio non avviene, gli effetti che lo usano non scattano', () => {
    const fx = [e('roll', { cond: 'foe_here' }), then('give', self(1, { amtOf: 'roll' })), then('give', self(5, band(1, 6)))];
    expect(gain(fx, 4)).toBe(0);
  });

  it('nella partita vera escono tutte le facce, e a parità di seme sempre la stessa', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 60; seed++) {
      const face = () => {
        const g = game(dbWith([mk('FX', 1, 10)]), { seed });
        return rollDie(g, place(g, 0, 1, 'FX'));
      };
      const v = face();
      expect(face()).toBe(v);
      seen.add(v);
    }
    expect([...seen].sort()).toEqual(FACES);
  });
});

describe('inneschi', () => {
  const gives = (on: string, p: Params = {}) => mk('RX', 1, 1, [e('give', self(1, p), { on })]);
  const react = (card: CardDef, side: Side, face: number) => pres(roll([e('roll')], face, [card], (g) => void place(g, side, 0, 'RX')), 'RX', side)! - 1;

  it('«Quando lanci un dado», con 6, con 1, e quando lo lancia l’avversario', () => {
    expect(FACES.map((f) => react(gives('own_roll'), 0, f))).toEqual([1, 1, 1, 1, 1, 1]);
    expect(FACES.map((f) => react(gives('own_roll_6'), 0, f))).toEqual([0, 0, 0, 0, 0, 1]);
    expect(FACES.map((f) => react(gives('own_roll_1'), 0, f))).toEqual([1, 0, 0, 0, 0, 0]);
    expect(react(gives('foe_roll'), 0, 4)).toBe(0);
    expect(react(gives('foe_roll'), 1, 4)).toBe(1);
  });

  it('la reazione usa il risultato, e chi ha lanciato conserva il suo anche se la reazione lancia un altro dado', () => {
    expect(react(gives('own_roll', { amtOf: 'roll' }), 0, 5)).toBe(5);
    const again = mk('RX', 1, 1, [e('roll', {}, { on: 'own_roll' }), e('give', self(1, { amtOf: 'roll' }), { on: 'own_roll', link: 'then' })]);
    const g = roll([e('roll'), then('give', self(1, { amtOf: 'roll' }))], 2, [again], (x) => void place(x, 0, 0, 'RX'));
    expect(pres(g, 'RX')).toBe(1 + 6);
    expect(pres(g)).toBe(10 + 2);
  });
});

describe('«puoi rilanciarlo una volta»', () => {
  const askFx = (p: Params) => [e('roll', { how: 'ask' }), then('give', self(1, p))];

  it('la persona vede il risultato e sceglie', () => {
    const start = () => {
      const g = game(dbWith([mk('FX', 1, 10, askFx({ amtOf: 'roll' }))]));
      return { g, p: playFromHand(g, 0, 'FX', 1) };
    };
    const play = (answers: number[]) => {
      const { g, p } = start();
      loaded(g, 2);
      g.decide = [answersDecider(answers), g.decide[1]];
      resolveTurn(g, [[p], []]);
      return pres(g)! - 10;
    };
    expect(() => play([])).toThrow(NeedChoice);
    try {
      play([]);
    } catch (err) {
      expect((err as NeedChoice).choice.title).toBe('FX: è uscito 2. Vuoi rilanciare?');
      expect((err as NeedChoice).choice.options.map((o) => o.label)).toEqual(['Tieni il 2', 'Rilancia']);
    }
    expect(play([0])).toBe(2);
    expect(play([1])).toBe(6);
  });

  it('il bot rilancia quando gli conviene, guardando gli effetti che seguono', () => {
    // Più alto è meglio: rilancia 1, 2 e 3 e tiene 4, 5 e 6.
    expect(FACES.map((f) => gain(askFx({ amtOf: 'roll' }), f))).toEqual([3, 6, 1, 4, 5, 6]);
    // Serve proprio un 1: tiene solo quello, gli altri li rilancia.
    const low = [e('roll', { how: 'ask' }), then('give', self(6, band(1, 1)))];
    expect(FACES.map((f) => gain(low, f))).toEqual([6, 0, 6, 0, 0, 0]);
  });

  it('una scelta «A inizio turno» si può fare, e la partita salvata si rigioca uguale', () => {
    const fx = mk('FX', 1, 1, [e('roll', { how: 'ask' }, { on: 'startTurn' }), e('give', self(1, { amtOf: 'roll' }), { on: 'startTurn', link: 'then' })]);
    const rec = newMatch([...VANILLA, fx], PLAIN_THREATS, ['FX', ...DECK_A.slice(1)], 'normal', 5);
    let g = replay(rec);
    let asked = 0;
    while (g.s.phase !== 'over') {
      const bot = botPlan(g, 'normal');
      const hc = g.s.sides[0].hand.find((h) => h.code === 'FX');
      const plays = hc ? [{ hid: hc.hid, zone: 1 }] : [];
      const answers: number[] = [];
      let r = tryResolve(g, plays, [], answers, bot);
      while (!r.ok) {
        if (!('choice' in r)) throw new Error(r.error);
        expect(r.choice.title).toContain('Vuoi rilanciare?');
        asked++;
        answers.push(1);
        r = tryResolve(g, plays, [], answers, bot);
      }
      rec.turns.push({ plays, acts: [], answers, bot });
      g = r.g;
    }
    expect(asked).toBeGreaterThan(0);
    expect(replay(rec).s.units).toEqual(g.s.units);
  });
});

describe('il bot non prevede il dado', () => {
  // Con 6 è la carta migliore, con tutti gli altri numeri la peggiore: in media non conviene.
  const risky = mk('FX', 1, 3, [e('roll'), then('give', self(6, band(6, 6))), then('take', self(6, band(1, 5)))]);

  it('sceglie sempre la stessa giocata, qualunque numero stia per uscire', () => {
    const db = dbWith([risky, mk('OK', 1, 2)]);
    const faces = new Set<number>();
    for (let seed = 1; seed <= 30; seed++) {
      const g = game(db);
      g.s.sides[1].hand = [];
      const p = playFromHand(g, 1, 'FX', 1);
      const ok = playFromHand(g, 1, 'OK', 1);
      g.s.sides[1].charge = 1;
      g.s.rng = seed * 7919;
      const plan = chooseBotPlays(g, 1, 'normal');
      expect(plan.plays.map((x) => x.hid), `seme ${seed}`).toEqual([ok.hid]);
      const real = cloneG(g);
      resolveTurn(real, [[], [p]]);
      faces.add(pres(real, 'FX', 1)! > 3 ? 6 : 0);
    }
    // Almeno una volta sarebbe uscito davvero 6: chi lo sapeva avrebbe giocato l'altra.
    expect(faces).toEqual(new Set([0, 6]));
  });

  it('le prove del bot non toccano il caso né i dadi della partita', () => {
    const g = game(dbWith([risky]));
    playFromHand(g, 1, 'FX', 1);
    const before = JSON.stringify(g.s);
    chooseBotPlays(g, 1, 'hard');
    expect(JSON.stringify(g.s)).toBe(before);
    expect(g.rt.dice).toBeUndefined();
    expect(g.rt.roll).toBeUndefined();
  });
});

describe('EDITOR: testi e controlli', () => {
  it('i testi si leggono come frasi', () => {
    const body = (fx: EffectSpec[]) => cardTexts(mk('FX', 1, 1, fx)).map((t) => `${t.label}: ${t.body}`);
    expect(body([e('roll'), then('give', self(1, { amtOf: 'roll' }))])).toEqual([
      "All'arrivo: Lancia un dado. +X Influenza a questa carta, dove X è il risultato del dado.",
    ]);
    const on = { on: 'endTurn' } as const;
    expect(body([e('roll', {}, on), e('draw', { n: 1, ...band(5, 6) }, { ...on, link: 'then' }), e('take', self(2, band(1, 1)), { ...on, link: 'then' })])).toEqual([
      'A fine turno: Lancia un dado. Se esce 5 o 6, peschi una carta. Se esce 1, −2 Influenza a questa carta.',
    ]);
    expect(specText(then('give', self(1, band(1, 4)))).body).toMatch(/^Se esce da 1 a 4, /);
    expect(specText(e('roll', { each: 'own_here' })).body).toBe('Lancia un dado, una volta per ogni altra tua carta qui, e somma i risultati.');
    for (const o of TEMPLATES.roll.params.find((d) => d.key === 'how')!.options!) expect(specText(e('roll', { how: o.v })).body).toMatch(/^Lancia (un dado|due dadi).*\.$/);
  });

  it('il risultato si può usare solo dopo un lancio, o reagendo a un lancio', () => {
    const use = e('give', self(1, { amtOf: 'roll' }));
    expect(validateEffects([use])).toMatch(/Lancia un dado/);
    expect(validateEffects([e('roll'), use])).toMatch(/Lancia un dado/);
    expect(validateEffects([e('roll'), { ...use, link: 'then' }])).toBeNull();
    expect(validateEffects([{ ...use, on: 'own_roll' }])).toBeNull();
    expect(validateEffects([e('give', self(1, band(6, 6)))])).toMatch(/Lancia un dado/);
    expect(validateEffects([e('give', self(1, { each: 'roll' }))])).toMatch(/Lancia un dado/);
    // «Oppure»: se si sceglie l'altro effetto non c'è nessun lancio.
    expect(validateEffects([e('roll'), { ...use, link: 'or' }])).toMatch(/Lancia un dado/);
  });

  it('i numeri devono essere possibili', () => {
    expect(validateSpec(e('give', self(1, band(5, 3))))).toMatch(/più basso/);
    expect(validateEffects([e('roll'), then('give', self(1, band(8, 12)))])).toMatch(/non può uscire/);
    expect(validateEffects([e('roll', { how: 'sum' }), then('give', self(1, band(8, 12)))])).toBeNull();
  });
});

describe('svelamento', () => {
  const viewOf = (g: G, f: Frame, viewer: Side = 0) => buildView({ s: f.state, db: g.db, decide: g.decide, rt: freshRuntime(true) }, viewer);

  it('il risultato si vede sulla carta, o sull’Evento che ha lanciato', () => {
    const ev: CardDef = { ...mk('EV', 1, 0, [e('roll'), then('draw', { n: 1, ...band(5, 6) })]), kind: 'event' };
    expect(validateEffects(ev.effects, 'event')).toBeNull();
    const g = game(dbWith([mk('FX', 1, 10, [e('roll'), then('give', self(1, { amtOf: 'roll' }))]), ev]));
    const plays = [playFromHand(g, 0, 'FX', 1), playFromHand(g, 0, 'EV', 0)];
    g.rt.frames = [];
    loaded(g, 5);
    resolveTurn(g, [plays, []]);
    const frames = g.rt.frames!;
    const step = (code: string) => {
      const i = frames.findIndex((f) => f.fx?.code === code);
      return revealFx(viewOf(g, frames[i - 1]), viewOf(g, frames[i]), frames[i], frames[i - 1].state);
    };
    const uid = g.s.units.find((u) => u.code === 'FX')!.uid;
    expect(step('FX').units.get(uid)!.badges.map((b) => b.t)).toEqual(['🎲 5', '+5']);
    expect(step('EV').srcBadges.map((b) => b.t)).toContain('🎲 5');
    expect(g.s.log.some((l) => l.text === '{0} lancia il dado: 5.')).toBe(true);
  });
});
