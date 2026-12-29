// Il bot fuori dalla pagina: le richieste al Web Worker (src/ui/botWorker.ts) e le sue risposte.
// Qui c'è solo la parte pura, che si prova anche nei test; il worker la avvolge e basta.
import { chooseBotPlays, type BotLevel, type BotPlan } from './bot';
import { freshRuntime } from './core';
import { botDecider } from './deciders';
import { buildDb } from './effects/compile';
import { powerPair, type PowerPair } from './power';
import type { CardDef, Db, G, Side, State, Threat } from './types';

/**
 * Messaggi verso il worker. Gli effetti compilati sono funzioni e non si possono spedire: prima arriva il
 * catalogo della partita ('db', il worker lo compila da sé), poi le richieste con lo stato della partita.
 * build: la build della pagina, che il worker confronta con la sua (vedi botRunner).
 */
export type BotRequest =
  | { type: 'db'; build: string; cards: CardDef[]; threats: Threat[] }
  | { type: 'plan'; id: number; s: State; side: Side; level: BotLevel; known?: BotPlan }
  /** «Quanto è forte?»: le coppie di partite da from in poi (vedi power.ts). */
  | { type: 'power'; id: number; code: string; from: number; n: number; deck?: string[] };

/** stale: il worker è di un'altra build della pagina, che da lì in poi fa pensare il bot da sé. */
export type BotReply = { id: number; plan: BotPlan } | { id: number; from: number; pairs: PowerPair[] } | { id: number; error: string } | { stale: true };

/**
 * Chi risponde alle richieste: tiene il catalogo compilato della partita in corso. build è la build del worker.
 * Se il sito viene pubblicato mentre l'app è aperta, la pagina vecchia può avviare il worker nuovo: le regole dei
 * due possono essere diverse, e una giocata scelta con quelle nuove non valere per la pagina. Allora il worker
 * risponde 'stale' e non sceglie più giocate.
 */
export function botRunner(build: string): (req: BotRequest) => BotReply | null {
  let db: Db | null = null;
  let dbError = '';
  return (req) => {
    if (req.type === 'db') {
      if (req.build !== build) {
        db = null;
        dbError = 'Il bot è di una versione diversa della pagina.';
        return { stale: true };
      }
      try {
        db = buildDb(req.cards, req.threats);
        dbError = '';
      } catch (e) {
        db = null;
        dbError = e instanceof Error ? e.message : String(e);
      }
      return null;
    }
    try {
      if (!db) throw new Error(dbError || 'Manca il catalogo della partita.');
      if (req.type === 'power') {
        const known = db;
        return { id: req.id, from: req.from, pairs: Array.from({ length: req.n }, (_, k) => powerPair(known, req.code, req.from + k, req.deck)) };
      }
      // La stessa partita della pagina: stato copiato, catalogo compilato qui, scelte dentro gli effetti fatte dal bot.
      const g: G = { s: req.s, db, decide: [botDecider, botDecider], rt: freshRuntime() };
      return { id: req.id, plan: chooseBotPlays(g, req.side, req.level, req.known) };
    } catch (e) {
      return { id: req.id, error: e instanceof Error ? e.message : String(e) };
    }
  };
}
