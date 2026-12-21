// Il catalogo di una partita si compila una volta sola: stessi risultati di prima, senza rifarlo a ogni passo.
import { describe, expect, it } from 'vitest';
import { applyOverrides, CARDS, OFFICIAL_OVERRIDES, STARTER_DECK } from '../src/data/catalog';
import { THREATS } from '../src/data/threats';
import { botDeckFor } from '../src/engine/bot';
import { buildDb } from '../src/engine/effects/compile';
import { validateDeck } from '../src/engine/game';
import { newMatch, replay, trySetup } from '../src/engine/match';

describe('catalogo compilato una volta per partita', () => {
  const { cards } = applyOverrides(CARDS, OFFICIAL_OVERRIDES);

  it('preparazione e rigioco usano lo stesso catalogo compilato', () => {
    const rec = newMatch(cards, THREATS, STARTER_DECK, 'normal', 4);
    expect(trySetup(rec)).toEqual({ ok: true });
    expect(replay(rec).db).toBe(replay(rec).db);
    // Un'altra partita (o la stessa ricaricata dal salvataggio) ha la sua copia, compilata a parte.
    const reloaded = JSON.parse(JSON.stringify(rec));
    expect(replay(reloaded).db).not.toBe(replay(rec).db);
    expect(replay(reloaded).s).toEqual(replay(rec).s);
  });

  it('il mazzo del bot è lo stesso di quando si compilava il catalogo a parte', () => {
    for (const seed of [1, 2, 3]) {
      const rec = newMatch(cards, THREATS, STARTER_DECK, 'normal', seed);
      expect(rec.decks[1]).toEqual(botDeckFor(buildDb(cards, THREATS), STARTER_DECK, seed));
      expect(rec.cards).not.toBe(cards);
      expect(rec.cards).toEqual(cards);
    }
  });

  it('il controllo del mazzo basta con l\'elenco delle carte', () => {
    const map = Object.fromEntries(cards.map((c) => [c.code, c]));
    expect(validateDeck({ cards: map }, STARTER_DECK)).toBeNull();
    expect(validateDeck({ cards: map }, [...STARTER_DECK.slice(1), 'ZZZ'])).toBe('Carta sconosciuta nel mazzo: ZZZ.');
    expect(validateDeck({ cards: map }, STARTER_DECK)).toBe(validateDeck(buildDb(cards, THREATS), STARTER_DECK));
  });
});
