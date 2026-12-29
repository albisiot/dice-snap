// «Quanto è forte?»: partite bot contro bot, a coppie. Nelle due partite di una coppia tutto è uguale (mazzi, Imprevisti,
// dadi): in una c'è la carta, nell'altra al suo posto una carta qualsiasi dello stesso Costo. È un'indicazione, non un voto.
import { botDeckFor } from './bot';
import { CONFIG } from './config';
import { catalogCodes } from './core';
import { specMoment } from './effects/templates';
import { hashSeed, makeRng } from './rng';
import { playMatch } from './sim';
import type { CardDef, Db } from './types';

const MAX_GAP = 20;
/** Quello che conta di una coppia: 1 vinta, 0,5 pari, 0 persa; con la carta e senza. */
export interface PowerPair {
  with: number;
  without: number;
  /** Di quanto è migliore il distacco di Influenza a fine partita con la carta (al massimo 20: una partita strana non pesa troppo). */
  sum: number;
}

/** La carta si prova come se fosse nei mazzi, anche se è speciale o ancora da finire. */
export function powerCards(cards: CardDef[], card: CardDef): CardDef[] {
  const { only: _only, ...free } = card;
  return cards.some((c) => c.code === card.code) ? cards.map((c) => (c.code === card.code ? free : c)) : [...cards, free];
}

/**
 * Di solito la carta sta nella mano iniziale, così si vede che cosa fa lei e non quanto spesso si pesca; se però ha
 * effetti a inizio partita, alla pesca o dal mazzo, si pesca come capita.
 */
const fromHand = (c: CardDef) => !c.effects.some((e) => ['gameStart', 'draw', 'hidden'].includes(specMoment(e)));

/** La coppia numero i. deck: il mazzo da usare (la carta prende il posto di una delle sue); senza, undici carte a caso ogni volta diverse. */
export function powerPair(db: Db, code: string, i: number, deck?: string[]): PowerPair {
  const rnd = makeRng(hashSeed('power', i));
  const take = (list: string[]) => list.splice(Math.floor(rnd() * list.length), 1)[0];
  const me = db.cards[code];
  const playable = catalogCodes(db).filter((c) => c !== code && db.cards[c].cost <= CONFIG.turns);
  let rest: string[];
  if (deck) {
    rest = deck.filter((c) => c !== code && db.cards[c] && !db.cards[c].only);
    while (rest.length >= CONFIG.deckSize) take(rest);
  } else rest = [];
  const pool = playable.filter((c) => !rest.includes(c));
  while (rest.length < CONFIG.deckSize - 1) rest.push(take(pool));
  // Al suo posto: una carta dello stesso Costo (o del Costo più vicino).
  const far = (c: string) => Math.abs(db.cards[c].cost - Math.min(me.cost, CONFIG.turns));
  const near = Math.min(...pool.map(far));
  const other = take(pool.filter((c) => far(c) === near));
  const seed = hashSeed('power-match', i);
  const foe = botDeckFor(db, [code, other, ...rest].slice(0, CONFIG.deckSize + 1), seed).slice(1);
  const score = (mine: string) => {
    const { result } = playMatch(db, [[mine, ...rest], foe], seed, ['normal', 'normal'], fromHand(me) ? { hand: [mine] } : undefined);
    return { win: result.winner === 0 ? 1 : result.winner === null ? 0.5 : 0, sum: result.sum[0] - result.sum[1] };
  };
  const [a, b] = [score(code), score(other)];
  return { with: a.win, without: b.win, sum: Math.max(-MAX_GAP, Math.min(MAX_GAP, a.sum - b.sum)) };
}

/** none: ancora troppo poche partite; even: nessuna differenza che si veda. */
export type PowerVerdict = 'none' | 'weak' | 'low' | 'even' | 'good' | 'strong';
export interface PowerSummary {
  pairs: number;
  /** Quante partite vince su 100, con la carta e con una carta qualsiasi al suo posto (i pari contano mezza). */
  with: number;
  without: number;
  /** Quanta Influenza vale in più a fine partita, e di quanto può sbagliare. */
  gain: number;
  error: number;
  verdict: PowerVerdict;
}

/** La media, e di quanto può sbagliare (due volte l'errore della media). */
function meanOf(list: number[]): { mean: number; error: number } {
  const n = list.length;
  if (n < 2) return { mean: list[0] ?? 0, error: Infinity };
  const mean = list.reduce((a, x) => a + x, 0) / n;
  const variance = list.reduce((a, x) => a + (x - mean) ** 2, 0) / (n - 1);
  return { mean, error: 2 * Math.sqrt(variance / n) };
}

/** Quante coppie servono per dire qualcosa. */
export const MIN_PAIRS = 20;

/** Riassume le coppie giocate finora. L'Influenza dice di più con meno partite; le vittorie contano per le carte che vincono in altri modi. */
export function powerSummary(pairs: PowerPair[]): PowerSummary {
  const inf = meanOf(pairs.map((p) => p.sum));
  const win = meanOf(pairs.map((p) => p.with - p.without));
  // Una differenza più piccola dell'errore non dice niente. 1,5 Influenza e il 5% di vittorie sono il minimo per notarsi.
  const seen = (m: { mean: number; error: number }, min: number) => (Math.abs(m.mean) > Math.max(m.error, min) ? Math.sign(m.mean) : 0);
  const [byInf, byWin] = [seen(inf, 1.5), seen(win, 0.05)];
  const side = byWin || byInf;
  const much = (byInf === side && Math.abs(inf.mean) >= 4.5) || (byWin === side && Math.abs(win.mean) >= 0.2);
  const rate = (f: (p: PowerPair) => number) => Math.round((pairs.reduce((a, p) => a + f(p), 0) / Math.max(1, pairs.length)) * 100);
  return {
    pairs: pairs.length,
    with: rate((p) => p.with),
    without: rate((p) => p.without),
    gain: Math.round(inf.mean * 10) / 10,
    error: Number.isFinite(inf.error) ? Math.round(inf.error * 10) / 10 : 0,
    verdict: pairs.length < MIN_PAIRS ? 'none' : side === 0 ? 'even' : side > 0 ? (much ? 'strong' : 'good') : much ? 'weak' : 'low',
  };
}
