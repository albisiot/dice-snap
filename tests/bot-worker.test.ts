// Il bot nel Web Worker: le stesse giocate del bot sulla pagina, e il ripiego sulla pagina se il worker manca.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyOverrides, CARDS, OFFICIAL_OVERRIDES, STARTER_DECK } from '../src/data/catalog';
import { THREATS } from '../src/data/threats';
import { chooseBotPlays, type BotLevel, type BotPlan } from '../src/engine/bot';
import { botRunner } from '../src/engine/botJob';
import { newMatch, replay, tryResolve, type MatchRecord } from '../src/engine/match';
import type { G } from '../src/engine/types';
import { askBot } from '../src/ui/botClient';

/** Una partita giocata come nella pagina (rigioco, poi tryResolve a ogni turno): gli stati di ogni pianificazione. */
function plannedStates(seed: number): { rec: MatchRecord; states: G[] } {
  const { cards } = applyOverrides(CARDS, OFFICIAL_OVERRIDES);
  const rec = newMatch(cards, THREATS, STARTER_DECK, 'hard', seed);
  let g = replay(rec);
  const states: G[] = [];
  while (g.s.phase !== 'over') {
    states.push(g);
    const mine = chooseBotPlays(g, 0, 'normal');
    const bot = chooseBotPlays(g, 1, 'normal');
    let answers: number[] = [];
    let r = tryResolve(g, mine.plays, mine.acts, answers, bot, mine.moves ?? []);
    while (!r.ok && 'choice' in r && answers.length < 10) {
      answers = [...answers, 0];
      r = tryResolve(g, mine.plays, mine.acts, answers, bot, mine.moves ?? []);
    }
    if (!r.ok) throw new Error('turno non risolto');
    rec.turns.push({ plays: mine.plays, acts: mine.acts, moves: mine.moves, answers, bot });
    g = r.g;
  }
  return { rec, states };
}

describe('bot nel Web Worker', () => {
  it('sceglie le stesse giocate del bot sulla pagina, a ogni livello', () => {
    const { rec, states } = plannedStates(11);
    expect(states.length).toBeGreaterThanOrEqual(5);
    const run = botRunner('b1');
    expect(run({ type: 'db', build: 'b1', cards: rec.cards, threats: rec.threats })).toBeNull();
    let id = 0;
    for (const g of states) {
      for (const level of ['easy', 'normal', 'hard'] as BotLevel[]) {
        for (const side of [0, 1] as const) {
          // Lo stato arriva copiato, come con postMessage.
          const reply = run({ type: 'plan', id: ++id, s: structuredClone(g.s), side, level });
          expect(reply).toEqual({ id, plan: chooseBotPlays(g, side, level) });
        }
      }
    }
  });

  it('con la giocata avversaria già vista sceglie come sulla pagina', () => {
    const { rec, states } = plannedStates(23);
    const run = botRunner('b1');
    run({ type: 'db', build: 'b1', cards: rec.cards, threats: rec.threats });
    for (const g of states.slice(0, 3)) {
      const known: BotPlan = chooseBotPlays(g, 0, 'normal');
      for (const level of ['normal', 'hard'] as BotLevel[]) {
        const reply = run({ type: 'plan', id: 1, s: structuredClone(g.s), side: 1, level, known });
        expect(reply).toEqual({ id: 1, plan: chooseBotPlays(g, 1, level, known) });
      }
    }
  });

  it('senza catalogo risponde con un errore, senza fermarsi', () => {
    const { states } = plannedStates(5);
    const run = botRunner('b1');
    const reply = run({ type: 'plan', id: 7, s: structuredClone(states[0].s), side: 1, level: 'normal' });
    expect(reply).toMatchObject({ id: 7, error: expect.any(String) });
  });

  it("con la pagina di un'altra build risponde 'stale' e non sceglie più giocate", () => {
    const { rec, states } = plannedStates(5);
    const run = botRunner('nuova');
    expect(run({ type: 'db', build: 'vecchia', cards: rec.cards, threats: rec.threats })).toEqual({ stale: true });
    const reply = run({ type: 'plan', id: 3, s: structuredClone(states[0].s), side: 1, level: 'normal' });
    expect(reply).toMatchObject({ id: 3, error: expect.any(String) });
  });

  it('senza Web Worker il bot pensa sulla pagina, con le stesse giocate', async () => {
    expect(typeof Worker).toBe('undefined');
    const { rec, states } = plannedStates(5);
    const g = states[1];
    await expect(askBot(rec, g, 1, 'hard')).resolves.toEqual(chooseBotPlays(g, 1, 'hard'));
  });

  it('il nome del file del worker è lo stesso nella build e nel codice che lo avvia', () => {
    const config = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');
    const client = readFileSync(new URL('../src/ui/botClient.ts', import.meta.url), 'utf8');
    expect(config).toContain("'assets/bot-worker.js'");
    expect(client).toContain("'./bot-worker.js'");
  });
});
