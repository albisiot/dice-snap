// Flusso della partita: preparazione, inizio turno, controllo delle giocate, risoluzione, fine partita.
import { CONFIG } from './config';
import {
  addToken,
  asThreat,
  catalogCodes,
  card,
  deliverHidden,
  changePresence,
  computeBoard,
  discardFromHand,
  drawCard,
  emit,
  fxCode,
  handFx,
  fxOf,
  handBonus,
  handUntouchable,
  heldMove,
  heldOn,
  isUntouchable,
  sizeOf,
  sizeOfCode,
  tagPlayed,
  freeSlots,
  freshRuntime,
  frame,
  frameIfChanged,
  fxStep,
  inPlay,
  isEventCode,
  resolveEvent,
  leadWorth,
  worthNeeded,
  log,
  makeUnit,
  randInt,
  returnToHand,
  eliminate,
  shuffleInPlace,
  swapWithDeck,
  sideName,
  zoneName,
  findUnit,
  other,
  presenceOf,
  flagsOn,
  canMoveInto,
  moveUnit,
  threatFx,
  triggerArrive,
  armDelays,
  delayArrive,
  runDelays,
  endMutes,
  questPlayed,
  questsReady,
} from './core';
import { botDecider } from './deciders';
import { cardTexts } from './effects/compile';
import { allFilters, codePasses } from './effects/helpers';
import { W } from './theme';
import type { Db, Decider, ForceMode, G, HandCard, Mark, Move, Pending, Play, PlanStep, Result, Side, SideState, State, Threat, Unit } from './types';

export interface Setup {
  decks: [string[], string[]];
  seed: number;
  /** Facoltativo: Imprevisti fissati (3 in gioco + 3 di riserva), per i test. */
  threatIds?: string[];
  trial?: Trial;
}

/** Da dove comincia una prova dell'EDITOR, se non dal turno 1 col tabellone vuoto. */
export interface TrialScene {
  turn?: number;
  /** Un Imprevisto per rione (null: a caso). */
  threats?: (string | null)[];
  /** Le carte già in gioco: ci sono dal turno prima, senza il loro «All'arrivo». */
  board?: { side: Side; zone: number; code: string }[];
  /** Altre carte in mano insieme a quella da provare. */
  hand?: string[];
}
/** Una prova dell'EDITOR: la carta da provare si pesca al primo turno della prova, con i Dadi per giocarla subito; l'Imprevisto da provare sta nel primo rione. */
export interface Trial extends TrialScene {
  code?: string;
  threat?: string;
}

function emptySide(deck: string[]): SideState {
  return {
    deck: deck.slice(),
    hand: [],
    eliminated: [],
    discard: [],
    exiled: [],
    charge: 0,
    spent: 0,
    leftover: 0,
    chargePerm: 0,
    chargeNext: {},
    objDone: [],
    seen: [],
    drawn: 0,
    discarded: 0,
    returned: 0,
    foesEliminated: 0,
    playedZones: [],
    playedCodes: [],
    createdDeck: [],
    createdPlayed: 0,
  };
}

/** Basta il catalogo delle carte (db.cards): gli effetti compilati non servono. */
export function validateDeck(db: Pick<Db, 'cards'>, deck: string[]): string | null {
  if (deck.length !== CONFIG.deckSize) return `Il mazzo deve avere ${CONFIG.deckSize} carte (ne ha ${deck.length}).`;
  if (new Set(deck).size !== deck.length) return 'Le carte del mazzo devono essere tutte diverse.';
  for (const c of deck) if (!db.cards[c]) return `Carta sconosciuta nel mazzo: ${c}.`;
  for (const c of deck) if (db.cards[c].only) return `«${db.cards[c].name}» ${db.cards[c].only === 'effect' ? 'arriva solo con un effetto' : 'è ancora da finire'}: toglila dal mazzo.`;
  return null;
}

function pickThreats(g: G, ids?: string[]): { threats: Threat[]; reserve: Threat[] } {
  const all = g.db.threats;
  if (ids && ids.length >= CONFIG.zones) {
    const list = ids.map((id) => {
      const t = all.find((x) => x.id === id);
      if (!t) throw new Error(`Imprevisto sconosciuto: ${id}`);
      return t;
    });
    return { threats: list.slice(0, CONFIG.zones), reserve: list.slice(CONFIG.zones) };
  }
  // Gli Imprevisti speciali arrivano solo con l'effetto di una carta; uno ancora vuoto (né talenti né regole) non esce.
  const shuffled = shuffleInPlace(g, all.filter((t) => !t.special && (t.abilities.length > 0 || !!t.effects?.length)));
  const chosen: Threat[] = [];
  const places = new Set<string>();
  for (const t of shuffled) {
    if (chosen.length >= CONFIG.zones * 2) break;
    if (places.has(t.place)) continue;
    places.add(t.place);
    chosen.push(t);
  }
  for (const t of shuffled) {
    if (chosen.length >= CONFIG.zones * 2) break;
    if (!chosen.includes(t)) chosen.push(t);
  }
  return { threats: chosen.slice(0, CONFIG.zones), reserve: chosen.slice(CONFIG.zones) };
}

export function createGame(db: Db, setup: Setup, deciders?: [Decider, Decider]): G {
  for (const d of setup.decks) {
    const err = validateDeck(db, d);
    if (err) throw new Error(err);
  }
  const s: State = {
    turn: 0,
    lastTurn: CONFIG.turns,
    threats: [],
    revealed: Array(CONFIG.zones).fill(false),
    peeked: [Array(CONFIG.zones).fill(false), Array(CONFIG.zones).fill(false)],
    reserve: [],
    pool: [],
    zones: Array.from({ length: CONFIG.zones }, () => ({ destroyed: false, silenced: false })),
    units: [],
    sides: [emptySide(setup.decks[0]), emptySide(setup.decks[1])],
    marks: [],
    rng: setup.seed >>> 0,
    nextId: 1,
    nextOrder: 1,
    log: [],
    phase: 'plan',
    result: null,
    firstThisTurn: null,
  };
  const g: G = { s, db, decide: deciders ?? [botDecider, botDecider], rt: freshRuntime() };

  const { threats, reserve } = pickThreats(g, setup.threatIds);
  s.threats = threats;
  s.reserve = reserve;
  const trial = setup.trial;
  if (trial?.threat || trial?.threats) {
    // Ogni Imprevisto scelto al suo posto (una volta sola); negli altri rioni quelli a caso.
    const fixed: (Threat | undefined)[] = [];
    for (let z = 0; z < CONFIG.zones; z++) {
      const id = z === 0 && trial.threat ? trial.threat : trial.threats?.[z];
      fixed.push(fixed.some((t) => t?.id === id) ? undefined : db.threats.find((t) => t.id === id));
    }
    const rest = [...threats, ...reserve].filter((t) => !fixed.some((f) => f?.id === t.id));
    s.threats = fixed.map((t) => t ?? rest.shift()!);
    s.reserve = rest;
  }

  const inDecks = new Set([...setup.decks[0], ...setup.decks[1]]);
  const candidates = catalogCodes(db).filter((c) => !inDecks.has(c));
  s.pool = shuffleInPlace(g, candidates).slice(0, CONFIG.poolSize);

  for (const sd of s.sides) shuffleInPlace(g, sd.deck);
  for (const sd of s.sides) sd.startDeck = sd.deck.slice();

  // Effetti «Inizio partita», nell'ordine del mazzo, prima il lato A e poi il B.
  for (const side of [0, 1] as Side[]) {
    for (const code of s.sides[side].deck.slice()) fxCode(g, code)?.gameStart?.(g, side, code);
  }

  // La carta da provare: in fondo al mazzo mentre si pesca la mano iniziale, in cima per la pescata del primo turno
  // (così scattano anche i suoi effetti «Alla pesca» e «appena pescata»).
  const mine = s.sides[0];
  const tried = trial?.code && mine.deck.includes(trial.code) ? trial.code : null;
  const from = Math.min(Math.max(1, trial?.turn ?? 1), CONFIG.turns);
  const board = (trial?.board ?? []).filter((b) => db.cards[b.code] && db.cards[b.code].kind !== 'event');
  for (const b of board) if (b.code !== tried) s.sides[b.side].deck = s.sides[b.side].deck.filter((c) => c !== b.code);
  if (trial?.hand) mine.deck = [...trial.hand.filter((c) => mine.deck.includes(c)), ...mine.deck.filter((c) => !trial.hand!.includes(c))];
  if (tried) {
    mine.deck = [...mine.deck.filter((c) => c !== tried), tried];
    mine.chargePerm += Math.max(0, card(g, tried).cost - from);
  }
  for (const side of [0, 1] as Side[]) {
    for (let i = 0; i < CONFIG.startingHand; i++) drawCard(g, side);
  }
  for (const sd of s.sides) sd.opening = sd.hand.map((h) => h.code);
  if (trial) setScene(g, from, board);
  if (tried && mine.deck.includes(tried)) mine.deck = [tried, ...mine.deck.filter((c) => c !== tried)];
  startTurn(g);
  return g;
}

/** Una prova che non comincia da capo: i turni già passati (pescate, Imprevisti scoperti) e le carte già in gioco. */
function setScene(g: G, from: number, board: NonNullable<TrialScene['board']>) {
  const s = g.s;
  s.turn = from - 1;
  for (let z = 0; z < Math.min(from - 1, CONFIG.zones); z++) s.revealed[z] = true;
  for (const side of [0, 1] as Side[]) {
    // Una pescata per ogni turno passato, tolte le carte già giocate; resta il posto per quella di questo turno.
    const extra = from - 1 - board.filter((b) => b.side === side).length;
    for (let i = 0; i < extra && s.sides[side].hand.length < CONFIG.handLimit - 1; i++) drawCard(g, side);
  }
  for (const b of board) {
    if (freeSlots(g, b.side, b.zone) < sizeOfCode(g, b.code)) continue;
    const c = card(g, b.code);
    const u = makeUnit(g, b.side, b.zone, b.code, c.name, c.presence);
    u.data.played = u.arrivedTurn;
    s.units.push(u);
  }
  // Chi conduce all'inizio della prova conduceva già: nessuno «passa in testa» per questo.
  if (g.db.leadWatch) s.leads = computeBoard(g).leader.slice();
}

// ---------- Inizio turno ----------

/**
 * Dopo ogni passo del turno: se in un rione è cambiato chi conduce, le carte che lo aspettano reagiscono («Quando passi in
 * testa…», «Quando perdi il comando…»). Una reazione può cambiarlo di nuovo: si ricontrolla, ma non all'infinito.
 */
function checkLeads(g: G) {
  if (!g.db.leadWatch) return;
  const s = g.s;
  for (let round = 0; round < 6; round++) {
    const was = s.leads ?? s.zones.map(() => null);
    const now = computeBoard(g).leader.slice();
    s.leads = now;
    const changed = now.flatMap((l, z) => (l === was[z] ? [] : [z]));
    if (changed.length === 0) return;
    for (const z of changed) emit(g, { type: 'lead', zone: z, was: was[z], ...(now[z] === null ? {} : { side: now[z] }) });
    frameIfChanged(g, `Cambia chi conduce ${changed.length > 1 ? 'alcuni rioni' : `il ${zoneName(changed[0])}`}`);
  }
}

export function startTurn(g: G) {
  const s = g.s;
  if (s.phase === 'over') return;
  g.rt.resolving = false;
  // I «Ritardo (N)» delle carte arrivate nel turno appena finito cominciano a contare da quello.
  armDelays(g);
  s.turn++;
  s.firstThisTurn = null;
  log(g, `— Turno ${s.turn} —`);
  if (s.turn <= CONFIG.zones) {
    s.revealed[s.turn - 1] = true;
    const t = s.threats[s.turn - 1];
    log(g, `${W.threat} nel ${zoneName(s.turn - 1)}: ${t.name}.`);
  }
  // Chi comincia il turno in vantaggio (conduce più rioni): per «turno iniziato in vantaggio».
  const lead = computeBoard(g);
  for (const side of [0, 1] as Side[]) {
    if (leadWorth(lead, side) > leadWorth(lead, side === 0 ? 1 : 0)) s.sides[side].ledStarts = (s.sides[side].ledStarts ?? 0) + 1;
  }
  if (g.rt.frames) g.rt.ctx = `Turno ${s.turn}: si pesca e arrivano i ${W.dice}`;
  for (const side of [0, 1] as Side[]) {
    const sd = s.sides[side];
    drawCard(g, side, true);
    sd.charge = Math.max(0, s.turn + sd.chargePerm + (sd.chargeNext[s.turn] ?? 0));
    // «Non riceve i Dadi in più»: la prossima volta che ne avrebbe, restano quelli del turno.
    if (sd.cancelBonus && sd.charge > s.turn) {
      sd.charge = s.turn;
      sd.cancelBonus -= 1;
      log(g, `${side === 0 ? 'Tu non ricevi' : "L'avversario non riceve"} i ${W.dice} in più di questo turno.`);
    }
    sd.playedLast = sd.playedZones.length;
    sd.leftoverLast = sd.leftover;
    sd.spent = 0;
    sd.leftover = 0;
    sd.playedZones = [];
    sd.playedCodes = [];
    sd.revealN = 0;
  }
  frameIfChanged(g, `Turno ${s.turn}: si pesca e arrivano i ${W.dice}`);
  // L'Imprevisto appena scoperto: il suo «Quando si scopre» (dopo pescate e Dadi del turno).
  if (s.turn <= CONFIG.zones) {
    asThreat(g, () => threatFx(g, s.turn - 1)?.revealed?.(g, s.turn - 1));
    frameIfChanged(g, `${W.threat} nel ${zoneName(s.turn - 1)}: ${s.threats[s.turn - 1].name}`);
    // Le carte che reagiscono: «Quando si scopre un Imprevisto».
    emit(g, { type: 'threat_revealed', zone: s.turn - 1 });
    checkLeads(g);
  }
  // Gli Imprevisti già scoperti che fanno qualcosa «a inizio turno».
  for (let z = 0; z < Math.min(s.turn - 1, CONFIG.zones); z++) {
    if (!threatFx(g, z)?.startTurn) continue;
    asThreat(g, () => threatFx(g, z)?.startTurn?.(g, z));
    frameIfChanged(g, `${W.threat} nel ${zoneName(z)}: ${s.threats[z].name}`);
    checkLeads(g);
  }
  for (const u of s.units.slice()) {
    if (u.arrivedTurn < s.turn && inPlay(g, u)) fxOf(g, u)?.startTurn?.(g, u);
    checkLeads(g);
  }
  // Le carte in mano e nel mazzo con un effetto «A inizio turno».
  deliverHidden(g, { type: 'turn_start' });
  checkLeads(g);
  // Una carta arrivata a inizio turno non fa in tempo a cominciarlo in gioco: conta dal prossimo.
  armDelays(g);
  frameIfChanged(g, `Turno ${s.turn}`);
}

// ---------- Costi e posti ----------

function markActive(g: G, m: { from: number; until: number }) {
  return m.from <= g.s.turn && g.s.turn <= m.until;
}

/** Un segno «finché…»: chi l'ha messo è in gioco e la sua condizione è vera. */
const markHolds = (g: G, m: Mark): boolean => m.by === undefined || !!heldOn(g, { by: m.by, n: 1, c: m.c ?? 'always', k: 'shut' });

function hasSeeFirst(g: G, side: Side) {
  return g.s.marks.some((m) => m.kind === 'see_first' && m.side === side && markActive(g, m));
}

/** Vede la giocata avversaria prima di scegliere la sua (segno «see_first»). Se ce l'hanno tutti e due, si annulla. */
export function seesFirst(g: G, side: Side): boolean {
  return g.s.phase === 'plan' && hasSeeFirst(g, side) && !hasSeeFirst(g, other(side));
}

/**
 * Le chiusure di un rione lasciate dagli effetti delle carte, per un lato: 'now' chiuso in questo turno, 'next' chiuso nel prossimo,
 * 'last' questo è l'ultimo turno in cui si gioca qui. Contano solo le chiusure per tutte le carte (non «fino al Costo N»);
 * le regole degli Imprevisti si leggono nella loro scheda.
 */
export function zoneClosing(g: G, side: Side, zone: number): 'now' | 'next' | 'last' | null {
  const s = g.s;
  if (hasFreePlay(g, side)) return null;
  const ms = s.marks.filter(
    (m) => m.kind === 'no_play' && m.maxCost === undefined && (m.side === null || m.side === side) && (m.zone === undefined || m.zone === zone),
  );
  // Una chiusura «finché…» si sa solo per adesso: più avanti può essere finita.
  const closedAt = (t: number) => ms.some((m) => m.from <= t && t <= m.until && (m.by === undefined || (t === s.turn && markHolds(g, m))));
  if (closedAt(s.turn)) return 'now';
  // Una carta in gioco che chiude il rione finché resta («qui nessuno può più giocare carte»): vale anche per la carta più cara.
  // (Con la carta più cara e con la più economica: «solo le carte con Costo N o più» non chiude il rione.)
  const all = Object.values(g.db.cards);
  const probes = [all.reduce((a, c) => (c.cost > a.cost ? c : a)).code, all.reduce((a, c) => (c.cost < a.cost ? c : a)).code];
  if (probes.every((probe) => s.units.some((p) => fxOf(g, p)?.playRule?.(g, p, side, zone, probe)?.blocked))) return 'now';
  if (s.turn >= s.lastTurn || !closedAt(s.turn + 1)) return null;
  for (let t = s.turn + 2; t <= s.lastTurn; t++) if (!closedAt(t)) return 'next';
  return 'last';
}

/** Costo effettivo di una carta della mano giocata in un rione. Mai sotto 0. */
export function playCost(g: G, side: Side, hc: HandCard, zone: number, before?: PlanStep[]): number {
  const c = card(g, hc.code);
  let cost = c.cost + hc.costMod;
  let floor = false;
  let ceil = false;
  // Una carta intoccabile: gli effetti degli altri non ne cambiano il Costo.
  const alone = handUntouchable(g, side, hc);
  for (const p of alone ? [] : g.s.units) {
    const r = fxOf(g, p)?.playRule?.(g, p, side, zone, hc.code, before, hc);
    if (r?.costDelta) cost += r.costDelta;
    if (r?.costFloor) floor = true;
    if (r?.costCeil) ceil = true;
  }
  const own = handFx(g, hc);
  if (own?.handCost) cost += own.handCost(g, side, hc);
  if (!alone) cost += threatFx(g, zone)?.cost?.(g, zone, side, hc.code) ?? 0;
  // Costi cambiati solo per un turno (questa carta, o le carte giocate in quel turno).
  for (const t of hc.tmpCost ?? []) if (markActive(g, t)) cost += t.d;
  if (!alone) for (const h of hc.held ?? []) if (heldOn(g, h)) cost += h.n;
  let cap = Infinity;
  for (const m of alone ? [] : g.s.marks) {
    if (m.kind !== 'cost' || !markActive(g, m)) continue;
    if (m.side !== null && m.side !== side) continue;
    if (m.zone !== undefined && m.zone !== zone) continue;
    if (m.filter && m.filter !== 'none' && !allFilters(m.filter, m.fn ?? 0, (k, n) => (k === 'created' ? !!hc.created : codePasses(g, hc.code, k, n)))) continue;
    if (m.maxCost !== undefined) cap = Math.min(cap, m.maxCost);
    else cost += m.amount ?? 0;
  }
  cost = Math.min(cost, cap);
  // «Il Costo non può scendere / salire»: mai sotto (o sopra) quello scritto.
  if (floor) cost = Math.max(cost, c.cost);
  if (ceil) cost = Math.min(cost, c.cost);
  return Math.max(0, cost);
}

/** I Costi delle giocate di un turno, nell'ordine: ogni carta sa quali sono state giocate prima di lei. */
export function planCosts(g: G, side: Side, plays: Play[]): number[] {
  const sd = g.s.sides[side];
  const before: PlanStep[] = [];
  return plays.map((p) => {
    const hc = sd.hand.find((h) => h.hid === p.hid);
    if (!hc) return 0;
    const c = playCost(g, side, hc, p.zone, before);
    before.push({ code: hc.code, zone: p.zone, created: hc.created });
    return c;
  });
}

/** Quanto costerebbe la carta giocata dopo quelle già scelte, nel rione più conveniente (per la carta in mano). */
export function nextCostAnywhere(g: G, side: Side, hc: HandCard, plays: Play[]): number {
  let best = Infinity;
  for (let z = 0; z < CONFIG.zones; z++) best = Math.min(best, planCosts(g, side, [...plays, { hid: hc.hid, zone: z }]).at(-1)!);
  return best;
}

/** Il costo più basso fra i rioni (per mostrarlo sulla carta in mano). */
export function handCostAnywhere(g: G, side: Side, hc: HandCard): number {
  let best = Infinity;
  for (let z = 0; z < CONFIG.zones; z++) best = Math.min(best, playCost(g, side, hc, z));
  return best;
}

/** Una regola «Sempre» toglie a quel lato ogni chiusura dei rioni? */
export function hasFreePlay(g: G, side: Side): boolean {
  return g.s.units.some((p) => fxOf(g, p)?.freePlay?.(g, p, side));
}

/** Quante carte al massimo quel lato può giocare in questo turno, e la carta che lo decide (null: nessun limite). */
export function playLimitFor(g: G, side: Side): { n: number; by: string } | null {
  let out: { n: number; by: string } | null = null;
  for (const p of g.s.units) {
    const n = fxOf(g, p)?.playLimit?.(g, p, side);
    if (typeof n === 'number' && (out === null || n < out.n)) out = { n, by: p.name };
  }
  return out;
}

/** I rioni dove quel lato deve giocare la prima carta del turno (se può), con la carta che lo chiede. */
export function firstZonesFor(g: G, side: Side): { zone: number; by: string }[] {
  if (hasFreePlay(g, side)) return [];
  return g.s.units.filter((p) => fxOf(g, p)?.firstHere?.(g, p, side)).map((p) => ({ zone: p.zone, by: p.name }));
}

/**
 * null se la carta può entrare nel rione (senza contare i posti), altrimenti il motivo.
 * reveal: il controllo allo svelamento, che non ripete le regole della carta stessa («si gioca solo…»):
 * valgono quando la giochi.
 */
export function zoneBlock(g: G, side: Side, zone: number, code: string, reveal = false): string | null {
  const s = g.s;
  if (zone < 0 || zone >= CONFIG.zones) return 'Rione inesistente.';
  if (s.zones[zone].destroyed) return 'Il rione è distrutto.';
  if (hasFreePlay(g, side)) return null;
  const c = card(g, code);
  const own = fxCode(g, code);
  // «Si gioca e si sposta ovunque»: valgono solo i posti liberi e le regole della carta stessa.
  // Una carta intoccabile lo stesso: gli effetti delle altre carte e degli Imprevisti non la fermano.
  if (own && (own.freeSelf || handUntouchable(g, side, { code } as HandCard))) return !reveal && own.playSelf && !own.playSelf(g, side, zone, code) ? 'Questa carta non si può giocare qui ora.' : null;
  for (const p of s.units) {
    const r = fxOf(g, p)?.playRule?.(g, p, side, zone, code);
    if (r?.blocked) return `${p.name} impedisce di giocare qui.`;
  }
  if (threatFx(g, zone)?.blocked?.(g, zone, side, code)) return `L'${W.threat} «${s.threats[zone].name}» impedisce di giocare qui questa carta.`;
  for (const m of s.marks) {
    if (m.kind !== 'no_play' || !markActive(g, m) || !markHolds(g, m)) continue;
    if (m.side !== null && m.side !== side) continue;
    if (m.zone !== undefined && m.zone !== zone) continue;
    if (m.maxCost === undefined || c.cost <= m.maxCost) return 'Un effetto chiude questo rione.';
  }
  if (!reveal && own?.playSelf && !own.playSelf(g, side, zone, code)) return 'Questa carta non si può giocare qui ora.';
  return null;
}

export function canActivateNow(g: G, u: Unit): boolean {
  const fx = fxOf(g, u);
  if (!fx?.activate) return false;
  if (u.arrivedTurn >= g.s.turn) return false;
  if (fx.activateEachTurn) {
    if (u.data.actTurn === g.s.turn) return false;
  } else if (u.data.actUsed) return false;
  return fx.canActivate ? fx.canActivate(g, u) : true;
}

export function activationCost(g: G, u: Unit): number {
  return fxOf(g, u)?.activateCost ?? 0;
}

/**
 * Da dove viene il permesso di spostare una carta in questo turno: il suo «Spostabile», un effetto che
 * l'ha resa Spostabile, un'altra carta («Sempre») o un rione aperto agli spostamenti (solo verso quel rione).
 * «each»: vale una volta per turno e non si consuma.
 */
interface MoveRight {
  kind: 'own' | 'grant' | 'aura' | 'mark';
  each: boolean;
  zone?: number;
}

export function moveRights(g: G, u: Unit): MoveRight[] {
  const out: MoveRight[] = [];
  const t = g.s.turn;
  if (u.arrivedTurn >= t || u.data.pMoveTurn === t) return out;
  const fx = fxOf(g, u);
  if (fx?.movable && flagsOn(g, u, fx) && (!fx.movableIf || fx.movableIf(g, u))) {
    if (fx.movable === 'each') out.push({ kind: 'own', each: true });
    else if ((u.data.pMoved ?? 0) < (fx.movable === 'twice' ? 2 : 1)) out.push({ kind: 'own', each: false });
  }
  const until = u.data.gMoveUntil;
  if (until !== undefined && (u.data.gMoveFrom ?? 0) <= t && t <= until) {
    if (u.data.gMoveEach) out.push({ kind: 'grant', each: true });
    else if ((u.data.gMoveLeft ?? 0) > 0) out.push({ kind: 'grant', each: false });
  }
  // Una carta intoccabile non riceve permessi dagli altri.
  if (isUntouchable(g, u)) return out;
  if (heldMove(g, u)) out.push({ kind: 'aura', each: true });
  if (g.s.units.some((p) => p !== u && fxOf(g, p)?.grantsMove?.(g, p, u))) out.push({ kind: 'aura', each: true });
  for (const m of g.s.marks) {
    if (m.kind !== 'move_into' || !markActive(g, m) || m.zone === undefined || m.zone === u.zone) continue;
    if (m.side !== null && m.side !== u.side) continue;
    out.push({ kind: 'mark', each: true, zone: m.zone });
  }
  return out;
}

/** Una carta che il suo giocatore può spostare in questo turno (dal turno dopo l'arrivo). */
export function canMoveNow(g: G, u: Unit): boolean {
  return moveRights(g, u).length > 0;
}

/** I posti che prende una carta giocata: nessuno un Evento, due una carta GIGANTE. */
export const seatsOf = (g: G, code: string): number => (isEventCode(g, code) ? 0 : sizeOfCode(g, code));

/** Controlla le giocate di un lato. Restituisce null se sono lecite, altrimenti il motivo. */
export function validatePlays(g: G, side: Side, plays: Play[], acts: number[] = [], moves: Move[] = []): string | null {
  const s = g.s;
  if (s.phase !== 'plan') return 'La partita è finita.';
  const sd = s.sides[side];
  const seenHids = new Set<number>();
  const perZone = Array(CONFIG.zones).fill(0);
  let total = 0;
  // Gli spostamenti si fanno prima di svelare le carte: liberano un posto e ne occupano un altro.
  const seenMoves = new Set<number>();
  for (const m of moves) {
    if (seenMoves.has(m.uid)) return 'Una carta è stata spostata due volte.';
    seenMoves.add(m.uid);
    const u = findUnit(g, m.uid);
    if (!u || u.side !== side) return 'Spostamento non valido.';
    const rights = moveRights(g, u);
    if (rights.length === 0) return `${u.name} non si può spostare ora.`;
    if (!rights.some((r) => r.zone === undefined || r.zone === m.zone)) {
      const to = [...new Set(rights.map((r) => r.zone!))].map((z) => `nel ${zoneName(z)}`).join(' o ');
      return `${u.name} può spostarsi solo ${to}.`;
    }
    if (!canMoveInto(g, u, m.zone, side)) return `${u.name} non può andare nel ${zoneName(m.zone)}.`;
    perZone[m.zone] += sizeOf(u);
    perZone[u.zone] -= sizeOf(u);
    if (perZone[m.zone] > freeSlots(g, side, m.zone)) return 'Non ci sono più posti in quel rione.';
  }
  const afterMoves = perZone.slice();
  const before: PlanStep[] = [];
  for (const p of plays) {
    if (seenHids.has(p.hid)) return 'Una carta è stata giocata due volte.';
    seenHids.add(p.hid);
    const hc = sd.hand.find((h) => h.hid === p.hid);
    if (!hc) return 'Carta non in mano.';
    if (hc.lockedTurn === g.s.turn) return `${card(g, hc.code).name} è bloccata: non si può giocare in questo turno.`;
    const block = zoneBlock(g, side, p.zone, hc.code);
    if (block) return block;
    const n = seatsOf(g, hc.code);
    if (n > 0) {
      perZone[p.zone] += n;
      if (perZone[p.zone] > freeSlots(g, side, p.zone)) return n > 1 ? 'Una carta GIGANTE occupa due posti: in quel rione non ci sono.' : 'Non ci sono più posti in quel rione.';
    }
    total += playCost(g, side, hc, p.zone, before);
    before.push({ code: hc.code, zone: p.zone, created: hc.created });
  }
  // Regole «Sempre»: quante carte al massimo, e in quale rione va la prima carta del turno (se può).
  const lim = playLimitFor(g, side);
  if (lim && plays.length > lim.n) return `${lim.by}: puoi giocare al massimo ${lim.n === 1 ? 'una carta' : `${lim.n} carte`} per turno.`;
  if (plays.length > 0) {
    const req = firstZonesFor(g, side);
    if (req.length > 0 && !req.some((r) => r.zone === plays[0].zone)) {
      const hc = sd.hand.find((h) => h.hid === plays[0].hid)!;
      const can = req.find(
        (r) =>
          !zoneBlock(g, side, r.zone, hc.code) &&
          (isEventCode(g, hc.code) || afterMoves[r.zone] + seatsOf(g, hc.code) <= freeSlots(g, side, r.zone)) &&
          playCost(g, side, hc, r.zone) <= sd.charge,
      );
      if (can) return `${can.by}: la prima carta di questo turno va giocata nel ${zoneName(can.zone)}.`;
    }
  }
  const seenActs = new Set<number>();
  for (const uid of acts) {
    if (seenActs.has(uid)) return 'Attivazione ripetuta.';
    seenActs.add(uid);
    const u = findUnit(g, uid);
    if (!u || u.side !== side) return 'Attivazione non valida.';
    if (!canActivateNow(g, u)) return `${u.name} non si può attivare ora.`;
    total += activationCost(g, u);
  }
  if (total > sd.charge) return `Non hai abbastanza ${W.dice} (${total} su ${sd.charge}).`;
  return null;
}

// ---------- Giocate obbligate (sezione 3.5, punto 2) ----------

/** Il rione in cui la prima carta di un lato va giocata in questo turno («va giocata qui, se può»). */
export function forcedZone(g: G, side: Side): number | undefined {
  for (const m of g.s.marks) {
    if (m.kind !== 'force' || m.mode !== 'here' || !markActive(g, m)) continue;
    if (m.side !== null && m.side !== side) continue;
    if (m.zone !== undefined) return m.zone;
  }
  return undefined;
}

/** Le giocate obbligate che valgono per un lato in questo turno. */
export function forcedModes(g: G, side: Side): ForceMode[] {
  const out: ForceMode[] = [];
  // Una carta in mano può far giocare a caso le carte del suo lato (per esempio nei turni pari).
  for (const hc of g.s.sides[side].hand) {
    const m = handFx(g, hc)?.autoplay?.(g, side, hc);
    if (m && !out.includes(m)) out.push(m);
  }
  for (const m of g.s.marks) {
    if (m.kind !== 'force' || !markActive(g, m)) continue;
    if (m.side !== null && m.side !== side) continue;
    const mode = m.mode as ForceMode;
    if (!out.includes(mode)) out.push(mode);
  }
  // Un «Sempre» in gioco può obbligare le giocate di un lato (per esempio «la prima carta la gioca il caso»).
  for (const p of g.s.units) for (const m of fxOf(g, p)?.forces?.(g, p, side) ?? []) if (!out.includes(m)) out.push(m);
  return out;
}

/** I rioni in cui una carta può andare, dati i posti già presi dalle altre giocate e i Dadi rimasti. */
function zonesFor(g: G, side: Side, hc: HandCard, used: number[], budget: number, before?: PlanStep[]): number[] {
  const out: number[] = [];
  if (hc.lockedTurn === g.s.turn) return out;
  for (let z = 0; z < CONFIG.zones; z++) {
    if (zoneBlock(g, side, z, hc.code)) continue;
    const n = seatsOf(g, hc.code);
    if (n > 0 && used[z] + n > freeSlots(g, side, z)) continue;
    if (playCost(g, side, hc, z, before) > budget) continue;
    out.push(z);
  }
  return out;
}

function actsCost(g: G, acts: number[]): number {
  let t = 0;
  for (const uid of acts) {
    const u = findUnit(g, uid);
    if (u) t += activationCost(g, u);
  }
  return t;
}

/** Giocate a caso: la mano mescolata, ogni carta in un rione a caso finché i Dadi bastano. */
function randomPlays(g: G, side: Side, budget: number): Play[] {
  const used = Array(CONFIG.zones).fill(0);
  const plays: Play[] = [];
  const lim = playLimitFor(g, side);
  const before: PlanStep[] = [];
  for (const hc of shuffleInPlace(g, g.s.sides[side].hand.slice())) {
    if (lim && plays.length >= lim.n) break;
    const zs = zonesFor(g, side, hc, used, budget, before);
    if (zs.length === 0) continue;
    const z = zs[randInt(g, zs.length)];
    used[z] += seatsOf(g, hc.code);
    budget -= playCost(g, side, hc, z, before);
    before.push({ code: hc.code, zone: z, created: hc.created });
    plays.push({ hid: hc.hid, zone: z });
  }
  return plays;
}

/** Gli spostamenti del giocatore, prima delle sue attivazioni e delle sue carte. */
function moveByPlayer(g: G, side: Side, m: Move) {
  const u = findUnit(g, m.uid);
  if (!u || u.side !== side) return;
  const rights = moveRights(g, u).filter((r) => r.zone === undefined || r.zone === m.zone);
  if (rights.length === 0) return;
  // Prima i permessi che valgono ogni turno (non si consumano), poi quelli dati da un effetto, poi il suo.
  u.data.pMoveTurn = g.s.turn;
  if (!rights.some((r) => r.each)) {
    if (rights.some((r) => r.kind === 'grant')) u.data.gMoveLeft = (u.data.gMoveLeft ?? 0) - 1;
    else u.data.pMoved = (u.data.pMoved ?? 0) + 1;
  }
  if (moveUnit(g, u, m.zone, side)) frame(g, `${sideName(side)} sposta ${u.name}`);
}

/** Applica le giocate obbligate di un lato e restituisce le giocate e le attivazioni che valgono davvero. */
function applyForced(g: G, side: Side, plays: Play[], acts: number[]): { plays: Play[]; acts: number[] } {
  const modes = forcedModes(g, side);
  if (modes.length === 0) return { plays, acts };
  const sd = g.s.sides[side];
  const who = sideName(side);
  if (modes.includes('random')) {
    const out = randomPlays(g, side, sd.charge);
    const n = out.length === 0 ? 'nessuna carta' : out.length === 1 ? 'una carta' : `${out.length} carte`;
    log(g, `Le carte di ${who} le gioca il caso: ${n}.`, undefined, side);
    return { plays: out, acts: [] };
  }
  // «Le gioca il bot al posto tuo»: la giocata arriva già scelta dal bot (la partita la chiede al bot prima di risolvere).
  if (modes.includes('bot')) log(g, `Le carte di ${who} le gioca il bot.`, undefined, side);
  let out = plays;
  if (modes.includes('must') && out.length === 0) {
    const budget = sd.charge - actsCost(g, acts);
    for (const hc of shuffleInPlace(g, sd.hand.slice())) {
      const zs = zonesFor(g, side, hc, Array(CONFIG.zones).fill(0), budget);
      if (zs.length > 0) {
        out = [{ hid: hc.hid, zone: zs[randInt(g, zs.length)] }];
        break;
      }
    }
    log(
      g,
      out.length > 0 ? `${who} doveva giocare almeno una carta: ne gioca una il caso.` : `${who} doveva giocare almeno una carta, ma non può giocarne nessuna.`,
      undefined,
      side,
    );
  }
  // «La prima carta la gioca il caso»: al posto della prima carta scelta (o di nessuna) va una carta a caso della mano,
  // in un rione a caso, con i Dadi e i posti lasciati dalle altre carte scelte.
  if (modes.includes('first')) {
    const rest = out.slice(1);
    const used = Array(CONFIG.zones).fill(0);
    let budget = sd.charge - actsCost(g, acts);
    for (const p of rest) {
      const h = sd.hand.find((x) => x.hid === p.hid)!;
      used[p.zone] += seatsOf(g, h.code);
      budget -= playCost(g, side, h, p.zone);
    }
    const taken = new Set(rest.map((p) => p.hid));
    const lim = playLimitFor(g, side);
    let pick: Play | null = null;
    if (!lim || rest.length < lim.n) {
      for (const hc of shuffleInPlace(g, sd.hand.filter((h) => !taken.has(h.hid)))) {
        const zs = zonesFor(g, side, hc, used, budget);
        if (zs.length > 0) {
          pick = { hid: hc.hid, zone: zs[randInt(g, zs.length)] };
          break;
        }
      }
    }
    out = pick ? [pick, ...rest] : rest;
    log(
      g,
      pick ? `La prima carta di ${who} la gioca il caso: una carta a caso, in un ${W.zone} a caso.` : `La prima carta di ${who} la doveva giocare il caso, ma non c'è una carta da giocare.`,
      undefined,
      side,
    );
  }
  // «La prima carta va giocata qui, se può»: il rione lo indica il segno.
  const hereZ = forcedZone(g, side);
  if (modes.includes('here') && hereZ !== undefined && out.length > 0 && out[0].zone !== hereZ) {
    const [first, ...rest] = out;
    const hc = sd.hand.find((h) => h.hid === first.hid)!;
    const used = Array(CONFIG.zones).fill(0);
    let budget = sd.charge - actsCost(g, acts);
    for (const p of rest) {
      used[p.zone] += seatsOf(g, sd.hand.find((h) => h.hid === p.hid)!.code);
      budget -= playCost(g, side, sd.hand.find((h) => h.hid === p.hid)!, p.zone);
    }
    if (zonesFor(g, side, hc, used, budget).includes(hereZ)) {
      out = [{ hid: first.hid, zone: hereZ }, ...rest];
      log(g, `La prima carta di ${who} va nel ${zoneName(hereZ)}, come era obbligata a fare.`, undefined, side);
    } else {
      log(g, `La prima carta di ${who} doveva andare nel ${zoneName(hereZ)}, ma lì non può: resta dov'è.`, undefined, side);
    }
  }
  if (modes.includes('elsewhere') && out.length > 0) {
    const [first, ...rest] = out;
    const hc = sd.hand.find((h) => h.hid === first.hid)!;
    const used = Array(CONFIG.zones).fill(0);
    let budget = sd.charge - actsCost(g, acts);
    for (const p of rest) {
      used[p.zone] += seatsOf(g, sd.hand.find((h) => h.hid === p.hid)!.code);
      budget -= playCost(g, side, sd.hand.find((h) => h.hid === p.hid)!, p.zone);
    }
    const zs = zonesFor(g, side, hc, used, budget).filter((z) => z !== first.zone);
    if (zs.length > 0) {
      const z = zs[randInt(g, zs.length)];
      out = [{ hid: first.hid, zone: z }, ...rest];
      log(g, `La prima carta di ${who} va nel ${zoneName(z)} invece che nel ${zoneName(first.zone)}.`, undefined, side);
    } else {
      log(g, `La prima carta di ${who} non trova un altro ${W.zone} libero: resta dov'è.`, undefined, side);
    }
  }
  return { plays: out, acts };
}

// ---------- Segni sulle carte in mano (sezione 3.5, punto 6) ----------

/** Il veleno toglie Influenza (mai sotto 0), la condanna scarta la carta non giocata in tempo, la carta temporanea esce dal gioco. */
function handMarks(g: G) {
  for (const side of [0, 1] as Side[]) {
    const sd = g.s.sides[side];
    for (const hc of sd.hand.slice()) {
      if (hc.tempTurn !== undefined && g.s.turn >= hc.tempTurn) {
        const i = sd.hand.indexOf(hc);
        if (i >= 0) {
          sd.hand.splice(i, 1);
          sd.exiled.push(hc.code);
          log(g, `${card(g, hc.code).name}, temporanea, non è stata giocata in tempo: esce dal gioco.`, undefined, side);
        }
        continue;
      }
      if (hc.poison) {
        const now = card(g, hc.code).presence + hc.presMod;
        const lost = Math.min(hc.poison, Math.max(0, now));
        if (lost > 0) {
          hc.presMod -= lost;
          log(g, `Il veleno toglie ${lost} ${W.pres} a una carta nella mano di ${sideName(side)}.`, undefined, side);
        }
      }
      if (hc.tmpCost) {
        hc.tmpCost = hc.tmpCost.filter((t) => t.until > g.s.turn);
        if (hc.tmpCost.length === 0) delete hc.tmpCost;
      }
      if (hc.doomTurn !== undefined && g.s.turn >= hc.doomTurn) {
        log(g, `Una carta condannata di ${sideName(side)} non è stata giocata in tempo.`, undefined, side);
        discardFromHand(g, side, hc.hid, other(side));
      }
    }
  }
}

// ---------- Risoluzione del turno ----------

function revealCard(g: G, side: Side, pend: Pending) {
  const s = g.s;
  const sd = s.sides[side];
  const code = pend.hc.code;
  const c = card(g, code);
  const ev = c.kind === 'event';
  const block = zoneBlock(g, side, pend.zone, code, true) ?? (!ev && freeSlots(g, side, pend.zone) < sizeOfCode(g, code) ? 'nessun posto' : null);
  if (block) {
    if (sd.hand.length < CONFIG.handLimit) sd.hand.push(pend.hc);
    else sd.discard.push(code);
    log(g, `${sideName(side)}: ${c.name} non può entrare nel ${zoneName(pend.zone)} e torna in mano.`, undefined, side);
    frame(g, `${sideName(side)}: ${c.name} non può entrare e torna in mano`);
    return;
  }
  // Una carta intoccabile non si vede: gli effetti non la contano fra quelle giocate, e i segni non la toccano.
  const unseen = handUntouchable(g, side, pend.hc);
  // La N-esima carta svelata in questo turno (anche gli Eventi contano).
  const playN = (sd.revealN ?? 0) + 1;
  if (!unseen) sd.revealN = playN;
  if (ev) {
    // Un Evento: niente segni «la prossima carta» (valgono per i personaggi), niente posto occupato.
    if (pend.hc.created) {
      sd.createdPlayed++;
      sd.createdTurn = s.turn;
      sd.createdCost = (sd.createdCost ?? 0) + c.cost;
    }
    sd.playedTotal = (sd.playedTotal ?? 0) + 1;
    if (fxCode(g, code)?.arrive) sd.playedArrive = (sd.playedArrive ?? 0) + 1;
    sd.playedCodes.push(code);
    const eu = resolveEvent(g, side, pend.zone, code, { cost: pend.cost, created: pend.hc.created, muted: pend.hc.muted, text: pend.hc.textOf, extra: pend.hc.extra });
    if (eu && pend.hc.brandBy?.length) brandTriggered(g, eu, pend.hc.brandBy);
    sd.lastPlayed = code;
    questPlayed(g, side, pend.hc);
    frameIfChanged(g, `${sideName(side)}: Evento ${c.name} nel ${zoneName(pend.zone)}`);
    return;
  }
  // L'Influenza in più che aveva in mano (effetti «Sempre») resta.
  const u = makeUnit(g, side, pend.zone, code, c.name, c.presence + pend.hc.presMod + handBonus(g, side, pend.hc));
  u.costMod = pend.hc.costMod;
  u.data.drawnTurn = pend.hc.drawnTurn;
  if (pend.hc.lateDraw) u.data.lateDraw = 1;
  if (pend.hc.lim) Object.assign(u.data, pend.hc.lim);
  u.data.playN = playN;
  u.data.cost = pend.cost;
  u.data.played = s.turn;
  if (pend.hc.doubled) u.data.doubled = 1;
  if (pend.hc.muted) u.silenced = true;
  if (pend.hc.textOf) u.text = pend.hc.textOf;
  if (pend.hc.extra?.length) u.extra = [...pend.hc.extra];
  if (pend.hc.created) {
    u.data.created = 1;
    if (pend.hc.by !== undefined) u.data.by = pend.hc.by;
  }
  if (!unseen) {
    if (pend.hc.created) {
      sd.createdPlayed++;
      sd.createdTurn = s.turn;
      sd.createdCost = (sd.createdCost ?? 0) + c.cost;
    }
    sd.playedTotal = (sd.playedTotal ?? 0) + 1;
    if (fxCode(g, code)?.arrive) sd.playedArrive = (sd.playedArrive ?? 0) + 1;
    if (fxCode(g, code)?.movable) sd.movablePlayed = (sd.movablePlayed ?? 0) + 1;
  }

  const posts: { mode: string; m: (typeof s.marks)[number] }[] = [];
  let silenceArrive = false;
  /** «All'arrivo» con Ritardo: i turni di ogni conteggio, e se quello di adesso è rimandato. */
  const waits: number[] = [];
  let postponed = false;
  for (const m of unseen ? [] : s.marks) {
    if (m.kind !== 'next_card' || !markActive(g, m)) continue;
    if (m.side !== null && m.side !== side) continue;
    if (m.zone !== undefined && m.zone !== pend.zone) continue;
    if (m.uses !== undefined && m.uses <= 0) continue;
    if (m.filter && m.filter !== 'none' && !allFilters(m.filter, m.fn ?? 0, (k, n) => (k === 'created' ? !!pend.hc.created : codePasses(g, code, k, n)))) continue;
    switch (m.mode) {
      case 'zero':
        u.base = 0;
        break;
      case 'boost':
        u.bonus += m.amount ?? 0;
        break;
      case 'silence':
        u.silenced = true;
        break;
      case 'silence_arrive':
        silenceArrive = true;
        break;
      case 'delay_arrive':
        postponed = true;
        waits.push(m.amount ?? 1);
        break;
      case 'delay_again':
        waits.push(m.amount ?? 1);
        break;
      case 'cover':
        u.data.covered = 1;
        break;
      case 'copy_pres': {
        // La stessa Influenza della carta che ha messo il segno (se è ancora in gioco).
        const src = m.source !== undefined ? findUnit(g, m.source) : undefined;
        if (src && inPlay(g, src)) {
          u.base = presenceOf(g, src);
          u.bonus = 0;
        }
        break;
      }
      case 'eliminate':
      case 'bounce':
      case 'move_left':
      case 'move_right':
      case 'double':
      case 'devour':
      case 'give_source':
      case 'deck_swap':
        posts.push({ mode: m.mode, m });
        break;
    }
    if (m.uses !== undefined) m.uses--;
  }
  s.marks = s.marks.filter((m) => m.uses === undefined || m.uses > 0);

  s.units.push(u);
  if (!unseen) sd.playedCodes.push(code);
  // «Il tuo araldo è il prossimo personaggio che giochi».
  if (!unseen) for (const k of Object.keys(sd.heraldFor ?? {})) if (sd.heraldFor![k] === -1 && k !== code) sd.heraldFor![k] = u.uid;
  log(g, `${sideName(side)}: {0} nel ${zoneName(pend.zone)}.`, [u], side);
  const here = `${sideName(side)}: ${c.name} nel ${zoneName(pend.zone)}`;
  frame(g, here);
  emit(g, { type: 'arrived', unit: u, zone: u.zone, side, played: true });
  frameIfChanged(g, here);
  if (!unseen && pend.hc.brandBy?.length) brandTriggered(g, u, pend.hc.brandBy);
  if (!silenceArrive) {
    if (!postponed && inPlay(g, u)) triggerArrive(g, u);
    for (const n of waits)
      fxStep(g, u, { label: `All'arrivo · Ritardo (${n})`, moment: 'delay', body: `${postponed ? 'Rimandato: scatterà' : 'Scatterà di nuovo'} alla fine del turno ${s.turn + n}.`, always: false }, () => delayArrive(g, u, n));
  }
  emit(g, { type: 'arrive_effect', unit: u, zone: u.zone, side });
  // Le azioni legate alla carta nel mazzo («quando la giochi, ripete questo effetto»).
  for (const ch of pend.hc.chain ?? []) if (inPlay(g, u)) g.db.run?.(g, u, ch);
  for (const { mode, m } of posts) {
    if (!inPlay(g, u)) break;
    const src = m.source !== undefined ? findUnit(g, m.source) : undefined;
    const srcIn = !!src && inPlay(g, src);
    if (mode === 'eliminate') eliminate(g, u, null);
    else if (mode === 'bounce') {
      const z = u.zone;
      if (returnToHand(g, u, null)) addToken(g, side, z, 'Esca', 0);
    } else if (mode === 'move_left' || mode === 'move_right') {
      const to = u.zone + (mode === 'move_left' ? -1 : 1);
      if (canMoveInto(g, u, to, m.side ?? side)) moveUnit(g, u, to, m.side ?? side);
    } else if (mode === 'double') {
      const now = presenceOf(g, u);
      if (now > 0) changePresence(g, u, now, src?.side ?? side);
    } else if (mode === 'devour' && srcIn) {
      const gain = Math.max(0, presenceOf(g, u));
      const gone = eliminate(g, u, src!.side);
      if (gone && gain > 0 && inPlay(g, src!)) changePresence(g, src!, gain, src!.side);
    } else if (mode === 'give_source' && srcIn) changePresence(g, src!, m.amount ?? 0, src!.side);
    else if (mode === 'deck_swap') swapWithDeck(g, u.side, u, 'random');
  }
  if (!unseen) sd.lastPlayed = code;
  // «I primi N personaggi che peschi»: quando li hai giocati tutti si uniscono.
  if (pend.hc.tag) tagPlayed(g, side, pend.hc.tag, u);
  if (!unseen) questPlayed(g, side, pend.hc);
  frameIfChanged(g, here);
}

/** Marchio: chi aveva marchiato la carta appena giocata raddoppia la sua Influenza (se è ancora in gioco e ha l'effetto). */
function brandTriggered(g: G, played: Unit, markers: number[]) {
  for (const uid of new Set(markers)) {
    const m = findUnit(g, uid);
    if (!m || !inPlay(g, m) || m.side === played.side || !fxOf(g, m)) continue;
    const now = presenceOf(g, m);
    if (now <= 0) continue;
    log(g, `${sideName(m.side)}: {0} aveva marchiato quella carta e raddoppia la sua ${W.pres}.`, [m], m.side);
    changePresence(g, m, now, m.side);
  }
}

function activateUnit(g: G, side: Side, uid: number) {
  const u = findUnit(g, uid);
  if (!u || u.side !== side || !canActivateNow(g, u)) return;
  const fx = fxOf(g, u)!;
  if (fx.activateEachTurn) u.data.actTurn = g.s.turn;
  else u.data.actUsed = 1;
  if (!isUntouchable(g, u)) g.s.sides[side].actsUsed = (g.s.sides[side].actsUsed ?? 0) + 1;
  log(g, `${sideName(side)} attiva {0}.`, [u], side);
  frame(g, `${sideName(side)} attiva ${u.name}`);
  fx.activate!(g, u);
  emit(g, { type: 'activated', unit: u, zone: u.zone, side });
  frameIfChanged(g, `${sideName(side)} attiva ${u.name}`);
}

/** Gli Obiettivi in più, presi con il testo di altre carte: ognuno vale una volta per quella carta in gioco. */
function extraObjectives(g: G, u: Unit) {
  const list = inPlay(g, u) ? fxOf(g, u)?.moreObjectives : undefined;
  list?.forEach((ob, i) => {
    const key = `xo${i}`;
    if (u.data[key] || !inPlay(g, u) || !ob.done(g, u.side, u.code!, u)) return;
    u.data[key] = 1;
    log(g, `${sideName(u.side)} completa un altro obiettivo di {0}!`, [u], u.side);
    if (g.rt.frames) frameIfChanged(g, g.rt.ctx ?? '');
    ob.reward(g, u.side, u.code!, u);
    frame(g, `${sideName(u.side)} completa un altro obiettivo di ${u.name}`);
    if (g.db.goalWatch) emit(g, { type: 'objective', side: u.side, code: u.code!, unit: u, zone: u.zone });
  });
}

function checkObjectives(g: G) {
  const s = g.s;
  for (const side of [0, 1] as Side[]) {
    const sd = s.sides[side];
    const entries: { code: string; unit: Unit | null; hc?: HandCard }[] = [
      ...sd.hand.map((h) => ({ code: h.code, unit: null, hc: h })),
      ...s.units.filter((u) => u.side === side && u.code).map((u) => ({ code: u.code!, unit: u })),
    ];
    for (const { code, unit, hc } of entries) {
      if (unit) extraObjectives(g, unit);
      if (sd.objDone.includes(code)) continue;
      const fx = unit ? fxOf(g, unit) : hc?.extra ? handFx(g, hc) : fxCode(g, code);
      if (!fx?.objective) continue;
      if (unit && !inPlay(g, unit)) continue;
      if (!fx.objective.done(g, side, code, unit)) continue;
      sd.objDone.push(code);
      const name = card(g, code).name;
      log(g, `${sideName(side)} completa l'obiettivo di ${name}!`, undefined, side);
      // Lo svelamento mostra prima quello che era già successo, poi l'obiettivo completato e la sua ricompensa.
      if (g.rt.frames) frameIfChanged(g, g.rt.ctx ?? '');
      fx.objective.reward(g, side, code, unit);
      for (const u of s.units.slice()) {
        if (u.code === code && u.side === side && inPlay(g, u)) fxOf(g, u)?.onObjective?.(g, u);
      }
      if (g.rt.frames) {
        const t = cardTexts(card(g, code)).find((x) => x.moment === 'objective');
        const here = unit && inPlay(g, unit) && unit.zone >= 0 ? unit : null;
        frame(
          g,
          `${sideName(side)} completa l'obiettivo di ${name}`,
          here ? { uid: here.uid, side, code, name, label: 'Obiettivo completato', moment: 'objective', body: t?.body ?? '', did: true } : undefined,
        );
      }
      // «Quando completi l'obiettivo»: dopo la ricompensa.
      if (g.db.goalWatch) emit(g, { type: 'objective', side, code, ...(unit ? { unit, zone: unit.zone } : {}) });
    }
  }
}

export function zoneResult(g: G): Result {
  const b = computeBoard(g);
  const zones = b.leader;
  const c0 = leadWorth(b, 0);
  const c1 = leadWorth(b, 1);
  // Solo se un rione vale doppio: così si può spiegare il conto.
  const worth = {
    ...(b.rules?.worth.some((w) => w > 1) ? { worth: b.rules.worth } : {}),
    ...(b.rules?.low.some(Boolean) ? { low: b.rules.low } : {}),
  };
  const sum: [number, number] = [0, 0];
  for (const t of b.totals) {
    sum[0] += t[0];
    sum[1] += t[1];
  }
  const need = worthNeeded(b);
  if (c0 >= need) return { winner: 0, zones, totals: b.totals, sum, reason: 'zones', ...worth };
  if (c1 >= need) return { winner: 1, zones, totals: b.totals, sum, reason: 'zones', ...worth };
  if (sum[0] !== sum[1]) return { winner: sum[0] > sum[1] ? 0 : 1, zones, totals: b.totals, sum, reason: 'total', ...worth };
  return { winner: null, zones, totals: b.totals, sum, reason: 'draw', ...worth };
}

/**
 * Risolve il turno nell'ordine esatto della sezione 3.5. Lancia un errore se le giocate non sono lecite
 * e NeedChoice se una persona deve fare una scelta (il chiamante lavora su una copia e riprova con la risposta).
 */
export function resolveTurn(
  g: G,
  plays: [Play[], Play[]],
  acts: [number[], number[]] = [[], []],
  moves: [Move[], Move[]] = [[], []],
) {
  const s = g.s;
  for (const side of [0, 1] as Side[]) {
    const err = validatePlays(g, side, plays[side], acts[side], moves[side]);
    if (err) throw new Error(`Giocate di ${sideName(side)} non valide: ${err}`);
  }
  g.rt.resolving = true;

  // Giocate obbligate lasciate da certi effetti. «Le gioca il caso» annulla anche gli spostamenti.
  const forced = ([0, 1] as Side[]).map((side) => applyForced(g, side, plays[side], acts[side]));
  plays = [forced[0].plays, forced[1].plays];
  acts = [forced[0].acts, forced[1].acts];
  moves = ([0, 1] as Side[]).map((side) => (forcedModes(g, side).includes('random') ? [] : moves[side])) as [Move[], Move[]];

  // Le carte giocate lasciano la mano e restano coperte fino allo svelamento.
  const pending: [Pending[], Pending[]] = [[], []];
  // Da qui gli effetti possono colpire anche le carte giocate e non ancora svelate.
  g.rt.pending = pending;
  for (const side of [0, 1] as Side[]) {
    const sd = s.sides[side];
    let spent = 0;
    const before: PlanStep[] = [];
    for (const p of plays[side]) {
      const i = sd.hand.findIndex((h) => h.hid === p.hid);
      const hc = sd.hand[i];
      const cost = playCost(g, side, hc, p.zone, before);
      before.push({ code: hc.code, zone: p.zone, created: hc.created });
      spent += cost;
      pending[side].push({ hc, zone: p.zone, cost });
    }
    for (const p of pending[side]) sd.hand.splice(sd.hand.indexOf(p.hc), 1);
    for (const uid of acts[side]) {
      const u = findUnit(g, uid);
      if (u) spent += activationCost(g, u);
    }
    sd.spent = spent;
    sd.leftover = Math.max(0, sd.charge - spent);
    sd.playedZones = pending[side].filter((p) => !handUntouchable(g, side, p.hc)).map((p) => p.zone);
  }

  // Chi si svela per primo.
  let first: Side;
  const rf = ([0, 1] as Side[]).filter((side) =>
    s.marks.some((m) => m.kind === 'reveal_first' && m.side === side && markActive(g, m)),
  );
  if (rf.length === 1) first = rf[0];
  else {
    const b = computeBoard(g);
    const l0 = leadWorth(b, 0);
    const l1 = leadWorth(b, 1);
    first = l0 > l1 ? 0 : l1 > l0 ? 1 : (randInt(g, 2) as Side);
  }
  s.firstThisTurn = first;
  log(g, `Si svela per primo ${sideName(first)}.`);
  frame(g, `Si svela per primo ${sideName(first)}`);

  for (const side of [first, first === 0 ? 1 : 0] as Side[]) {
    for (const m of moves[side]) {
      moveByPlayer(g, side, m);
      checkLeads(g);
    }
    for (const uid of acts[side]) {
      activateUnit(g, side, uid);
      checkLeads(g);
    }
    while (pending[side].length > 0) {
      revealCard(g, side, pending[side].shift()!);
      checkLeads(g);
    }
  }
  delete g.rt.pending;

  // A fine turno, dalla più vecchia; poi le carte in mano e nel mazzo.
  if (g.rt.frames) g.rt.ctx = 'Fine del turno';
  for (const u of s.units.slice()) {
    if (inPlay(g, u)) fxOf(g, u)?.endTurn?.(g, u);
    // «In questo turno i tuoi effetti A fine turno scattano due volte».
    if (inPlay(g, u) && s.sides[u.side].endTwice === s.turn) fxOf(g, u)?.endTurn?.(g, u);
    checkLeads(g);
  }
  // Poi i «Ritardo (N)» che finiscono in questo turno.
  runDelays(g);
  checkLeads(g);
  for (let z = 0; z < CONFIG.zones; z++) {
    asThreat(g, () => threatFx(g, z)?.endTurn?.(g, z));
    frameIfChanged(g, `${W.threat} nel ${zoneName(z)}: ${s.threats[z].name}`);
    checkLeads(g);
  }
  deliverHidden(g, { type: 'turn_end' });
  checkLeads(g);

  handMarks(g);
  for (const side of [0, 1] as Side[]) {
    // Chi aveva finito il suo compito ma non trovava posto ci riprova.
    questsReady(g, side);
    const sd = s.sides[side];
    sd.leftoverStreak = sd.leftover > 0 ? (sd.leftoverStreak ?? 0) + 1 : 0;
    if (sd.charge > 0 && sd.leftover === 0) {
      sd.spentAllTurns = (sd.spentAllTurns ?? 0) + 1;
      sd.spentAllLast = s.turn;
    }
    if (sd.leftover > 0) sd.leftoverTurns = (sd.leftoverTurns ?? 0) + 1;
    if (sd.playedZones.length >= 2) sd.turns2 = (sd.turns2 ?? 0) + 1;
  }
  checkObjectives(g);

  if (s.turn >= s.lastTurn) {
    for (const u of s.units.slice()) {
      if (inPlay(g, u)) fxOf(g, u)?.gameEnd?.(g, u);
      checkLeads(g);
    }
    deliverHidden(g, { type: 'game_end' });
    checkLeads(g);
    frameIfChanged(g, 'Fine della partita');
    s.result = zoneResult(g);
    s.phase = 'over';
    const r = s.result;
    log(g, r.winner === null ? 'La partita finisce in parità.' : `Vince ${sideName(r.winner)}!`);
  } else endMutes(g);

  s.marks = s.marks.filter((m) => m.until > s.turn);
  g.rt.resolving = false;
  frame(g, 'Fine del turno');
}

/** Esegue un turno completo e passa al successivo (se la partita non è finita). */
export function playTurn(g: G, plays: [Play[], Play[]], acts: [number[], number[]] = [[], []], moves: [Move[], Move[]] = [[], []]) {
  resolveTurn(g, plays, acts, moves);
  if (g.s.phase !== 'over') startTurn(g);
}

