// Nucleo del motore: contesto, caso, tabellone (computeBoard), eventi e azioni.
// Gli effetti non toccano mai lo stato direttamente: usano le azioni di questo file,
// che fanno i controlli (protezioni, posti) ed emettono gli eventi.
import { CONFIG } from './config';
import { nextRandom } from './rng';
import {
  ABILITIES,
  type Ability,
  type Actor,
  type CardDef,
  type Chain,
  type Db,
  type Decider,
  type DeckMod,
  type Delay,
  type Ev,
  type Family,
  type FrameFx,
  type G,
  type GuardAction,
  type HandCard,
  type Held,
  type Mark,
  type Runtime,
  type Side,
  type ThreatFx,
  type Unit,
  type ZoneEffect,
  type FlagRules,
} from './types';

// ---------- Contesto ----------

export function freshRuntime(quiet = false): Runtime {
  return { reacting: new Set(), depth: 0, gainDepth: 0, repeating: 0, quiet, frames: null, trace: null, traceDepth: 0, hits: 0, prev: [] };
}

/** Copia la partita: lo stato si clona, gli effetti compilati e il catalogo no. */
export function cloneG(g: G, opts: { quiet?: boolean; deciders?: [Decider, Decider] } = {}): G {
  const quiet = opts.quiet ?? false;
  let s;
  if (quiet) {
    // Le simulazioni del bot non hanno bisogno del registro: non lo copiamo.
    const log = g.s.log;
    g.s.log = [];
    s = structuredClone(g.s);
    g.s.log = log;
  } else {
    s = structuredClone(g.s);
  }
  const rt = freshRuntime(quiet);
  // Le prove del bot dentro una ripetizione restano dentro la ripetizione (niente ripetizioni infinite).
  rt.repeating = g.rt.repeating;
  rt.growing = g.rt.growing;
  rt.resolving = g.rt.resolving;
  // Le prove per scegliere una carta dentro una reazione ricordano chi sta già reagendo: senza, la carta reagirebbe
  // di nuovo dentro la prova, e così via all'infinito.
  rt.reacting = new Set(g.rt.reacting);
  if (g.rt.threatOn?.size) rt.threatOn = new Set(g.rt.threatOn);
  rt.depth = g.rt.depth;
  rt.gainDepth = g.rt.gainDepth;
  rt.drawDepth = g.rt.drawDepth;
  rt.hiddenDepth = g.rt.hiddenDepth;
  rt.discardDepth = g.rt.discardDepth;
  rt.eventDepth = g.rt.eventDepth;
  rt.reviveDepth = g.rt.reviveDepth;
  // L'ultimo dado lanciato resta lo stesso; le prove del bot continuano con i loro dadi.
  rt.roll = g.rt.roll;
  if (g.rt.dice) rt.dice = { ...g.rt.dice };
  // Chi sta agendo e le carte ancora da svelare: una prova a metà del turno deve vederle uguali.
  rt.actor = g.rt.actor;
  if (g.rt.pending) rt.pending = structuredClone(g.rt.pending);
  return { s, db: g.db, decide: opts.deciders ?? g.decide, rt };
}

const LOOSE = new WeakMap<Record<string, CardDef>, string[]>();
/** Le carte che possono uscire a caso o stare in un mazzo: tutte, tranne quelle speciali e quelle da finire (si cercano una volta sola). */
export function catalogCodes(db: Pick<Db, 'cards'>): string[] {
  let list = LOOSE.get(db.cards);
  if (!list) LOOSE.set(db.cards, (list = Object.keys(db.cards).filter((c) => !db.cards[c].only)));
  return list;
}

export const other = (side: Side): Side => (side === 0 ? 1 : 0);

export function card(g: G, code: string): CardDef {
  const c = g.db.cards[code];
  if (!c) throw new Error(`Carta sconosciuta: ${code}`);
  return c;
}

export function unitFamily(g: G, u: Unit): Family | null {
  return u.code ? card(g, u.code).family : null;
}

// ---------- Caso ----------

export function rand(g: G): number {
  const [v, n] = nextRandom(g.s.rng);
  g.s.rng = n;
  return v;
}

export function randInt(g: G, n: number): number {
  return Math.floor(rand(g) * n);
}

export function atRandom<T>(g: G, list: readonly T[]): T | undefined {
  if (list.length === 0) return undefined;
  return list[randInt(g, list.length)];
}

export function shuffleInPlace<T>(g: G, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(g, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * I dadi delle prove del bot: sei prove per ogni riga, una faccia diversa per ciascuna, così la media delle sei
 * prove è quella di un dado vero. Righe diverse per il primo dado, il secondo… (due dadi non escono mai in coppia fissa).
 */
const TRIAL_FACES = [
  [1, 2, 3, 4, 5, 6],
  [3, 6, 1, 4, 5, 2],
  [5, 1, 4, 2, 6, 3],
  [2, 4, 6, 1, 3, 5],
  [6, 3, 5, 2, 1, 4],
];

/** La faccia di un dado: dal caso della partita, oppure dalla tabella se è una prova del bot. */
export function dieFace(g: G): number {
  const d = g.rt.dice;
  if (!d) return 1 + randInt(g, 6);
  return TRIAL_FACES[d.n++ % TRIAL_FACES.length][d.i % 6];
}

/** Il risultato di un lancio: resta a disposizione dell'effetto in corso, va nel registro e avvisa le altre carte. */
export function rolled(g: G, self: Unit, value: number, text = `lancia il dado: ${value}.`) {
  g.rt.roll = value;
  log(g, `{0} ${text}`, [self]);
  emit(g, { type: 'rolled', unit: self, side: self.side, zone: self.zone, amount: value });
  // Una reazione può aver lanciato un altro dado: per chi ha lanciato conta il suo.
  g.rt.roll = value;
}

/** Lancia un dado e restituisce il risultato. */
export function rollDie(g: G, self: Unit): number {
  const v = dieFace(g);
  rolled(g, self, v);
  return v;
}

// ---------- Registro ----------

export function log(g: G, text: string, refs?: Unit[], side?: Side) {
  if (g.rt.quiet) return;
  g.s.log.push({
    turn: g.s.turn,
    text,
    refs: refs?.map((u) => ({ uid: u.uid, name: u.name })),
    side,
  });
}

/** Gli eventi che non si vedono sul tabellone (non servono alle animazioni dello svelamento). */
const UNSEEN_EVS = new Set<Ev['type']>(['lead', 'objective', 'threat_revealed', 'arrived', 'event_played', 'arrive_effect', 'turn_start', 'turn_end', 'game_end', 'touched', 'activated']);

/** Tutto lo stato che un effetto può cambiare (per dire se ha fatto qualcosa, anche un segno che non si vede). */
function fullSig(g: G): string {
  const s = g.s;
  return JSON.stringify([s.units, s.sides, s.zones, s.threats, s.revealed, s.marks, s.lastTurn, s.delays]);
}

/** Solo quello che si vede sul tabellone e nelle mani (per non ripetere fotogrammi uguali). */
function boardSig(g: G): string {
  const s = g.s;
  return JSON.stringify([
    s.units.map(({ data, ...u }) => [u, data.covered, data.doubled]),
    s.sides.map((sd) => [sd.hand, sd.deck.length, sd.discard.length, sd.eliminated.length, sd.exiled.length, sd.charge, sd.chargeNext, sd.chargePerm]),
    s.zones,
    s.threats,
    s.revealed,
    s.lastTurn,
  ]);
}

/** Quello che un effetto può cambiare senza che si veda sul tabellone: mazzi, carte viste, segni per dopo. */
function hintSig(g: G): string {
  const s = g.s;
  return JSON.stringify([
    s.marks,
    s.delays,
    s.peeked,
    s.sides.map((sd) => [sd.deck, sd.deckMods, sd.createdDeck, sd.seen, sd.chargeNext, sd.endTwice, sd.cancelBonus, sd.pinned, sd.heraldFor, sd.tags]),
  ]);
}

/** Un fotogramma dello svelamento (solo mentre la partita lo registra: mai nelle simulazioni). */
export function frame(g: G, text: string, fx?: FrameFx) {
  const rt = g.rt;
  if (!rt.frames) return;
  if (!fx) rt.ctx = text;
  const snap = structuredClone({ ...g.s, log: [] });
  rt.frames.push({ text, state: snap, ...(fx ? { fx } : {}), evs: rt.fxEvs ?? [] });
  rt.fxEvs = [];
  rt.lastSig = boardSig(g);
  rt.lastHint = hintSig(g);
}

/** Un fotogramma solo se dal precedente è cambiato qualcosa sul tabellone. */
export function frameIfChanged(g: G, text: string, fx?: FrameFx) {
  const rt = g.rt;
  if (!rt.frames) return;
  if (!(rt.fxEvs?.length) && boardSig(g) === rt.lastSig) return;
  frame(g, text, fx);
}

/**
 * Un effetto di una carta in gioco, passo per passo: prima quello che aveva già fatto l'effetto in corso
 * (se questo scatta dentro un altro), poi questo, con il suo testo e se ha fatto qualcosa.
 * Gli effetti che non fanno niente si mostrano solo se li hai voluti tu («All'arrivo», «Attiva»).
 */
export function fxStep(g: G, u: Unit, info: { label: string; moment?: string; body: string; always: boolean }, run: () => void) {
  const rt = g.rt;
  if (!rt.frames || u.zone < 0 || rt.quiet) {
    run();
    return;
  }
  const stack = (rt.fxStack ??= []);
  const outer = stack[stack.length - 1];
  // Prima quello che era già successo: la parte dell'effetto in corso, oppure il momento (una pescata, una carta svelata…).
  if (outer) {
    const n = rt.frames.length;
    frameIfChanged(g, outer.fx.name, { ...outer.fx, did: true });
    if (rt.frames.length > n) outer.shown = true;
    else if (!outer.shown && outer.at === undefined) outer.at = n;
  } else frameIfChanged(g, rt.ctx ?? '');
  const me: Omit<FrameFx, 'did'> = { uid: u.uid, side: u.side, code: u.code, name: u.name, label: info.label, moment: info.moment, body: info.body };
  const entry: { fx: typeof me; shown: boolean; at?: number } = { fx: me, shown: false };
  const before = fullSig(g);
  const evs0 = rt.fxEvs?.length ?? 0;
  stack.push(entry);
  try {
    run();
  } finally {
    stack.pop();
  }
  const did = fullSig(g) !== before || (rt.fxEvs?.length ?? 0) > evs0;
  // Dentro di lui è scattato un altro effetto prima che lui cambiasse qualcosa (es. «fa scattare l'All'arrivo di…»):
  // il suo passo va prima di quello, con il tabellone di allora (uguale all'ultimo passo prima).
  if (!entry.shown && entry.at !== undefined && rt.frames.length > entry.at && (did || info.always)) {
    const prev = rt.frames[entry.at - 1];
    const state = prev ? prev.state : structuredClone({ ...g.s, log: [] });
    rt.frames.splice(entry.at, 0, { text: u.name, state, fx: { ...me, did }, evs: [] });
    entry.shown = true;
  }
  // Già mostrato prima di un effetto scattato dentro di lui: si rivede solo se dopo ha fatto qualcosa d'altro.
  if (entry.shown) {
    if (boardSig(g) !== rt.lastSig || hintSig(g) !== rt.lastHint) frame(g, u.name, { ...me, did: true });
    return;
  }
  // Un effetto che ha fatto qualcosa si mostra sempre, anche se non si vede (un segno, una carta vista…).
  if (did) frame(g, u.name, { ...me, did: true });
  else if (info.always) frame(g, u.name, { ...me, did: false });
}

// ---------- Chi agisce ----------

/** Un effetto di un Imprevisto: agisce lui, non una carta. */
const THREAT_ACTOR: Actor = { uid: -1, code: null };

/** Mentre gira `run` agisce questa carta: gli eventi e le carte create ricordano chi li ha causati. */
export function asActor<T>(g: G, actor: Actor, run: () => T): T {
  const old = g.rt.actor;
  g.rt.actor = actor;
  try {
    return run();
  } finally {
    g.rt.actor = old;
  }
}

/** Un effetto dell'Imprevisto di un rione. */
export const asThreat = <T>(g: G, run: () => T): T => asActor(g, THREAT_ACTOR, run);

/** L'uid della carta che sta agendo (undefined se agisce una regola o un Imprevisto). */
export const actorUid = (g: G): number | undefined => (g.rt.actor && g.rt.actor.uid >= 0 ? g.rt.actor.uid : undefined);

// ---------- Carte intoccabili ----------

/**
 * Gli effetti delle altre carte e degli Imprevisti non vedono questa carta e non la cambiano? Vale anche in un rione
 * senza effetti (toglierglieli sarebbe un effetto su di lei).
 */
export function isUntouchable(g: G, u: Unit): boolean {
  const set = g.db.untouchable;
  if (!set?.size || !u.code || u.silenced) return false;
  const own = u.text ?? u.code;
  if (!set.has(own) && !u.extra?.some((c) => set.has(c.replace(/^([A-Z]:)+/, '')))) return false;
  const fx = u.extra?.length && g.db.combo ? comboFx(g, [own, ...u.extra]) : g.db.fx[own];
  if (!fx?.untouchable) return false;
  if (!fx.flagParts) return flagsOn(g, u, fx);
  // Solo a una condizione: mentre la si guarda, le altre carte così si vedono (niente giri in tondo).
  if (g.rt.untouching) return false;
  g.rt.untouching = true;
  try {
    return !!flagsNow(g, u, fx)?.untouchable;
  } finally {
    g.rt.untouching = false;
  }
}

/** L'effetto in corso è di un'altra carta (o di un Imprevisto) e questa carta non si tocca. */
export function shielded(g: G, u: Unit): boolean {
  return g.rt.actor !== undefined && g.rt.actor.uid !== u.uid && isUntouchable(g, u);
}

/** Lo stesso per una carta in mano. */
export function handUntouchable(g: G, side: Side, hc: HandCard): boolean {
  const code = hc.textOf ?? hc.code;
  if (!g.db.untouchable?.has(code) || hc.muted) return false;
  // In mano non ha un rione: «Intoccabile se…» vale solo in gioco.
  if (g.db.fx[code].flagParts?.every((x) => x.ok || !x.is.untouchable)) return false;
  return !(g.db.fx[code] as ZoneEffect & { flagsAfter?: boolean }).flagsAfter || objDone(g, side, hc.code);
}
export function shieldedHand(g: G, side: Side, hc: HandCard): boolean {
  return g.rt.actor !== undefined && g.rt.actor.code !== hc.code && handUntouchable(g, side, hc);
}

/** La partita come la vede una carta: senza le carte intoccabili (tranne lei). Serve solo per contare e guardare. */
export function seenBy(g: G, self: Unit): G {
  if (!g.db.untouchable?.size) return g;
  const units = g.s.units.filter((u) => u.uid === self.uid || !isUntouchable(g, u));
  return units.length === g.s.units.length ? g : { ...g, s: { ...g.s, units } };
}

// ---------- Unità ----------

export function inPlay(g: G, u: Unit): boolean {
  return g.s.units.includes(u);
}

export function findUnit(g: G, uid: number): Unit | undefined {
  return g.s.units.find((u) => u.uid === uid);
}

export function unitsIn(g: G, zone: number, side?: Side): Unit[] {
  return g.s.units.filter((u) => u.zone === zone && (side === undefined || u.side === side));
}

export function freeSlots(g: G, side: Side, zone: number): number {
  if (g.s.zones[zone]?.destroyed) return 0;
  let used = 0;
  for (const u of g.s.units) if (u.zone === zone && u.side === side) used += sizeOf(u);
  return CONFIG.slots - used;
}

/** I posti che occupa una carta in gioco: due se è GIGANTE. */
export const sizeOf = (u: Unit): number => (u.data.large ? 2 : 1);

/** I posti che occuperà una carta quando entra in gioco. */
export const sizeOfCode = (g: G, code: string): number => (g.db.fx[code]?.large ? 2 : 1);

/** Le carte di un lato in un rione, nell'ordine dei posti: 0 e 1 in prima linea (verso il centro), 2 e 3 in seconda. */
export function slotsOf(g: G, zone: number, side: Side): Unit[] {
  return unitsIn(g, zone, side).sort((a, b) => a.order - b.order);
}

/** I quattro posti di un lato in un rione, con la carta che c'è: una carta GIGANTE prende una linea intera. */
export function slotMap(g: G, zone: number, side: Side): (Unit | undefined)[] {
  return packSlots(slotsOf(g, zone, side), (u) => sizeOf(u) > 1);
}

/** Dispone le carte nei posti, nell'ordine d'arrivo: le normali nel primo posto libero, le GIGANTI nella prima linea libera. */
export function packSlots<T>(list: readonly T[], large: (x: T) => boolean): (T | undefined)[] {
  const cells: (T | undefined)[] = Array(CONFIG.slots).fill(undefined);
  for (const x of list) {
    let i = 0;
    if (large(x)) {
      while (i < cells.length && (cells[i] !== undefined || cells[i + 1] !== undefined)) i += 2;
      if (i < cells.length) cells[i] = cells[i + 1] = x;
    } else {
      i = cells.indexOf(undefined);
      if (i >= 0) cells[i] = x;
    }
  }
  return cells;
}

/** Il posto di una carta nel suo rione (0–3), o -1 se non è in gioco. */
export function slotIndex(g: G, u: Unit): number {
  if (!inPlay(g, u)) return -1;
  return slotMap(g, u.zone, u.side).indexOf(u);
}

export function isFrontLine(g: G, u: Unit): boolean {
  const i = slotIndex(g, u);
  return i >= 0 && i < 2;
}

/** La tua carta nella stessa colonna dell'altra linea: davanti (verso il centro) o dietro. */
export function lineNeighbor(g: G, u: Unit, where: 'front' | 'behind'): Unit | undefined {
  const i = slotIndex(g, u);
  if (i < 0) return undefined;
  const row = (i < 2 ? 0 : 1) + (where === 'front' ? -1 : 1);
  if (row < 0 || row > 1) return undefined;
  const cells = slotMap(g, u.zone, u.side);
  // Una carta GIGANTE ha davanti (o dietro) tutte e due le colonne: conta la prima carta che c'è.
  const cols = sizeOf(u) > 1 ? [0, 1] : [i % 2];
  return cols.map((c) => cells[row * 2 + c]).find((x) => x !== undefined);
}

export function neighbors(zone: number): number[] {
  return [zone - 1, zone + 1].filter((z) => z >= 0 && z < CONFIG.zones);
}

export function objDone(g: G, side: Side, code: string | null): boolean {
  return !!code && g.s.sides[side].objDone.includes(code);
}

/** L'effetto attivo di un'unità: null se è una pedina o se è silenziata (lei o il suo rione). */
/** «Ha tutti i Sempre di…» mentre si calcola un altro prestito: niente prestiti a catena. */
let borrowDepth = 0;

/** Il testo di più carte insieme, compilato una volta sola («S:codice»: solo i suoi «Sempre»). */
function comboFx(g: G, codes: string[]): ZoneEffect {
  const key = codes.join('+');
  if (!g.db.fx[key]) g.db.fx[key] = g.db.combo!(codes);
  return g.db.fx[key];
}

export function fxOf(g: G, u: Unit): ZoneEffect | null {
  if (!u.code || u.silenced) return null;
  if (g.s.zones[u.zone]?.silenced && !isUntouchable(g, u)) return null;
  if (u.held && heldMute(g, u)) return null;
  // Testo sostituito: quello di un'altra carta al posto del suo.
  const own = u.text ?? u.code;
  // Testo copiato o preso con una fusione: il suo testo più quello delle altre carte.
  const codes = u.extra?.length && g.db.combo ? [own, ...u.extra] : null;
  const fx = codes ? comboFx(g, codes) : (g.db.fx[own] ?? null);
  if (!fx?.borrows || borrowDepth > 0 || !g.db.combo) return fx;
  // «Ha tutti i Sempre di…»: le carte cambiano durante la partita, quindi si guarda ogni volta.
  borrowDepth++;
  let more: string[];
  try {
    more = fx.borrows(g, u);
  } finally {
    borrowDepth--;
  }
  // «S:» solo i «Sempre», «E:» solo gli «A fine turno» (quando chi presta lo dice già).
  return more.length ? comboFx(g, [...(codes ?? [own]), ...more.map((c) => (/^[A-Z]:/.test(c) ? c : `S:${c}`))]) : fx;
}

/**
 * Una carta segnata da «i primi N personaggi che peschi» è stata giocata: quando sono state giocate tutte,
 * quelle ancora in gioco si uniscono nella carta che le aveva segnate, che entra in gioco nel rione dell'ultima.
 */
export function tagPlayed(g: G, side: Side, tag: string, u: Unit) {
  const sd = g.s.sides[side];
  const tg = sd.tags?.find((x) => x.code === tag);
  if (!tg) return;
  tg.played++;
  tg.uids.push(u.uid);
  if (tg.played < tg.need) return;
  sd.tags = sd.tags!.filter((x) => x !== tg);
  // La carta che le aspetta: in mano, oppure nel mazzo.
  const hi = sd.hand.findIndex((h) => h.code === tg.code);
  const di = hi < 0 ? sd.deck.indexOf(tg.code) : -1;
  if (hi < 0 && di < 0) return;
  const zone = u.zone;
  let gain = 0;
  const parts = tg.uids.map((id) => findUnit(g, id)).filter((x): x is Unit => !!x && inPlay(g, x) && x.side === side);
  for (const x of parts) {
    gain += Math.max(0, presenceOf(g, x));
    removeUnit(g, x);
    if (x.code) sd.exiled.push(x.code);
    emit(g, { type: 'left', unit: x, zone: x.zone, side: x.side, by: side });
  }
  let mod = 0;
  if (hi >= 0) mod = sd.hand.splice(hi, 1)[0].presMod;
  else mod = takeFromDeck(g, side, di).p;
  log(g, `${parts.length === 1 ? 'Una carta si unisce' : `${parts.length} carte si uniscono`} in ${card(g, tg.code).name}.`, undefined, side);
  if (parts.length) sd.fusedTurn = g.s.turn;
  const v = putIntoPlay(g, side, zone, tg.code, false, { presMod: mod + gain });
  if (!v) sd.hand.push({ hid: newId(g), code: tg.code, costMod: 0, presMod: mod + gain, drawnTurn: g.s.turn });
}

/** L'Influenza in più che le carte in gioco danno a una carta in mano (effetti «Sempre»). */
export function handBonus(g: G, side: Side, hc: HandCard): number {
  if (handUntouchable(g, side, hc)) return 0;
  let n = 0;
  for (const u of g.s.units) {
    const f = fxOf(g, u)?.handBonus;
    if (f) n += f(g, u, side, hc);
  }
  return n;
}

/** L'effetto di una carta in mano: niente se l'ha perso, quello di un'altra carta se il testo è stato sostituito. */
export function handFx(g: G, hc: HandCard): ZoneEffect | null {
  if (hc.muted) return null;
  const own = hc.textOf ?? hc.code;
  return hc.extra?.length && g.db.combo ? comboFx(g, [own, ...hc.extra]) : (g.db.fx[own] ?? null);
}

/** L'effetto di una carta fuori dal tabellone (mano, mazzo, scarti). */
export function fxCode(g: G, code: string): ZoneEffect | null {
  return g.db.fx[code] ?? null;
}

export function flagsOn(g: G, u: Unit, fx: ZoneEffect): boolean {
  return !(fx as ZoneEffect & { flagsAfter?: boolean }).flagsAfter || objDone(g, u.side, u.code);
}

/** Più regole fisse insieme: vince la più forte, e le resistenze si sommano. */
export function mergeFlags(list: FlagRules[]): FlagRules {
  const out: FlagRules = {};
  for (const p of list) {
    if (p.nullifies) out.nullifies = p.nullifies === 'all' || out.nullifies === 'all' ? 'all' : 'foes';
    if (p.capOpponents !== undefined) out.capOpponents = Math.min(out.capOpponents ?? Infinity, p.capOpponents);
    if (p.doublesOngoing) out.doublesOngoing = true;
    if (p.doublesArrive) out.doublesArrive = true;
    if (p.untouchable) out.untouchable = true;
    if (p.standIn) out.standIn = out.standIn === 'any' ? 'any' : p.standIn;
    if (p.survive) out.survive = { n: (out.survive?.n ?? 0) + p.survive.n, gain: Math.max(out.survive?.gain ?? 0, p.survive.gain) };
  }
  return out;
}

/** Le regole fisse di una carta che valgono adesso (null: nessuna). */
export function flagsNow(g: G, u: Unit, fx: ZoneEffect): FlagRules | null {
  if (!flagsOn(g, u, fx)) return null;
  return fx.flagParts ? mergeFlags(fx.flagParts.filter((x) => !x.ok || x.ok(g, u)).map((x) => x.is)) : fx;
}

// ---------- Tabellone ----------

/** Gli effetti dell'Imprevisto di un rione, se valgono: scoperto, rione non distrutto né senza effetti. */
export function threatFx(g: G, zone: number): ThreatFx | null {
  const s = g.s;
  if (zone < 0 || zone >= CONFIG.zones || !s.revealed[zone]) return null;
  const zs = s.zones[zone];
  if (zs.destroyed || zs.silenced) return null;
  const t = s.threats[zone];
  return (t && g.db.threatFx?.[t.id]) ?? null;
}

const printedTalent = (g: G, u: Unit, a: Ability): boolean => !!u.code && !!g.db.cards[u.code]?.talents.includes(a);

/** La carta in gioco ha questo talento? Quelli scritti, più quelli dati e meno quelli tolti dagli effetti. */
export function hasTalent(g: G, u: Unit, a: Ability): boolean {
  if (!u.code) return false;
  // Dato o tolto «finché…»: vince l'ultimo.
  const h = heldNow(g, u, `tal:${a}`);
  if (h) return h.n > 0;
  const v = u.data[`tl_${a}`];
  return v ? v > 0 : printedTalent(g, u, a);
}

/** Che cosa hanno fatto gli effetti a un talento di una carta in gioco: 1 dato, −1 tolto, 0 com'è scritto. */
export function talentMod(g: G, u: Unit, a: Ability): 1 | -1 | 0 {
  const has = hasTalent(g, u, a);
  return has === printedTalent(g, u, a) ? 0 : has ? 1 : -1;
}

/** Dà o toglie un talento a una carta in gioco (finché resta in gioco). Dice se è cambiato qualcosa. */
export function setTalent(g: G, u: Unit, a: Ability, on: boolean): boolean {
  if (!u.code || !inPlay(g, u) || shielded(g, u) || hasTalent(g, u, a) === on) return false;
  u.data[`tl_${a}`] = on ? 1 : -1;
  noteTouched(g, u.side, u.code, u);
  return true;
}

/** Il primo talento di una carta: il principale fra quelli scritti, poi quelli dati dagli effetti (null se non ne ha). */
export function mainTalent(g: G, u: Unit): Ability | null {
  if (!u.code || !g.db.cards[u.code]) return null;
  return [...g.db.cards[u.code].talents, ...ABILITIES].find((a) => hasTalent(g, u, a)) ?? null;
}

/** Mentre si chiede a una carta se cambia l'affinità di un'altra: le sue condizioni guardano l'affinità normale (niente giri in tondo). */
let affinityDepth = 0;

/** Le carte in gioco che cambiano l'affinità: 0 non conta, 2 vale doppio, 1 normale. «Non conta» vince; due «doppio» non fanno ×4. */
function affinityFx(g: G, u: Unit): number {
  if (affinityDepth > 0) return 1;
  affinityDepth++;
  try {
    let m = 1;
    const alone = isUntouchable(g, u);
    for (const p of g.s.units) {
      if (alone && p !== u) continue;
      const r = fxOf(g, p)?.affinity?.(g, p, u);
      if (r === 0) return 0;
      if (r === 2) m = 2;
    }
    return m;
  } finally {
    affinityDepth--;
  }
}

export function affinityOf(g: G, u: Unit): number {
  if (!u.code || !g.s.revealed[u.zone]) return 0;
  const threat = g.s.threats[u.zone];
  if (!threat || !g.db.cards[u.code]) return 0;
  const mult = isUntouchable(g, u) ? 1 : (threatFx(g, u.zone)?.affinityMult ?? 1);
  if (mult === 0) return 0;
  let n = 0;
  for (const a of threat.abilities) if (hasTalent(g, u, a)) n += CONFIG.affinity.perTalent;
  if (n === 0) return 0;
  const fx = affinityFx(g, u);
  return Math.min(n, CONFIG.affinity.max) * (fx === 0 ? 0 : Math.max(mult, fx));
}

/** Presenza base: scritta + bonus permanenti + affinità (le carte a Presenza fissa usano solo la scritta). */
export function baseOf(g: G, u: Unit): number {
  const fx = fxOf(g, u);
  if (fx?.fixed && flagsOn(g, u, fx)) return u.base;
  return u.base + u.bonus + affinityOf(g, u);
}

/** Totali senza gli effetti «Sempre»: servono a «se stai vincendo» e ai conteggi, così niente si insegue. */
export function baseTotals(g: G): number[][] {
  const t = Array.from({ length: CONFIG.zones }, () => [0, 0]);
  for (const u of g.s.units) t[u.zone][u.side] += u.data.neg ? baseOf(g, u) : Math.max(0, baseOf(g, u));
  applyFrozen(g, t);
  return t;
}

/** Il totale fermato vince su tutto il resto (tranne un rione distrutto). */
function applyFrozen(g: G, totals: number[][]) {
  for (let z = 0; z < CONFIG.zones; z++) {
    const fr = g.s.zones[z].frozen;
    if (!fr || g.s.zones[z].destroyed) continue;
    for (const side of [0, 1] as Side[]) {
      const v = fr[side];
      if (v !== null && v !== undefined) totals[z][side] = v;
    }
  }
}

/** Ferma il totale di un lato in un rione al valore di adesso: da lì in poi non cambia più. */
export function freezeTotal(g: G, z: number, side: Side, by?: Unit): boolean {
  const slot = g.s.zones[z];
  if (!slot || slot.destroyed) return false;
  const v = computeBoard(g).totals[z][side];
  slot.frozen = slot.frozen ?? [null, null];
  slot.frozen[side] = v;
  log(g, `${by ? '{0}: i' : 'I'}l totale di ${sideName(side)} nel ${zoneName(z)} resta fermo a ${v}.`, by ? [by] : undefined, side);
  return true;
}

export function baseLeaders(g: G): (Side | null)[] {
  const rules = zoneRules(g);
  return baseTotals(g).map((t, z) => {
    if (g.s.zones[z].destroyed) return null;
    const d = marginIn(rules, z, 0, t);
    return d > 0 ? 0 : d < 0 ? 1 : null;
  });
}

// ---------- Regole dei rioni ----------

export interface ZoneRules {
  /** Il rione lo vince chi ha meno Influenza. */
  low: boolean[];
  /** Quanto vale il rione nel conto finale: 1, oppure 2. */
  worth: number[];
}

/** Mentre si leggono le regole, chi chiede «sto vincendo?» le ignora: così una regola con una condizione non si insegue. */
let readingRules = false;

/** Le regole dei rioni date dalle carte in gioco e dagli Imprevisti scoperti (undefined: nessuna). Due uguali non si sommano. */
export function zoneRules(g: G): ZoneRules | undefined {
  if (!g.db.zoneRules || readingRules) return undefined;
  readingRules = true;
  try {
    let out: ZoneRules | undefined;
    const set = (z: number, rule: 'low' | 'double') => {
      if (z < 0 || z >= CONFIG.zones || g.s.zones[z].destroyed) return;
      out ??= { low: g.s.zones.map(() => false), worth: g.s.zones.map(() => 1) };
      if (rule === 'low') out.low[z] = true;
      else out.worth[z] = 2;
    };
    for (const u of g.s.units) fxOf(g, u)?.zoneRule?.(g, u, set);
    for (let z = 0; z < CONFIG.zones; z++) {
      for (const r of threatFx(g, z)?.rules ?? []) set(z, r);
    }
    return out;
  } finally {
    readingRules = false;
  }
}

/** Di quanto è avanti quel lato in un rione: con «vince chi ha meno» i segni si scambiano. */
export function marginIn(rules: ZoneRules | undefined, z: number, side: Side, t: readonly number[]): number {
  const d = t[side] - t[other(side)];
  return rules?.low[z] ? -d : d;
}

export interface BoardInfo {
  base: Map<number, number>;
  pres: Map<number, number>;
  totals: number[][];
  leader: (Side | null)[];
  /** Le regole dei rioni, se ce n'è almeno una. */
  rules?: ZoneRules;
}

export function applyLossGuards(g: G, target: Unit, delta: number, by: Side | null): number {
  let d = delta;
  if (heldSafe(g, target, 'loss', by)) return 0;
  const alone = isUntouchable(g, target);
  for (const p of g.s.units) {
    if (alone && p !== target) continue;
    const fx = fxOf(g, p);
    if (fx?.guardLoss) d = fx.guardLoss(g, p, target, d, by);
    if (d >= 0) return 0;
  }
  return d;
}

/** Una regola «Sempre» trattiene la carta nel suo rione: se ne va solo spostandosi. */
export function anchored(g: G, u: Unit): boolean {
  const alone = isUntouchable(g, u);
  for (const p of g.s.units) {
    if (alone && p !== u) continue;
    if (fxOf(g, p)?.anchors?.(g, p, u)) {
      log(g, `{0} resta nel ${zoneName(u.zone)}: da lì si esce solo spostandosi (${p.name}).`, [u]);
      return true;
    }
  }
  return false;
}

/** La carta che impedisce all'«All'arrivo» di quella carta di scattare, se c'è. */
export function arriveStopper(g: G, u: Unit): Unit | null {
  if (isUntouchable(g, u)) return null;
  for (const p of g.s.units) if (p !== u && fxOf(g, p)?.stopsArrive?.(g, p, u)) return p;
  return null;
}

/** «Raddoppia»: gli aumenti di quella carta (o delle altre carte di quel lato), o le riduzioni alle carte avversarie, valgono doppio (mai ×4). */
export function ampFactor(g: G, t: Unit, d: number): number {
  if (d === 0) return 1;
  const alone = isUntouchable(g, t);
  for (const p of g.s.units) {
    if (alone && p !== t) continue;
    const fx = fxOf(g, p);
    const a = fx?.amplify;
    if (!a || !flagsOn(g, p, fx)) continue;
    if (d > 0 && ((a === 'self_gain' && p === t) || (a === 'own_gain' && p !== t && p.side === t.side))) return 2;
    if (d < 0 && a === 'foe_loss' && p.side !== t.side) return 2;
  }
  return 1;
}

export function isGuarded(g: G, action: GuardAction, target: Unit, by: Side | null): boolean {
  if (heldSafe(g, target, action, by)) return true;
  const alone = isUntouchable(g, target);
  for (const p of g.s.units) {
    if (alone && p !== target) continue;
    const fx = fxOf(g, p);
    if (fx?.guard?.(g, p, action, target, by)) return true;
  }
  return false;
}

/** Mentre si calcola il tabellone: chi guarda l'Influenza di una carta usa quella di base (senza i «Sempre»), così il calcolo non gira in tondo. */
let boardDepth = 0;

/** L'Influenza di una carta per i filtri: quella che si vede, o quella di base mentre si sta calcolando il tabellone. */
export function seenPresence(g: G, u: Unit): number {
  return boardDepth > 0 ? baseOf(g, u) : presenceOf(g, u);
}

export function computeBoard(g: G): BoardInfo {
  boardDepth++;
  try {
    return boardOf(g);
  } finally {
    boardDepth--;
  }
}

function boardOf(g: G): BoardInfo {
  const s = g.s;
  const base = new Map<number, number>();
  for (const u of s.units) base.set(u.uid, baseOf(g, u));

  // Contributi «Sempre»: leggono solo le Presenze base.
  const contrib = new Map<number, number>();
  // Raddoppiati da una carta vicina con «raddoppia i Sempre», oppure dal segno «doppio» (mai ×4).
  const ongoingMult = (src: Unit) => {
    const alone = isUntouchable(g, src);
    const doubled = s.units.some((o) => {
      if (alone || o === src || o.side !== src.side || o.zone !== src.zone) return false;
      const ofx = fxOf(g, o);
      return !!ofx?.doublesOngoing && !!flagsNow(g, o, ofx)?.doublesOngoing;
    });
    return doubled || src.data.doubled ? 2 : 1;
  };
  for (const src of s.units) {
    const fx = fxOf(g, src);
    if (!fx?.ongoing) continue;
    const mult = ongoingMult(src);
    fx.ongoing(g, src, (t, delta) => {
      if (t !== src && isUntouchable(g, t)) return;
      let d = delta * mult;
      d *= ampFactor(g, t, d);
      if (d < 0) d = applyLossGuards(g, t, d, src.side);
      if (d !== 0) contrib.set(t.uid, (contrib.get(t.uid) ?? 0) + d);
    });
  }

  // Influenza data o tolta «finché…»: conta solo adesso che la condizione è vera (i raddoppi dei «Sempre» no).
  for (const u of s.units) {
    if (!u.held) continue;
    for (const h of u.held) {
      if (h.k) continue;
      const src = heldOn(g, h);
      if (!src || (src !== u && isUntouchable(g, u))) continue;
      let d = h.n * ampFactor(g, u, h.n);
      if (d < 0) d = applyLossGuards(g, u, d, src.side);
      if (d !== 0) contrib.set(u.uid, (contrib.get(u.uid) ?? 0) + d);
    }
  }

  // Gli Imprevisti scoperti: valgono come un «Sempre» per tutte e due le parti.
  for (let z = 0; z < CONFIG.zones; z++) {
    const tf = threatFx(g, z);
    if (!tf?.pres) continue;
    for (const u of unitsIn(g, z)) {
      if (isUntouchable(g, u)) continue;
      let d = tf.pres(g, z, u);
      if (d < 0) d = applyLossGuards(g, u, d, null);
      if (d !== 0) contrib.set(u.uid, (contrib.get(u.uid) ?? 0) + d);
    }
  }

  const pres = new Map<number, number>();
  for (const u of s.units) pres.set(u.uid, (base.get(u.uid) ?? 0) + (contrib.get(u.uid) ?? 0));

  // Tetti e azzeramenti.
  for (const src of s.units) {
    const all = fxOf(g, src);
    const fx = all && (all.nullifies || all.capOpponents !== undefined) ? flagsNow(g, src, all) : null;
    if (!fx) continue;
    if (fx.capOpponents !== undefined) {
      for (const t of unitsIn(g, src.zone, other(src.side))) {
        if (isUntouchable(g, t)) continue;
        pres.set(t.uid, Math.min(pres.get(t.uid) ?? 0, fx.capOpponents));
      }
    }
    if (fx.nullifies) {
      for (const t of unitsIn(g, src.zone)) {
        if (t !== src && isUntouchable(g, t)) continue;
        if (fx.nullifies === 'all' || t.side !== src.side) pres.set(t.uid, 0);
      }
    }
  }
  // Mai sotto 0, tranne le carte con l'Influenza invertita.
  for (const u of s.units) pres.set(u.uid, u.data.neg ? (pres.get(u.uid) ?? 0) : Math.max(0, pres.get(u.uid) ?? 0));

  const totals = Array.from({ length: CONFIG.zones }, () => [0, 0]);
  for (const u of s.units) totals[u.zone][u.side] += pres.get(u.uid) ?? 0;

  for (const src of s.units) {
    const fx = fxOf(g, src);
    if (!fx?.zoneBonus) continue;
    // Anche i «Sempre» sul totale di un rione contano doppio (i raddoppi del totale no: mai ×4).
    const mult = ongoingMult(src);
    fx.zoneBonus(g, src, (z, side, d) => {
      if (z >= 0 && z < CONFIG.zones) totals[z][side] += d * mult;
    });
  }
  for (let z = 0; z < CONFIG.zones; z++) {
    const tf = threatFx(g, z);
    if (tf?.total) for (const side of [0, 1] as Side[]) totals[z][side] += tf.total(g, z, side);
  }
  const factors = Array.from({ length: CONFIG.zones }, () => [1, 1]);
  for (const src of s.units) {
    const fx = fxOf(g, src);
    fx?.zoneScale?.(g, src, (z, side, f) => {
      if (z >= 0 && z < CONFIG.zones) factors[z][side] *= f;
    });
  }
  for (let z = 0; z < CONFIG.zones; z++) {
    for (const side of [0, 1] as Side[]) {
      totals[z][side] = Math.floor(Math.max(0, totals[z][side]) * factors[z][side]);
      if (s.zones[z].destroyed) totals[z][side] = 0;
    }
  }
  // «La tua Influenza totale si divide in parti uguali fra i rioni» (quello che avanza va prima al centro).
  for (const side of [0, 1] as Side[]) {
    const split = s.units.some((p) => {
      if (p.side !== side) return false;
      const fx = fxOf(g, p);
      return !!fx?.splitTotal && flagsOn(g, p, fx);
    });
    if (!split) continue;
    const alive = [1, 0, 2].filter((z) => z < CONFIG.zones && !s.zones[z].destroyed);
    if (alive.length === 0) continue;
    const sum = alive.reduce((a, z) => a + totals[z][side], 0);
    const each = Math.floor(sum / alive.length);
    alive.forEach((z, i) => (totals[z][side] = each + (i < sum - each * alive.length ? 1 : 0)));
  }
  applyFrozen(g, totals);

  const rules = zoneRules(g);
  const leader = totals.map((t, z): Side | null => {
    if (s.zones[z].destroyed) return null;
    const d = marginIn(rules, z, 0, t);
    if (d > 0) return 0;
    if (d < 0) return 1;
    for (const u of s.units) {
      const fx = fxOf(g, u);
      const r = fx?.tieBreak?.(g, u, z);
      if (r !== undefined && r !== null) return r;
    }
    return threatFx(g, z)?.tie?.(g, z) ?? null;
  });

  return { base, pres, totals, leader, ...(rules ? { rules } : {}) };
}

export function presenceOf(g: G, u: Unit, board?: BoardInfo): number {
  return (board ?? computeBoard(g)).pres.get(u.uid) ?? 0;
}

export function leadCount(board: BoardInfo, side: Side): number {
  return board.leader.filter((l) => l === side).length;
}

/** Quanto valgono i rioni che quel lato sta vincendo (uno che «vale doppio» conta 2). */
export function leadWorth(board: BoardInfo, side: Side): number {
  return board.leader.reduce<number>((a, l, z) => a + (l === side ? (board.rules?.worth[z] ?? 1) : 0), 0);
}

/** Con quanto si vince la partita: più della metà di quello che valgono i rioni (2 su 3, di solito). */
export const worthNeeded = (board: BoardInfo): number => Math.floor((board.rules?.worth ?? board.leader.map(() => 1)).reduce((a, b) => a + b, 0) / 2) + 1;

// ---------- Eventi ----------

function deliver(g: G, u: Unit, ev: Ev) {
  const fx = fxOf(g, u);
  if (!fx?.react) return;
  if (g.rt.reacting.has(u.uid)) return; // una carta non reagisce dentro la propria reazione
  // Una carta intoccabile non si vede: quello che le succede lo sente solo lei.
  if (!canHear(g, u.uid, ev)) return;
  g.rt.reacting.add(u.uid);
  try {
    fx.react(g, u, ev);
  } finally {
    g.rt.reacting.delete(u.uid);
  }
}

/** Chi ascolta può accorgersi dell'evento? No, se riguarda una carta intoccabile (tranne lei). */
function canHear(g: G, uid: number, ev: Ev): boolean {
  if (!g.db.untouchable?.size) return true;
  return ![ev.unit, ev.other].some((x) => x && x.uid !== uid && isUntouchable(g, x));
}

/** L'Imprevisto di un rione reagisce a una carta eliminata o spostata lì (non a quello che succede mentre reagisce lui). */
function threatReacts(g: G, what: 'moved' | 'eliminated', zone: number, u: Unit) {
  const run = threatFx(g, zone)?.[what];
  if (!run || g.rt.threatOn?.has(zone) || isUntouchable(g, u)) return;
  const on = (g.rt.threatOn ??= new Set());
  on.add(zone);
  try {
    asThreat(g, () => run(g, zone, u));
  } finally {
    on.delete(zone);
  }
}

export function emit(g: G, ev: Ev) {
  const rt = g.rt;
  // Una carta che entra può riempire i posti di quel lato: conta per «hai riempito un rione N volte».
  if ((ev.type === 'arrived' || ev.type === 'moved' || ev.type === 'side_changed') && ev.unit) noteFill(g, ev.unit);
  if (rt.frames && !rt.quiet && !UNSEEN_EVS.has(ev.type))
    (rt.fxEvs ??= []).push({
      type: ev.type,
      uid: ev.unit?.uid,
      side: ev.side ?? ev.unit?.side,
      zone: ev.zone ?? ev.unit?.zone,
      from: ev.from,
      to: ev.to,
      amount: ev.unveiled ? ev.pres : ev.amount,
      played: ev.played,
      hid: ev.hid,
      other: ev.other?.uid,
      code: ev.type === 'discarded' ? ev.code : ev.unveiled ? (ev.unit?.code ?? undefined) : undefined,
      fromWhere: ev.fromWhere,
    });
  if (rt.trace && rt.depth === rt.traceDepth) rt.trace.push(ev);
  if (rt.depth >= CONFIG.reactionDepth) return;
  const isGain = ev.type === 'gained' || ev.type === 'lost';
  // I guadagni nati dentro una reazione a un guadagno non ne avviano altre.
  if (isGain && rt.gainDepth > 0) return;
  rt.depth++;
  if (isGain) rt.gainDepth++;
  try {
    const listeners = g.s.units.slice();
    for (const u of listeners) {
      if (g.s.units.includes(u)) deliver(g, u, ev);
    }
    const come = ev.type === 'arrived' && ev.unit && g.s.units.includes(ev.unit) && !isUntouchable(g, ev.unit) ? ev.unit : null;
    if (come) asThreat(g, () => threatFx(g, come.zone)?.arrive?.(g, come.zone, come, !!ev.played));
    if ((ev.type === 'moved' || ev.type === 'eliminated') && ev.unit && ev.zone !== undefined) threatReacts(g, ev.type, ev.zone, ev.unit);
    const subject = ev.unit;
    if (
      subject &&
      !g.s.units.includes(subject) &&
      !listeners.includes(subject) &&
      (ev.type === 'eliminated' || ev.type === 'returned' || ev.type === 'exiled')
    ) {
      deliver(g, subject, ev);
    }
    // La carta che si è unita a un'altra non è più in gioco, ma sente l'unione.
    if (ev.type === 'fused' && ev.other && !g.s.units.includes(ev.other)) deliver(g, ev.other, ev);
    if (canHear(g, -1, ev)) deliverHidden(g, ev);
  } finally {
    rt.depth--;
    if (isGain) rt.gainDepth--;
  }
}

// ---------- Azioni ----------

export function newId(g: G): number {
  return g.s.nextId++;
}

/** Quel lato ha riempito tutti i posti del rione di questa carta: si conta ogni volta che succede. */
export function noteFill(g: G, u: Unit) {
  if (!inPlay(g, u) || g.s.zones[u.zone]?.destroyed || freeSlots(g, u.side, u.zone) > 0) return;
  const sd = g.s.sides[u.side];
  sd.fills = (sd.fills ?? 0) + 1;
}

function removeUnit(g: G, u: Unit) {
  const i = g.s.units.indexOf(u);
  if (i >= 0) g.s.units.splice(i, 1);
}

export function changePresence(g: G, u: Unit, delta: number, by: Side | null): number {
  if (!inPlay(g, u) || delta === 0 || shielded(g, u)) return 0;
  let d = delta * ampFactor(g, u, delta);
  if (d < 0) d = applyLossGuards(g, u, d, by);
  if (d === 0) return 0;
  if (d < 0 && u.data.shield) return absorb(g, u, by);
  u.bonus += d;
  if (d < 0) u.data.hit = 1;
  if (d < 0) g.s.lostAll = (g.s.lostAll ?? 0) - d;
  if (d < 0 && by !== null && by !== u.side) g.s.sides[by].inflicted = (g.s.sides[by].inflicted ?? 0) - d;
  emit(g, { type: d > 0 ? 'gained' : 'lost', unit: u, amount: Math.abs(d), by, zone: u.zone, side: u.side });
  return d;
}

/** Chi dà quell'effetto «finché…», se adesso conta: è in gioco, ha ancora il suo effetto e la condizione è vera. */
export function heldOn(g: G, h: Held): Unit | null {
  const src = g.s.units.find((x) => x.uid === h.by);
  if (!src || src.silenced || (g.s.zones[src.zone]?.silenced && !isUntouchable(g, src))) return null;
  // Due carte che si tolgono l'effetto a vicenda «finché…» restano senza tutte e due.
  if (h.k !== 'mute' && src.held && heldMute(g, src)) return null;
  if (h.c === 'always') return src;
  if (!h.k || g.rt.holding) return g.db.cond?.(g, src, h.c) ? src : null;
  // La condizione si guarda com'è la partita senza questi effetti: così non gira in tondo.
  g.rt.holding = true;
  try {
    return g.db.cond?.(g, src, h.c) ? src : null;
  } finally {
    g.rt.holding = false;
  }
}

/** Vale adesso? Fino a un turno preciso, oppure finché chi lo dà è in gioco e la condizione è vera. */
export const holds = (g: G, h: Held): boolean => (h.until !== undefined ? g.s.turn <= h.until : !!heldOn(g, h));

/** L'effetto «finché…» di quel tipo che vale adesso su una carta in gioco (l'ultimo arrivato). */
function heldNow(g: G, u: Unit, k: string): Held | null {
  if (!u.held || g.rt.holding) return null;
  for (let i = u.held.length - 1; i >= 0; i--) {
    const h = u.held[i];
    if (h.k === k && (h.by === u.uid || !isUntouchable(g, u)) && holds(g, h)) return h;
  }
  return null;
}
/** Una carta in gioco adesso è senza effetto per colpa di un «finché…»? */
export const heldMute = (g: G, u: Unit): boolean => !!heldNow(g, u, 'mute');
/** È senza effetto, per sempre, per un po' o «finché…» (il rione senza effetti si guarda a parte). */
export const isMuted = (g: G, u: Unit): boolean => u.silenced || heldMute(g, u);
/** Spostabile «finché…». */
export const heldMove = (g: G, u: Unit): boolean => !!heldNow(g, u, 'move');

/** «Protegge una carta»: che cosa non le può succedere. */
const SAFE_FROM: Record<string, readonly string[]> = {
  loss: ['loss'],
  eliminate: ['eliminate', 'exile'],
  destroy: ['eliminate'],
  move: ['move', 'control'],
  all: ['loss', 'eliminate', 'exile', 'move', 'control'],
  silence: ['silence'],
};
function heldSafe(g: G, u: Unit, action: GuardAction | 'loss', by: Side | null): boolean {
  if (!u.held || g.rt.holding) return false;
  return u.held.some((h) => {
    const [k, from, who] = h.k?.split(':') ?? [];
    return k === 'safe' && !!SAFE_FROM[from]?.includes(action) && (who === 'any' || by !== u.side) && holds(g, h);
  });
}

/** Il testo del registro: finché la carta che lo dà è in gioco, o finché vale la sua condizione. */
const untilText = (c: string) => `finché ${c === 'always' ? '{1} è in gioco' : 'vale la condizione di {1}'}`;

/**
 * Dà a una carta in gioco un effetto «finché…» (vedi `Held.k`), o fino alla fine del turno `until`.
 * Dice se è cambiato qualcosa; what: come si legge nel registro («{0} è Spostabile»).
 */
export function holdOn(g: G, u: Unit, h: Held, what: string): boolean {
  const from = findUnit(g, h.by);
  if (!inPlay(g, u) || shielded(g, u) || (h.until === undefined && !from)) return false;
  const list = (u.held ??= []);
  const same = list.find((x) => x.by === h.by && x.c === h.c && x.k === h.k && (x.until === undefined) === (h.until === undefined));
  if (same) {
    if (same.n === h.n && (h.until === undefined || same.until! >= h.until)) return false;
    list.splice(list.indexOf(same), 1);
  }
  list.push({ ...h });
  if (h.until === undefined) log(g, `${what} ${untilText(h.c)}.`, [u, from!]);
  else log(g, `${what}${h.until >= FOREVER ? ' per il resto della partita' : ` fino alla fine del turno ${h.until}`}.`, [u]);
  noteTouched(g, u.side, u.code ?? '', u);
  return true;
}
/** «Per il resto della partita» in un effetto con una scadenza. */
export const FOREVER = 99;

/** Una carta resta senza effetto «finché…»: chi reagisce a «perde l'effetto» se ne accorge solo se adesso conta. */
export function holdMute(g: G, u: Unit, src: Unit, c: string) {
  if (!u.code || !inPlay(g, u) || shielded(g, u) || (u.silenced && u.data.muteEnd === undefined)) return;
  if (isGuarded(g, 'silence', u, src.side)) {
    log(g, '{0} non può perdere l\'effetto.', [u]);
    return;
  }
  const had = isMuted(g, u);
  if (!holdOn(g, u, { by: src.uid, n: 1, c, k: 'mute' }, '{0} resta senza effetto') || had || !isMuted(g, u)) return;
  emit(g, { type: 'silenced', unit: u, zone: u.zone, side: u.side, by: src.side });
  textChanged(g, u, src.side);
}

/** Una carta in mano costa di più o di meno «finché…». */
export function holdCost(g: G, side: Side, hc: HandCard, n: number, src: Unit, c: string): boolean {
  const from = findUnit(g, src.uid);
  if (!from || n === 0 || shieldedHand(g, side, hc)) return false;
  const list = (hc.held ??= []);
  const same = list.find((h) => h.by === src.uid && h.c === c);
  if (same) same.n += n;
  else list.push({ by: src.uid, n, c, k: 'cost' });
  noteTouched(g, side, hc.code);
  return true;
}

/** Dà (o toglie) Influenza a una carta finché src è in gioco e la condizione è vera. Più volte dalla stessa carta si somma. */
export function holdPresence(g: G, u: Unit, delta: number, src: Unit, c: string): boolean {
  const from = findUnit(g, src.uid);
  if (!from || !inPlay(g, from) || !inPlay(g, u) || delta === 0 || shielded(g, u)) return false;
  const list = (u.held ??= []);
  const same = list.find((h) => !h.k && h.by === src.uid && h.c === c);
  if (same) same.n += delta;
  else list.push({ by: src.uid, n: delta, c });
  log(g, `{0}: ${delta > 0 ? '+' : '−'}${Math.abs(delta)} Influenza ${untilText(c)}.`, [u, from]);
  noteTouched(g, u.side, u.code ?? '', u);
  return true;
}

/** Uno Scudo assorbe tutta la perdita e si consuma. Per chi la voleva dare non è successo niente («se lo fai» no). */
function absorb(g: G, u: Unit, by: Side | null): 0 {
  u.data.shield--;
  if (u.data.shield <= 0) delete u.data.shield;
  log(g, '{0}: lo Scudo assorbe la perdita.', [u]);
  const rt = g.rt;
  const trace = rt.trace;
  rt.trace = null;
  try {
    emit(g, { type: 'shielded', unit: u, zone: u.zone, side: u.side, by });
  } finally {
    rt.trace = trace;
  }
  rt.spared = true;
  return 0;
}

/** Quanti Scudi può avere una carta insieme. */
export const MAX_SHIELDS = 5;
/** Dà n Scudi a una carta in gioco. */
export function addShield(g: G, u: Unit, n: number): boolean {
  if (!inPlay(g, u) || shielded(g, u)) return false;
  const had = u.data.shield ?? 0;
  if (had >= MAX_SHIELDS) return false;
  u.data.shield = Math.min(MAX_SHIELDS, had + n);
  log(g, `{0} prende ${n === 1 ? 'uno Scudo' : `${n} Scudi`}.`, [u]);
  noteTouched(g, u.side, u.code ?? '', u);
  return true;
}

/**
 * I due giocatori si scambiano le mani: tutte le carte, oppure n a caso per uno. Le carte tengono le loro modifiche;
 * quelle intoccabili restano dove sono, e nessuna mano supera il massimo.
 */
export function swapHands(g: G, self: Unit, n: number | 'all'): boolean {
  if (handLocked(g)) return false;
  const free = ([0, 1] as Side[]).map((sd) => {
    const list = g.s.sides[sd].hand.filter((h) => !shieldedHand(g, sd, h));
    return n === 'all' ? list : shuffleInPlace(g, list).slice(0, n);
  });
  // Con «n a caso» si scambiano tante carte quante ne hanno tutti e due.
  if (n !== 'all') for (const l of free) l.splice(Math.min(free[0].length, free[1].length));
  const stay = [0, 1].map((sd) => g.s.sides[sd].hand.length - free[sd].length);
  // Le carte che non ci stanno restano a chi le aveva.
  for (let k = 0; k < CONFIG.handLimit * 2; k++) {
    const over = [0, 1].find((sd) => stay[sd] + free[1 - sd].length > CONFIG.handLimit);
    if (over === undefined) break;
    free[1 - over].pop();
    stay[1 - over]++;
  }
  if (!free[0].length && !free[1].length) return false;
  for (const sd of [0, 1] as Side[]) g.s.sides[sd].hand = g.s.sides[sd].hand.filter((h) => !free[sd].includes(h));
  for (const sd of [0, 1] as Side[]) g.s.sides[sd].hand.push(...free[1 - sd]);
  log(g, n === 'all' ? '{0}: i giocatori si scambiano le mani.' : `{0}: i giocatori si scambiano ${free[0].length === 1 ? 'una carta' : `${free[0].length} carte`} della mano.`, [self]);
  for (const sd of [0, 1] as Side[]) {
    // Ognuno sa quali carte ha dato: adesso sono nella mano dell'altro.
    const gave = free[sd].map((h) => h.code);
    if (gave.length) seen(g, sd, `Ora in mano all'avversario: ${gave.map((c) => card(g, c).name).join(', ')}.`, gave);
    for (const h of free[1 - sd]) emit(g, { type: 'hand_added', side: sd, code: h.code });
  }
  return true;
}

/** Una tua carta ha rubato Influenza: la ricorda una volta sola (per la meta «N tue carte hanno rubato»). */
export function noteSteal(g: G, u: Unit) {
  const sd = g.s.sides[u.side];
  const key = u.uid >= 0 ? `u${u.uid}` : `c${u.code}`;
  const list = sd.stealers ?? (sd.stealers = []);
  if (!list.includes(key)) list.push(key);
}

/** direct: nessun'altra carta può prendere il suo posto (serve a chi il posto l'ha già preso). */
export function eliminate(g: G, u: Unit, by: Side | null, force = false, direct = false): boolean {
  if (!inPlay(g, u) || (!force && shielded(g, u))) return false;
  if (!force && isGuarded(g, 'eliminate', u, by)) {
    log(g, '{0} è protetta e non viene eliminata.', [u]);
    return false;
  }
  if (!force && anchored(g, u)) return false;
  if (!force && survives(g, u)) return false;
  const sub = force || direct ? null : standIn(g, u, by);
  if (sub) {
    log(g, '{0} prende il posto di {1}.', [sub, u]);
    eliminate(g, sub, by, false, true);
    return false;
  }
  const pres = presenceOf(g, u);
  removeUnit(g, u);
  if (u.code) {
    const sd = g.s.sides[u.owner];
    sd.eliminated.push(u.code);
    noteGone(g, u.owner, u.code);
    const ez = sd.elimZones ?? (sd.elimZones = []);
    if (!ez.includes(u.zone)) ez.push(u.zone);
  }
  if (by !== null && by !== u.side) g.s.sides[by].foesEliminated++;
  log(g, '{0} viene eliminata.', [u]);
  emit(g, { type: 'eliminated', unit: u, zone: u.zone, side: u.side, by, pres, ...srcOf(g) });
  emit(g, { type: 'left', unit: u, zone: u.zone, side: u.side, by });
  return true;
}

/** La carta che ha causato un evento, se è stata una carta. */
const srcOf = (g: G): { src?: Actor } => (actorUid(g) === undefined ? {} : { src: { uid: g.rt.actor!.uid, code: g.rt.actor!.code } });

/** «Se un'altra tua carta sta per essere eliminata, elimina questa al suo posto»: chi lo fa adesso, se c'è (la prima arrivata). */
function standIn(g: G, u: Unit, by: Side | null): Unit | null {
  // Una carta intoccabile non la vede nessuno, nemmeno per salvarla.
  if (isUntouchable(g, u)) return null;
  for (const p of g.s.units) {
    if (p === u || p.side !== u.side) continue;
    const all = fxOf(g, p);
    const fx = all?.standIn ? flagsNow(g, p, all) : null;
    if (!fx?.standIn || (fx.standIn === 'here' && p.zone !== u.zone)) continue;
    if (!shielded(g, p) && !isGuarded(g, 'eliminate', p, by)) return p;
  }
  return null;
}

/** «La prima volta che sta per essere eliminata, resta in gioco e ottiene +N»: si è salvata? */
function survives(g: G, u: Unit): boolean {
  const fx = fxOf(g, u);
  const sv = fx?.survive && flagsNow(g, u, fx)?.survive;
  if (!sv || (u.data.survived ?? 0) >= sv.n) return false;
  u.data.survived = (u.data.survived ?? 0) + 1;
  log(g, '{0} stava per essere eliminata, ma resta in gioco.', [u]);
  // Per chi voleva eliminarla non è successo niente: «se lo fai» no, «altrimenti» sì.
  const rt = g.rt;
  const trace = rt.trace;
  rt.trace = null;
  try {
    changePresence(g, u, sv.gain, u.side);
  } finally {
    rt.trace = trace;
  }
  rt.spared = true;
  return true;
}

/**
 * Elimina una carta giocata e non ancora svelata: non entra in gioco, il suo «All'arrivo» non scatta. Per chi guarda le
 * eliminazioni (anche il suo «Quando viene eliminata») è una carta eliminata come le altre, con l'Influenza che avrebbe avuto.
 */
export function eliminatePending(g: G, side: Side, i: number, by: Side | null): boolean {
  const list = g.rt.pending?.[side];
  const p = list?.[i];
  if (!list || !p) return false;
  list.splice(i, 1);
  const sd = g.s.sides[side];
  const code = p.hc.code;
  const c = card(g, code);
  const u = makeUnit(g, side, p.zone, code, c.name, c.kind === 'event' ? 0 : c.presence + p.hc.presMod);
  u.costMod = p.hc.costMod;
  if (p.hc.created) u.data.created = 1;
  if (p.hc.muted) u.silenced = true;
  if (p.hc.textOf) u.text = p.hc.textOf;
  if (p.hc.extra) u.extra = [...p.hc.extra];
  sd.eliminated.push(code);
  noteGone(g, side, code);
  const ez = sd.elimZones ?? (sd.elimZones = []);
  if (!ez.includes(p.zone)) ez.push(p.zone);
  if (by !== null && by !== side) g.s.sides[by].foesEliminated++;
  log(g, `{0} viene eliminata prima di essere svelata nel ${zoneName(p.zone)}.`, [u], side);
  emit(g, { type: 'eliminated', unit: u, zone: p.zone, side, by, pres: u.base, unveiled: true, ...srcOf(g) });
  return true;
}

export function exile(g: G, u: Unit, by: Side | null): boolean {
  if (!inPlay(g, u) || shielded(g, u)) return false;
  if (isGuarded(g, 'exile', u, by)) {
    log(g, '{0} è protetta e non viene esiliata.', [u]);
    return false;
  }
  if (anchored(g, u)) return false;
  removeUnit(g, u);
  if (u.code) g.s.sides[u.owner].exiled.push(u.code);
  log(g, '{0} viene esiliata.', [u]);
  emit(g, { type: 'exiled', unit: u, zone: u.zone, side: u.side, by });
  emit(g, { type: 'left', unit: u, zone: u.zone, side: u.side, by });
  return true;
}

export function canMoveInto(g: G, u: Unit, to: number, by: Side | null): boolean {
  if (to === u.zone || to < 0 || to >= CONFIG.zones) return false;
  if (g.s.zones[to].destroyed) return false;
  if (freeSlots(g, u.side, to) < sizeOf(u)) return false;
  // «Si gioca e si sposta ovunque»: contano solo i posti liberi. Una carta intoccabile non la ferma nessun effetto.
  if (fxOf(g, u)?.freeSelf || isUntouchable(g, u)) return true;
  if (threatFx(g, u.zone)?.pins || threatFx(g, to)?.pins) return false;
  for (const p of g.s.units) {
    const fx = fxOf(g, p);
    if (fx?.pins?.(g, p, u)) return false;
    if (!fx?.playRule) continue;
    // «Chiude il rione all'avversario» vale anche per gli spostamenti mossi dall'avversario.
    if (p.zone === to && p.side !== u.side && by === u.side) {
      const r = fx.playRule(g, p, u.side, to, u.code ?? '');
      if (r?.blocked && (r as { blocksMoves?: boolean }).blocksMoves) return false;
    }
  }
  return true;
}

export function moveUnit(g: G, u: Unit, to: number, by: Side | null): boolean {
  if (!inPlay(g, u) || shielded(g, u) || !canMoveInto(g, u, to, by)) return false;
  if (by !== u.side && isGuarded(g, 'move', u, by)) {
    log(g, '{0} è protetta e non si sposta.', [u]);
    return false;
  }
  const from = u.zone;
  u.zone = to;
  u.order = g.s.nextOrder++; // arriva nell'ultimo posto libero del nuovo rione
  u.data.movedAt = u.order; // per «l'ultima tua carta spostata»
  u.data.movedTurn = g.s.turn; // per «spostate in questo turno»
  u.data.moves = (u.data.moves ?? 0) + 1;
  u.data.prevZone = from; // per «nel rione da cui si era spostata»
  const sdm = g.s.sides[u.side];
  sdm.movedCount = (sdm.movedCount ?? 0) + 1;
  const mu = sdm.movedUids ?? (sdm.movedUids = []);
  if (!mu.includes(u.uid)) mu.push(u.uid);
  if (by === u.side) sdm.movedByMeTurn = g.s.turn;
  const mt = g.s.movedTurns ?? (g.s.movedTurns = []);
  if (!mt.includes(g.s.turn)) mt.push(g.s.turn);
  for (const o of g.s.units) o.data.movedSince = (o.data.movedSince ?? 0) + 1;
  log(g, `{0} si sposta dal ${zoneName(from)} al ${zoneName(to)}.`, [u]);
  emit(g, { type: 'moved', unit: u, from, to, side: u.side, by, zone: to });
  emit(g, { type: 'left', unit: u, from, to, side: u.side, by, zone: from });
  // «Quando si sposta, ottiene +N» (una volta sola).
  const mb = u.data.mvBoost;
  if (mb && inPlay(g, u)) {
    delete u.data.mvBoost;
    changePresence(g, u, mb, u.side);
  }
  return true;
}

export function zoneName(z: number): string {
  return ['rione 1', 'rione 2', 'rione 3'][z] ?? `rione ${z + 1}`;
}

/** Gli effetti «una volta per partita» già usati seguono la carta anche se torna in mano o si rigenera. */
export function usedLimits(u: Unit): { lim?: Record<string, number> } {
  const list = Object.entries(u.data).filter(([k]) => k.startsWith('lim'));
  return list.length ? { lim: Object.fromEntries(list) } : {};
}

export function returnToHand(g: G, u: Unit, by: Side | null, mods: { costMod?: number; presMod?: number } = {}): boolean {
  if (!inPlay(g, u) || shielded(g, u)) return false;
  if (anchored(g, u)) return false;
  if (!u.code) {
    removeUnit(g, u);
    log(g, '{0} torna indietro e sparisce.', [u]);
    emit(g, { type: 'left', unit: u, zone: u.zone, side: u.side, by });
    return true;
  }
  if (by !== null && by !== u.side && isGuarded(g, 'move', u, by)) {
    log(g, '{0} è protetta e resta in gioco.', [u]);
    return false;
  }
  const sd = g.s.sides[u.owner];
  if (sd.hand.length >= CONFIG.handLimit) return false;
  if (handLocked(g)) {
    log(g, '{0} non può tornare in mano: lo vieta una regola in gioco.', [u]);
    return false;
  }
  removeUnit(g, u);
  const hc: HandCard = {
    hid: newId(g),
    code: u.code,
    costMod: u.costMod + (mods.costMod ?? 0),
    presMod: mods.presMod ?? 0,
    drawnTurn: -1,
    ...usedLimits(u),
  };
  sd.hand.push(hc);
  sd.returned++;
  log(g, '{0} torna in mano.', [u]);
  emit(g, { type: 'returned', unit: u, zone: u.zone, side: u.side, by });
  emit(g, { type: 'left', unit: u, zone: u.zone, side: u.side, by });
  return true;
}

export function changeSide(g: G, u: Unit, by: Side | null): boolean {
  if (!inPlay(g, u) || shielded(g, u)) return false;
  const to = other(u.side);
  if (freeSlots(g, to, u.zone) < sizeOf(u)) return false;
  if (by !== u.side && isGuarded(g, 'control', u, by)) {
    log(g, '{0} è protetta e non cambia lato.', [u]);
    return false;
  }
  if (anchored(g, u)) return false;
  u.side = to;
  u.order = g.s.nextOrder++;
  log(g, '{0} passa dall\'altra parte.', [u]);
  emit(g, { type: 'side_changed', unit: u, zone: u.zone, side: to, by });
  return true;
}

export function transform(g: G, u: Unit, code: string, by: Side | null) {
  if (!inPlay(g, u) || shielded(g, u)) return;
  const c = card(g, code);
  u.code = code;
  u.name = c.name;
  u.base = c.presence;
  // Diventa GIGANTE solo se c'è posto anche per la sua seconda metà.
  if (sizeOfCode(g, code) === 1) delete u.data.large;
  else growLarge(g, u);
  delete u.text;
  log(g, '{0} si trasforma.', [u]);
  emit(g, { type: 'transformed', unit: u, zone: u.zone, side: u.side, by, code });
}

/** Una carta in gioco diventa GIGANTE, se ha accanto un altro posto libero. */
export function growLarge(g: G, u: Unit): boolean {
  if (!inPlay(g, u) || u.data.large || freeSlots(g, u.side, u.zone) < 1) return false;
  u.data.large = 1;
  noteFill(g, u);
  return true;
}

export function makeUnit(g: G, side: Side, zone: number, code: string | null, name: string, base: number): Unit {
  return {
    uid: newId(g),
    code,
    name,
    owner: side,
    side,
    zone,
    base,
    bonus: 0,
    order: g.s.nextOrder++,
    arrivedTurn: g.s.turn,
    silenced: false,
    costMod: 0,
    data: {
      // Una carta con l'Influenza scritta sotto 0 resta sotto 0 anche in gioco.
      ...(code && (g.db.cards[code]?.presence ?? 0) < 0 ? { neg: 1 } : {}),
      ...(code && sizeOfCode(g, code) > 1 ? { large: 1 } : {}),
    },
  };
}

/** Una regola in gioco impedisce che carte di quel lato entrino in quel rione se non giocate dalla mano? */
export function enterBlocked(g: G, side: Side, zone: number): boolean {
  for (const p of g.s.units) if (fxOf(g, p)?.blocksEnter?.(g, p, side, zone)) return true;
  return false;
}

export function addToken(g: G, side: Side, zone: number, name: string, presence: number): Unit | null {
  if (zone < 0 || zone >= CONFIG.zones || freeSlots(g, side, zone) <= 0 || enterBlocked(g, side, zone)) return null;
  const u = makeUnit(g, side, zone, null, name, presence);
  const by = actorUid(g);
  if (by !== undefined) u.data.by = by;
  g.s.units.push(u);
  log(g, `Arriva una pedina: {0} (${presence}) nel ${zoneName(zone)}.`, [u], side);
  emit(g, { type: 'arrived', unit: u, zone, side, played: false });
  return u;
}

export function putIntoPlay(
  g: G,
  side: Side,
  zone: number,
  code: string,
  runArrive: boolean,
  opts: { created?: boolean; by?: number; presMod?: number; muted?: boolean; text?: string; extra?: string[]; covered?: boolean } = {},
): Unit | null {
  if (isEventCode(g, code)) {
    // Un Evento non resta in gioco: fa il suo effetto (se l'effetto che lo mette in gioco lo permette) e va negli scarti.
    if (zone < 0 || zone >= CONFIG.zones || g.s.zones[zone].destroyed) return null;
    if (runArrive && !opts.muted) resolveEvent(g, side, zone, code, { created: opts.created, text: opts.text });
    else {
      g.s.sides[side].discard.push(code);
      log(g, `${card(g, code).name} è un Evento: senza il suo effetto va subito negli scarti.`, undefined, side);
    }
    return null;
  }
  if (zone < 0 || zone >= CONFIG.zones || freeSlots(g, side, zone) < sizeOfCode(g, code) || enterBlocked(g, side, zone)) return null;
  const c = card(g, code);
  const u = makeUnit(g, side, zone, code, c.name, c.presence + (opts.presMod ?? 0));
  if (opts.created) {
    u.data.created = 1;
    const by = opts.by ?? actorUid(g);
    if (by !== undefined && by >= 0) u.data.by = by;
  }
  if (opts.muted) u.silenced = true;
  if (opts.text) u.text = opts.text;
  if (opts.extra?.length) u.extra = [...opts.extra];
  if (opts.covered) u.data.covered = 1;
  g.s.units.push(u);
  log(g, `{0} entra in gioco nel ${zoneName(zone)}.`, [u], side);
  emit(g, { type: 'arrived', unit: u, zone, side, played: false });
  if (runArrive) {
    triggerArrive(g, u);
    emit(g, { type: 'arrive_effect', unit: u, zone, side });
  }
  return u;
}

/**
 * Fa scattare l'«All'arrivo» di una carta. Se un'altra tua carta nel rione ha «gli All'arrivo qui scattano due volte»,
 * scatta una seconda volta (mai tre, anche con più carte così). `only`: solo questo testo (preso da un'altra carta), non il suo.
 */
export function triggerArrive(g: G, u: Unit, only?: ZoneEffect | null) {
  const fx = only ?? fxOf(g, u);
  if (!fx?.arrive) return;
  const stop = arriveStopper(g, u);
  if (stop) {
    log(g, `L'«All'arrivo» di {0} non scatta: lo impedisce ${stop.name}.`, [u]);
    frame(g, u.name, { uid: u.uid, side: u.side, code: u.code, name: u.name, label: "All'arrivo", moment: 'arrive', body: `Non scatta: lo impedisce ${stop.name}.`, did: false });
    return;
  }
  fx.arrive(g, u);
  if (!inPlay(g, u)) return;
  if (arriveTwice(g, u)) {
    log(g, "L'«All'arrivo» di {0} scatta una seconda volta.", [u]);
    (only ?? fxOf(g, u))?.arrive?.(g, u);
  }
}

/** Un'altra tua carta nel rione fa scattare due volte gli «All'arrivo» qui? */
function arriveTwice(g: G, u: Unit): boolean {
  if (isUntouchable(g, u)) return false;
  return g.s.units.some((o) => {
    if (o === u || o.side !== u.side || o.zone !== u.zone) return false;
    const ofx = fxOf(g, o);
    return !!ofx?.doublesArrive && !!flagsNow(g, o, ofx)?.doublesArrive;
  });
}

export const isEventCode = (g: G, code: string | null | undefined): boolean => !!code && g.db.cards[code]?.kind === 'event';

/**
 * Un Evento: fa il suo «Quando la giochi» dal rione scelto, poi va negli scarti. Non occupa posti, non ha Influenza
 * e non resta in gioco: per i suoi effetti è una carta «fuori dal tabellone» (non si colpisce da sola).
 * Restituisce la carta (fuori gioco) che ha agito, o null se non ha potuto.
 */
export function resolveEvent(
  g: G,
  side: Side,
  zone: number,
  code: string,
  opts: { cost?: number; created?: boolean; muted?: boolean; text?: string; extra?: string[] } = {},
): Unit | null {
  if ((g.rt.eventDepth ?? 0) >= 3) return null;
  const s = g.s;
  const sd = s.sides[side];
  const c = card(g, code);
  const u = makeUnit(g, side, zone, code, c.name, 0);
  u.data.event = 1;
  u.data.cost = opts.cost ?? c.cost;
  if (opts.created) u.data.created = 1;
  if (opts.muted) u.silenced = true;
  if (opts.text) u.text = opts.text;
  if (opts.extra?.length) u.extra = [...opts.extra];
  sd.eventsPlayed = (sd.eventsPlayed ?? 0) + 1;
  log(g, `${sideName(side)}: Evento {0} nel ${zoneName(zone)}.`, [u], side);
  const shownEv = `${sideName(side)}: Evento ${c.name} nel ${zoneName(zone)}`;
  const prevShow = s.showEvent;
  s.showEvent = { side, zone, code };
  frame(g, shownEv);
  g.rt.eventDepth = (g.rt.eventDepth ?? 0) + 1;
  try {
    const fx = fxOf(g, u);
    const stop = fx?.arrive ? arriveStopper(g, u) : null;
    const no = (why: string) => frame(g, c.name, { uid: u.uid, side, code, name: c.name, label: 'Quando la giochi', moment: 'arrive', body: why, did: false });
    if (opts.muted) {
      log(g, "L'Evento {0} non ha effetto: l'ha perso in mano.", [u]);
      no("Non ha effetto: l'ha perso in mano.");
    } else if (stop) {
      log(g, `L'Evento {0} non ha effetto: lo impedisce ${stop.name}.`, [u]);
      no(`Non ha effetto: lo impedisce ${stop.name}.`);
    } else if (fx?.arrive) {
      fx.arrive(g, u);
      if (arriveTwice(g, u)) {
        log(g, "L'Evento {0} scatta una seconda volta.", [u]);
        fx.arrive(g, u);
      }
    }
  } finally {
    g.rt.eventDepth = (g.rt.eventDepth ?? 1) - 1;
  }
  sd.discard.push(code);
  frameIfChanged(g, shownEv);
  if (prevShow) s.showEvent = prevShow;
  else delete s.showEvent;
  emit(g, { type: 'event_played', unit: u, zone, side });
  return u;
}

/** Mette carte create nel mazzo: mescolate, in cima o in fondo. */
export function addToDeck(g: G, side: Side, code: string, where: 'shuffle' | 'top' | 'bottom', created = true, by = actorUid(g)) {
  const sd = g.s.sides[side];
  if (where === 'top') sd.deck.unshift(code);
  else if (where === 'bottom') sd.deck.push(code);
  else sd.deck.splice(randInt(g, sd.deck.length + 1), 0, code);
  if (created) noteCreated(g, side, code, by);
}

/** Una carta creata è finita nel mazzo: si ricorda anche chi l'ha creata. */
export function noteCreated(g: G, side: Side, code: string, by = actorUid(g)) {
  const sd = g.s.sides[side];
  sd.createdDeck.push(code);
  ((sd.createdBy ??= {})[code] ??= []).push(by ?? -1);
}

/** Una carta esce dal mazzo: se era fra le create la toglie dall'elenco e dice chi l'aveva creata (−1: non si sa), altrimenti null. */
export function takeCreated(g: G, side: Side, code: string): { by: number } | null {
  const sd = g.s.sides[side];
  const i = sd.createdDeck.indexOf(code);
  if (i < 0) return null;
  sd.createdDeck.splice(i, 1);
  const list = sd.createdBy?.[code];
  const by = list?.shift() ?? -1;
  if (list && list.length === 0) delete sd.createdBy![code];
  return { by };
}

/** Una carta in gioco torna nel mazzo del proprietario, in un punto a caso. Le pedine spariscono. */
export function returnToDeck(g: G, u: Unit, by: Side | null): boolean {
  if (!inPlay(g, u) || shielded(g, u)) return false;
  if (by !== null && by !== u.side && isGuarded(g, 'move', u, by)) {
    log(g, '{0} è protetta e resta in gioco.', [u]);
    return false;
  }
  removeUnit(g, u);
  if (u.code) addToDeck(g, u.owner, u.code, 'shuffle', !!u.data.created, u.data.by);
  log(g, u.code ? '{0} torna nel mazzo.' : '{0} torna indietro e sparisce.', [u]);
  emit(g, { type: 'left', unit: u, zone: u.zone, side: u.side, by });
  return true;
}

/** I testi in più di una carta, senza il segno dell'effetto raddoppiato («D:…»): quello vale solo per lei e non si copia. */
export const extraTexts = (u: Unit): string[] => (u.extra ?? []).filter((x) => !x.startsWith('D:'));

/**
 * Fusione: `into` prende l'Influenza di `part` (e, se richiesto, anche il suo testo); `part` esce dal gioco
 * senza essere eliminata (va fra le esiliate del proprietario e non fa scattare «Quando viene eliminata»).
 */
/** withText: 2 = prende il testo due volte (i suoi effetti contano doppio). */
export function fuseInto(g: G, into: Unit, part: Unit, withText: boolean | 2): boolean {
  if (!inPlay(g, into) || !inPlay(g, part) || into === part || shielded(g, into) || shielded(g, part)) return false;
  const gain = Math.max(0, presenceOf(g, part));
  removeUnit(g, part);
  if (part.code) g.s.sides[part.owner].exiled.push(part.code);
  const textsBefore = (into.extra ?? []).length;
  if (withText === 2 && part.code && part.code !== into.code) {
    // Due copie di ogni testo (mai più di due della stessa carta).
    const list = [...(into.extra ?? [])];
    for (const c of new Set([part.code, ...extraTexts(part)])) {
      if (c === into.code) continue;
      while (list.filter((x) => x === c).length < 2) list.push(c);
    }
    into.extra = list;
  } else if (withText && part.code && part.code !== into.code) {
    const add = [part.code, ...extraTexts(part)].filter((c) => c !== into.code && !(into.extra ?? []).includes(c));
    if (add.length) into.extra = [...(into.extra ?? []), ...add];
  }
  log(g, '{0} si unisce con {1}.', [part, into]);
  // Con una carta avversaria l'unione conta per tutti e due i lati.
  for (const side of new Set([into.side, part.side])) g.s.sides[side].fusedTurn = g.s.turn;
  emit(g, { type: 'left', unit: part, zone: part.zone, side: part.side, by: into.side });
  emit(g, { type: 'fused', unit: into, other: part, zone: into.zone, side: into.side, by: into.side, code: part.code ?? undefined });
  if (gain > 0) changePresence(g, into, gain, into.side);
  if ((into.extra ?? []).length !== textsBefore) textChanged(g, into, into.side);
  return true;
}

/**
 * Una carta appena uscita dal gioco (per esempio eliminata) si unisce con un'altra in gioco: le dà l'Influenza
 * che aveva e, se serve, il suo testo. Esce dalla partita (dalle eliminate passa alle esiliate).
 */
export function fuseGone(g: G, into: Unit, part: Unit, gain: number, withText: boolean): boolean {
  if (!inPlay(g, into) || into === part || g.s.units.includes(part) || shielded(g, into)) return false;
  if (part.code) {
    const sd = g.s.sides[part.owner];
    const i = sd.eliminated.lastIndexOf(part.code);
    if (i >= 0) {
      sd.eliminated.splice(i, 1);
      sd.exiled.push(part.code);
    }
  }
  const textsBefore = (into.extra ?? []).length;
  if (withText && part.code && part.code !== into.code) {
    const add = [part.code, ...extraTexts(part)].filter((c) => c !== into.code && !(into.extra ?? []).includes(c));
    if (add.length) into.extra = [...(into.extra ?? []), ...add];
  }
  log(g, '{0} si unisce con {1}.', [part, into]);
  // Con una carta avversaria l'unione conta per tutti e due i lati.
  for (const side of new Set([into.side, part.side])) g.s.sides[side].fusedTurn = g.s.turn;
  emit(g, { type: 'fused', unit: into, other: part, zone: into.zone, side: into.side, by: into.side, code: part.code ?? undefined });
  if (gain > 0) changePresence(g, into, gain, into.side);
  if ((into.extra ?? []).length !== textsBefore) textChanged(g, into, into.side);
  return true;
}

// ---------- «Ritardo (N)» ----------

/** Il testo che la carta ha come suo (quello di un'altra carta, se è stato sostituito). */
const ownText = (u: Unit) => u.text ?? u.code;

/** L'evento con le carte com'erano adesso: il conteggio finisce turni dopo, e intanto possono cambiare o uscire dal gioco. */
function frozenEv(ev: Ev): Ev {
  return { ...ev, ...(ev.unit ? { unit: structuredClone(ev.unit) } : {}), ...(ev.other ? { other: structuredClone(ev.other) } : {}) };
}

/** Fa partire un conteggio: l'effetto `k` di questa carta scatterà dopo n turni interi da questo. */
export function startDelay(g: G, u: Unit, k: string, n: number, ev?: Ev) {
  (g.s.delays ??= []).push({
    uid: u.uid,
    k,
    n,
    at: g.s.turn + n,
    ...(ev ? { ev: frozenEv(ev) } : {}),
    ...(inPlay(g, u) ? {} : { gone: structuredClone(u) }),
  });
}

/** Rimanda l'«All'arrivo» di una carta in gioco: scatterà (anche di nuovo) dopo n turni interi. */
export function delayArrive(g: G, u: Unit, n: number): boolean {
  if (!inPlay(g, u) || !fxOf(g, u)?.arrive) return false;
  startDelay(g, u, `@arrive:${ownText(u)}`, n);
  log(g, `L'«All'arrivo» di {0} scatterà alla fine del turno ${g.s.turn + n} (Ritardo ${n}).`, [u]);
  return true;
}

/** Che cosa farà un conteggio, se vale ancora: la carta dev'essere in gioco (se lo era) e avere ancora quel testo. */
function delayRun(g: G, d: Delay): (() => void) | null {
  const u = d.gone ?? findUnit(g, d.uid);
  if (!u) return null;
  const fx = fxOf(g, u);
  if (d.k.startsWith('@arrive:')) {
    if (!fx?.arrive || d.k !== `@arrive:${ownText(u)}`) return null;
    return () => {
      log(g, "Finisce il Ritardo di {0}: scatta il suo «All'arrivo».", [u]);
      triggerArrive(g, u);
    };
  }
  const part = fx?.delayed?.find((p) => p.k === d.k);
  if (!part) return null;
  return () => {
    const live = (x?: Unit) => (!x ? undefined : x.uid === u.uid ? u : (findUnit(g, x.uid) ?? x));
    log(g, '{0}: finisce il suo Ritardo.', [u]);
    part.run(g, u, d.ev ? { ...d.ev, ...(d.ev.unit ? { unit: live(d.ev.unit) } : {}), ...(d.ev.other ? { other: live(d.ev.other) } : {}) } : undefined);
  };
}

/**
 * Toglie i conteggi che non valgono più (testo perso o carta uscita dal gioco) e fa partire quelli delle carte in
 * gioco con un «Ritardo (N)» che non ha ancora cominciato a contare: arrivate, trasformate o con un testo nuovo.
 */
export function armDelays(g: G) {
  const s = g.s;
  // Una carta senza effetto solo per un po' non perde i suoi conteggi: vanno avanti, ma finché è così non scattano.
  if (s.delays?.length) s.delays = s.delays.filter((d) => delayRun(g, d) || s.units.some((u) => u.uid === d.uid && mutedForNow(u)));
  for (const u of s.units) {
    if (mutedForNow(u)) continue;
    const parts = fxOf(g, u)?.delayed?.filter((p) => p.auto) ?? [];
    // «dl:…» ricorda gli effetti già partiti: ognuno conta una volta sola, finché la carta ha quel testo.
    if (u.data.dl) {
      for (const k of Object.keys(u.data)) if (k.startsWith('dl:') && !parts.some((p) => `dl:${p.k}` === k)) delete u.data[k];
    }
    const seen = new Map<string, number>();
    for (const p of parts) {
      if (p.ready && !p.ready(g, u)) continue;
      // Lo stesso testo due volte (una fusione): due conteggi.
      const i = (seen.get(p.k) ?? 0) + 1;
      seen.set(p.k, i);
      if ((u.data[`dl:${p.k}`] ?? 0) >= i) continue;
      u.data[`dl:${p.k}`] = i;
      u.data.dl = 1;
      startDelay(g, u, p.k, p.n);
    }
  }
}

/** Alla fine del turno: scattano i conteggi finiti, dal primo partito. Quelli rimasti a fine partita non scattano. */
export function runDelays(g: G) {
  const due = (g.s.delays ?? []).filter((d) => d.at <= g.s.turn);
  for (const d of due) {
    g.s.delays = g.s.delays!.filter((x) => x !== d);
    delayRun(g, d)?.();
  }
}

/** I conteggi di una carta in gioco, per i giocatori: turni interi che mancano, il turno in cui scatta, che cosa fa. */
export function delaysOf(g: G, u: Unit): { left: number; at: number; body: string }[] {
  return (g.s.delays ?? [])
    .filter((d) => d.uid === u.uid && !d.gone && delayRun(g, d))
    .map((d) => ({
      left: Math.min(d.n, d.at - g.s.turn + 1),
      at: d.at,
      body: fxOf(g, u)?.delayed?.find((p) => p.k === d.k)?.body() ?? "Scatta il suo «All'arrivo».",
    }))
    .sort((a, b) => a.at - b.at);
}

/**
 * Solo per le prove del bot, su una copia: fa scattare subito i conteggi che finiranno prima della fine della partita,
 * così una carta o un'«Attiva» con Ritardo non gli sembra inutile.
 */
export function foreseeDelays(g: G) {
  armDelays(g);
  const soon = (g.s.delays ?? []).filter((d) => d.at <= g.s.lastTurn);
  for (const d of soon) delayRun(g, d)?.();
}

/** Perdere l'effetto (fino a quel turno, o per sempre) le cambierebbe qualcosa? */
export const canSilence = (u: Unit, until?: number): boolean =>
  !!u.code && (!u.silenced || (u.data.muteEnd !== undefined && (until === undefined || until > u.data.muteEnd)));

/** Ha perso l'effetto solo per un po': poi lo riprende. */
const mutedForNow = (u: Unit) => u.silenced && u.data.muteEnd !== undefined;

/** Toglie l'effetto a una carta: per sempre, oppure fino alla fine del turno `until`. */
export function silence(g: G, u: Unit, by: Side | null, until?: number) {
  if (!inPlay(g, u) || !canSilence(u, until) || shielded(g, u)) return;
  if (isGuarded(g, 'silence', u, by)) {
    log(g, '{0} non può perdere l\'effetto.', [u]);
    return;
  }
  if (until === undefined) delete u.data.muteEnd;
  else u.data.muteEnd = until;
  if (u.silenced) {
    log(g, until === undefined ? '{0} non riprenderà più il suo effetto.' : `{0} resta senza effetto fino alla fine del turno ${until}.`, [u]);
    return;
  }
  u.silenced = true;
  log(g, `{0} perde l'effetto${until === undefined ? '' : ` fino alla fine del turno ${until}`}.`, [u]);
  emit(g, { type: 'silenced', unit: u, zone: u.zone, side: u.side, by });
  textChanged(g, u, by);
}

/** A fine turno: le carte che avevano perso l'effetto solo per un po' lo riprendono (l'«All'arrivo» non si rifà). */
export function endMutes(g: G) {
  for (const u of g.s.units) {
    if (u.data.muteEnd === undefined || u.data.muteEnd > g.s.turn) continue;
    delete u.data.muteEnd;
    if (!u.silenced) continue;
    u.silenced = false;
    log(g, '{0} riprende il suo effetto.', [u]);
  }
}

// ---------- Compiti delle carte esiliate a inizio partita ----------

/** Il segno della carta a caso messa nel mazzo per un compito. */
const questKey = (code: string) => `Q:${code}`;

/** Inizio partita: la carta `code` lascia il mazzo (esiliata) e al suo posto ci va `key`; tornerà a compito finito. */
export function startQuest(g: G, side: Side, code: string, key: string, need: number, arrive: boolean) {
  const sd = g.s.sides[side];
  const i = sd.deck.indexOf(code);
  if (i < 0) return;
  takeFromDeck(g, side, i);
  sd.exiled.push(code);
  const at = randInt(g, sd.deck.length + 1);
  insertDeckAt(g, side, at, key);
  noteCreated(g, side, key);
  markDeckCard(g, side, at, questKey(code));
  (sd.quests ??= []).push({ code, key, done: false, need, n: 0, ...(arrive ? { arrive } : {}) });
}

/** Una carta giocata dalla mano: fa avanzare i compiti (la carta di quel compito, oppure un'altra carta creata). */
export function questPlayed(g: G, side: Side, hc: HandCard) {
  for (const q of g.s.sides[side].quests ?? []) {
    if (!q.done && hc.mk?.includes(questKey(q.code))) q.done = true;
    else if (hc.created && q.n < q.need) q.n++;
  }
  questsReady(g, side);
}

/** I compiti finiti: la carta torna in gioco in un rione a caso. Se non c'è posto da nessuna parte, aspetta. */
export function questsReady(g: G, side: Side) {
  const sd = g.s.sides[side];
  for (const q of sd.quests?.slice() ?? []) {
    if (!q.done || q.n < q.need) continue;
    const i = sd.exiled.lastIndexOf(q.code);
    const size = sizeOfCode(g, q.code);
    const free = [0, 1, 2].filter((z) => !g.s.zones[z].destroyed && freeSlots(g, side, z) >= size && !enterBlocked(g, side, z));
    if (i >= 0 && !free.length) continue;
    sd.quests = sd.quests!.filter((x) => x !== q);
    if (i < 0) continue;
    sd.exiled.splice(i, 1);
    log(g, `${card(g, q.code).name} ha finito il suo compito e torna in gioco.`, undefined, side);
    putIntoPlay(g, side, free[randInt(g, free.length)], q.code, !!q.arrive);
  }
}

/**
 * Il testo di una carta in gioco è cambiato (sostituito, tolto o con un testo in più). Lo sente il testo stampato
 * della carta («Quando il suo testo cambia»), anche se adesso ne ha un altro o l'ha perso; conta le volte.
 */
export function textChanged(g: G, u: Unit, by: Side | null) {
  if (!inPlay(g, u) || !u.code) return;
  u.data.textHits = (u.data.textHits ?? 0) + 1;
  const rt = g.rt;
  const fx = g.db.fx[u.code];
  if (!fx?.react || rt.depth >= CONFIG.reactionDepth || rt.reacting.has(u.uid)) return;
  rt.depth++;
  rt.reacting.add(u.uid);
  try {
    fx.react(g, u, { type: 'text_changed', unit: u, zone: u.zone, side: u.side, by });
  } finally {
    rt.reacting.delete(u.uid);
    rt.depth--;
  }
}

/** Le carte in mano e nel mazzo con un effetto «Dalla mano o dal mazzo» sentono l'evento. */
export function deliverHidden(g: G, ev: Ev) {
  const hs = g.db.hidden;
  if (!hs || hs.size === 0) return;
  for (const side of [0, 1] as Side[]) {
    const sd = g.s.sides[side];
    for (const hc of sd.hand.slice()) {
      const tx = hc.textOf ?? hc.code;
      if (!hs.has(tx) || hc.muted || !sd.hand.includes(hc)) continue;
      g.db.fx[tx]?.hidden?.(g, side, hc.code, 'hand', ev, { hc });
    }
    for (const code of [...new Set(sd.deck)]) {
      if (!hs.has(code)) continue;
      // Dall'ultima copia alla prima: se una esce dal mazzo, le posizioni delle altre non cambiano.
      const copies = sd.deck.reduce((n, c) => n + (c === code ? 1 : 0), 0);
      for (let j = copies - 1; j >= 0; j--) {
        let k = -1;
        let i = -1;
        for (let x = 0; x < sd.deck.length; x++) if (sd.deck[x] === code && ++k === j) i = x;
        if (i >= 0 && deckModAt(g, side, i).t === undefined) g.db.fx[code]?.hidden?.(g, side, code, 'deck', ev, { index: i });
      }
    }
  }
}

/** Una carta toccata da un effetto senza un evento suo (es. nel mazzo): conta per «se lo fai». */
export function noteTouched(g: G, side: Side, code: string, unit?: Unit) {
  const rt = g.rt;
  if (rt.trace && rt.depth === rt.traceDepth) rt.trace.push({ type: 'touched', side, code, ...(unit ? { unit } : {}) });
}

// ---------- Carte nel mazzo ----------

/** Quante copie dello stesso codice stanno sopra la carta in posizione i (per ritrovare la sua modifica). */
function rankAt(deck: string[], i: number): number {
  let k = 0;
  for (let j = 0; j < i; j++) if (deck[j] === deck[i]) k++;
  return k;
}

/** La modifica (Costo, Influenza) della carta in posizione i del mazzo. */
export function deckModAt(g: G, side: Side, i: number): DeckMod {
  const sd = g.s.sides[side];
  const m = sd.deckMods?.[sd.deck[i]]?.[rankAt(sd.deck, i)];
  return m ? { c: m.c, p: m.p, ...(m.t !== undefined ? { t: m.t } : {}), ...(m.ch ? { ch: m.ch } : {}), ...(m.mk ? { mk: m.mk } : {}), ...(m.x ? { x: m.x } : {}) } : { c: 0, p: 0 };
}

/** Dà un testo in più alla carta in posizione i del mazzo: lo avrà quando la peschi e quando entra in gioco. */
export function addDeckText(g: G, side: Side, i: number, x: string) {
  const sd = g.s.sides[side];
  const code = sd.deck[i];
  if (code === undefined) return;
  const list = ((sd.deckMods ??= {})[code] ??= []);
  const k = rankAt(sd.deck, i);
  while (list.length <= k) list.push({ c: 0, p: 0 });
  list[k].x = [...(list[k].x ?? []), x];
  noteTouched(g, side, code);
}

/** Segna la carta in posizione i del mazzo per la carta `by` (codice): «trasforma le carte segnate». */
export function markDeckCard(g: G, side: Side, i: number, by: string) {
  const sd = g.s.sides[side];
  const code = sd.deck[i];
  if (code === undefined) return;
  const list = ((sd.deckMods ??= {})[code] ??= []);
  const k = rankAt(sd.deck, i);
  while (list.length <= k) list.push({ c: 0, p: 0 });
  if (!(list[k].mk ?? []).includes(by)) list[k].mk = [...(list[k].mk ?? []), by];
}

/** Lega un'azione alla carta in posizione i del mazzo: si rifà quando quella carta viene giocata. */
export function chainDeckCard(g: G, side: Side, i: number, c: Chain) {
  const sd = g.s.sides[side];
  const code = sd.deck[i];
  if (code === undefined) return;
  const list = ((sd.deckMods ??= {})[code] ??= []);
  const k = rankAt(sd.deck, i);
  while (list.length <= k) list.push({ c: 0, p: 0 });
  list[k].ch = [...(list[k].ch ?? []), c].slice(-3);
}

/** Cambia il testo della carta in posizione i del mazzo: quello di un'altra carta, oppure '' (nessun testo). */
export function setDeckText(g: G, side: Side, i: number, t: string) {
  const sd = g.s.sides[side];
  const code = sd.deck[i];
  if (code === undefined || shieldedDeck(g, side, code)) return;
  const list = ((sd.deckMods ??= {})[code] ??= []);
  const k = rankAt(sd.deck, i);
  while (list.length <= k) list.push({ c: 0, p: 0 });
  list[k].t = t;
  noteTouched(g, side, code);
}

/** Cambia Costo e Influenza della carta in posizione i del mazzo (resta coperta). */
export function changeDeckCard(g: G, side: Side, i: number, dc: number, dp: number) {
  const sd = g.s.sides[side];
  const code = sd.deck[i];
  if (code === undefined || shieldedDeck(g, side, code)) return;
  const mods = (sd.deckMods ??= {});
  const list = (mods[code] ??= []);
  const k = rankAt(sd.deck, i);
  while (list.length <= k) list.push({ c: 0, p: 0 });
  list[k].c += dc;
  list[k].p += dp;
  noteTouched(g, side, code);
  if (dp > 0) emit(g, { type: 'gained', side, code, amount: dp, fromWhere: 'deck', index: i });
}

/** +N a una carta in mano (anche per «quando questa carta guadagna Influenza» mentre è in mano). */
export function boostHand(g: G, side: Side, hc: HandCard, n: number) {
  if (n === 0 || shieldedHand(g, side, hc)) return;
  hc.presMod += n;
  if (n > 0) emit(g, { type: 'gained', side, code: hc.code, amount: n, fromWhere: 'hand', hid: hc.hid });
}

/** Toglie dal mazzo la carta in posizione i e restituisce il codice con la sua modifica. */
export function takeFromDeck(g: G, side: Side, i: number): { code: string; c: number; p: number; t?: string; ch?: Chain[]; mk?: string[]; x?: string[] } {
  const sd = g.s.sides[side];
  const code = sd.deck[i];
  const k = rankAt(sd.deck, i);
  const list = sd.deckMods?.[code];
  let m: DeckMod = { c: 0, p: 0 };
  if (list && k < list.length) {
    m = list.splice(k, 1)[0];
    if (list.length === 0) delete sd.deckMods![code];
  }
  sd.deck.splice(i, 1);
  return { code, c: m.c, p: m.p, ...(m.t !== undefined ? { t: m.t } : {}), ...(m.ch ? { ch: m.ch } : {}), ...(m.mk ? { mk: m.mk } : {}), ...(m.x ? { x: m.x } : {}) };
}

/** Mette `code` nella posizione i del mazzo, con la sua modifica (le copie sotto tengono la loro). */
export function insertDeckAt(g: G, side: Side, i: number, code: string, dc = 0, dp = 0, dt?: string, dx?: string[]) {
  const sd = g.s.sides[side];
  sd.deck.splice(i, 0, code);
  const k = rankAt(sd.deck, i);
  const list = sd.deckMods?.[code];
  const m: DeckMod = { c: dc, p: dp, ...(dt !== undefined ? { t: dt } : {}), ...(dx?.length ? { x: dx } : {}) };
  if (list && list.length > k) list.splice(k, 0, m);
  else if (dc || dp || dt !== undefined || dx?.length) {
    const l = ((sd.deckMods ??= {})[code] ??= []);
    while (l.length < k) l.push({ c: 0, p: 0 });
    l.push(m);
  }
  noteTouched(g, side, code);
}

/**
 * Pesca la prima carta del mazzo. Una carta che si pesca a un turno preciso non esce prima di quel turno,
 * e da quel turno esce per prima.
 */
export function drawCard(g: G, side: Side, start = false): HandCard | null {
  const sd = g.s.sides[side];
  const pins = sd.pinned;
  if (!pins) return drawAt(g, side, 0, side, start);
  const t = g.s.turn;
  const due = sd.deck.findIndex((c) => pins[c] !== undefined && pins[c] <= t);
  const i = due >= 0 ? due : sd.deck.findIndex((c) => pins[c] === undefined);
  return i < 0 ? null : drawAt(g, side, i, side, start);
}

/**
 * Una carta in gioco torna nel mazzo di `side` e al suo posto entra una carta di quel mazzo, senza il suo
 * «All'arrivo»: la prima (`top`), una a caso (`random`) o una a caso che costa uguale o di più (`ge`).
 */
export function swapWithDeck(g: G, side: Side, u: Unit, pick: string): boolean {
  const sd = g.s.sides[side];
  if (!u.code || !inPlay(g, u) || shielded(g, u)) return false;
  const c0 = card(g, u.code).cost;
  const room = freeSlots(g, side, u.zone) + (u.side === side ? sizeOf(u) : 0);
  const idx = sd.deck
    .map((_, i) => i)
    .filter((i) => sizeOfCode(g, sd.deck[i]) <= room && (pick !== 'ge' || card(g, sd.deck[i]).cost + deckModAt(g, side, i).c >= c0));
  if (idx.length === 0) return false;
  const i = pick === 'top' ? idx[0] : idx[Math.floor(rand(g) * idx.length)];
  const z = u.zone;
  const t = takeFromDeck(g, side, i);
  const made = takeCreated(g, side, t.code);
  if (!returnToDeck(g, u, side)) {
    insertDeckAt(g, side, i, t.code, t.c, t.p, t.t, t.x);
    if (made) noteCreated(g, side, t.code, made.by);
    return false;
  }
  putIntoPlay(g, side, z, t.code, false, { created: !!made, by: made?.by, presMod: t.p, extra: t.x });
  return true;
}

/** Pesca la carta in posizione i del mazzo di `from` (il tuo o quello dell'avversario) nella mano di `side`. */
export function drawAt(g: G, side: Side, index: number, from: Side = side, start = false): HandCard | null {
  const sd = g.s.sides[side];
  const fd = g.s.sides[from];
  if (index < 0 || index >= fd.deck.length || sd.hand.length >= CONFIG.handLimit) return null;
  const t = takeFromDeck(g, from, index);
  const code = t.code;
  const hc: HandCard = { hid: newId(g), code, costMod: t.c, presMod: t.p, drawnTurn: g.s.turn };
  if (g.rt.resolving) hc.lateDraw = true;
  if (t.ch) hc.chain = t.ch;
  if (t.mk) hc.mk = t.mk;
  if (t.x) hc.extra = t.x;
  // «I primi N personaggi che peschi»: questa è una di quelle (solo dal tuo mazzo).
  if (from === side && !isEventCode(g, code)) {
    const tg = sd.tags?.find((x) => x.drawn < x.need && x.code !== code);
    if (tg) {
      hc.tag = tg.code;
      tg.drawn++;
    }
  }
  if (t.t === '') hc.muted = true;
  else if (t.t) hc.textOf = t.t;
  const made = takeCreated(g, from, code);
  if (made) {
    hc.created = true;
    if (made.by >= 0) hc.by = made.by;
  }
  sd.hand.push(hc);
  if (g.s.turn >= 1) sd.drawn++;
  for (const u of g.s.units) if (u.side === side) u.data.drawnSince = (u.data.drawnSince ?? 0) + 1;
  handFx(g, hc)?.drawn?.(g, side, hc);
  emit(g, { type: 'drawn', side, code, start, pres: card(g, code).presence + t.p });
  return hc;
}

/** «Nessuno può aggiungere carte alla mano, tranne pescandole»: c'è in gioco una carta con questa regola? */
export function handLocked(g: G): boolean {
  return g.s.units.some((u) => {
    const fx = fxOf(g, u);
    return !!fx?.handLock && flagsOn(g, u, fx);
  });
}

export function addToHand(
  g: G,
  side: Side,
  code: string,
  mods: { costMod?: number; presMod?: number; created?: boolean; temp?: boolean; lim?: Record<string, number> } = {},
): HandCard | null {
  const sd = g.s.sides[side];
  if (sd.hand.length >= CONFIG.handLimit) return null;
  if (handLocked(g)) {
    log(g, `${card(g, code).name} non può finire in mano: lo vieta una regola in gioco.`, undefined, side);
    return null;
  }
  const hc: HandCard = {
    hid: newId(g),
    code,
    costMod: mods.costMod ?? 0,
    presMod: mods.presMod ?? 0,
    drawnTurn: g.s.turn,
  };
  if (mods.created) {
    hc.created = true;
    const by = actorUid(g);
    if (by !== undefined) hc.by = by;
  }
  if (g.rt.resolving) hc.lateDraw = true;
  if (mods.lim) hc.lim = mods.lim;
  // Temporanea: va giocata nel primo turno in cui si può (questo, o il prossimo se il turno si sta già risolvendo).
  if (mods.temp) hc.tempTurn = g.rt.resolving ? g.s.turn + 1 : g.s.turn;
  sd.hand.push(hc);
  emit(g, { type: 'hand_added', side, code });
  return hc;
}

/** Ricorda la carta appena finita fra le eliminate o negli scarti (le ultime 40). */
function noteGone(g: G, side: Side, code: string) {
  const sd = g.s.sides[side];
  const list = sd.gone ?? (sd.gone = []);
  list.push({ c: code, t: g.s.turn });
  if (list.length > 40) list.splice(0, list.length - 40);
}

/** Conta lo scarto: quante carte e in quanti turni diversi. */
function noteDiscard(g: G, side: Side) {
  const sd = g.s.sides[side];
  sd.discarded++;
  if (sd.discardTurn !== g.s.turn) {
    sd.discardTurn = g.s.turn;
    sd.discardTurns = (sd.discardTurns ?? 0) + 1;
  }
}

export function discardFromHand(g: G, side: Side, hid: number, by: Side | null): boolean {
  const sd = g.s.sides[side];
  const i = sd.hand.findIndex((h) => h.hid === hid);
  if (i < 0 || shieldedHand(g, side, sd.hand[i])) return false;
  const [hc] = sd.hand.splice(i, 1);
  sd.discard.push(hc.code);
  noteGone(g, side, hc.code);
  noteDiscard(g, side);
  log(g, `${side === 0 ? 'A' : 'B'} scarta ${card(g, hc.code).name}.`, undefined, side);
  handFx(g, hc)?.discarded?.(g, side, hc.code, 'hand');
  emit(g, { type: 'discarded', side, code: hc.code, by, fromWhere: 'hand', pres: card(g, hc.code).presence + hc.presMod });
  return true;
}

/** Esilia una carta dalla mano: esce dalla partita senza essere scartata. */
export function exileFromHand(g: G, side: Side, hid: number, by: Side | null): boolean {
  const sd = g.s.sides[side];
  const i = sd.hand.findIndex((h) => h.hid === hid);
  if (i < 0 || shieldedHand(g, side, sd.hand[i])) return false;
  const [hc] = sd.hand.splice(i, 1);
  sd.exiled.push(hc.code);
  log(g, `${sideName(side)}: ${card(g, hc.code).name} viene esiliata dalla mano.`, undefined, side);
  emit(g, { type: 'exiled', side, code: hc.code, by, fromWhere: 'hand', pres: card(g, hc.code).presence + hc.presMod });
  return true;
}

/** Una carta intoccabile nel mazzo: gli effetti degli altri non la cambiano e non la scartano. */
const shieldedDeck = (g: G, side: Side, code: string) => shieldedHand(g, side, { code } as HandCard);

export function discardFromDeck(g: G, side: Side, n: number, by: Side | null) {
  const sd = g.s.sides[side];
  for (let i = 0; i < n && sd.deck.length > 0; i++) discardDeckAt(g, side, 0, by);
}

/** Scarta la carta in posizione i del mazzo. */
export function discardDeckAt(g: G, side: Side, index: number, by: Side | null) {
  const sd = g.s.sides[side];
  if (index < 0 || index >= sd.deck.length || shieldedDeck(g, side, sd.deck[index])) return;
  const { code, p } = takeFromDeck(g, side, index);
  takeCreated(g, side, code);
  sd.discard.push(code);
  noteGone(g, side, code);
  noteDiscard(g, side);
  fxCode(g, code)?.discarded?.(g, side, code, 'deck');
  emit(g, { type: 'discarded', side, code, by, fromWhere: 'deck', pres: card(g, code).presence + p });
}

export function addChargeNext(g: G, side: Side, n: number, turns = 1) {
  const sd = g.s.sides[side];
  const t = g.s.turn + turns;
  sd.chargeNext[t] = (sd.chargeNext[t] ?? 0) + n;
}

export function addChargeNow(g: G, side: Side, n: number) {
  const sd = g.s.sides[side];
  sd.charge = Math.max(0, sd.charge + n);
}

export function addMark(g: G, m: Mark) {
  g.s.marks.push(m);
}

export function destroyZone(g: G, z: number) {
  if (g.s.zones[z].destroyed) return;
  log(g, `Il ${zoneName(z)} viene distrutto!`);
  for (const u of unitsIn(g, z)) eliminate(g, u, null, true);
  g.s.zones[z].destroyed = true;
}

export function seen(g: G, side: Side, text: string, codes?: string[]) {
  g.s.sides[side].seen.push({ turn: g.s.turn, text, codes });
}

export function sideName(side: Side): string {
  return side === 0 ? 'A' : 'B';
}
