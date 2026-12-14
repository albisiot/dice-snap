// Partite bot contro bot, per il simulatore di bilanciamento (sezione 9.2).
import { chooseBothPlans, type BotLevel } from './bot';
import { createGame, playTurn } from './game';
import type { Db, G, Result } from './types';

export function playMatch(db: Db, decks: [string[], string[]], seed: number, levels: [BotLevel, BotLevel] = ['normal', 'normal']): { result: Result; g: G } {
  const g = createGame(db, { decks, seed });
  g.rt.quiet = true;
  let guard = 0;
  while (g.s.phase !== 'over' && guard++ < 20) {
    const [p0, p1] = chooseBothPlans(g, levels);
    playTurn(g, [p0.plays, p1.plays], [p0.acts, p1.acts], [p0.moves ?? [], p1.moves ?? []]);
  }
  return { result: g.s.result!, g };
}
