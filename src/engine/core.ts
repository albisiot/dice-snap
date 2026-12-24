// Nucleo del motore: contesto, caso, tabellone (computeBoard), eventi e azioni.
// Gli effetti non toccano mai lo stato direttamente: usano le azioni di questo file,
// che fanno i controlli (protezioni, posti) ed emettono gli eventi.
import { CONFIG } from './config';
import { nextRandom } from './rng';
import {
  FAMILIES,
  FAMILY_ABILITIES,
  ABILITIES,
  type Ability,
  type CardDef,
  type Chain,
  type Decider,
  type DeckMod,
  type Delay,
  type Ev,
  type Family,
  type FrameFx,
  type G,
  type GuardAction,
  type HandCard,
  type Mark,
  type Runtime,
  type Side,
  type Stats,
  type ThreatFx,
  type Unit,
  type ZoneEffect,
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
  rt.resolving = g.rt.resolving;
  // L'ultimo dado lanciato resta lo stesso; le prove del bot continuano con i loro dadi.
  rt.roll = g.rt.roll;
  if (g.rt.dice) rt.dice = { ...g.rt.dice };
  return { s, db: g.db, decide: opts.deciders ?? g.decide, rt };
}

export const other = (side: Side): Side => (side === 0 ? 1 : 0);

export function card(g: G, code: string): CardDef {
  const c = g.db.cards[code];
  if (!c) throw new Error(`Carta sconosciuta: ${code}`);
  return c;
}

export function familyOf(stats: Stats): Family {
  let best: Family = 'body';
  let bestSum = -Infinity;
  for (const f of FAMILIES) {
    const sum = FAMILY_ABILITIES[f].reduce((a, ab) => a + stats[ab], 0);
    if (sum > bestSum) {
      bestSum = sum;
      best = f;
    }
  }
  return best;
}

export function unitFamily(g: G, u: Unit): Family | null {
  return u.code ? familyOf(card(g, u.code).stats) : null;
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
const UNSEEN_EVS = new Set<Ev['type']>(['threat_revealed', 'arrived', 'event_played', 'arrive_effect', 'turn_start', 'turn_end', 'game_end', 'touched', 'activated']);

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
  return CONFIG.slots - unitsIn(g, zone, side).length;
}

/** Le carte di un lato in un rione, nell'ordine dei posti: 0 e 1 in prima linea (verso il centro), 2 e 3 in seconda. */
export function slotsOf(g: G, zone: number, side: Side): Unit[] {
  return unitsIn(g, zone, side).sort((a, b) => a.order - b.order);
}

/** Il posto di una carta nel suo rione (0–3), o -1 se non è in gioco. */
export function slotIndex(g: G, u: Unit): number {
  if (!inPlay(g, u)) return -1;
  return slotsOf(g, u.zone, u.side).indexOf(u);
}

export function isFrontLine(g: G, u: Unit): boolean {
  const i = slotIndex(g, u);
  return i >= 0 && i < 2;
}

/** La tua carta nella stessa colonna dell'altra linea: davanti (verso il centro) o dietro. */
export function lineNeighbor(g: G, u: Unit, where: 'front' | 'behind'): Unit | undefined {
  const i = slotIndex(g, u);
  if (i < 0) return undefined;
  const j = where === 'front' ? (i >= 2 ? i - 2 : -1) : i < 2 ? i + 2 : -1;
  return j < 0 ? undefined : slotsOf(g, u.zone, u.side)[j];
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
  if (g.s.zones[u.zone]?.silenced) return null;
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
  return more.length ? comboFx(g, [...(codes ?? [own]), ...more.map((c) => (/^[SE]:/.test(c) ? c : `S:${c}`))]) : fx;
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
  let n = 0;
  for (const u of g.s.units) {
    const f = fxOf(g, u)?.handBonus;
    if (f) n += f(g, u, side, hc);
  }
  return n;
}

/** L'effetto di una carta in mano: niente se l'ha perso, quello di un'altra carta se il testo è stato sostituito. */
export function handFx(g: G, hc: HandCard): ZoneEffect | null {
  return hc.muted ? null : (g.db.fx[hc.textOf ?? hc.code] ?? null);
}

/** L'effetto di una carta fuori dal tabellone (mano, mazzo, scarti). */
export function fxCode(g: G, code: string): ZoneEffect | null {
  return g.db.fx[code] ?? null;
}

export function flagsOn(g: G, u: Unit, fx: ZoneEffect): boolean {
  return !(fx as ZoneEffect & { flagsAfter?: boolean }).flagsAfter || objDone(g, u.side, u.code);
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

/** Di quanto un effetto ha cambiato un'abilità di una carta in gioco (0 se non è cambiata). */
export const abilityMod = (u: Unit, a: Ability): number => u.data[`ab_${a}`] ?? 0;

/** Un'abilità di una carta in gioco: quella scritta più i cambi fatti dagli effetti, sempre fra 1 e 10. */
export function statOf(g: G, u: Unit, a: Ability): number {
  const v = u.code ? g.db.cards[u.code]?.stats[a] : undefined;
  return v === undefined ? 0 : Math.max(1, Math.min(10, v + abilityMod(u, a)));
}

/** Cambia un'abilità di una carta in gioco (finché resta in gioco). Restituisce di quanto è cambiata davvero. */
export function changeAbility(g: G, u: Unit, a: Ability, delta: number): number {
  if (!u.code || !inPlay(g, u)) return 0;
  const old = statOf(g, u, a);
  const d = Math.max(1, Math.min(10, old + delta)) - old;
  if (d === 0) return 0;
  // Si riparte dal valore che conta davvero: oltre il 10 (o sotto l'1) non si accumula niente.
  u.data[`ab_${a}`] = old + d - g.db.cards[u.code].stats[a];
  noteTouched(g, u.side, u.code, u);
  return d;
}

/** L'abilità più alta di una carta (a pari merito la prima dell'elenco), con i cambi se è in gioco. */
export function bestAbility(g: G, u: Unit): Ability | null {
  if (!u.code || !g.db.cards[u.code]) return null;
  return ABILITIES.reduce((best, a) => (statOf(g, u, a) > statOf(g, u, best) ? a : best), ABILITIES[0]);
}

/** Mentre si chiede a una carta se cambia l'affinità di un'altra: le sue condizioni guardano l'affinità normale (niente giri in tondo). */
let affinityDepth = 0;

/** Le carte in gioco che cambiano l'affinità: 0 non conta, 2 vale doppio, 1 normale. «Non conta» vince; due «doppio» non fanno ×4. */
function affinityFx(g: G, u: Unit): number {
  if (affinityDepth > 0) return 1;
  affinityDepth++;
  try {
    let m = 1;
    for (const p of g.s.units) {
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
  const mult = threatFx(g, u.zone)?.affinityMult ?? 1;
  if (mult === 0) return 0;
  let n = 0;
  for (const a of threat.abilities) if (statOf(g, u, a) >= CONFIG.affinity.min) n += CONFIG.affinity.perAbility;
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
  return baseTotals(g).map((t, z) => {
    if (g.s.zones[z].destroyed) return null;
    return t[0] > t[1] ? 0 : t[1] > t[0] ? 1 : null;
  });
}

export interface BoardInfo {
  base: Map<number, number>;
  pres: Map<number, number>;
  totals: number[][];
  leader: (Side | null)[];
}

export function applyLossGuards(g: G, target: Unit, delta: number, by: Side | null): number {
  let d = delta;
  for (const p of g.s.units) {
    const fx = fxOf(g, p);
    if (fx?.guardLoss) d = fx.guardLoss(g, p, target, d, by);
    if (d >= 0) return 0;
  }
  return d;
}

/** Una regola «Sempre» trattiene la carta nel suo rione: se ne va solo spostandosi. */
export function anchored(g: G, u: Unit): boolean {
  for (const p of g.s.units) {
    if (fxOf(g, p)?.anchors?.(g, p, u)) {
      log(g, `{0} resta nel ${zoneName(u.zone)}: da lì si esce solo spostandosi (${p.name}).`, [u]);
      return true;
    }
  }
  return false;
}

/** La carta che impedisce all'«All'arrivo» di quella carta di scattare, se c'è. */
export function arriveStopper(g: G, u: Unit): Unit | null {
  for (const p of g.s.units) if (p !== u && fxOf(g, p)?.stopsArrive?.(g, p, u)) return p;
  return null;
}

/** «Raddoppia»: gli aumenti di quella carta (o delle altre carte di quel lato), o le riduzioni alle carte avversarie, valgono doppio (mai ×4). */
export function ampFactor(g: G, t: Unit, d: number): number {
  if (d === 0) return 1;
  for (const p of g.s.units) {
    const fx = fxOf(g, p);
    const a = fx?.amplify;
    if (!a || !flagsOn(g, p, fx)) continue;
    if (d > 0 && ((a === 'self_gain' && p === t) || (a === 'own_gain' && p !== t && p.side === t.side))) return 2;
    if (d < 0 && a === 'foe_loss' && p.side !== t.side) return 2;
  }
  return 1;
}

export function isGuarded(g: G, action: GuardAction, target: Unit, by: Side | null): boolean {
  for (const p of g.s.units) {
    const fx = fxOf(g, p);
    if (fx?.guard?.(g, p, action, target, by)) return true;
  }
  return false;
}

export function computeBoard(g: G): BoardInfo {
  const s = g.s;
  const base = new Map<number, number>();
  for (const u of s.units) base.set(u.uid, baseOf(g, u));

  // Contributi «Sempre»: leggono solo le Presenze base.
  const contrib = new Map<number, number>();
  // Raddoppiati da una carta vicina con «raddoppia i Sempre», oppure dal segno «doppio» (mai ×4).
  const ongoingMult = (src: Unit) => {
    const doubled = s.units.some((o) => {
      if (o === src || o.side !== src.side || o.zone !== src.zone) return false;
      const ofx = fxOf(g, o);
      return !!ofx?.doublesOngoing && flagsOn(g, o, ofx);
    });
    return doubled || src.data.doubled ? 2 : 1;
  };
  for (const src of s.units) {
    const fx = fxOf(g, src);
    if (!fx?.ongoing) continue;
    const mult = ongoingMult(src);
    fx.ongoing(g, src, (t, delta) => {
      let d = delta * mult;
      d *= ampFactor(g, t, d);
      if (d < 0) d = applyLossGuards(g, t, d, src.side);
      if (d !== 0) contrib.set(t.uid, (contrib.get(t.uid) ?? 0) + d);
    });
  }

  // Gli Imprevisti scoperti: valgono come un «Sempre» per tutte e due le parti.
  for (let z = 0; z < CONFIG.zones; z++) {
    const tf = threatFx(g, z);
    if (!tf?.pres) continue;
    for (const u of unitsIn(g, z)) {
      let d = tf.pres(g, z, u);
      if (d < 0) d = applyLossGuards(g, u, d, null);
      if (d !== 0) contrib.set(u.uid, (contrib.get(u.uid) ?? 0) + d);
    }
  }

  const pres = new Map<number, number>();
  for (const u of s.units) pres.set(u.uid, (base.get(u.uid) ?? 0) + (contrib.get(u.uid) ?? 0));

  // Tetti e azzeramenti.
  for (const src of s.units) {
    const fx = fxOf(g, src);
    if (!fx || !flagsOn(g, src, fx)) continue;
    if (fx.capOpponents !== undefined) {
      for (const t of unitsIn(g, src.zone, other(src.side))) {
        pres.set(t.uid, Math.min(pres.get(t.uid) ?? 0, fx.capOpponents));
      }
    }
    if (fx.nullifies) {
      for (const t of unitsIn(g, src.zone)) {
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

  const leader = totals.map((t, z): Side | null => {
    if (s.zones[z].destroyed) return null;
    if (t[0] > t[1]) return 0;
    if (t[1] > t[0]) return 1;
    for (const u of s.units) {
      const fx = fxOf(g, u);
      const r = fx?.tieBreak?.(g, u, z);
      if (r !== undefined && r !== null) return r;
    }
    return threatFx(g, z)?.tie?.(g, z) ?? null;
  });

  return { base, pres, totals, leader };
}

export function presenceOf(g: G, u: Unit, board?: BoardInfo): number {
  return (board ?? computeBoard(g)).pres.get(u.uid) ?? 0;
}

export function leadCount(board: BoardInfo, side: Side): number {
  return board.leader.filter((l) => l === side).length;
}

// ---------- Eventi ----------

function deliver(g: G, u: Unit, ev: Ev) {
  const fx = fxOf(g, u);
  if (!fx?.react) return;
  if (g.rt.reacting.has(u.uid)) return; // una carta non reagisce dentro la propria reazione
  g.rt.reacting.add(u.uid);
  try {
    fx.react(g, u, ev);
  } finally {
    g.rt.reacting.delete(u.uid);
  }
}

export function emit(g: G, ev: Ev) {
  const rt = g.rt;
  if (rt.frames && !rt.quiet && !UNSEEN_EVS.has(ev.type))
    (rt.fxEvs ??= []).push({
      type: ev.type,
      uid: ev.unit?.uid,
      side: ev.side ?? ev.unit?.side,
      zone: ev.zone ?? ev.unit?.zone,
      from: ev.from,
      to: ev.to,
      amount: ev.amount,
      played: ev.played,
      hid: ev.hid,
      other: ev.other?.uid,
      code: ev.type === 'discarded' ? ev.code : undefined,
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
    if (ev.type === 'arrived' && ev.unit && g.s.units.includes(ev.unit)) threatFx(g, ev.unit.zone)?.arrive?.(g, ev.unit.zone, ev.unit, !!ev.played);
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
    deliverHidden(g, ev);
  } finally {
    rt.depth--;
    if (isGain) rt.gainDepth--;
  }
}

// ---------- Azioni ----------

export function newId(g: G): number {
  return g.s.nextId++;
}

function removeUnit(g: G, u: Unit) {
  const i = g.s.units.indexOf(u);
  if (i >= 0) g.s.units.splice(i, 1);
}

export function changePresence(g: G, u: Unit, delta: number, by: Side | null): number {
  if (!inPlay(g, u) || delta === 0) return 0;
  let d = delta * ampFactor(g, u, delta);
  if (d < 0) d = applyLossGuards(g, u, d, by);
  if (d === 0) return 0;
  u.bonus += d;
  if (d < 0) u.data.hit = 1;
  if (d < 0) g.s.lostAll = (g.s.lostAll ?? 0) - d;
  if (d < 0 && by !== null && by !== u.side) g.s.sides[by].inflicted = (g.s.sides[by].inflicted ?? 0) - d;
  emit(g, { type: d > 0 ? 'gained' : 'lost', unit: u, amount: Math.abs(d), by, zone: u.zone, side: u.side });
  return d;
}

/** Una tua carta ha rubato Influenza: la ricorda una volta sola (per la meta «N tue carte hanno rubato»). */
export function noteSteal(g: G, u: Unit) {
  const sd = g.s.sides[u.side];
  const key = u.uid >= 0 ? `u${u.uid}` : `c${u.code}`;
  const list = sd.stealers ?? (sd.stealers = []);
  if (!list.includes(key)) list.push(key);
}

export function eliminate(g: G, u: Unit, by: Side | null, force = false): boolean {
  if (!inPlay(g, u)) return false;
  if (!force && isGuarded(g, 'eliminate', u, by)) {
    log(g, '{0} è protetta e non viene eliminata.', [u]);
    return false;
  }
  if (!force && anchored(g, u)) return false;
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
  emit(g, { type: 'eliminated', unit: u, zone: u.zone, side: u.side, by, pres });
  emit(g, { type: 'left', unit: u, zone: u.zone, side: u.side, by });
  return true;
}

export function exile(g: G, u: Unit, by: Side | null): boolean {
  if (!inPlay(g, u)) return false;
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
  if (freeSlots(g, u.side, to) <= 0) return false;
  // «Si gioca e si sposta ovunque»: contano solo i posti liberi.
  if (fxOf(g, u)?.freeSelf) return true;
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
  if (!inPlay(g, u) || !canMoveInto(g, u, to, by)) return false;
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

export function returnToHand(g: G, u: Unit, by: Side | null, mods: { costMod?: number; presMod?: number } = {}): boolean {
  if (!inPlay(g, u)) return false;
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
  };
  sd.hand.push(hc);
  sd.returned++;
  log(g, '{0} torna in mano.', [u]);
  emit(g, { type: 'returned', unit: u, zone: u.zone, side: u.side, by });
  emit(g, { type: 'left', unit: u, zone: u.zone, side: u.side, by });
  return true;
}

export function changeSide(g: G, u: Unit, by: Side | null): boolean {
  if (!inPlay(g, u)) return false;
  const to = other(u.side);
  if (freeSlots(g, to, u.zone) <= 0) return false;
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
  if (!inPlay(g, u)) return;
  const c = card(g, code);
  u.code = code;
  u.name = c.name;
  u.base = c.presence;
  delete u.text;
  log(g, '{0} si trasforma.', [u]);
  emit(g, { type: 'transformed', unit: u, zone: u.zone, side: u.side, by, code });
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
    // Una carta con l'Influenza scritta sotto 0 resta sotto 0 anche in gioco.
    data: code && (g.db.cards[code]?.presence ?? 0) < 0 ? { neg: 1 } : {},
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
  opts: { created?: boolean; presMod?: number; muted?: boolean; text?: string; covered?: boolean } = {},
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
  if (zone < 0 || zone >= CONFIG.zones || freeSlots(g, side, zone) <= 0 || enterBlocked(g, side, zone)) return null;
  const c = card(g, code);
  const u = makeUnit(g, side, zone, code, c.name, c.presence + (opts.presMod ?? 0));
  if (opts.created) u.data.created = 1;
  if (opts.muted) u.silenced = true;
  if (opts.text) u.text = opts.text;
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
 * scatta una seconda volta (mai tre, anche con più carte così).
 */
export function triggerArrive(g: G, u: Unit) {
  const fx = fxOf(g, u);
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
    fxOf(g, u)?.arrive?.(g, u);
  }
}

/** Un'altra tua carta nel rione fa scattare due volte gli «All'arrivo» qui? */
function arriveTwice(g: G, u: Unit): boolean {
  return g.s.units.some((o) => {
    if (o === u || o.side !== u.side || o.zone !== u.zone) return false;
    const ofx = fxOf(g, o);
    return !!ofx?.doublesArrive && flagsOn(g, o, ofx);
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
  opts: { cost?: number; created?: boolean; muted?: boolean; text?: string } = {},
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
export function addToDeck(g: G, side: Side, code: string, where: 'shuffle' | 'top' | 'bottom', created = true) {
  const sd = g.s.sides[side];
  if (where === 'top') sd.deck.unshift(code);
  else if (where === 'bottom') sd.deck.push(code);
  else sd.deck.splice(randInt(g, sd.deck.length + 1), 0, code);
  if (created) sd.createdDeck.push(code);
}

/** Una carta in gioco torna nel mazzo del proprietario, in un punto a caso. Le pedine spariscono. */
export function returnToDeck(g: G, u: Unit, by: Side | null): boolean {
  if (!inPlay(g, u)) return false;
  if (by !== null && by !== u.side && isGuarded(g, 'move', u, by)) {
    log(g, '{0} è protetta e resta in gioco.', [u]);
    return false;
  }
  removeUnit(g, u);
  if (u.code) addToDeck(g, u.owner, u.code, 'shuffle', !!u.data.created);
  log(g, u.code ? '{0} torna nel mazzo.' : '{0} torna indietro e sparisce.', [u]);
  emit(g, { type: 'left', unit: u, zone: u.zone, side: u.side, by });
  return true;
}

/**
 * Fusione: `into` prende l'Influenza di `part` (e, se richiesto, anche il suo testo); `part` esce dal gioco
 * senza essere eliminata (va fra le esiliate del proprietario e non fa scattare «Quando viene eliminata»).
 */
/** withText: 2 = prende il testo due volte (i suoi effetti contano doppio). */
export function fuseInto(g: G, into: Unit, part: Unit, withText: boolean | 2): boolean {
  if (!inPlay(g, into) || !inPlay(g, part) || into === part) return false;
  const gain = Math.max(0, presenceOf(g, part));
  removeUnit(g, part);
  if (part.code) g.s.sides[part.owner].exiled.push(part.code);
  const textsBefore = (into.extra ?? []).length;
  if (withText === 2 && part.code && part.code !== into.code) {
    // Due copie di ogni testo (mai più di due della stessa carta).
    const list = [...(into.extra ?? [])];
    for (const c of new Set([part.code, ...(part.extra ?? [])])) {
      if (c === into.code) continue;
      while (list.filter((x) => x === c).length < 2) list.push(c);
    }
    into.extra = list;
  } else if (withText && part.code && part.code !== into.code) {
    const add = [part.code, ...(part.extra ?? [])].filter((c) => c !== into.code && !(into.extra ?? []).includes(c));
    if (add.length) into.extra = [...(into.extra ?? []), ...add];
  }
  log(g, '{0} si unisce con {1}.', [part, into]);
  g.s.sides[into.side].fusedTurn = g.s.turn;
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
  if (!inPlay(g, into) || into === part || g.s.units.includes(part)) return false;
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
    const add = [part.code, ...(part.extra ?? [])].filter((c) => c !== into.code && !(into.extra ?? []).includes(c));
    if (add.length) into.extra = [...(into.extra ?? []), ...add];
  }
  log(g, '{0} si unisce con {1}.', [part, into]);
  g.s.sides[into.side].fusedTurn = g.s.turn;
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
  if (s.delays?.length) s.delays = s.delays.filter((d) => delayRun(g, d));
  for (const u of s.units) {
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

export function silence(g: G, u: Unit, by: Side | null) {
  if (!inPlay(g, u) || u.silenced || !u.code) return;
  if (isGuarded(g, 'silence', u, by)) {
    log(g, '{0} non può perdere l\'effetto.', [u]);
    return;
  }
  u.silenced = true;
  log(g, '{0} perde l\'effetto.', [u]);
  emit(g, { type: 'silenced', unit: u, zone: u.zone, side: u.side, by });
  textChanged(g, u, by);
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
  return m ? { c: m.c, p: m.p, ...(m.t !== undefined ? { t: m.t } : {}), ...(m.ch ? { ch: m.ch } : {}), ...(m.mk ? { mk: m.mk } : {}) } : { c: 0, p: 0 };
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
  if (code === undefined) return;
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
  if (code === undefined) return;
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
  if (n === 0) return;
  hc.presMod += n;
  if (n > 0) emit(g, { type: 'gained', side, code: hc.code, amount: n, fromWhere: 'hand', hid: hc.hid });
}

/** Toglie dal mazzo la carta in posizione i e restituisce il codice con la sua modifica. */
export function takeFromDeck(g: G, side: Side, i: number): { code: string; c: number; p: number; t?: string; ch?: Chain[]; mk?: string[] } {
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
  return { code, c: m.c, p: m.p, ...(m.t !== undefined ? { t: m.t } : {}), ...(m.ch ? { ch: m.ch } : {}), ...(m.mk ? { mk: m.mk } : {}) };
}

/** Mette `code` nella posizione i del mazzo, con la sua modifica (le copie sotto tengono la loro). */
export function insertDeckAt(g: G, side: Side, i: number, code: string, dc = 0, dp = 0, dt?: string) {
  const sd = g.s.sides[side];
  sd.deck.splice(i, 0, code);
  const k = rankAt(sd.deck, i);
  const list = sd.deckMods?.[code];
  const m: DeckMod = dt !== undefined ? { c: dc, p: dp, t: dt } : { c: dc, p: dp };
  if (list && list.length > k) list.splice(k, 0, m);
  else if (dc || dp || dt !== undefined) {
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
  if (!u.code || !inPlay(g, u)) return false;
  const c0 = card(g, u.code).cost;
  const idx = sd.deck.map((_, i) => i).filter((i) => pick !== 'ge' || card(g, sd.deck[i]).cost + deckModAt(g, side, i).c >= c0);
  if (idx.length === 0) return false;
  const i = pick === 'top' ? idx[0] : idx[Math.floor(rand(g) * idx.length)];
  const z = u.zone;
  const t = takeFromDeck(g, side, i);
  const ci = sd.createdDeck.indexOf(t.code);
  if (ci >= 0) sd.createdDeck.splice(ci, 1);
  if (!returnToDeck(g, u, side)) {
    insertDeckAt(g, side, i, t.code, t.c, t.p, t.t);
    if (ci >= 0) sd.createdDeck.push(t.code);
    return false;
  }
  putIntoPlay(g, side, z, t.code, false, { created: ci >= 0, presMod: t.p });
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
  const ci = fd.createdDeck.indexOf(code);
  if (ci >= 0) {
    fd.createdDeck.splice(ci, 1);
    hc.created = true;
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
  mods: { costMod?: number; presMod?: number; created?: boolean; temp?: boolean } = {},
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
  if (mods.created) hc.created = true;
  if (g.rt.resolving) hc.lateDraw = true;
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
  if (i < 0) return false;
  const [hc] = sd.hand.splice(i, 1);
  sd.discard.push(hc.code);
  noteGone(g, side, hc.code);
  noteDiscard(g, side);
  log(g, `${side === 0 ? 'A' : 'B'} scarta ${card(g, hc.code).name}.`, undefined, side);
  handFx(g, hc)?.discarded?.(g, side, hc.code, 'hand');
  emit(g, { type: 'discarded', side, code: hc.code, by, fromWhere: 'hand', pres: card(g, hc.code).presence + hc.presMod });
  return true;
}

export function discardFromDeck(g: G, side: Side, n: number, by: Side | null) {
  const sd = g.s.sides[side];
  for (let i = 0; i < n && sd.deck.length > 0; i++) discardDeckAt(g, side, 0, by);
}

/** Scarta la carta in posizione i del mazzo. */
export function discardDeckAt(g: G, side: Side, index: number, by: Side | null) {
  const sd = g.s.sides[side];
  if (index < 0 || index >= sd.deck.length) return;
  const { code, p } = takeFromDeck(g, side, index);
  const ci = sd.createdDeck.indexOf(code);
  if (ci >= 0) sd.createdDeck.splice(ci, 1);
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
