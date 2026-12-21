// Il bot fuori dalla pagina: le richieste al Web Worker (src/ui/botWorker.ts) e le sue risposte.
// Qui c'è solo la parte pura, che si prova anche nei test; il worker la avvolge e basta.
import { chooseBotPlays, type BotLevel, type BotPlan } from './bot';
import { freshRuntime } from './core';
import { botDecider } from './deciders';
import { buildDb } from './effects/compile';
import type { CardDef, Db, G, Side, State, Threat } from './types';

/**
 * Messaggi verso il worker. Gli effetti compilati sono funzioni e non si possono spedire: prima arriva il
 * catalogo della partita ('db', il worker lo compila da sé), poi le richieste con lo stato della partita.
 */
export type BotRequest =
  | { type: 'db'; cards: CardDef[]; threats: Threat[] }
  | { type: 'plan'; id: number; s: State; side: Side; level: BotLevel; known?: BotPlan };

export type BotReply = { id: number; plan: BotPlan } | { id: number; error: string };

/** Chi risponde alle richieste: tiene il catalogo compilato della partita in corso. */
export function botRunner(): (req: BotRequest) => BotReply | null {
  let db: Db | null = null;
  let dbError = '';
  return (req) => {
    if (req.type === 'db') {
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
      // La stessa partita della pagina: stato copiato, catalogo compilato qui, scelte dentro gli effetti fatte dal bot.
      const g: G = { s: req.s, db, decide: [botDecider, botDecider], rt: freshRuntime() };
      return { id: req.id, plan: chooseBotPlays(g, req.side, req.level, req.known) };
    } catch (e) {
      return { id: req.id, error: e instanceof Error ? e.message : String(e) };
    }
  };
}
