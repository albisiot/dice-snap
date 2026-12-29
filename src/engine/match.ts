// Una partita contro il bot, tutta nel browser, con lo stesso schema del «server autoritativo con rigioco»:
// si salvano solo preparazione, seme e giocate; lo stato si ricostruisce rigiocando da capo.
import { botDeckFor, chooseBotPlays, type BotLevel, type BotPlan } from './bot';
import { cloneG } from './core';
import { answersDecider, botDecider } from './deciders';
import { buildDb } from './effects/compile';
import { createGame, resolveTurn, startTurn, type Trial, type TrialScene } from './game';
import { NeedChoice, type CardDef, type Choice, type Db, type Frame, type G, type Move, type Play, type Threat } from './types';

export const HUMAN = 0 as const;
export const BOT = 1 as const;

export interface TurnRecord {
  plays: Play[];
  acts: number[];
  /** Spostamenti delle carte «Spostabili» (assenti nelle partite salvate prima). */
  moves?: Move[];
  answers: number[];
  bot: BotPlan;
}

export interface MatchRecord {
  version: 1;
  seed: number;
  level: BotLevel;
  decks: [string[], string[]];
  /** Copia del catalogo (con le modifiche dell'EDITOR) presa all'inizio: la partita non cambia se l'admin modifica una carta. */
  cards: CardDef[];
  threats: Threat[];
  /** Le tue scelte a inizio partita (es. «scegli 6 personaggi del tuo mazzo»). Assente nelle partite salvate prima: le faceva il bot. */
  start?: number[];
  turns: TurnRecord[];
  createdAt: number;
  /** Una prova dell'EDITOR: non si salva e non sostituisce la partita in corso. */
  trial?: Trial;
}

/**
 * Il catalogo compilato di una partita, fatto una volta sola per la sua copia del catalogo. Prima lo rifacevano
 * la scelta del mazzo del bot, la preparazione e il rigioco, ognuno per conto suo (circa 40 ms ogni volta, di più
 * sui telefoni). La copia nella partita non si modifica mai, quindi basta ricordarlo per quella copia.
 */
const compiled = new WeakMap<CardDef[], { threats: Threat[]; db: Db }>();
function dbFor(cards: CardDef[], threats: Threat[]): Db {
  const hit = compiled.get(cards);
  if (hit && hit.threats === threats) return hit.db;
  const db = buildDb(cards, threats);
  compiled.set(cards, { threats, db });
  return db;
}

/** Compila in anticipo il catalogo di una partita salvata (quando l'app è ferma): «Riprendi» lo trova già pronto. */
export function prepareMatch(rec: MatchRecord) {
  dbFor(rec.cards, rec.threats);
}

export function newMatch(cards: CardDef[], threats: Threat[], playerDeck: string[], level: BotLevel, seed: number): MatchRecord {
  // Il mazzo del bot si sceglie già sulla copia del catalogo della partita: preparazione e rigioco la ritrovano compilata.
  const own = structuredClone(cards);
  const ownThreats = structuredClone(threats);
  return {
    version: 1,
    seed,
    level,
    decks: [playerDeck.slice(), botDeckFor(dbFor(own, ownThreats), playerDeck, seed)],
    cards: own,
    threats: ownThreats,
    start: [],
    turns: [],
    createdAt: Date.now(),
  };
}

/** Che cosa si prova: una carta o un Imprevisto, da quale situazione. */
export interface TrialWhat {
  card?: CardDef;
  threat?: Threat;
  scene?: TrialScene;
}

/** Una partita di prova dell'EDITOR con la carta (o l'Imprevisto) come lo vedi adesso, anche se non è ancora salvato. */
export function trialMatch(cards: CardDef[], threats: Threat[], deck: string[], level: BotLevel, seed: number, what: TrialWhat): MatchRecord {
  const { card: raw, threat: t, scene } = what;
  // In prova vanno bene anche le carte speciali e quelle da finire: per questa partita sono come le altre.
  const free = (x: CardDef): CardDef => {
    const { only: _only, ...rest } = x;
    return rest;
  };
  const c = raw && free(raw);
  const swap = <T,>(list: T[], one: T | undefined, same: (x: T) => boolean) => (!one ? list : list.some(same) ? list.map((x) => (same(x) ? one : x)) : [...list, one]);
  // Nel mazzo ci sono la carta da provare e quelle da avere in mano; le altre restano quelle del mazzo, finché ci stanno.
  const want = [...new Set([...(c ? [c.code] : []), ...(scene?.hand ?? [])])];
  const mine = want.every((x) => deck.includes(x)) ? deck : [...want, ...deck.filter((x) => !want.includes(x))].slice(0, deck.length);
  return {
    ...newMatch(swap(cards, c, (x) => x.code === c?.code).map((x) => (x.only && mine.includes(x.code) ? free(x) : x)), swap(threats, t, (x) => x.id === t?.id), mine, level, seed),
    trial: { ...scene, ...(c ? { code: c.code } : {}), ...(t ? { threat: t.id } : {}) },
  };
}

/** La preparazione della partita, con le tue scelte di inizio partita già date. */
function setupGame(rec: MatchRecord): G {
  const db = dbFor(rec.cards, rec.threats);
  return createGame(db, { decks: rec.decks, seed: rec.seed, ...(rec.trial ? { trial: rec.trial } : {}) }, [rec.start ? answersDecider(rec.start) : botDecider, botDecider]);
}

/** Prepara la partita: se manca una tua scelta di inizio partita, restituisce le opzioni (il chiamante riprova con una risposta in più). */
export function trySetup(rec: MatchRecord): { ok: true } | { ok: false; choice: Choice } {
  try {
    setupGame(rec);
    return { ok: true };
  } catch (e) {
    if (e instanceof NeedChoice) return { ok: false, choice: e.choice };
    throw e;
  }
}

/** Ricostruisce la partita rigiocando tutti i turni salvati. */
export function replay(rec: MatchRecord): G {
  const g = setupGame(rec);
  for (const t of rec.turns) {
    g.decide = [answersDecider(t.answers), botDecider];
    resolveTurn(g, [t.plays, t.bot.plays], [t.acts, t.bot.acts], [t.moves ?? [], t.bot.moves ?? []]);
    if (g.s.phase !== 'over') startTurn(g);
  }
  g.decide = [botDecider, botDecider];
  return g;
}

/** known: la tua giocata, se il bot la vede prima di scegliere la sua (effetto «Vedi la giocata avversaria prima della tua»). */
export function botPlan(g: G, level: BotLevel, known?: BotPlan): BotPlan {
  return chooseBotPlays(g, BOT, level, known);
}

export type TryResult =
  | { ok: true; g: G; frames: Frame[]; logFrom: number }
  | { ok: false; choice: Choice }
  | { ok: false; error: string };

/**
 * Prova a risolvere il turno su una copia. Se serve una scelta della persona restituisce le opzioni
 * (senza salvare niente); il chiamante riprova con una risposta in più finché il turno si chiude.
 */
export function tryResolve(g: G, plays: Play[], acts: number[], answers: number[], bot: BotPlan, moves: Move[] = []): TryResult {
  const g2 = cloneG(g, { deciders: [answersDecider(answers), botDecider] });
  g2.rt.frames = [];
  const frames = g2.rt.frames;
  const logFrom = g2.s.log.length;
  try {
    resolveTurn(g2, [plays, bot.plays], [acts, bot.acts], [moves, bot.moves ?? []]);
    // Anche l'inizio del turno dopo si vede: pescate, Dadi, l'Imprevisto scoperto e gli effetti «A inizio turno»
    // (anche loro possono chiedere una scelta).
    if (g2.s.phase !== 'over') startTurn(g2);
  } catch (e) {
    if (e instanceof NeedChoice) return { ok: false, choice: e.choice };
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  g2.rt.frames = null;
  g2.decide = [botDecider, botDecider];
  return { ok: true, g: g2, frames, logFrom };
}
