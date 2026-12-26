// Salvataggi rovinati: l'app si apre lo stesso, e una partita che non si apre mostra un messaggio invece di una pagina vuota.
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { CARDS, STARTER_DECK } from '../src/data/catalog';
import { THREATS } from '../src/data/threats';
import { newMatch } from '../src/engine/match';
import { BrokenApp, BrokenMatch, Safe } from '../src/ui/Safe';
import { STARTER, loadDecks, loadMatch, loadSettings } from '../src/ui/store';

const KEYS = ['decks', 'overrides', 'match', 'settings', 'custom', 'threats'].map((k) => `alea.${k}.v1`);
const stored = (values: Record<string, unknown>) =>
  vi.stubGlobal('localStorage', { getItem: (k: string) => (k in values ? JSON.stringify(values[k]) : null), setItem: () => undefined, removeItem: () => undefined });

afterEach(() => void vi.unstubAllGlobals());

describe('salvataggi rovinati', () => {
  it.each(KEYS)('%s: la schermata iniziale si apre lo stesso', (key) => {
    const rec = newMatch(CARDS, THREATS, STARTER_DECK, 'easy', 1);
    const bad = [null, 0, 'x', [], [null], [1], ['x'], [{}], {}, { a: null }, { C01: null }, { C01: { effects: 3 } }, { T01: null }, { cards: [null], threats: [], decks: [], turns: [] }, { ...rec, turns: 3 }];
    for (const value of bad) {
      stored({ [key]: value });
      expect(renderToString(createElement(App)), JSON.stringify(value).slice(0, 60)).toContain('ALEA');
    }
  });

  it('di una partita a cui manca un pezzo non si propone la ripresa', () => {
    const rec = newMatch(CARDS, THREATS, STARTER_DECK, 'easy', 1);
    stored({ 'alea.match.v1': rec });
    expect(loadMatch()?.seed).toBe(rec.seed);
    for (const k of ['cards', 'threats', 'decks', 'turns'] as const) {
      stored({ 'alea.match.v1': { ...rec, [k]: undefined } });
      expect(loadMatch()).toBeNull();
    }
  });

  it('i mazzi salvati male si saltano, gli altri restano', () => {
    const mine = { id: 'a', name: 'Mio', cards: ['C01'] };
    stored({ 'alea.decks.v1': [null, mine, { id: 'b' }, 3] });
    expect(loadDecks()).toEqual([mine]);
    stored({ 'alea.decks.v1': { id: 'b' } });
    expect(loadDecks()).toEqual([STARTER]);
  });

  it('alle impostazioni che mancano si danno quelle di partenza', () => {
    stored({ 'alea.settings.v1': { level: 'hard' } });
    expect(loadSettings()).toEqual({ deckId: 'starter', level: 'hard', speed: 1 });
  });
});

describe('messaggi al posto di una pagina vuota', () => {
  const error = new Error('Carta sconosciuta nel mazzo: C01.');

  it('una schermata rotta passa al messaggio', () => {
    expect(Safe.getDerivedStateFromError(error)).toEqual({ error });
    expect(Safe.getDerivedStateFromError('testo').error.message).toBe('testo');
  });

  it('la partita si può ricominciare o lasciare lì', () => {
    const html = renderToString(createElement(BrokenMatch, { error, onRestart: () => undefined, onBack: () => undefined }));
    for (const t of ['Questa partita non si apre', 'Ricomincia', 'Torna al menu', 'Carta sconosciuta nel mazzo: C01.']) expect(html).toContain(t);
    // Se il mazzo scelto non si può giocare, si torna solo al menu.
    expect(renderToString(createElement(BrokenMatch, { error, onBack: () => undefined }))).not.toContain('Ricomincia');
  });

  it("se si rompe tutta l'app si può ricaricare", () => {
    expect(renderToString(createElement(BrokenApp, { error }))).toContain('Ricarica');
  });
});
