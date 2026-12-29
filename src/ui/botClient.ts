// Il bot pensa in un Web Worker (botWorker.ts): il «Difficile» può metterci qualche secondo sui telefoni e,
// sulla pagina, nel frattempo bloccherebbe lo schermo. Se il worker non parte (browser vecchio, file non
// arrivato senza rete) o è di un'altra versione del sito (pubblicata mentre l'app era aperta), il bot pensa
// sulla pagina come prima: si gioca lo stesso, solo con lo schermo fermo.
import { chooseBotPlays, type BotLevel, type BotPlan } from '../engine/bot';
import type { BotReply, BotRequest } from '../engine/botJob';
import type { MatchRecord } from '../engine/match';
import type { G, Side } from '../engine/types';

type Job = { run: () => BotPlan; resolve: (plan: BotPlan) => void; reject: (e: unknown) => void; /** Pensato in anticipo: si lascia perdere. */ drop?: () => void };

/** undefined: non ancora creato; null: non disponibile, si pensa sulla pagina. */
let worker: Worker | null | undefined;
/** Il catalogo che il worker ha già compilato: si rispedisce solo quando cambia partita. */
let sentCards: MatchRecord['cards'] | null = null;
let nextId = 1;
const waiting = new Map<number, Job>();

/** Sulla pagina, come prima: una piccola pausa perché si veda «Il bot sceglie le sue carte…», poi il calcolo. */
function onPage(job: Job) {
  setTimeout(() => {
    try {
      job.resolve(job.run());
    } catch (e) {
      job.reject(e);
    }
  }, 40);
}

/** Il worker non ha risposto: si pensa sulla pagina, ma non in anticipo (lo schermo si fermerebbe mentre stai scegliendo). */
const fallBack = (job: Job) => (job.drop ? job.drop() : onPage(job));

/** Il worker non funziona: da qui in poi si pensa sulla pagina, anche per le richieste già spedite. */
function giveUp() {
  worker?.terminate();
  worker = null;
  sentCards = null;
  const jobs = [...waiting.values()];
  waiting.clear();
  jobs.forEach(fallBack);
}

/**
 * Il file del worker. Nel sito pubblicato è un ingresso della build (vite.config.ts) con un nome fisso, accanto
 * a questo codice in assets/, e usa lo stesso file del motore della pagina: niente motore scaricato due volte.
 * Il percorso passa da una variabile apposta: scritto direttamente in new Worker(new URL('…')), Vite farebbe
 * del worker un file a parte con dentro una seconda copia del motore.
 */
const WORKER_FILE = import.meta.env.DEV ? './botWorker.ts' : './bot-worker.js';

/** Un worker nuovo (null: qui non si può). Lo usa anche «Quanto è forte?», con i suoi, per non far aspettare il bot. */
export function newBotWorker(): Worker | null {
  try {
    return new Worker(new URL(WORKER_FILE, import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
}

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  worker = newBotWorker();
  if (!worker) return null;
  worker.onmessage = (e: MessageEvent<BotReply>) => {
    // Il worker è di un'altra build: le sue regole possono essere diverse da quelle della pagina.
    if ('stale' in e.data) {
      giveUp();
      return;
    }
    const job = waiting.get(e.data.id);
    if (!job) return;
    waiting.delete(e.data.id);
    // Se nel worker qualcosa va storto si riprova sulla pagina: se sbaglia anche lì, l'errore si vede nella partita.
    if ('plan' in e.data) job.resolve(e.data.plan);
    else fallBack(job);
  };
  worker.onerror = (e) => {
    e.preventDefault();
    giveUp();
  };
  worker.onmessageerror = giveUp;
  return worker;
}

function sendCatalog(w: Worker, rec: MatchRecord) {
  if (sentCards === rec.cards) return;
  const req: BotRequest = { type: 'db', build: __ALEA_BUILD__, cards: rec.cards, threats: rec.threats };
  w.postMessage(req);
  sentCards = rec.cards;
}

/** Avvia il worker e gli passa il catalogo della partita, così la prima scelta del bot non aspetta. */
export function prepareBot(rec: MatchRecord) {
  const w = getWorker();
  if (!w) return;
  try {
    sendCatalog(w, rec);
  } catch {
    giveUp();
  }
}

function send(job: Job, rec: MatchRecord, g: G, side: Side, level: BotLevel, known?: BotPlan) {
  const w = getWorker();
  if (!w) return fallBack(job);
  const id = nextId++;
  waiting.set(id, job);
  try {
    sendCatalog(w, rec);
    const req: BotRequest = { type: 'plan', id, s: g.s, side, level, known };
    w.postMessage(req);
  } catch {
    // Lo stato non si riesce a copiare (non dovrebbe succedere): questa volta si pensa sulla pagina.
    waiting.delete(id);
    sentCards = null;
    fallBack(job);
  }
}

/** Le giocate pensate in anticipo, una per stato della partita. null: non è riuscito, si ripensa da capo. */
const early = new WeakMap<G, { side: Side; level: BotLevel; plan: Promise<BotPlan | null> }>();

/**
 * Il bot comincia a pensare mentre tu scegli ancora: a «Fine turno» la sua giocata di solito è già pronta. Non sa che cosa
 * stai scegliendo, e la giocata è la stessa che farebbe dopo. Solo nel worker.
 */
export function thinkAhead(rec: MatchRecord, g: G, side: Side, level: BotLevel) {
  if (early.has(g)) return;
  const plan = new Promise<BotPlan | null>((resolve) => {
    const drop = () => resolve(null);
    send({ run: () => chooseBotPlays(g, side, level), resolve, reject: drop, drop }, rec, g, side, level);
  });
  early.set(g, { side, level, plan });
}

/** La giocata del bot per side: la stessa di chooseBotPlays, pensata nel worker quando si può. */
export function askBot(rec: MatchRecord, g: G, side: Side, level: BotLevel, known?: BotPlan): Promise<BotPlan> {
  const now = () =>
    new Promise<BotPlan>((resolve, reject) => send({ run: () => chooseBotPlays(g, side, level, known), resolve, reject }, rec, g, side, level, known));
  const ready = known ? undefined : early.get(g);
  return ready?.side === side && ready.level === level ? ready.plan.then((p) => p ?? now()) : now();
}
