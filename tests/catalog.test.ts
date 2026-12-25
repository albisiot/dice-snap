import { describe, expect, it } from 'vitest';
import { CARDS, STARTER_DECK, applyOverrides, catalogWith } from '../src/data/catalog';
import { THREATS } from '../src/data/threats';
import { botDeckFor, chooseBotPlays } from '../src/engine/bot';
import { buildDb, cardTexts, validateEffects } from '../src/engine/effects/compile';
import { validatePlays } from '../src/engine/game';
import { newMatch, replay, tryResolve, botPlan } from '../src/engine/match';
import { playMatch } from '../src/engine/sim';
import { ABILITIES, FAMILIES } from '../src/engine/types';

const BANDS: Record<number, [number, number]> = { 1: [0, 3], 2: [0, 4], 3: [0, 4], 4: [2, 5], 5: [3, 8] };

describe('catalogo', () => {
  it('365 carte, almeno 12 per rarità, codici e nomi unici', () => {
    expect(CARDS.length).toBe(365);
    expect(new Set(CARDS.map((c) => c.code)).size).toBe(365);
    expect(new Set(CARDS.map((c) => c.name)).size).toBe(365);
    for (let r = 1; r <= 5; r++) expect(CARDS.filter((c) => c.rarity === r).length).toBeGreaterThanOrEqual(12);
  });
  it('ogni carta ha effetti validi, testo leggibile e Costo nella fascia della sua rarità', () => {
    for (const c of CARDS) {
      expect(validateEffects(c.effects), c.code).toBeNull();
      for (const t of cardTexts(c)) expect(t.body, c.code).not.toMatch(/undefined|NaN|\?\?/);
      const [lo, hi] = BANDS[c.rarity];
      expect(c.cost, c.code).toBeGreaterThanOrEqual(lo);
      expect(c.cost, c.code).toBeLessThanOrEqual(hi);
      expect(FAMILIES, c.code).toContain(c.family);
      expect(new Set(c.talents).size, c.code).toBe(c.talents.length);
      for (const a of c.talents) expect(ABILITIES, c.code).toContain(a);
    }
  });
  it('nessun effetto identico su due carte della stessa fazione', () => {
    const seen = new Map<string, string>();
    for (const c of CARDS) {
      for (const eff of c.effects) {
        const key = `${c.faction}|${JSON.stringify(eff)}`;
        // La stessa carta può ripeterlo (per esempio lo stesso seguito dopo due effetti diversi).
        expect(seen.get(key) ?? c.code, `${c.code} ripete un effetto`).toBe(c.code);
        seen.set(key, c.code);
      }
    }
  });
  it('le modifiche dell’EDITOR fuori limite vengono scartate', () => {
    const { cards, errors } = applyOverrides(CARDS, { C01: { cost: 99 }, C02: { effects: [{ template: 'nope', params: {} }] }, C03: { presence: 7 } });
    expect(errors.length).toBe(2);
    expect(cards.find((c) => c.code === 'C01')!.cost).toBe(1);
    expect(cards.find((c) => c.code === 'C03')!.presence).toBe(7);
  });
  it('il mazzo pronto è valido e il bot riceve carte della stessa rarità', () => {
    const { cards } = catalogWith();
    const db = buildDb(cards, THREATS);
    expect(new Set(STARTER_DECK).size).toBe(12);
    const bot = botDeckFor(db, STARTER_DECK, 5);
    expect(new Set(bot).size).toBe(12);
    expect(bot.map((c) => db.cards[c].rarity).sort()).toEqual(STARTER_DECK.map((c) => db.cards[c].rarity).sort());
    expect(bot.some((c) => STARTER_DECK.includes(c))).toBe(false);
  });
});

describe('bot e partita con rigioco', () => {
  it('il bot propone solo giocate valide', () => {
    const { cards } = catalogWith();
    const db = buildDb(cards, THREATS);
    const { g } = playMatch(db, [STARTER_DECK, botDeckFor(db, STARTER_DECK, 1)], 3);
    expect(g.s.phase).toBe('over');
    const rec = newMatch(cards, THREATS, STARTER_DECK, 'normal', 9);
    let live = replay(rec);
    while (live.s.phase !== 'over') {
      const plan = chooseBotPlays(live, 0, 'normal');
      expect(validatePlays(live, 0, plan.plays, plan.acts)).toBeNull();
      const bot = botPlan(live, rec.level);
      let answers: number[] = [];
      let res = tryResolve(live, plan.plays, plan.acts, answers, bot);
      let guard = 0;
      while (!res.ok && 'choice' in res && guard++ < 10) {
        answers = [...answers, 0];
        res = tryResolve(live, plan.plays, plan.acts, answers, bot);
      }
      expect(res.ok).toBe(true);
      if (!res.ok) break;
      rec.turns.push({ plays: plan.plays, acts: plan.acts, answers, bot });
      live = res.g;
    }
    // Il rigioco ricostruisce esattamente lo stesso stato.
    const again = replay(rec);
    expect(JSON.stringify({ ...again.s, log: [] })).toBe(JSON.stringify({ ...live.s, log: [] }));
  });

  it('il bot normale batte quasi sempre il bot facile', () => {
    const { cards } = catalogWith();
    const db = buildDb(cards, THREATS);
    let wins = 0;
    const n = 16;
    for (let i = 0; i < n; i++) {
      const deck = cards.filter((_, k) => (k * 7 + i) % 5 === 0).slice(0, 12).map((c) => c.code);
      const other = botDeckFor(db, deck, i);
      const { result } = playMatch(db, [deck, other], 100 + i, ['normal', 'easy']);
      if (result.winner === 0) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(n * 0.6);
  });
});
