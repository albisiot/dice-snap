// Il bot «Difficile»: giocate valide, sempre le stesse, senza sbirciare la mano avversaria.
import { describe, expect, it } from 'vitest';
import { STARTER_DECK, catalogWith } from '../src/data/catalog';
import { THREATS } from '../src/data/threats';
import { botDeckFor, chooseBotPlays } from '../src/engine/bot';
import { cloneG } from '../src/engine/core';
import { buildDb } from '../src/engine/effects/compile';
import { createGame, playTurn, validatePlays } from '../src/engine/game';
import type { G } from '../src/engine/types';

const db = buildDb(catalogWith().cards, THREATS);
const BOT_DECK = botDeckFor(db, STARTER_DECK, 4);

/** Una partita portata avanti di qualche turno da due bot normali. */
function midGame(seed: number, turns: number): G {
  const g = createGame(db, { decks: [STARTER_DECK, BOT_DECK], seed });
  g.rt.quiet = true;
  for (let t = 0; t < turns && g.s.phase !== 'over'; t++) {
    const a = chooseBotPlays(g, 0, 'normal');
    const b = chooseBotPlays(g, 1, 'normal');
    playTurn(g, [a.plays, b.plays], [a.acts, b.acts], [a.moves ?? [], b.moves ?? []]);
  }
  return g;
}

describe('bot Difficile', () => {
  it('gioca partite intere con giocate sempre valide', () => {
    for (const seed of [1, 2]) {
      const g = createGame(db, { decks: [STARTER_DECK, BOT_DECK], seed });
      g.rt.quiet = true;
      while (g.s.phase !== 'over') {
        const a = chooseBotPlays(g, 0, 'hard');
        const b = chooseBotPlays(g, 1, 'normal');
        expect(validatePlays(g, 0, a.plays, a.acts, a.moves ?? [])).toBeNull();
        playTurn(g, [a.plays, b.plays], [a.acts, b.acts], [a.moves ?? [], b.moves ?? []]);
      }
      expect(g.s.result).toBeTruthy();
    }
  });

  it('a partita uguale, piano uguale (e la partita non cambia mentre pensa)', () => {
    const g = midGame(7, 2);
    const before = JSON.stringify(g.s);
    const p1 = chooseBotPlays(g, 1, 'hard');
    expect(JSON.stringify(g.s)).toBe(before);
    const p2 = chooseBotPlays(cloneG(g), 1, 'hard');
    expect(p2).toEqual(p1);
  });

  it('non sbircia: scambiare carte fra mano e mazzo avversari non cambia il piano', () => {
    for (const seed of [3, 5, 8]) {
      const g = midGame(seed, 2);
      const foe = g.s.sides[0];
      g.s.sides[1].seen = [];
      const h = cloneG(g);
      const hf = h.s.sides[0];
      // Stesse carte fra mano e mazzo, ma in mano altre: il bot non deve accorgersene.
      for (let i = 0; i < Math.min(2, hf.hand.length, hf.deck.length); i++) {
        const code = hf.hand[i].code;
        hf.hand[i].code = hf.deck[i];
        hf.deck[i] = code;
      }
      expect(h.s.sides[0].hand.map((x) => x.code)).not.toEqual(foe.hand.map((x) => x.code));
      expect(chooseBotPlays(h, 1, 'hard')).toEqual(chooseBotPlays(g, 1, 'hard'));
    }
  });
});
