// Salvataggi nel browser (localStorage): mazzi, modifiche e carte create dell'EDITOR, partita in corso, impostazioni.
import { STARTER_DECK, type Overrides } from '../data/catalog';
import { upgradeCard } from '../data/legacy';
import type { BotLevel } from '../engine/bot';
import type { MatchRecord } from '../engine/match';
import type { CardDef } from '../engine/types';

const KEYS = {
  decks: 'alea.decks.v1',
  overrides: 'alea.overrides.v1',
  match: 'alea.match.v1',
  settings: 'alea.settings.v1',
  custom: 'alea.custom.v1',
  threats: 'alea.threats.v1',
} as const;

export interface Deck {
  id: string;
  name: string;
  cards: string[];
}

export interface Settings {
  deckId: string;
  level: BotLevel;
  speed: number;
}

function load<T>(key: string, def: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : def;
  } catch {
    return def;
  }
}

function save(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* spazio pieno o modalità privata: si continua senza salvare */
  }
}

export const STARTER: Deck = { id: 'starter', name: 'Mazzo pronto', cards: STARTER_DECK };

export function loadDecks(): Deck[] {
  const list = load<Deck[]>(KEYS.decks, []);
  return list.length ? list : [STARTER];
}
export const saveDecks = (d: Deck[]) => save(KEYS.decks, d);

export const loadOverrides = () => load<Overrides>(KEYS.overrides, {});
export const saveOverrides = (o: Overrides) => save(KEYS.overrides, o);

/** Le carte create con l'EDITOR, così come sono salvate (si ricontrollano in fullCatalog). */
export const loadCustom = () => load<unknown>(KEYS.custom, []);
export const saveCustom = (c: CardDef[]) => save(KEYS.custom, c.length ? c : null);

/** Le modifiche agli Imprevisti, così come sono salvate (si ricontrollano in threatsWith). */
export const loadThreatMods = () => load<unknown>(KEYS.threats, {});
export const saveThreatMods = (m: Record<string, unknown>) => save(KEYS.threats, Object.keys(m).length ? m : null);

/** La partita in corso. La sua copia del catalogo può essere di quando le carte avevano 12 abilità: si converte ai talenti. */
export function loadMatch(): MatchRecord | null {
  const m = load<MatchRecord | null>(KEYS.match, null);
  return m && Array.isArray(m.cards) ? { ...m, cards: m.cards.map(upgradeCard) } : m;
}
export const saveMatch = (m: MatchRecord | null) => save(KEYS.match, m);

export const loadSettings = () => load<Settings>(KEYS.settings, { deckId: 'starter', level: 'normal', speed: 1 });
export const saveSettings = (s: Settings) => save(KEYS.settings, s);

export function newId() {
  return Math.random().toString(36).slice(2, 9);
}
