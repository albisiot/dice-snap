// «Quanto è forte?»: le partite fra bot si giocano nei worker, così la pagina resta libera. Se i worker non partono (o sono
// di un'altra versione del sito) si gioca sulla pagina, una coppia alla volta.
import type { BotReply, BotRequest } from '../engine/botJob';
import { buildDb } from '../engine/effects/compile';
import { powerCards, powerPair, type PowerPair } from '../engine/power';
import type { CardDef, Threat } from '../engine/types';
import { newBotWorker } from './botClient';

export interface PowerJob {
  cards: CardDef[];
  threats: Threat[];
  /** La carta com'è adesso nel modulo, anche se non è salvata. */
  card: CardDef;
  deck?: string[];
  /** Le coppie da giocare: da from (compresa) a to (esclusa). */
  from: number;
  to: number;
  onPairs: (pairs: PowerPair[]) => void;
  onDone: () => void;
  onError: (why: string) => void;
}

/** Quante coppie per volta: poche, così l'avanzamento si vede. */
const CHUNK = 2;
/** Al massimo tre worker, e mai tutto il processore. */
const howMany = () => Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2)));

/** Comincia; restituisce come fermarsi. */
export function measurePower(job: PowerJob): () => void {
  const cards = powerCards(job.cards, job.card);
  const { code } = job.card;
  const workers: Worker[] = [];
  let next = job.from;
  let left = job.to - job.from;
  let over = false;
  const stop = () => {
    over = true;
    for (const w of workers.splice(0)) w.terminate();
  };
  const got = (pairs: PowerPair[]) => {
    left -= pairs.length;
    job.onPairs(pairs);
    if (left <= 0) {
      stop();
      job.onDone();
    }
  };
  const fail = (why: string) => {
    stop();
    job.onError(why);
  };

  /** Sulla pagina: le coppie non ancora arrivate, una alla volta, con una pausa in mezzo. */
  const onPage = (todo: number[]) => {
    for (const w of workers.splice(0)) w.terminate();
    let db: ReturnType<typeof buildDb> | null = null;
    const step = () => {
      if (over) return;
      const i = todo.shift();
      if (i === undefined) return;
      try {
        db ??= buildDb(cards, job.threats);
        got([powerPair(db, code, i, job.deck)]);
      } catch (e) {
        fail(e instanceof Error ? e.message : String(e));
        return;
      }
      setTimeout(step, 20);
    };
    setTimeout(step, 20);
  };

  /** Le coppie spedite e non ancora tornate, per worker. */
  const out = new Map<Worker, { from: number; n: number }>();
  let paged = false;
  const giveUp = () => {
    if (over || paged) return;
    paged = true;
    const todo = [...out.values()].flatMap((x) => Array.from({ length: x.n }, (_, k) => x.from + k));
    out.clear();
    for (let i = next; i < job.to; i++) todo.push(i);
    next = job.to;
    onPage(todo);
  };
  const feed = (w: Worker) => {
    const n = Math.min(CHUNK, job.to - next);
    if (n <= 0) return;
    const req: BotRequest = { type: 'power', id: next, code, from: next, n, ...(job.deck ? { deck: job.deck } : {}) };
    out.set(w, { from: next, n });
    next += n;
    w.postMessage(req);
  };
  for (let k = 0; k < howMany(); k++) {
    const w = newBotWorker();
    if (!w) break;
    workers.push(w);
    w.onmessage = (e: MessageEvent<BotReply>) => {
      if (over || paged) return;
      if ('stale' in e.data) return giveUp();
      out.delete(w);
      if ('error' in e.data) return fail(e.data.error);
      if (!('pairs' in e.data)) return;
      got(e.data.pairs);
      if (!over) feed(w);
    };
    w.onerror = (e) => {
      e.preventDefault();
      giveUp();
    };
    w.onmessageerror = giveUp;
    const db: BotRequest = { type: 'db', build: __ALEA_BUILD__, cards, threats: job.threats };
    w.postMessage(db);
    feed(w);
  }
  if (!workers.length) giveUp();
  return stop;
}
