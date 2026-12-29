// Catalogo dei modelli di effetto (sezione 7). Ogni modello ha parametri con limiti,
// genera da solo il testo della carta e costruisce l'effetto per il motore.
// I «modelli d'azione» (act) possono scattare anche in altri momenti grazie a `on` (sezione 7.2).
import { CONFIG } from '../config';
import {
  baseOf,
  addChargeNext,
  addChargeNow,
  addMark,
  addToDeck,
  addToHand,
  addToken,
  changeDeckCard,
  chainDeckCard,
  markDeckCard,
  deckModAt,
  discardDeckAt,
  noteTouched,
  drawAt,
  takeFromDeck,
  insertDeckAt,
  atRandom,
  canMoveInto,
  card,
  mainTalent,
  setTalent,
  changePresence,
  changeSide,
  computeBoard,
  destroyZone,
  dieFace,
  freezeTotal,
  discardFromDeck,
  discardFromHand,
  drawCard,
  enterBlocked,
  makeUnit,
  eliminate,
  eliminatePending,
  extraTexts,
  exile,
  exileFromHand,
  addDeckText,
  noteCreated,
  takeCreated,
  growLarge,
  sizeOfCode,
  shielded,
  startQuest,
  usedLimits,
  canSilence,
  isUntouchable,
  handUntouchable,
  triggerArrive,
  findUnit,
  isEventCode,
  freeSlots,
  fuseInto,
  fuseGone,
  fxOf,
  addShield,
  leadCount,
  leadWorth,
  marginIn,
  swapHands,
  worthNeeded,
  log,
  moveUnit,
  noteSteal,
  other,
  presenceOf,
  seenPresence,
  isFrontLine,
  putIntoPlay,
  rand,
  randInt,
  rollDie,
  rolled,
  shuffleInPlace,
  swapWithDeck,
  returnToDeck,
  returnToHand,
  seen,
  silence,
  textChanged,
  transform,
  unitsIn,
  zoneName,
  inPlay,
  setDeckText,
  handFx,
  holdPresence,
  holdCost,
  holdMute,
  holdOn,
  isMuted,
  hasTalent,
  FOREVER,
  boostHand,
  catalogCodes,
  cloneG,
  delayArrive,
} from '../core';
import { CARDS } from '../../data/cards';
import { THREAT_OPTS, threatNameOf } from './threatList';
import { ABILITY_NAMES, W } from '../theme';
import { ABILITIES, type Ability, type Db, type EffectSpec, type Ev, type ForceMode, type G, type HandCard, type Side, type Threat, type Unit, type ZoneEffect } from '../types';
import {
  ACT_COUNTS,
  CARD_FILTERS,
  NAMES,
  teamOf,
  CMP_COUNTS,
  CMP_OPS,
  CONDITIONS,
  EVENT_FILTERS,
  PICK_WHERE,
  SAFE_WHAT,
  PICK_WHO,
  allFilters,
  codePasses,
  bindSelf,
  COUNTABLE,
  COUNTS,
  countedLabel,
  FILTER_N,
  TARGET_FILTERS,
  TARGET_FILTERS_REL,
  TARGET_LABELS,
  SELF_FILTERS,
  topOnly,
  TARGETS_ANY_ONE,
  TARGETS_DOUBLE,
  TARGETS_FOE,
  TARGETS_FOE_ONE,
  T_ANY,
  T_FOE_GROUP,
  T_FOE_ONE,
  T_OWN_GROUP,
  T_OWN_ONE,
  TARGETS_OWN,
  TARGETS_SILENCE,
  ZONE_SCOPES,
  SCOPE_TEXT,
  cond,
  condLabel,
  AT_TEXT,
  CMP_WITH,
  bareTarget,
  inZone,
  isHere,
  zonesWith,
  NOT,
  condPrefix,
  whileText,
  joinCond,
  joinFilters,
  count,
  countLabel,
  evPasses,
  filterParts,
  filterPhrase,
  forTargets,
  hasFilter,
  inScope,
  num,
  pseudoUnit,
  selectTargets,
  str,
  targetOpts,
  unitPasses,
  withFilter,
  type Opt,
  type P,
} from './helpers';

export type MomentKey =
  | 'arrive'
  | 'ongoing'
  | 'endTurn'
  | 'nextEnd'
  | 'delay'
  | 'startTurn'
  | 'react'
  | 'activate'
  | 'objective'
  | 'gameStart'
  | 'discard'
  | 'hand'
  | 'draw'
  | 'gameEnd'
  | 'hidden'
  | 'none';

export const MOMENTS: Record<MomentKey, { label: string; color: string; help: string }> = {
  arrive: { label: "All'arrivo", color: '#f5c542', help: 'Una volta, quando la carta si svela.' },
  ongoing: { label: 'Sempre', color: '#36cfe0', help: 'Finché è in gioco; ricalcolato di continuo.' },
  endTurn: { label: 'A fine turno', color: '#ff9640', help: 'Alla fine di ogni turno, mentre è in gioco.' },
  nextEnd: { label: 'Alla fine del prossimo turno', color: '#ffc27a', help: "Una volta, alla fine del turno dopo il suo arrivo, mentre è in gioco." },
  delay: { label: 'Ritardo (N)', color: '#c9e04a', help: "Una volta, dopo N turni interi passati in gioco: con Ritardo (1) alla fine del turno dopo il suo arrivo, con Ritardo (2) un turno più tardi." },
  startTurn: { label: 'A inizio turno', color: '#5bd46b', help: "All'inizio di ogni turno dopo il suo arrivo." },
  react: { label: 'Quando…', color: '#e455c9', help: 'Quando succede un fatto preciso.' },
  activate: { label: 'Attiva', color: '#9d6bff', help: "La usi tu, dal turno dopo l'arrivo; si risolve prima delle tue giocate." },
  objective: { label: 'Obiettivo', color: '#f4f4f4', help: 'A fine turno, in mano o in gioco: se la meta è raggiunta, ricompensa (una volta).' },
  gameStart: { label: 'Inizio partita', color: '#9aa1a9', help: 'Prima della mano iniziale.' },
  discard: { label: 'Allo scarto', color: '#b3aaa0', help: 'Quando questa carta viene scartata.' },
  hand: { label: 'In mano', color: '#ffb98a', help: 'Regole sul suo Costo o su dove e quando si gioca.' },
  draw: { label: 'Alla pesca', color: '#6cb8ff', help: 'Quando questa carta viene pescata.' },
  gameEnd: { label: 'Fine partita', color: '#ff5555', help: "Una volta, alla fine dell'ultimo turno, mentre è in gioco." },
  hidden: { label: 'Dalla mano o dal mazzo', color: '#7fd1b9', help: 'Agisce mentre la carta è ancora in mano o nel mazzo.' },
  none: { label: 'Nessun effetto', color: '#555b66', help: '' },
};

export interface ParamDef {
  key: string;
  label: string;
  /** «card»: il codice di una carta del catalogo (per «una carta precisa»). */
  type: 'int' | 'enum' | 'card';
  min?: number;
  max?: number;
  def: number | string;
  options?: Opt[];
  /** Mostra il campo nell'EDITOR solo quando serve (es. il numero di un filtro). */
  showIf?: (p: P) => boolean;
}

export type ActFn = (g: G, self: Unit, ev?: Ev) => void;

export interface TemplateDef {
  id: string;
  moment: MomentKey;
  label: string;
  params: ParamDef[];
  text(p: P): string;
  /** Modello d'azione: può scattare in altri momenti con `on`. */
  act?(p: P): ActFn;
  build?(p: P): ZoneEffect;
  /** «Ripeti per ogni…» contato per ciascun giocatore, sulle sue carte (es. «a ogni giocatore» in hand_cost). */
  perSide?(p: P): boolean;
}

const int = (key: string, label: string, min: number, max: number, def: number): ParamDef => ({ key, label, type: 'int', min, max, def });
const en = (key: string, label: string, options: Opt[], def?: string): ParamDef => ({
  key,
  label,
  type: 'enum',
  options,
  def: def ?? options[0].v,
});
const o = (pairs: [string, string][]): Opt[] => pairs.map(([v, label]) => ({ v, label }));
/** Una carta precisa del catalogo, scelta per codice. */
export const CARD_CODES = new Set(CARDS.map((c) => c.code));
/** Le carte create con l'EDITOR (codice → nome): si possono indicare anche loro come «una carta precisa». */
const EXTRA_CARDS = new Map<string, string>();
export function setExtraCards(cards: readonly { code: string; name: string }[]) {
  EXTRA_CARDS.clear();
  for (const c of cards) if (!CARD_CODES.has(c.code)) EXTRA_CARDS.set(c.code, c.name);
}
/** Una carta che si può indicare per codice: del catalogo, o fra quelle create (o fra `known`, se indicato). */
export const isCardCode = (code: string, known?: ReadonlySet<string>) => CARD_CODES.has(code) || (known ? known.has(code) : EXTRA_CARDS.has(code));
/** «Mette carte create in un mazzo»: false se è questa stessa carta che torna nel mazzo. */
const notThis = (p: P) => str(p, 'what') !== 'this';
const DEFAULT_CARD = CARDS[0]?.code ?? '';
const cardParam = (showIf: (p: P) => boolean): ParamDef => ({ key: 'code', label: 'Quale carta', type: 'card', def: DEFAULT_CARD, showIf });
/** Nomi delle carte viste in una partita (anche create e poi cancellate): servono solo per i testi. */
const SEEN_NAMES = new Map<string, string>();
export function rememberCardNames(cards: readonly { code: string; name: string }[]) {
  for (const c of cards) if (!CARD_CODES.has(c.code)) SEEN_NAMES.set(c.code, c.name);
}
export const cardName = (code: string) => `«${CARDS.find((c) => c.code === code)?.name ?? EXTRA_CARDS.get(code) ?? SEEN_NAMES.get(code) ?? code}»`;
NAMES.of = cardName;

const copiesOf = (n: number, code: string) => (n === 1 ? cardName(code) : `${n} copie di ${cardName(code)}`);
const COND = (def = 'always') => en('cond', 'Condizione', CONDITIONS, def);
/** Influenza data o tolta: per sempre, oppure solo mentre la condizione è vera (si accende e si spegne da sola). */
const WHILE_OPT: [string, string] = ['while', 'a condizione (finché è vera e questa carta è in gioco)'];
const KEEP = () => en('keep', 'Per quanto', o([['ever', 'per sempre'], WHILE_OPT]), 'ever');
/** L'effetto vale «finché…»: la condizione non decide se scatta, ma quando conta. Alcuni modelli lo dicono nel loro «Per quanto». */
export const isWhile = (p: Record<string, number | string> | undefined): boolean => p?.keep === 'while' || p?.span === 'while' || p?.dur === 'while';
/** La condizione di un effetto «finché…». */
const whileKey = (p: P): string => str(p, 'cond') || 'always';
const keepPrefix = (p: P): string => (isWhile(p) ? `${cap1(whileText(str(p, 'cond')))}, ` : condPrefix(str(p, 'cond')));
/** Cambia l'Influenza di una carta, per sempre o «finché…». */
const givePresence = (p: P, g: G, s: Unit, t: Unit, n: number) => void (isWhile(p) ? holdPresence(g, t, n, s, whileKey(p)) : changePresence(g, t, n, s.side));
const TL = (k: string | number) => {
  const [b, at] = String(k).split('|')[0].split('@');
  const m = /^(.*)#(\d+)$/.exec(b);
  const s = m ? countedLabel(m[1], Number(m[2])) : (TARGET_LABELS[b] ?? String(k));
  return at ? s.replace(/\bqui\b/, AT_TEXT[at] ?? 'qui') : s;
};
/** «di» e «a» articolate davanti a un bersaglio: «della carta», «alle tue carte», «di questa carta». */
const ARTIC: Record<'di' | 'a', Record<string, string>> = {
  di: { il: 'del', lo: 'dello', la: 'della', i: 'dei', gli: 'degli', le: 'delle', "l'": "dell'" },
  a: { il: 'al', lo: 'allo', la: 'alla', i: 'ai', gli: 'agli', le: 'alle', "l'": "all'" },
};
function artic(prep: 'di' | 'a', t: string): string {
  if (t.startsWith("l'")) return ARTIC[prep]["l'"] + t.slice(2);
  const m = /^(il|lo|la|i|gli|le) (.*)$/.exec(t);
  return m ? `${ARTIC[prep][m[1]]} ${m[2]}` : `${prep} ${t}`;
}
const di = (t: string) => artic('di', t);
const a_ = (t: string) => artic('a', t);
/** Filtri sulle carte non ancora in gioco (in mano, nel mazzo, la prossima giocata): niente linea né bonus. */
const CODE_FILTER_KEYS = [
  'none',
  'cost_le',
  'cost_ge',
  'cost_eq',
  'cost_even',
  'cost_odd',
  'cost_pair',
  'pres_le',
  'pres_ge',
  'ongoing',
  'arrive',
  'endturn',
  'discard_fx',
  'activate',
  'quick',
  'has_fx',
  'movable',
  'no_fx',
  'created',
  'named',
  'not_named',
  'team_of',
  ...TARGET_FILTERS.map((f) => f.v).filter((v) => /^(band|fam|rar|tal)_/.test(v)),
];
const NEXT_FILTERS = TARGET_FILTERS.filter((f) => CODE_FILTER_KEYS.includes(f.v));
/** Per le carte in mano e nel mazzo anche «solo Eventi» e «niente Eventi» («la prossima carta» vale solo per i personaggi). */
const KIND_FILTERS: Opt[] = [
  { v: 'event', label: 'solo Eventi' },
  { v: 'character', label: 'niente Eventi' },
];
const HAND_FILTERS = [...NEXT_FILTERS, ...KIND_FILTERS];
/** Per «Quali carte della mano»: anche i confronti con questa carta. */
const HAND_FILTERS_REL = [...HAND_FILTERS, ...SELF_FILTERS];
/** I filtri che guardano l'Influenza (per scegliere se contare anche i «Sempre»). */
const PRES_FILTERS = ['pres_le', 'pres_ge', 'boosted', 'weakened'];
/** I due campi del filtro: quale filtro e, se serve, il numero N. */
const FILTER_PARAMS = (rel = false): ParamDef[] => [
  en('tf', 'Solo carte…', rel ? TARGET_FILTERS_REL : TARGET_FILTERS, 'none'),
  { ...int('tn', 'N del filtro', 0, 12, 3), showIf: (p) => FILTER_N.includes(str(p, 'tf')) },
];
/** «Solo nei rioni dove…»: si guarda solo chi c'è (niente totali, così il calcolo non gira in tondo). */
const ZONE_ONLY: [string, string][] = [
  ['none', 'in tutti i rioni scelti'],
  ['own2', 'hai almeno 2 carte'],
  ['costs_diff', 'hai almeno 2 carte, tutte di Costo diverso'],
  ['own_full', 'hai tutti i posti pieni'],
  ['own_more', "hai più carte dell'avversario"],
  ['foe_none', "l'avversario non ha carte"],
  ['own_none', 'non hai carte'],
  ['own_arrive', "hai almeno una carta con un «All'arrivo»"],
];
const ZONE_ONLY_TEXT: Record<string, string> = Object.fromEntries(ZONE_ONLY.slice(1));
function zoneOnly(g: G, side: Side, z: number, k: string): boolean {
  if (!k || k === 'none') return true;
  const mine = unitsIn(g, z, side);
  const foes = unitsIn(g, z, other(side));
  switch (k) {
    case 'own2':
      return mine.length >= 2;
    case 'costs_diff': {
      const costs = mine.filter((u) => u.code).map((u) => card(g, u.code!).cost);
      return costs.length >= 2 && new Set(costs).size === costs.length;
    }
    case 'own_full':
      return freeSlots(g, side, z) <= 0;
    case 'own_more':
      return mine.length > foes.length;
    case 'own_arrive':
      return mine.some((u) => !!fxOf(g, u)?.arrive);
    case 'foe_none':
      return foes.length === 0;
    case 'own_none':
      return mine.length === 0;
  }
  return true;
}

/** «Per ogni carta scelta da te»: i quattro campi, visibili solo quando il conteggio (in `key`) è «pick». */
const PICK_PARAMS = (key: string): ParamDef[] => {
  const on = (p: P) => str(p, key) === 'pick';
  return [
    { ...en('kw', 'Carte di chi', PICK_WHO, 'own'), showIf: on },
    { ...en('kz', 'Dove', PICK_WHERE, 'here'), showIf: on },
    { ...en('kf', 'Con il filtro', EVENT_FILTERS, 'none'), showIf: on },
    { ...int('kn', 'N del filtro', 0, 12, 3), showIf: (p) => on(p) && FILTER_N.includes(str(p, 'kf')) },
  ];
};
/** Il conteggio vero: «pick» diventa «pick~own~here~cost_ge~5». */
const pickKey = (p: P, key: string) =>
  str(p, key) === 'pick' ? `pick~${str(p, 'kw') || 'own'}~${str(p, 'kz') || 'here'}~${str(p, 'kf') || 'none'}~${num(p, 'kn')}` : str(p, key);
/** « con Costo 3 o meno» dopo un gruppo di carte, oppure niente. */
const groupFilter = (p: P) => (str(p, 'tf') && str(p, 'tf') !== 'none' ? ` ${filterPhrase(str(p, 'tf'), num(p, 'tn'), true)}` : '');
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const carte = (n: number) => (n === 1 ? 'una carta' : `${n} carte`);
const dadi = (n: number) => `${n} ${n === 1 ? W.die : W.dice}`;
const cap1 = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function chooseZone(g: G, self: Unit, zones: number[], title: string, apply: (g: G, self: Unit, z: number) => void) {
  if (zones.length === 0) return;
  const idx =
    zones.length === 1
      ? 0
      : g.decide[self.side](
          g,
          self.side,
          { title: `${self.name}: ${title}`, options: zones.map((z) => ({ label: `${W.Zone} ${z + 1}` })), optional: false },
          (g2, i) => apply(g2, findUnit(g2, self.uid) ?? { ...self }, zones[i]),
        );
  if (idx >= 0) apply(g, self, zones[idx]);
}

/** Le scelte di «In quale rione» (oltre a «qui»). */
const atOpts = (keys: string[], label: (k: string) => string = (k) => AT_TEXT[k]): [string, string][] => keys.map((k) => [k, label(k)]);
const AT_ALL = Object.keys(AT_TEXT);
/** I rioni che vanno bene per una scelta di AT_TEXT, dal punto di vista di self (senza quelli distrutti). */
function atZones(g: G, self: Unit, key: string, ev?: Ev): number[] {
  const all = [0, 1, 2].filter((z) => z < CONFIG.zones && !g.s.zones[z]?.destroyed);
  switch (key) {
    case 'center':
      return all.filter((z) => z === 1);
    case 'left':
    case 'right':
      return self.zone < 0 ? [] : all.filter((z) => z === self.zone + (key === 'left' ? -1 : 1));
    case 'other':
      return all.filter((z) => z !== self.zone);
    case 'losing':
    case 'winning': {
      const b = computeBoard(g);
      return all.filter((z) => {
        const m = marginIn(b.rules, z, self.side, b.totals[z]);
        return key === 'losing' ? m < 0 : m > 0;
      });
    }
    case 'ev_zone':
      return all.filter((z) => z === evZoneOf(ev));
    case 'prev_zone':
      return all.filter((z) => z === g.rt.prev.find((h) => h.zone !== undefined)?.zone);
  }
  return all;
}
/** Trova il rione (a scelta lo chiede, se sono più di uno ne prende uno a caso) e lì fa l'azione; `ok` tiene solo quelli dove serve a qualcosa. */
function atZone(g: G, self: Unit, key: string, ev: Ev | undefined, title: string, ok: (z: number) => boolean, run: (g: G, self: Unit, z: number) => void) {
  const zones = atZones(g, self, key, ev).filter(ok);
  if (key === 'pickz') return chooseZone(g, self, zones, title, run);
  const z = zones.length > 1 ? atRandom(g, zones) : zones[0];
  if (z !== undefined) run(g, self, z);
}

// ---------- Destinazioni degli spostamenti ----------

/** Dove si mettono pedine, carte e copie: i rioni scelti (vuoto se non ce n'è uno). */
const TOKEN_WHERE: [string, string][] = [
  ['here', 'qui'],
  ['others', 'in ogni altro rione'],
  ['all', 'in ogni rione'],
  ['random', 'in rioni a caso'],
  ['other', 'in un altro rione a caso'],
  ['left', 'nel rione a sinistra'],
  ['right', 'nel rione a destra'],
  ['center', 'nel rione centrale'],
  ...atOpts(['pickz', 'losing', 'winning']),
];
const PLACE_WHERE: [string, string][] = [
  ['here', 'qui'],
  ['random', 'in un rione a caso'],
  ['other', 'in un altro rione a caso'],
  ['left', 'nel rione a sinistra'],
  ['right', 'nel rione a destra'],
  ['center', 'nel rione centrale'],
  ['weakest', `nel rione dove hai meno ${W.pres}`],
  ['ev_zone', 'nel rione di quella carta'],
  ['ev_from', 'nel rione da cui si è spostata'],
  ['zone0', 'nel primo rione (quello a sinistra)'],
  ['zone2', 'nel terzo rione (quello a destra)'],
  ...atOpts(['pickz', 'losing', 'winning', 'prev_zone']),
];
/** Il rione della carta dell'evento (per una carta spostata: quello dove è arrivata). */
function evZoneOf(ev?: Ev): number | undefined {
  if (!ev) return undefined;
  return ev.type === 'moved' ? ev.to : (ev.unit?.zone ?? ev.zone);
}
/** Dove si mette in gioco una carta: un rione, oppure una per ogni rione indicato. */
const SUMMON_WHERE: [string, string][] = [
  ...PLACE_WHERE,
  ['others', 'in ogni altro rione'],
  ['all', 'in ogni rione'],
  ['prev_zones', "al posto di ogni carta colpita dall'effetto prima (nel suo rione)"],
];
/** I rioni per «where» dal punto di vista di self (per side): un rione solo, oppure tutti quelli indicati. */
function placeZones(g: G, self: Unit, side: Side, where: string, ev?: Ev, size = 1): number[] {
  const all = [0, 1, 2].filter((z) => !g.s.zones[z]?.destroyed);
  const free = all.filter((z) => freeSlots(g, side, z) >= size);
  const one = (z: number | undefined) => (z !== undefined && all.includes(z) ? [z] : []);
  if (/^z\d$/.test(where)) return one(Number(where[1]));
  switch (where) {
    case 'losing':
    case 'winning':
    case 'prev_zone':
      return one(atRandom(g, atZones(g, self, where, ev).filter((z) => free.includes(z))));
    case 'here':
      return one(self.zone);
    case 'others':
      return all.filter((z) => z !== self.zone);
    case 'all':
      return all;
    case 'random':
      return one(atRandom(g, free));
    case 'other':
      return one(atRandom(g, free.filter((z) => z !== self.zone)));
    case 'left':
      return one(self.zone - 1);
    case 'right':
      return one(self.zone + 1);
    case 'center':
      return one(1);
    case 'zone0':
      return one(0);
    case 'zone2':
      return one(2);
    case 'ev_zone':
      return one(evZoneOf(ev));
    case 'ev_from':
      return one(ev?.type === 'moved' ? ev.from : undefined);
    case 'prev_zones':
      // Una carta per ogni carta colpita dall'effetto prima, nel rione dov'era.
      return g.rt.prev.flatMap((h) => (h.zone !== undefined && all.includes(h.zone) ? [h.zone] : []));
    case 'weakest': {
      if (free.length === 0) return [];
      const b = computeBoard(g);
      const min = Math.min(...free.map((z) => b.totals[z][side]));
      return one(atRandom(g, free.filter((z) => b.totals[z][side] === min)));
    }
  }
  return [];
}

const DEST_TEXT: Record<string, string> = {
  random: 'in un altro rione a caso',
  choose: 'in un altro rione a tua scelta',
  losing: 'in un rione dove stai perdendo',
  center: 'nel rione centrale',
  left: 'di un rione a sinistra',
  right: 'di un rione a destra',
  weakest: `nel rione dove hai meno ${W.pres}`,
  emptiest: 'nel rione con meno carte',
  lowest_total: 'nel rione con il totale più basso (il tuo più quello avversario)',
  here: 'qui (solo per le carte di altri rioni)',
  ev_zone: 'nel rione di quella carta',
  back: "nel rione da cui si era spostata l'ultima volta",
  foe_new_stronger: `nel rione di una carta con più ${W.pres} di questa giocata dall'avversario in questo turno`,
  game_win: "in un rione dove così vinci la partita (se c'è)",
  game_lose: "in un rione dove così perdi la partita (se c'è)",
};
/** Le destinazioni che guardano la partita intera (niente «se così vinci quel rione»). */
const GAME_DESTS = ['game_win', 'game_lose'];

/** Come andrebbe se t fosse nel rione z (senza eventi): chi conduce quel rione e chi vincerebbe la partita. */
function whatIf(g: G, t: Unit, z: number): { leader: Side | null; winner: Side | null } {
  const gc = cloneG(g, { quiet: true });
  const tc = gc.s.units.find((u) => u.uid === t.uid);
  if (tc) {
    tc.zone = z;
    tc.order = gc.s.nextOrder++;
  }
  const b = computeBoard(gc);
  const led = ([0, 1] as Side[]).map((sd) => leadWorth(b, sd));
  const need = worthNeeded(b);
  const sum = [0, 1].map((sd) => b.totals.reduce((a, x) => a + x[sd], 0));
  const winner: Side | null = led[0] >= need ? 0 : led[1] >= need ? 1 : sum[0] !== sum[1] ? (sum[0] > sum[1] ? 0 : 1) : null;
  return { leader: b.leader[z], winner };
}
const DESTS = (keys: string[]) => o(keys.map((k) => [k, DEST_TEXT[k]] as [string, string]));
const MOVE_DESTS = ['random', 'choose', 'center', 'left', 'right', 'weakest', 'emptiest', 'lowest_total', 'back'];
/** «Porta con sé» per «Si sposta»: una carta del rione da cui parte va con lei. */
const DRAG: [string, string][] = [
  ['none', 'niente'],
  ['foe_random', 'una carta avversaria a caso di qui'],
  ['foe_strongest', 'la carta avversaria più forte di qui'],
  ['foe_weakest', 'la carta avversaria più debole di qui'],
  ['own_random', "un'altra tua carta a caso di qui"],
];

/** I rioni dove può andare t secondo la destinazione (per «a tua scelta» e «a caso» tutti quelli liberi). */
function destZones(g: G, t: Unit, dest: string, mine: Side, by: Side, ev?: Ev): number[] {
  const zones = [0, 1, 2].filter((z) => canMoveInto(g, t, z, by));
  switch (dest) {
    case 'center':
      return zones.filter((z) => z === 1);
    case 'left':
      return zones.filter((z) => z === t.zone - 1);
    case 'right':
      return zones.filter((z) => z === t.zone + 1);
    case 'losing': {
      const b = computeBoard(g);
      return zones.filter((z) => marginIn(b.rules, z, mine, b.totals[z]) < 0);
    }
    case 'weakest':
    case 'emptiest': {
      if (zones.length === 0) return [];
      const b = computeBoard(g);
      const score = (z: number) => (dest === 'weakest' ? b.totals[z][mine] : g.s.units.filter((u) => u.zone === z).length);
      const min = Math.min(...zones.map(score));
      return zones.filter((z) => score(z) === min);
    }
    case 'lowest_total': {
      // Fra tutti i rioni, anche quelli pieni: se il più basso è quello dov'è già, resta lì.
      const b = computeBoard(g);
      const sum = (z: number) => b.totals[z][0] + b.totals[z][1];
      const open = [0, 1, 2].filter((z) => !g.s.zones[z].destroyed);
      const min = Math.min(...open.map(sum));
      return sum(t.zone) === min ? [] : zones.filter((z) => sum(z) === min);
    }
    case 'ev_zone': {
      const z = evZoneOf(ev);
      return zones.filter((x) => x === z);
    }
    case 'back':
      return zones.filter((x) => x === t.data.prevZone);
    case 'foe_new_stronger': {
      const b = computeBoard(g);
      const me = t.data.snapP ?? b.pres.get(t.uid) ?? 0;
      const zs = new Set(g.s.units.filter((u) => u.side !== mine && u.data.played === g.s.turn && (b.pres.get(u.uid) ?? 0) > me).map((u) => u.zone));
      return zones.filter((z) => zs.has(z));
    }
    case 'game_win':
    case 'game_lose': {
      const want = dest === 'game_win' ? mine : other(mine);
      return zones.filter((z) => whatIf(g, t, z).winner === want);
    }
  }
  return zones;
}

/** Sposta t secondo la destinazione: a scelta chiede, altrimenti sceglie a caso fra i rioni possibili. */
interface MoveOpts {
  /** L'evento della reazione (per «nel rione di quella carta»). */
  ev?: Ev;
  /** Solo nei rioni dove, arrivata lì, conduci quel rione. */
  win?: boolean;
  /** Dopo lo spostamento riuscito, con la carta spostata. */
  then?: (g: G, moved: Unit) => void;
}

/** Sposta t secondo la destinazione: a scelta chiede, altrimenti sceglie a caso fra i rioni possibili. */
function moveTo(g: G, self: Unit, t: Unit, dest: string, title: string, after?: (g: G, s: Unit) => void, x: MoveOpts = {}) {
  let zones = destZones(g, t, dest, self.side, self.side, x.ev);
  if (x.win) zones = zones.filter((z) => whatIf(g, t, z).leader === self.side);
  if (dest === 'choose') {
    chooseZone(g, self, zones, title, (g2, s2, z) => {
      const t2 = findUnit(g2, t.uid);
      if (t2) {
        after?.(g2, s2);
        if (moveUnit(g2, t2, z, s2.side)) x.then?.(g2, t2);
      }
    });
    return;
  }
  const z = atRandom(g, zones);
  if (z !== undefined) {
    after?.(g, self);
    if (moveUnit(g, t, z, self.side)) x.then?.(g, t);
  }
}

/** Due rioni si scambiano di posto, con le loro carte, i loro Imprevisti e i segni. */
function swapZones(g: G, a: number, b: number) {
  const s = g.s;
  const sw = <X>(arr: X[]) => {
    [arr[a], arr[b]] = [arr[b], arr[a]];
  };
  const swz = (z: number) => (z === a ? b : z === b ? a : z);
  sw(s.threats);
  sw(s.revealed);
  sw(s.peeked[0]);
  sw(s.peeked[1]);
  sw(s.zones);
  if (s.leads) sw(s.leads);
  for (const u of s.units) u.zone = swz(u.zone);
  for (const m of s.marks) if (m.zone !== undefined) m.zone = swz(m.zone);
  for (const sd of s.sides) if (sd.flags) for (const k of Object.keys(sd.flags)) sd.flags[k] = swz(sd.flags[k]);
  log(g, `Il ${zoneName(a)} e il ${zoneName(b)} si scambiano di posto.`);
}

/** Le carte in gioco che un effetto può vedere: tutte, tranne quelle intoccabili (questa stessa carta si vede sempre). */
const visible = (g: G, self?: Unit): Unit[] => (g.db.untouchable?.size ? g.s.units.filter((u) => u === self || !isUntouchable(g, u)) : g.s.units);
/** Lo stesso per le carte in mano. */
const visibleHand = (g: G, side: Side): HandCard[] => (g.db.untouchable?.size ? g.s.sides[side].hand.filter((h) => !handUntouchable(g, side, h)) : g.s.sides[side].hand);

function pickHand(g: G, side: Side, which: string, filter?: (h: HandCard) => boolean): HandCard[] {
  const hand = filter ? visibleHand(g, side).filter(filter) : visibleHand(g, side);
  if (hand.length === 0) return [];
  const costOf = (h: HandCard) => card(g, h.code).cost + h.costMod;
  switch (which) {
    case 'all':
      return hand.slice();
    case 'created':
      return hand.filter((h) => h.created);
    case 'last':
      return [hand[hand.length - 1]];
    case 'first':
      return [hand[0]];
    case 'random':
      return [atRandom(g, hand)!];
    case 'costly':
      return [hand.reduce((a, b) => (costOf(b) > costOf(a) ? b : a))];
    case 'cheap':
      return [hand.reduce((a, b) => (costOf(b) < costOf(a) ? b : a))];
    case 'strong':
    case 'weak': {
      const presOf = (h: HandCard) => card(g, h.code).presence + h.presMod;
      const hi = which === 'strong';
      return [hand.reduce((a, b) => ((hi ? presOf(b) > presOf(a) : presOf(b) < presOf(a)) ? b : a))];
    }
  }
  return [];
}

// Segni sulle carte della mano avversaria (sezione 6.4): veleno e condanna.
const MARK_WHICH: [string, string][] = [
  ['random', 'una carta a caso'],
  ['costly', 'la più costosa'],
  ['cheap', 'la più economica'],
  ['strong', `quella con più ${W.pres}`],
];
const FOE_HAND_TEXT: Record<string, string> = {
  random: 'una carta a caso della mano avversaria',
  costly: 'la carta più costosa della mano avversaria',
  cheap: 'la carta più economica della mano avversaria',
  strong: `la carta con più ${W.pres} della mano avversaria`,
  all: 'tutte le carte della mano avversaria',
};

// «Doppio» ha senso solo sulle carte con un «Sempre» che dà o toglie Influenza.
const OWN_ONGOING_WHICH: [string, string][] = [
  ['random', 'una a caso'],
  ['costly', 'la più costosa'],
  ['strong', `quella con più ${W.pres}`],
  ['all', 'tutte'],
];
const OWN_ONGOING_TEXT: Record<string, string> = {
  random: 'una tua carta in mano con «Sempre», a caso',
  costly: 'la tua carta in mano con «Sempre» più costosa',
  strong: `la tua carta in mano con «Sempre» e più ${W.pres}`,
  all: 'tutte le tue carte in mano con «Sempre»',
};

const FORCE_TEXT: Record<string, string> = {
  random: "Nel prossimo turno le carte dell'avversario le gioca il caso: carte e rioni a sorte.",
  must: "Nel prossimo turno l'avversario deve giocare almeno una carta: se non lo fa, ne gioca una il caso.",
  elsewhere: `Nel prossimo turno la prima carta dell'avversario va in un altro ${W.zone}, a sorte.`,
  here: "Nel prossimo turno l'avversario deve giocare qui la sua prima carta, se può.",
};

/** I testi di «Obbliga le giocate finché è in gioco», per chi e come. */
const O_FORCE_TEXT: Record<string, Record<string, string>> = {
  own: {
    first: `Ogni turno la tua prima carta la gioca il caso: una carta a caso della tua mano, in un ${W.zone} a caso, anche se non ne scegli nessuna. Le altre le scegli tu.`,
    random: 'Ogni turno le tue carte le gioca il caso: carte e rioni a sorte.',
    must: 'Ogni turno devi giocare almeno una carta: se non lo fai, ne gioca una il caso.',
    elsewhere: `Ogni turno la tua prima carta va in un altro ${W.zone}, a sorte.`,
  },
  foe: {
    first: `Ogni turno la prima carta dell'avversario la gioca il caso: una carta a caso della sua mano, in un ${W.zone} a caso, anche se non ne sceglie nessuna. Le altre restano quelle scelte.`,
    random: "Ogni turno le carte dell'avversario le gioca il caso: carte e rioni a sorte.",
    must: "Ogni turno l'avversario deve giocare almeno una carta: se non lo fa, ne gioca una il caso.",
    elsewhere: `Ogni turno la prima carta dell'avversario va in un altro ${W.zone}, a sorte.`,
  },
  all: {
    first: `Ogni turno la prima carta di ogni giocatore la gioca il caso: una carta a caso della sua mano, in un ${W.zone} a caso, anche se non ne sceglie nessuna. Le altre restano quelle scelte.`,
    random: 'Ogni turno le carte di tutti e due i giocatori le gioca il caso: carte e rioni a sorte.',
    must: 'Ogni turno ogni giocatore deve giocare almeno una carta: se non lo fa, ne gioca una il caso.',
    elsewhere: `Ogni turno la prima carta di ogni giocatore va in un altro ${W.zone}, a sorte.`,
  },
};

const HAND_WHICH = o([
  ['all', 'tutte le carte'],
  ['random', 'una carta a caso'],
  ['costly', 'la carta più costosa'],
  ['cheap', 'la carta più economica'],
  ['strong', `la carta con più ${W.pres}`],
  ['weak', `la carta con meno ${W.pres}`],
  ['first', 'la più a sinistra (la prima arrivata in mano)'],
  ['last', "l'ultima carta arrivata in mano"],
  ['created', 'le carte create'],
]);
/** Le scelte con cui ha senso dire «quante» (le altre prendono già tutte le carte). */
const HAND_K = ['random', 'costly', 'cheap', 'strong', 'weak', 'first', 'last'];
/** Quali carte della mano, quante e con quale filtro. */
const HAND_PARAMS = (def = 'random'): ParamDef[] => [
  en('which', 'Quali', HAND_WHICH, def),
  { ...int('k', 'Quante', 1, 3, 1), showIf: (p) => HAND_K.includes(str(p, 'which')) },
  en('hf', 'Solo carte…', HAND_FILTERS_REL, 'none'),
  { ...int('hn', 'N del filtro', 0, 12, 3), showIf: (p) => FILTER_N.includes(str(p, 'hf')) },
];
/** La carta della mano passa il filtro? Costo e Influenza contano le modifiche. */
function handPasses(g: G, h: HandCard, kind: string, n: number, self?: Unit): boolean {
  if (!kind || kind === 'none') return true;
  if (kind.includes('+')) return allFilters(kind, n, (k, m) => handPasses(g, h, k, m, self));
  if (kind === 'created') return !!h.created;
  if (kind === 'weaker_self' || kind === 'stronger_self') {
    // Confronta l'Influenza della carta in mano con quella di questa carta (in gioco, o in mano se non c'è).
    if (!self) return false;
    const mine = g.s.units.includes(self) ? presenceOf(g, self) : self.base + self.bonus;
    const its = card(g, h.code).presence + h.presMod;
    return kind === 'weaker_self' ? its < mine : its > mine;
  }
  const c = card(g, h.code);
  if (kind.startsWith('cost_') || kind.startsWith('pres_')) {
    const fake = { ...c, cost: c.cost + h.costMod, presence: c.presence + h.presMod };
    return codePasses({ ...g, db: { ...g.db, cards: { ...g.db.cards, [h.code]: fake } } }, h.code, kind, n);
  }
  return codePasses(g, h.code, bindSelf(g, kind, self?.code), n);
}
/** Le carte della mano scelte da «quali», «quante» e dal filtro. */
function pickHandP(g: G, side: Side, p: P, self?: Unit): HandCard[] {
  const w = str(p, 'which');
  const k = Math.max(1, num(p, 'k') || 1);
  const hf = str(p, 'hf');
  const keep = (h: HandCard) => handPasses(g, h, hf, num(p, 'hn'), self);
  if (k === 1 || !HAND_K.includes(w)) return pickHand(g, side, w, hf && hf !== 'none' ? keep : undefined);
  const hand = visibleHand(g, side).filter(keep);
  const cost = (h: HandCard) => card(g, h.code).cost + h.costMod;
  const pres = (h: HandCard) => card(g, h.code).presence + h.presMod;
  switch (w) {
    case 'random': {
      const pool = hand.slice();
      const out: HandCard[] = [];
      while (out.length < k && pool.length) out.push(pool.splice(Math.floor(rand(g) * pool.length), 1)[0]);
      return out;
    }
    case 'costly':
      return hand.slice().sort((a, b) => cost(b) - cost(a)).slice(0, k);
    case 'cheap':
      return hand.slice().sort((a, b) => cost(a) - cost(b)).slice(0, k);
    case 'strong':
      return hand.slice().sort((a, b) => pres(b) - pres(a)).slice(0, k);
    case 'weak':
      return hand.slice().sort((a, b) => pres(a) - pres(b)).slice(0, k);
    case 'first':
      return hand.slice(0, k);
    case 'last':
      return hand.slice(-k).reverse();
  }
  return [];
}
/** «le carte con Costo 4 o più nella tua mano», «2 carte a caso nella mano dell'avversario»… e se è plurale. */
function handText(p: P, side: 'own' | 'foe'): { t: string; pl: boolean } {
  const w = str(p, 'which');
  const k = HAND_K.includes(w) ? Math.max(1, num(p, 'k') || 1) : 1;
  const owner = side === 'own' ? 'nella tua mano' : "nella mano dell'avversario";
  const pl = w === 'all' || w === 'created' || k > 1;
  const hf = str(p, 'hf');
  const f = hf && hf !== 'none' ? ` ${filterPhrase(hf, num(p, 'hn'), pl)}` : '';
  const core =
    k > 1
      ? {
          random: `${k} carte a caso`,
          costly: `le ${k} carte più costose`,
          cheap: `le ${k} carte più economiche`,
          strong: `le ${k} carte con più ${W.pres}`,
          weak: `le ${k} carte con meno ${W.pres}`,
          first: `le ${k} carte più a sinistra`,
          last: `le ultime ${k} carte arrivate`,
        }[w]
      : {
          all: 'le carte',
          created: 'le carte create',
          random: 'una carta a caso',
          costly: 'la carta più costosa',
          cheap: 'la carta più economica',
          strong: `la carta con più ${W.pres}`,
          weak: `la carta con meno ${W.pres}`,
          first: 'la carta più a sinistra',
          last: "l'ultima carta arrivata",
        }[w];
  return { t: `${core ?? 'le carte'}${f} ${owner}`, pl };
}
/** I filtri «con l'Influenza più alta / più bassa» si decidono sul gruppo intero. */
const extremeOnly = (list: Unit[], tf: string, pres: (u: Unit) => number): Unit[] =>
  hasFilter(tf, ['top_pres']) ? topOnly(list, pres) : hasFilter(tf, ['low_pres']) ? topOnly(list, (u) => -pres(u)) : list;
const limitFilter = (max: number) => (u: Unit, b: { pres: Map<number, number> }) => max <= 0 || (b.pres.get(u.uid) ?? 0) <= max;
/** Il filtro di «Elimina»: Influenza massima e, se chiesto, meno Influenza di questa carta. */
const elimFilter = (p: P, self: Unit) => {
  const lf = limitFilter(num(p, 'maxPres'));
  if (str(p, 'weaker') !== 'yes') return lf;
  return (u: Unit, b: { pres: Map<number, number> }) => lf(u, b) && (b.pres.get(u.uid) ?? 0) < (b.pres.get(self.uid) ?? 0);
};
const costFilter = (g: G, max: number) => (u: Unit) => max <= 0 || !u.code || card(g, u.code).cost <= max;

// ---------- Scartare dalla mano ----------

/** «Allo scarto: entra in gioco…» dove. */
const D_WHERE: [string, string][] = [
  ['random', 'in un rione a caso'],
  ['weakest', `nel rione dove hai meno ${W.pres}`],
  ['emptiest', 'nel rione dove hai meno carte'],
  ['center', 'nel rione centrale'],
];
/** «Allo scarto» la carta non è in gioco: i bersagli sono tutti fuori da «qui». */
const D_OWN_TARGETS: [string, string][] = [
  ['own_random_any', 'una tua carta a caso in gioco'],
  ['own_choose_any', 'una tua carta in gioco a tua scelta'],
  ['own_weakest_each', 'la tua carta più debole in ogni rione'],
  ['own_all', 'tutte le tue carte in gioco'],
];
const D_FOE_TARGETS: [string, string][] = [
  ['foe_random_any', 'una carta avversaria a caso'],
  ['foe_strongest_any', 'la carta avversaria più forte'],
  ['foe_weakest_any', 'la carta avversaria più debole'],
  ['foe_choose_any', 'una carta avversaria a tua scelta'],
  ['foe_all', 'tutte le carte avversarie'],
];
const D_ACTIONS: [string, string][] = [
  ['give', `+N ${W.pres} a tue carte in gioco`],
  ['take', `−N ${W.pres} a carte avversarie`],
  ['split', `−N ${W.pres} divisa a caso fra le carte avversarie`],
  ['charge', `+N ${W.dice} nel prossimo turno`],
  ['draw', 'peschi N carte'],
  ['create', 'N carte a caso in mano'],
  ['fill', 'riempie la tua mano di carte a caso'],
  ['add_card', 'una carta precisa in mano (creata)'],
  ['foe_discard', "l'avversario scarta N carte a caso"],
  ['chain', 'scarti altre N carte con «Allo scarto»'],
  ['next_form', 'torna nella tua mano nella sua forma successiva'],
];

const OWN_DISCARD_WHICH: [string, string][] = [
  ['random', 'a caso'],
  ['costly', 'la più costosa'],
  ['cheap', 'la più economica'],
  ['strong', `quella con più ${W.pres}`],
  ['weak', `quella con meno ${W.pres}`],
  ['first', 'la più a sinistra (la prima arrivata in mano)'],
  ['last', "l'ultima arrivata in mano"],
  ['choose', 'a tua scelta'],
  ['all', 'tutte'],
];
const OWN_DISCARD_ONE: Record<string, string> = {
  random: 'una carta a caso dalla tua mano',
  costly: 'la carta più costosa della tua mano',
  cheap: 'la carta più economica della tua mano',
  strong: `la carta con più ${W.pres} della tua mano`,
  weak: `la carta con meno ${W.pres} della tua mano`,
  first: 'la carta più a sinistra della tua mano',
  last: "l'ultima carta arrivata nella tua mano",
  choose: 'una carta a tua scelta dalla tua mano',
};
const OWN_DISCARD_MANY: Record<string, string> = {
  random: 'a caso',
  costly: 'le più costose',
  cheap: 'le più economiche',
  strong: `quelle con più ${W.pres}`,
  weak: `quelle con meno ${W.pres}`,
  first: 'le più a sinistra',
  last: 'le ultime arrivate',
  choose: 'a tua scelta',
};
const FOE_DISCARD_WHICH: [string, string][] = OWN_DISCARD_WHICH.filter(([k]) => k !== 'all').map(([k, l]) => (k === 'choose' ? [k, 'a scelta di chi la scarta'] : [k, l]));
const FOE_DISCARD_ONE: Record<string, string> = {
  random: 'una carta a caso dalla mano',
  costly: 'la sua carta più costosa dalla mano',
  cheap: 'la sua carta più economica dalla mano',
  strong: `la sua carta con più ${W.pres} dalla mano`,
  weak: `la sua carta con meno ${W.pres} dalla mano`,
  first: 'la prima carta arrivata nella sua mano',
  last: "l'ultima carta arrivata nella sua mano",
  choose: 'una carta a sua scelta dalla mano',
};
const FOE_DISCARD_MANY: Record<string, string> = {
  random: 'a caso',
  costly: 'le più costose',
  cheap: 'le più economiche',
  strong: `quelle con più ${W.pres}`,
  weak: `quelle con meno ${W.pres}`,
  first: 'le prime arrivate',
  last: 'le ultime arrivate',
  choose: 'a sua scelta',
};
/** Il filtro delle carte da scartare: «Solo carte…» e il suo N. */
const DISCARD_FILTER_PARAMS = (): ParamDef[] => [
  en('hf', 'Solo carte…', HAND_FILTERS, 'none'),
  { ...int('hn', 'N del filtro', 0, 12, 3), showIf: (p) => FILTER_N.includes(str(p, 'hf')) },
];
const discardFilter = (p: P, plural: boolean) => {
  const hf = str(p, 'hf');
  return hf && hf !== 'none' ? ` ${filterPhrase(hf, num(p, 'hn'), plural)}` : '';
};
const discardKeep = (g: G, p: P) => (h: HandCard) => handPasses(g, h, str(p, 'hf'), num(p, 'hn'));

// ---------- Riprendere carte eliminate o scartate, mettere in gioco dalla mano o dal mazzo ----------

/** Una carta, e più carte, di quel mucchio. */
const PILE_ONE: Record<string, string> = {
  eliminated: 'tua carta eliminata',
  discard: 'carta dei tuoi scarti',
  both: 'tua carta eliminata o scartata',
  foe: 'carta avversaria eliminata o scartata',
};
const PILE_MANY: Record<string, string> = {
  eliminated: 'tue carte eliminate',
  discard: 'carte dei tuoi scarti',
  both: 'tue carte eliminate o scartate',
  foe: 'carte avversarie eliminate o scartate',
};
/** «Da poco»: finite lì in questo turno o in quello prima. */
const PILE_RECENT: Record<string, [string, string]> = {
  eliminated: ['tua carta eliminata', 'tue carte eliminate'],
  discard: ['carta finita nei tuoi scarti', 'carte finite nei tuoi scarti'],
  both: ['tua carta eliminata o scartata', 'tue carte eliminate o scartate'],
  foe: ['carta avversaria eliminata o scartata', 'carte avversarie eliminate o scartate'],
};
const PILE_WHICH: [string, string][] = [
  ['last', "l'ultima"],
  ['strong', `quella con più ${W.pres}`],
  ['weak', `quella con meno ${W.pres}`],
  ['costly', 'la più costosa'],
  ['cheap', 'la più economica'],
  ['random', 'a caso'],
  ['choose', 'a tua scelta'],
  ['recent', 'da poco (in questo turno o in quello prima)'],
  ['each_cost', 'una per ogni Costo diverso'],
  ['all', 'tutte'],
];
/** Le scelte che dicono già quante carte prendere. */
const PILE_NO_N = ['each_cost', 'all'];
const PILE_MANY_WHICH: Record<string, string> = {
  strong: `quelle con più ${W.pres}`,
  weak: `quelle con meno ${W.pres}`,
  costly: 'le più costose',
  cheap: 'le più economiche',
  random: 'a caso',
  choose: 'a tua scelta',
};
/** Sulle carte da riprendere conta quello che c'è scritto. */
const PILE_FILTERS = NEXT_FILTERS.filter((f) => f.v !== 'created');
const PILE_PARAMS = (): ParamDef[] => [
  en('which', 'Quali', o(PILE_WHICH), 'last'),
  { ...int('n', 'Quante', 1, 3, 1), showIf: (p) => !PILE_NO_N.includes(str(p, 'which')) },
  en('rf', 'Solo carte…', PILE_FILTERS, 'none'),
  { ...int('rn', 'N del filtro', 0, 12, 3), showIf: (p) => FILTER_N.includes(str(p, 'rf')) },
];
const pileN = (p: P) => (PILE_NO_N.includes(str(p, 'which')) ? 99 : Math.max(1, num(p, 'n') || 1));
/** «l'ultima tua carta eliminata», «2 carte dei tuoi scarti con Costo 1 (a caso)», «tutte le tue carte eliminate». */
function pileText(p: P, from: string): { t: string; pl: boolean } {
  const w = str(p, 'which') || 'last';
  const n = pileN(p);
  const rf = str(p, 'rf');
  const has = !!rf && rf !== 'none';
  const f = has ? ` ${filterPhrase(rf, num(p, 'rn'), true)}` : '';
  const among = has ? `, fra quelle ${filterPhrase(rf, num(p, 'rn'), true)}` : '';
  const one = PILE_ONE[from] ?? PILE_ONE.eliminated;
  const many = PILE_MANY[from] ?? PILE_MANY.eliminated;
  const recent = PILE_RECENT[from] ?? PILE_RECENT.eliminated;
  if (w === 'all') return { t: `tutte le ${many}${f}`, pl: true };
  if (w === 'each_cost') return { t: `una ${one} per ogni Costo diverso${among}`, pl: true };
  if (n > 1) {
    if (w === 'last') return { t: `le ultime ${n} ${many}${f}`, pl: true };
    if (w === 'recent') return { t: `${n} ${recent[1]}${f} in questo turno o in quello prima`, pl: true };
    return { t: `${n} ${many}${f} (${PILE_MANY_WHICH[w]})`, pl: true };
  }
  const t: Record<string, string> = {
    last: `l'ultima ${one}`,
    strong: `la ${one} con più ${W.pres}`,
    weak: `la ${one} con meno ${W.pres}`,
    costly: `la ${one} più costosa`,
    cheap: `la ${one} più economica`,
    random: `una ${one} a caso`,
    choose: `una ${one} a tua scelta`,
    recent: `una ${recent[0]} in questo turno o in quello prima`,
  };
  return { t: (t[w] ?? `una ${one}`) + among, pl: false };
}
/** Una carta di un mucchio: di chi, quale mucchio, il codice, la posizione e quando è finita lì. */
interface PileItem {
  side: Side;
  pile: 'eliminated' | 'discard';
  code: string;
  i: number;
  rank: number;
  t: number;
}
/**
 * Le carte dei mucchi indicati che passano il filtro, dalla più vecchia alla più recente. In un mucchio solo conta
 * la posizione; con due mucchi conta il registro di quando ci sono finite (le copie uguali si equivalgono).
 * skip: lascia fuori la carta con quel codice eliminata per ultima.
 */
function pileItems(g: G, side: Side, from: string, keep: (code: string) => boolean, skip = ''): PileItem[] {
  const owner = from === 'foe' ? other(side) : side;
  const sd = g.s.sides[owner];
  const gone = sd.gone ?? [];
  const piles: ('eliminated' | 'discard')[] = from === 'eliminated' ? ['eliminated'] : from === 'discard' ? ['discard'] : ['eliminated', 'discard'];
  const out: PileItem[] = [];
  for (const pile of piles) {
    const arr = sd[pile];
    const seenN = new Map<string, number>();
    for (let i = arr.length - 1; i >= 0; i--) {
      const code = arr[i];
      const j = seenN.get(code) ?? 0;
      seenN.set(code, j + 1);
      if (!keep(code) || (skip === code && pile === 'eliminated' && j === 0)) continue;
      // La (j+1)-esima voce del registro con quel codice, contando dalla fine.
      let k = gone.length - 1;
      for (let left = j; k >= 0; k--) if (gone[k].c === code && left-- === 0) break;
      out.push({ side: owner, pile, code, i, rank: piles.length === 1 ? i : k, t: k >= 0 ? gone[k].t : -1 });
    }
  }
  return out.sort((a, b) => a.rank - b.rank || a.i - b.i);
}
/** Le carte da prendere secondo «quali» e «quante» («a tua scelta» si chiede a parte). */
function pickPile(g: G, items: PileItem[], w: string, n: number): PileItem[] {
  const pres = (it: PileItem) => card(g, it.code).presence;
  const cost = (it: PileItem) => card(g, it.code).cost;
  const newest = items.slice().reverse();
  switch (w) {
    case 'all':
      return newest;
    case 'last':
      return newest.slice(0, n);
    case 'recent':
      return newest.filter((it) => it.t >= g.s.turn - 1).slice(0, n);
    case 'strong':
      return newest.sort((a, b) => pres(b) - pres(a)).slice(0, n);
    case 'weak':
      return newest.sort((a, b) => pres(a) - pres(b)).slice(0, n);
    case 'costly':
      return newest.sort((a, b) => cost(b) - cost(a)).slice(0, n);
    case 'cheap':
      return newest.sort((a, b) => cost(a) - cost(b)).slice(0, n);
    case 'random': {
      const pool = items.slice();
      const out: PileItem[] = [];
      while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rand(g) * pool.length), 1)[0]);
      return out;
    }
    case 'each_cost': {
      const by = new Map<number, PileItem[]>();
      for (const it of items) by.set(cost(it), [...(by.get(cost(it)) ?? []), it]);
      return [...by.keys()].sort((a, b) => a - b).map((c) => by.get(c)![Math.floor(rand(g) * by.get(c)!.length)]);
    }
  }
  return [];
}
/** Toglie la carta dal suo mucchio (la copia più recente con quel codice). */
function takePile(g: G, it: PileItem): boolean {
  const arr = g.s.sides[it.side][it.pile];
  const i = arr.lastIndexOf(it.code);
  if (i < 0) return false;
  arr.splice(i, 1);
  return true;
}
/**
 * Prende le carte di un mucchio una per una con `one` (che dice se ci è riuscito). «A tua scelta» chiede ogni volta
 * fra le carte rimaste; le altre scelte si fermano solo quando non ci sono più carte.
 */
function eachPile(g: G, self: Unit, p: P, from: string, keep: (code: string) => boolean, title: string, one: (g: G, self: Unit, it: PileItem) => boolean, skip = '') {
  const side = self.side;
  const w = str(p, 'which') || 'last';
  const n = pileN(p);
  if (w !== 'choose') {
    for (const it of pickPile(g, pileItems(g, side, from, keep, skip), w, n)) one(g, self, it);
    return;
  }
  for (let k = 0; k < n; k++) {
    const items = pileItems(g, side, from, keep, skip).reverse();
    if (items.length === 0) return;
    const options = items.map((it) => ({ label: `${card(g, it.code).name} (Costo ${card(g, it.code).cost}, ${W.pres} ${card(g, it.code).presence})` }));
    const idx =
      items.length === 1
        ? 0
        : g.decide[side](g, side, { title: `${self.name}: ${title}`, options, optional: false }, (g2, j) => void one(g2, findUnit(g2, self.uid) ?? { ...self }, items[j]));
    if (!one(g, self, items[Math.max(0, Math.min(items.length - 1, idx))])) return;
  }
}
/** «Dove» con più carte: «in rioni a caso» invece di «in un rione a caso». */
const PLACE_MANY: Record<string, string> = { random: 'in rioni a caso', other: 'in altri rioni a caso' };
const placeText = (w: string, pl: boolean) => (pl && PLACE_MANY[w]) || Object.fromEntries(PLACE_WHERE)[w] || w;
const ARRIVE_OPTS = o([
  ['no', "senza il suo «All'arrivo»"],
  ['yes', "con il suo «All'arrivo»"],
]);
const arriveText = (p: P, pl: boolean) =>
  str(p, 'arrive') === 'yes' ? (pl ? "con i loro «All'arrivo»" : "con il suo «All'arrivo»") : pl ? "senza i loro «All'arrivo»" : "senza il suo «All'arrivo»";

// ---------- Carte create (in mano o in gioco) ----------

/** «Una carta a caso»: dalla riserva della partita o da tutto il catalogo. */
const RANDOM_SOURCES = o([['pool', 'della riserva'], ['all', 'di tutto il catalogo']]);
/** Le scelte a caso di «Crea carte in mano» che pescano dalla riserva (o dal catalogo). */
const RANDOM_CREATE = ['any', 'cheap', 'costly', 'faction', 'pick'];
/** I filtri per le carte a caso: quelli delle carte fuori dal tabellone (senza «create»). */
const RANDOM_FILTERS = TARGET_FILTERS.filter((f) => CODE_FILTER_KEYS.includes(f.v) && f.v !== 'created');
/** «Con un filtro»: che tipo di carta, quale filtro, il suo N e se N cresce con un conteggio. */
const RANDOM_PARAMS = (show: (p: P) => boolean, kinds: boolean): ParamDef[] => [
  ...(kinds ? [{ ...en('ck', 'Che tipo', o([['any', 'personaggi ed Eventi'], ['character', 'solo personaggi'], ['event', 'solo Eventi']])), showIf: show }] : []),
  { ...en('cf', 'Solo carte…', RANDOM_FILTERS, 'cost_eq'), showIf: show },
  { ...int('cn', 'N del filtro', 0, 12, 2), showIf: (p) => show(p) && FILTER_N.includes(str(p, 'cf')) },
  {
    ...en('cg', 'N cresce di 1 per ogni…', [{ v: 'none', label: 'non cresce' }, ...ACT_COUNTS.filter((c) => c.v !== 'pick')], 'none'),
    showIf: (p) => show(p) && FILTER_N.includes(str(p, 'cf')),
  },
];
/** L'Influenza scritta della carta creata: com'è, o presa da un'altra carta. */
const PRES_FROM = o([
  ['keep', "com'è scritta"],
  ['ev_pres', "la stessa della carta dell'innesco"],
  ['ev_amount', "in più quanta ne ha guadagnata (o persa) la carta dell'innesco"],
  ['from_prev_cost', "uguale al Costo della carta colpita dall'effetto prima"],
  ['from_prev_pres', "uguale all'Influenza scritta della carta colpita dall'effetto prima"],
]);
const PRES_PARAMS = (): ParamDef[] => [en('ps', `${W.pres} della carta`, PRES_FROM, 'keep'), int('pres', `${W.pres} in più (o in meno)`, -3, 4, 0)];

function randomBase(g: G, p: P): string[] {
  return str(p, 'rs') === 'all' ? catalogCodes(g.db) : g.s.pool;
}
/** Le carte fra cui scegliere a caso, con il filtro (characters: solo personaggi, per metterle in gioco). */
function randomCodes(g: G, self: Unit, p: P, characters: boolean): string[] {
  const cg = str(p, 'cg');
  const n = num(p, 'cn') + (cg && cg !== 'none' ? count(g, self, cg) : 0);
  const ck = characters ? 'character' : str(p, 'ck') || 'any';
  const cf = str(p, 'cf') || 'none';
  return randomBase(g, p).filter((code) => {
    const c = g.db.cards[code];
    if (!c) return false;
    if (ck === 'character' && c.kind === 'event') return false;
    if (ck === 'event' && c.kind !== 'event') return false;
    return codePasses(g, code, cf, n);
  });
}
/** «una carta», «2 personaggi», «un Evento». */
function randomNoun(p: P, n: number, characters: boolean): string {
  const ck = characters ? 'character' : str(p, 'ck');
  if (ck === 'character') return n === 1 ? 'un personaggio' : `${n} personaggi`;
  if (ck === 'event') return n === 1 ? 'un Evento' : `${n} Eventi`;
  return n === 1 ? 'una carta' : `${n} carte`;
}
/** « con Costo 2», « con Costo 1 (il numero cresce di 1 per ogni …)». */
function randomFilterText(p: P, plural: boolean): string {
  const cf = str(p, 'cf');
  if (!cf || cf === 'none') return '';
  const cg = str(p, 'cg');
  const grow = cg && cg !== 'none' && FILTER_N.includes(filterParts(cf, 0)[0][0]) ? ` (il numero cresce di 1 per ogni ${countLabel(cg)})` : '';
  return ` ${filterPhrase(cf, num(p, 'cn'), plural)}${grow}`;
}
/** « con l'Influenza della carta dell'innesco» e simili. */
function presFromText(p: P): string {
  switch (str(p, 'ps')) {
    case 'ev_pres':
      return `, con la stessa ${W.pres} di quella carta`;
    case 'ev_amount':
      return `, con altrettanta ${W.pres} in più`;
    case 'from_prev_cost':
      return `, con ${W.pres} scritta uguale al Costo della carta colpita dall'effetto prima`;
    case 'from_prev_pres':
      return `, con ${W.pres} scritta uguale a quella della carta colpita dall'effetto prima`;
  }
  return '';
}
/** « (costa 2 in meno, −2 Influenza)»: le modifiche delle carte create in mano. */
function newCardMods(p: P, plural: boolean): string {
  const parts: string[] = [];
  if (str(p, 'cset') === 'zero') parts.push(`${plural ? 'costano' : 'costa'} 0`);
  else if (num(p, 'costMod') < 0) parts.push(`${plural ? 'costano' : 'costa'} ${-num(p, 'costMod')} in meno`);
  if (num(p, 'pres') !== 0) parts.push(`${signed(num(p, 'pres'))} ${W.pres}`);
  return parts.length ? ` (${parts.join(', ')})` : '';
}
/** Quanta Influenza in più (o in meno) ha la carta creata rispetto a quella scritta (mai sotto 0). */
function newCardPres(g: G, p: P, code: string, ev?: Ev): number {
  const c = g.db.cards[code];
  if (!c) return 0;
  let mod = num(p, 'pres');
  const prev = () => g.rt.prev.map((h) => (h.code ? g.db.cards[h.code] : undefined)).find((x) => !!x);
  switch (str(p, 'ps')) {
    case 'ev_pres': {
      const v = ev?.pres ?? (ev?.unit ? (computeBoard(g).pres.get(ev.unit.uid) ?? baseOf(g, ev.unit)) : undefined);
      if (v !== undefined) mod += v - c.presence;
      break;
    }
    case 'ev_amount':
      mod += ev?.type === 'lost' ? -(ev.amount ?? 0) : (ev?.amount ?? 0);
      break;
    case 'from_prev_cost': {
      const h = prev();
      if (h) mod += h.cost - c.presence;
      break;
    }
    case 'from_prev_pres': {
      const h = prev();
      if (h) mod += h.presence - c.presence;
      break;
    }
  }
  return Math.max(mod, -c.presence);
}
/** Costo e Influenza di una carta creata in mano. */
function newCardHandMods(g: G, p: P, code: string, ev?: Ev): { costMod: number; presMod: number } {
  const c = g.db.cards[code];
  return { costMod: str(p, 'cset') === 'zero' ? -(c?.cost ?? 0) : num(p, 'costMod'), presMod: newCardPres(g, p, code, ev) };
}

// ---------- Testo delle carte ----------

/** Con quale testo si sostituisce quello di una carta. */
const TEXT_INTO = o([
  ['self', 'quello di questa carta'],
  ['card', 'quello di una carta precisa'],
  ['same_cost', 'quello di una carta a caso del catalogo con lo stesso Costo'],
  ['foe_deck_bottom', "quello della carta in fondo al mazzo dell'avversario"],
]);
function textIntoText(p: P, plural: boolean): string {
  switch (str(p, 'into')) {
    case 'card':
      return `quello di ${cardName(str(p, 'code'))}`;
    case 'same_cost':
      return plural ? 'quello di una carta a caso del catalogo con lo stesso Costo (una per ognuna)' : 'quello di una carta a caso del catalogo con lo stesso Costo';
    case 'foe_deck_bottom':
      return "quello della carta in fondo al mazzo dell'avversario";
  }
  return 'quello di questa carta';
}
/** Il codice del nuovo testo per la carta `code` (undefined se non ce n'è uno). */
function textIntoCode(g: G, self: Unit, p: P, code: string): string | undefined {
  switch (str(p, 'into')) {
    case 'card':
      return g.db.cards[str(p, 'code')] ? str(p, 'code') : undefined;
    case 'same_cost': {
      const cost = card(g, code).cost;
      return atRandom(
        g,
        catalogCodes(g.db).filter((c) => c !== code && card(g, c).cost === cost),
      );
    }
    case 'foe_deck_bottom':
      return g.s.sides[other(self.side)].deck.at(-1);
  }
  return self.text ?? self.code ?? undefined;
}

/** «Ha i Sempre di…»: le carte da cui li prende. */
const BORROW_WHO: [string, string][] = [
  ['own_here', 'delle tue altre carte qui'],
  ['own_all', 'delle tue altre carte in gioco'],
  ['foe_here', 'delle carte avversarie qui'],
  ['foe_all', 'delle carte avversarie in gioco'],
  ['all_here', 'di tutte le altre carte qui'],
];
/** «Chiude un rione», «l'ultimo turno per giocare in un rione»: dove. */
const CLOSE_WHERE: [string, string][] = [['here', 'qui'], ['neighbors', 'nei rioni vicini'], ['others', 'negli altri rioni'], ...atOpts(AT_ALL)];
/** «Segna un rione»: quale. */
const FLAG_WHICH: [string, string][] = [
  ['empty', 'un rione a caso dove non hai carte'],
  ['here', 'questo rione'],
  ['losing', 'un rione a caso dove stai perdendo'],
  ['random', 'un rione a caso'],
  ['pickz', 'un rione a tua scelta'],
  ['center', 'il rione centrale'],
  ['winning', 'un rione a caso dove stai vincendo'],
];
/** «Elimina»: i gruppi su cui vale «fino a un Costo totale di N». */
const ELIM_GROUPS = ['foe_all_here', 'own_all_here', 'all_here', 'foe_all', 'all_any', 'foe_all_others', 'own_all_others'];

/** Una carta che prende i «Sempre» di un'altra non passa i propri (niente giri infiniti). */
let borrowing = 0;

/** «Mette in gioco dalla mano o dal mazzo»: quale carta. */
const PUT_WHICH: [string, string][] = [
  ['costly', 'la più costosa'],
  ['cheap', 'la più economica'],
  ['strong', `quella con più ${W.pres}`],
  ['weak', `quella con meno ${W.pres}`],
  ['random', 'a caso'],
  ['first', 'la prima (la più a sinistra in mano, o in cima al mazzo)'],
  ['choose', 'a tua scelta'],
];
const PUT_ONE: Record<string, string> = {
  costly: 'la carta più costosa',
  cheap: 'la carta più economica',
  strong: `la carta con più ${W.pres}`,
  weak: `la carta con meno ${W.pres}`,
  random: 'una carta a caso',
  choose: 'una carta a tua scelta',
};
const PUT_FIRST: Record<string, string> = {
  hand: 'la carta più a sinistra della tua mano',
  deck: 'la carta in cima al tuo mazzo',
  hand_deck: "la carta più a sinistra della tua mano o, se non ce n'è, quella in cima al tuo mazzo",
};
const PUT_SRC_ONE: Record<string, string> = { hand: 'della tua mano', deck: 'del tuo mazzo', hand_deck: "della tua mano o, se non ce n'è, del tuo mazzo" };
const PUT_SRC_MANY: Record<string, string> = { hand: 'della tua mano', deck: 'del tuo mazzo', hand_deck: 'della tua mano o, se non bastano, del tuo mazzo' };
const PUT_MANY: Record<string, string> = {
  costly: 'le più costose',
  cheap: 'le più economiche',
  strong: `quelle con più ${W.pres}`,
  weak: `quelle con meno ${W.pres}`,
  random: 'a caso',
  choose: 'a tua scelta',
};
const PUT_FILTERS = HAND_FILTERS.filter((f) => !['created', 'event', 'character'].includes(f.v));
/** Una carta che si può mettere in gioco: dalla mano (hid) o dal mazzo (posizione), con Costo e Influenza modificati. */
interface PutItem {
  hid?: number;
  i?: number;
  code: string;
  cost: number;
  pres: number;
}
/** Le carte (mai Eventi) della mano o del mazzo che passano il filtro, nell'ordine in cui stanno. */
function putItems(g: G, side: Side, where: 'hand' | 'deck', kind: string, n: number): PutItem[] {
  const sd = g.s.sides[side];
  const out: PutItem[] = [];
  if (where === 'hand') {
    for (const h of visibleHand(g, side))
      if (!isEventCode(g, h.code) && handPasses(g, h, kind, n)) out.push({ hid: h.hid, code: h.code, cost: card(g, h.code).cost + h.costMod, pres: card(g, h.code).presence + h.presMod });
  } else
    sd.deck.forEach((code, i) => {
      if (isEventCode(g, code) || !g.db.cards[code] || g.db.untouchable?.has(code)) return;
      const m = deckModAt(g, side, i);
      const h: HandCard = { hid: -1, code, costMod: m.c, presMod: m.p, drawnTurn: 0 };
      if (handPasses(g, h, kind, n)) out.push({ i, code, cost: card(g, code).cost + m.c, pres: card(g, code).presence + m.p });
    });
  return out;
}
/** La carta scelta da «quale» (a parità vince la prima). */
function pickPut(g: G, list: PutItem[], w: string): PutItem | undefined {
  if (list.length === 0) return undefined;
  const best = (score: (it: PutItem) => number) => list.reduce((b, it) => (score(it) > score(b) ? it : b), list[0]);
  switch (w) {
    case 'costly':
      return best((it) => it.cost);
    case 'cheap':
      return best((it) => -it.cost);
    case 'strong':
      return best((it) => it.pres);
    case 'weak':
      return best((it) => -it.pres);
    case 'random':
      return atRandom(g, list);
    case 'first':
      return list[0];
  }
  return list[0];
}

// =====================================================================
// Modelli d'azione (All'arrivo, oppure con `on` in altri momenti)
// =====================================================================

const ACTION_TEMPLATES: TemplateDef[] = [
  {
    id: 'give',
    moment: 'arrive',
    label: `Dà ${W.pres}`,
    params: [en('target', 'A chi', [...TARGETS_OWN, ...targetOpts([...T_FOE_ONE, ...T_FOE_GROUP]), ...targetOpts(['all_here', 'all_any'])], 'self'), int('amount', 'Quanto', 1, 6, 2), KEEP(), COND()],
    text: (p) => `${keepPrefix(p)}+${num(p, 'amount')} ${W.pres} ${a_(TL(p.target))}.`,
    act: (p) => (g, self, ev) => {
      if (!isWhile(p) && !cond(g, self, str(p, 'cond'))) return;
      const n = num(p, 'amount');
      forTargets(g, self, str(p, 'target'), ev, (g, s, t) => givePresence(p, g, s, t, n), `+${n} ${W.pres} a quale carta?`);
    },
  },
  {
    id: 'cost_unit',
    moment: 'arrive',
    label: 'Cambia il Costo di carte in gioco',
    params: [
      en('target', 'A chi', [...TARGETS_OWN, ...targetOpts([...T_FOE_ONE, ...T_FOE_GROUP]), ...targetOpts(['all_here', 'all_any'])], 'self'),
      en('dir', 'Più o meno', o([['down', 'costa meno'], ['up', 'costa di più']])),
      int('amount', 'Di quanto', 1, 4, 2),
      COND(),
    ],
    text: (p) =>
      `${condPrefix(str(p, 'cond'))}Il Costo ${di(TL(p.target))} ${str(p, 'dir') === 'up' ? 'sale' : 'scende'} di ${num(p, 'amount')} (conta per gli effetti che guardano il Costo e se torna in mano).`,
    act: (p) => (g, self, ev) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      const n = num(p, 'amount');
      const up = str(p, 'dir') === 'up';
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, _s, t) => {
          t.costMod += up ? n : -n;
          t.data.costShift = (t.data.costShift ?? 0) + (up ? n : -n);
          log(g, `{0} costa ${n} ${up ? 'in più' : 'in meno'}.`, [t]);
          if (t.code) noteTouched(g, t.side, t.code);
        },
        'a quale carta cambiare il Costo?',
      );
    },
  },
  {
    id: 'take',
    moment: 'arrive',
    label: `Toglie ${W.pres}`,
    params: [
      en('target', 'A chi', [...TARGETS_FOE, ...targetOpts(['all_here', 'all_any', 'own_all_here', 'self'])], 'foe_strongest_here'),
      int('amount', 'Quanto', 1, 8, 2),
      {
        ...en('how', 'Come', o([['each', 'N a ognuna'], ['spread', 'N in tutto, un punto alla volta a carte a caso']])),
        showIf: (p) => /^(le|tutte) /.test(TL(p.target)),
      },
      KEEP(),
      COND(),
    ],
    text: (p) =>
      str(p, 'how') === 'spread' && /^(le|tutte) /.test(TL(p.target))
        ? `${keepPrefix(p)}−${num(p, 'amount')} ${W.pres} in tutto, un punto alla volta a una carta a caso fra ${TL(p.target)}.`
        : `${keepPrefix(p)}−${num(p, 'amount')} ${W.pres} ${a_(TL(p.target))}.`,
    act: (p) => (g, self, ev) => {
      if (!isWhile(p) && !cond(g, self, str(p, 'cond'))) return;
      const n = num(p, 'amount');
      if (str(p, 'how') === 'spread' && /^(le|tutte) /.test(TL(p.target))) {
        const list = selectTargets(g, self, str(p, 'target'), ev);
        for (let k = 0; k < n; k++) {
          const t = atRandom(
            g,
            list.filter((u) => g.s.units.includes(u)),
          );
          if (!t) break;
          givePresence(p, g, self, t, -1);
        }
        return;
      }
      forTargets(g, self, str(p, 'target'), ev, (g, s, t) => givePresence(p, g, s, t, -n), `−${n} ${W.pres} a quale carta?`);
    },
  },
  {
    id: 'eliminate',
    moment: 'arrive',
    label: 'Elimina una carta',
    params: [
      en(
        'target',
        'Quale',
        [
          ...TARGETS_ANY_ONE,
          ...targetOpts(['foe_all_here', 'own_random_here', 'own_all_here', 'any_weakest_here', 'all_here']),
          ...targetOpts(['own_strongest_here', 'own_cheapest_here', 'own_first_here', 'own_last_here', 'own_weakest_else', 'own_strongest_else', 'own_random_else']),
          ...targetOpts(['foe_all', 'all_any', 'foe_all_others', 'own_all_others', 'own_neighbors', 'foe_neighbors', 'self']),
        ],
        'foe_weakest_here',
      ),
      int('maxPres', `${W.pres} massima (0 = qualsiasi)`, 0, 20, 0),
      en('weaker', `Solo carte con meno ${W.pres} di questa`, o([['no', 'no'], ['yes', 'sì']])),
      { ...int('cb', 'Fino a un Costo totale di (0 = tutte)', 0, 12, 0), showIf: (p) => ELIM_GROUPS.includes(str(p, 'target')) },
      COND(),
    ],
    text: (p) => {
      const lim = (num(p, 'maxPres') > 0 ? ` con ${num(p, 'maxPres')} ${W.pres} o meno` : '') + (str(p, 'weaker') === 'yes' ? ` con meno ${W.pres} di questa` : '');
      const head = condPrefix(str(p, 'cond')) ? 'elimina' : 'Elimina';
      const cb = ELIM_GROUPS.includes(bareTarget(str(p, 'target'))) ? num(p, 'cb') : 0;
      if (cb > 0) return `${condPrefix(str(p, 'cond'))}${head} carte a caso fra ${TL(p.target)}${lim}, fino a un Costo totale di ${cb}.`;
      return `${condPrefix(str(p, 'cond'))}${head} ${TL(p.target)}${lim}.`;
    },
    act: (p) => (g, self, ev) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      const cb = ELIM_GROUPS.includes(bareTarget(str(p, 'target'))) ? num(p, 'cb') : 0;
      if (cb > 0) {
        // A caso fra le carte del gruppo, finché il Costo totale non supera il limite.
        const list = selectTargets(g, self, str(p, 'target'), ev, elimFilter(p, self));
        let left = cb;
        while (list.length) {
          const t = list.splice(Math.floor(rand(g) * list.length), 1)[0];
          const c = t.code ? Math.max(0, card(g, t.code).cost + (t.costMod ?? 0)) : 0;
          if (c > left || !inPlay(g, t)) continue;
          left -= c;
          eliminate(g, t, self.side);
        }
        return;
      }
      forTargets(g, self, str(p, 'target'), ev, (g, s, t) => eliminate(g, t, s.side), 'quale carta eliminare?', elimFilter(p, self));
    },
  },
  {
    id: 'exile',
    moment: 'arrive',
    label: 'Esilia una carta',
    params: [
      en('target', 'Quale', [...TARGETS_ANY_ONE, { v: 'self', label: TL('self') }, { v: 'half_each', label: TL('half_each') }], 'foe_weakest_here'),
      int('maxPres', `${W.pres} massima (0 = qualsiasi)`, 0, 20, 0),
      COND(),
    ],
    text: (p) =>
      `${condPrefix(str(p, 'cond'))}${condPrefix(str(p, 'cond')) ? 'esilia' : 'Esilia'} ${TL(p.target)}${num(p, 'maxPres') > 0 ? ` con ${num(p, 'maxPres')} ${W.pres} o meno` : ''} (lascia la partita per sempre).`,
    act: (p) => (g, self, ev) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      const [base, f] = str(p, 'target').split('|');
      if (base === 'half_each') {
        // Metà delle altre carte di ogni giocatore (per difetto), scelte a caso fra quelle che passano i filtri.
        const b = computeBoard(g);
        const lim = limitFilter(num(p, 'maxPres'));
        const [kind, fn] = (f ?? 'none:0').split(':');
        for (const side of [0, 1] as Side[]) {
          const pool = visible(g).filter((u) => u.side === side && u !== self && lim(u, b) && unitPasses(g, u, kind, Number(fn), (x) => b.pres.get(x.uid) ?? 0, self));
          for (let k = Math.floor(pool.length / 2); k > 0 && pool.length; k--) exile(g, pool.splice(Math.floor(rand(g) * pool.length), 1)[0], self.side);
        }
        return;
      }
      forTargets(g, self, str(p, 'target'), ev, (g, s, t) => exile(g, t, s.side), 'quale carta esiliare?', limitFilter(num(p, 'maxPres')));
    },
  },
  {
    id: 'move_foe',
    moment: 'arrive',
    label: 'Sposta una carta avversaria',
    params: [
      en('target', 'Quale', [...TARGETS_FOE_ONE, ...targetOpts(['foe_all_here', 'foe_all', 'foe_all_others', 'foe_all_left', 'foe_all_right'])], 'foe_strongest_here'),
      en('dest', 'Dove', DESTS([...MOVE_DESTS, 'here'])),
      COND(),
    ],
    text: (p) => {
      const pre = condPrefix(str(p, 'cond'));
      const verb = str(p, 'dest') === 'here' ? 'porta qui' : 'sposta';
      return `${pre}${pre ? verb : cap1(verb)} ${TL(p.target)}${str(p, 'dest') === 'here' ? '' : ` ${DEST_TEXT[str(p, 'dest')]}`}.`;
    },
    act: (p) => (g, self, ev) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      const here = str(p, 'dest') === 'here';
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, s, t) => {
          if (!here) moveTo(g, s, t, str(p, 'dest'), `dove spostare ${t.name}?`);
          else if (t.zone !== s.zone) moveUnit(g, t, s.zone, s.side);
        },
        'quale carta spostare?',
        (u) => !here || u.zone !== self.zone,
      );
    },
  },
  {
    id: 'bounce',
    moment: 'arrive',
    label: 'Rimanda in mano una carta avversaria',
    params: [
      en('target', 'Quale', [...TARGETS_FOE_ONE, { v: 'foe_all_here', label: TL('foe_all_here') }], 'foe_strongest_here'),
      int('maxCost', 'Costo massimo (0 = qualsiasi)', 0, 9, 0),
      COND(),
    ],
    text: (p) =>
      `${condPrefix(str(p, 'cond'))}${condPrefix(str(p, 'cond')) ? 'rimanda' : 'Rimanda'} in mano ${TL(p.target)}${num(p, 'maxCost') > 0 ? ` con Costo ${num(p, 'maxCost')} o meno` : ''}.`,
    act: (p) => (g, self, ev) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      const f = costFilter(g, num(p, 'maxCost'));
      forTargets(g, self, str(p, 'target'), ev, (g, s, t) => returnToHand(g, t, s.side), 'quale carta rimandare in mano?', (u) => f(u));
    },
  },
  {
    id: 'steal',
    moment: 'arrive',
    label: 'Porta una carta dalla tua parte',
    params: [en('target', 'Quale', TARGETS_FOE_ONE, 'foe_weakest_here'), int('maxPres', `${W.pres} massima (0 = qualsiasi)`, 0, 20, 3), COND()],
    text: (p) =>
      `${condPrefix(str(p, 'cond'))}${condPrefix(str(p, 'cond')) ? 'porta' : 'Porta'} dalla tua parte ${TL(p.target)}${num(p, 'maxPres') > 0 ? ` con ${num(p, 'maxPres')} ${W.pres} o meno` : ''} (se hai posto).`,
    act: (p) => (g, self, ev) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      forTargets(g, self, str(p, 'target'), ev, (g, s, t) => changeSide(g, t, s.side), 'quale carta prendere?', limitFilter(num(p, 'maxPres')));
    },
  },
  {
    id: 'silence',
    moment: 'arrive',
    label: "Toglie l'effetto",
    params: [
      en('target', 'A chi', [...TARGETS_SILENCE, ...targetOpts(['foe_all', 'any_strongest_here', 'all_any'])], 'foe_strongest_here'),
      en('span', 'Per quanto', o([['ever', 'per sempre'], ['turn', 'fino alla fine di questo turno'], ['next', 'fino alla fine del prossimo turno'], WHILE_OPT])),
      COND(),
    ],
    text: (p) => {
      const t = TL(p.target);
      if (isWhile(p)) return `${keepPrefix(p)}${t} ${/^(le|tutte) /.test(t) ? 'restano' : 'resta'} senza effetto.`;
      const span = { turn: ' fino alla fine di questo turno', next: ' fino alla fine del prossimo turno' }[str(p, 'span')] ?? '';
      return `${condPrefix(str(p, 'cond'))}${condPrefix(str(p, 'cond')) ? t : cap1(t)} ${/^(le|tutte) /.test(t) ? 'perdono' : 'perde'} l'effetto${span}.`;
    },
    act: (p) => (g, self, ev) => {
      if (isWhile(p)) {
        forTargets(g, self, str(p, 'target'), ev, (g, s, t) => holdMute(g, t, s, whileKey(p)), "quale carta lasciare senza effetto?", (u) => !!u.code && (!u.silenced || u.data.muteEnd !== undefined));
        return;
      }
      if (!cond(g, self, str(p, 'cond'))) return;
      const until = { turn: g.s.turn, next: g.s.turn + 1 }[str(p, 'span')];
      forTargets(g, self, str(p, 'target'), ev, (g, s, t) => silence(g, t, s.side, until), "a quale carta togliere l'effetto?", (u) => canSilence(u, until));
    },
  },
  {
    id: 'draw',
    moment: 'arrive',
    label: 'Pesca carte',
    params: [int('n', 'Quante', 1, 3, 1), en('who', 'Chi pesca', o([['me', 'tu'], ['foe', "l'avversario"], ['both', 'ogni giocatore']])), COND()],
    text: (p) => {
      const who = str(p, 'who');
      const subj = who === 'foe' ? "l'avversario pesca" : who === 'both' ? 'ogni giocatore pesca' : 'peschi';
      return lead(p, `${subj} ${carte(num(p, 'n'))}.`);
    },
    act: (p) => (g, self) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      const who = str(p, 'who');
      const sides = who === 'foe' ? [other(self.side)] : who === 'both' ? [self.side, other(self.side)] : [self.side];
      for (const side of sides) for (let i = 0; i < num(p, 'n'); i++) drawCard(g, side);
    },
  },
  {
    id: 'discard_foe',
    moment: 'arrive',
    label: 'Fa scartare carte',
    params: [
      int('n', 'Quante', 1, 3, 1),
      en('which', 'Quale', o(FOE_DISCARD_WHICH)),
      ...DISCARD_FILTER_PARAMS(),
      en('who', 'Chi scarta', o([['foe', "l'avversario"], ['both', 'ogni giocatore (anche tu)']])),
      COND(),
    ],
    text: (p) => {
      const n = num(p, 'n');
      const w = str(p, 'which');
      const pl = n > 1;
      const f = discardFilter(p, pl);
      const who = str(p, 'who') === 'both' ? 'ogni giocatore' : "l'avversario";
      const what = pl ? `${n} carte${f} (${FOE_DISCARD_MANY[w]}) dalla mano` : `${FOE_DISCARD_ONE[w]}${f ? `, fra quelle${f}` : ''}`;
      return lead(p, `${who} scarta ${what}.`);
    },
    act: (p) => (g, self) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      const sides = str(p, 'who') === 'both' ? [other(self.side), self.side] : [other(self.side)];
      const keep = discardKeep(g, p);
      for (const side of sides)
        for (let i = 0; i < num(p, 'n'); i++) {
          if (str(p, 'which') === 'choose') {
            const list = g.s.sides[side].hand.filter(keep);
            if (!list.length) break;
            const options = list.map((h) => ({ uid: h.hid, label: `${card(g, h.code).name} (Costo ${card(g, h.code).cost + h.costMod})` }));
            const idx = list.length === 1 ? 0 : g.decide[side](g, side, { title: `${self.name}: quale carta scartare?`, options, optional: false }, (g2, k) => void discardFromHand(g2, side, list[k].hid, self.side));
            discardFromHand(g, side, list[Math.max(0, Math.min(list.length - 1, idx))].hid, self.side);
            continue;
          }
          const [hc] = pickHand(g, side, str(p, 'which'), keep);
          if (hc) discardFromHand(g, side, hc.hid, self.side);
        }
    },
  },
  {
    id: 'charge_next',
    moment: 'arrive',
    label: `${W.dice} del prossimo turno`,
    params: [int('n', 'Quanti', 1, 3, 1), COND()],
    text: (p) => `${condPrefix(str(p, 'cond'))}+${dadi(num(p, 'n'))} nel prossimo turno.`,
    act: (p) => (g, self) => {
      if (cond(g, self, str(p, 'cond'))) addChargeNext(g, self.side, num(p, 'n'));
    },
  },
  {
    id: 'charge_perm',
    moment: 'arrive',
    label: `${W.dice} in più per sempre`,
    params: [
      en('mode', 'Come', o([['add', 'N in più in ogni turno successivo'], ['lose', 'N in meno in ogni turno successivo'], ['set', `pari all'${W.pres} di questa carta`]])),
      { ...int('n', 'Quanti', 1, 2, 1), showIf: (p) => str(p, 'mode') !== 'set' },
      COND(),
    ],
    text: (p) => {
      const pre = condPrefix(str(p, 'cond'));
      const m = str(p, 'mode');
      if (m === 'set') return `${pre}${pre ? 'i' : 'I'} tuoi ${W.dice} di base diventano pari all'${W.pres} di questa carta (poi crescono di 1 a ogni turno, come sempre).`;
      if (m === 'lose') return `${pre}${pre ? 'hai' : 'Hai'} ${dadi(num(p, 'n'))} in meno in ogni turno successivo.`;
      return `${pre}+${dadi(num(p, 'n'))} in ogni turno successivo.`;
    },
    act: (p) => (g, self) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      const sd = g.s.sides[self.side];
      const m = str(p, 'mode');
      if (m !== 'set') {
        sd.chargePerm += m === 'lose' ? -num(p, 'n') : num(p, 'n');
        return;
      }
      if (!inPlay(g, self)) return;
      // Nel prossimo turno ne avrai tanti quanti la sua Influenza, più 1 (come ogni turno).
      const pres = presenceOf(g, self);
      sd.chargePerm = pres - g.s.turn;
      log(g, `{0}: i ${W.dice} di base diventano ${pres}.`, [self]);
    },
  },
  {
    id: 'tokens',
    moment: 'arrive',
    label: `Mette ${W.tokens}`,
    params: [
      int('n', 'Quante', 1, 4, 1),
      int('pres', W.pres, 0, 6, 2),
      en(
        'where',
        'Dove',
        o(TOKEN_WHERE),
      ),
      en('side', 'Da che parte', o([['own', 'dalla tua parte'], ['foe', "dalla parte dell'avversario"], ['both', 'da tutte e due le parti']])),
      en('name', 'Nome', o([['Gregario', 'Gregario'], ['Scheggia', 'Scheggia'], ['Esca', 'Esca'], ['Ombra', 'Ombra'], ['Orda', 'Orda']])),
      COND(),
    ],
    text: (p) => {
      const n = num(p, 'n');
      const where = Object.fromEntries(TOKEN_WHERE)[str(p, 'where')] ?? '';
      const what = n === 1 ? `una ${W.token}` : `${n} ${W.tokens}`;
      const sideText = { own: '', foe: " dalla parte dell'avversario", both: ' da tutte e due le parti' }[str(p, 'side')] ?? '';
      return `${condPrefix(str(p, 'cond'))}${condPrefix(str(p, 'cond')) ? 'mette' : 'Mette'} ${what} «${str(p, 'name')}» da ${num(p, 'pres')} ${where}${sideText}.`;
    },
    act: (p) => (g, self) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      const sides: Side[] = str(p, 'side') === 'both' ? [self.side, other(self.side)] : [str(p, 'side') === 'foe' ? other(self.side) : self.side];
      const n = num(p, 'n');
      const name = str(p, 'name');
      const pres = num(p, 'pres');
      const where = str(p, 'where');
      for (const side of sides) {
        if (where === 'random') {
          for (let i = 0; i < n; i++) {
            const z = atRandom(g, [0, 1, 2].filter((z) => freeSlots(g, side, z) > 0));
            if (z !== undefined) addToken(g, side, z, name, pres);
          }
          continue;
        }
        for (const z of placeZones(g, self, side, where)) for (let i = 0; i < n; i++) addToken(g, side, z, name, pres);
      }
    },
  },
  {
    id: 'create',
    moment: 'arrive',
    label: 'Crea carte in mano (a caso o una precisa)',
    params: [
      { ...int('n', 'Quante', 1, 3, 1), showIf: (p) => str(p, 'filter') !== 'opening' },
      en('to', 'In quale mano', o([['own', 'nella tua'], ['foe', "in quella dell'avversario"]])),
      en(
        'filter',
        'Quali',
        o([
          ['any', 'qualsiasi'],
          ['cheap', 'di Costo 2 o meno'],
          ['costly', 'di Costo 4 o più'],
          ['faction', 'della sua fazione'],
          ['pick', 'a caso, con un filtro (scegli sotto)'],
          ['card', 'una carta precisa'],
          ['team', 'della squadra di una carta precisa'],
          ['opening', 'copie della tua mano iniziale'],
        ]),
      ),
      cardParam((p) => str(p, 'filter') === 'card' || str(p, 'filter') === 'team'),
      { ...en('rs', 'Fra quali carte', RANDOM_SOURCES), showIf: (p) => RANDOM_CREATE.includes(str(p, 'filter')) },
      ...RANDOM_PARAMS((p) => str(p, 'filter') === 'pick', true),
      { ...en('cset', 'Costo', o([['mod', "com'è scritto (con la modifica sotto)"], ['zero', '0']])) },
      { ...int('costMod', 'Modifica al Costo', -2, 0, 0), showIf: (p) => str(p, 'cset') !== 'zero' },
      ...PRES_PARAMS(),
    ],
    text: (p) => {
      const n = num(p, 'n');
      const f = str(p, 'filter');
      const extra = `${presFromText(p)}${newCardMods(p, f === 'opening' || n > 1)}`;
      const to = str(p, 'to') === 'foe' ? "Aggiunge alla mano dell'avversario" : 'Aggiunge alla tua mano';
      if (f === 'card') return `${to} ${copiesOf(n, str(p, 'code'))}${extra}.`;
      if (f === 'team') return `${to} ${n === 1 ? 'una carta' : `${n} carte`} a caso della stessa squadra di ${cardName(str(p, 'code'))}${extra}.`;
      if (f === 'opening') return `${to} una copia di ogni carta della tua mano iniziale${extra}.`;
      const src = str(p, 'rs') === 'all' ? 'del catalogo' : 'della riserva';
      if (f === 'pick') return `${to} ${randomNoun(p, n, false)} a caso ${src}${randomFilterText(p, n > 1)}${extra}.`;
      const ff = { any: '', cheap: ' di Costo 2 o meno', costly: ' di Costo 4 o più', faction: ' della sua fazione' }[f] ?? '';
      return `${to} ${n === 1 ? 'una carta' : `${n} carte`} a caso ${src}${ff}${extra}.`;
    },
    act: (p) => (g, self, ev) => {
      const f = str(p, 'filter');
      const to = str(p, 'to') === 'foe' ? other(self.side) : self.side;
      const give = (code: string) => addToHand(g, to, code, { ...newCardHandMods(g, p, code, ev), created: true });
      if (f === 'card') {
        const code = str(p, 'code');
        if (!g.db.cards[code]) return;
        for (let i = 0; i < num(p, 'n'); i++) give(code);
        return;
      }
      if (f === 'opening') {
        for (const code of g.s.sides[self.side].opening ?? []) if (g.db.cards[code]) give(code);
        return;
      }
      if (f === 'team') {
        // Tutto il catalogo della partita, non solo la riserva: le squadre sono piccole.
        const team = teamOf(g, str(p, 'code'));
        // Anche quelle speciali: indicare la loro squadra è un modo per farle arrivare.
        const mates = team ? Object.keys(g.db.cards).filter((code) => teamOf(g, code) === team && [undefined, 'effect'].includes(card(g, code).only)) : [];
        for (let i = 0; i < num(p, 'n'); i++) {
          const code = atRandom(g, mates);
          if (code) give(code);
        }
        return;
      }
      const fac = self.code ? card(g, self.code).faction : null;
      const list =
        f === 'pick'
          ? randomCodes(g, self, p, false)
          : randomBase(g, p).filter((code) => {
              const c = card(g, code);
              if (f === 'cheap') return c.cost <= 2;
              if (f === 'costly') return c.cost >= 4;
              if (f === 'faction') return c.faction === fac;
              return true;
            });
      for (let i = 0; i < num(p, 'n'); i++) {
        const code = atRandom(g, list);
        if (code) give(code);
      }
    },
  },
  {
    id: 'double',
    moment: 'arrive',
    label: `Raddoppia (o triplica, o dimezza) l'${W.pres}`,
    params: [en('target', 'A chi', TARGETS_DOUBLE, 'self'), en('mode', 'Come', o([['double', 'raddoppia'], ['halve', 'dimezza'], ['triple', 'triplica']]))],
    text: (p) => `${({ halve: 'Dimezza', triple: 'Triplica' } as Record<string, string>)[str(p, 'mode')] ?? 'Raddoppia'} l'${W.pres} ${di(TL(p.target))}.`,
    act: (p) => (g, self, ev) => {
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, s, t) => {
          const now = presenceOf(g, t);
          const mode = str(p, 'mode');
          changePresence(g, t, mode === 'halve' ? -Math.ceil(now / 2) : mode === 'triple' ? 2 * now : now, s.side);
        },
        `a chi ${({ halve: 'dimezzare', triple: 'triplicare' } as Record<string, string>)[str(p, 'mode')] ?? 'raddoppiare'} l'${W.pres}?`,
      );
    },
  },
  {
    id: 'hand_cost',
    moment: 'arrive',
    label: 'Cambia il Costo di carte in mano',
    params: [
      ...HAND_PARAMS(),
      int('delta', 'Di quanto', -3, 3, -1),
      en('side', 'Di chi', o([['own', 'tua'], ['foe', "dell'avversario"], ['each', 'di ogni giocatore (ognuno nella sua mano)']])),
      en('dur', 'Quanto dura', o([['perm', 'finché resta in mano'], ['next', 'solo nel prossimo turno'], ['now', 'solo in questo turno'], WHILE_OPT])),
    ],
    text: (p) => {
      const d = num(p, 'delta');
      const each = str(p, 'side') === 'each';
      const h = handText(p, str(p, 'side') === 'foe' ? 'foe' : 'own');
      const dur = { next: ' solo nel prossimo turno', now: ' solo in questo turno' }[str(p, 'dur')] ?? '';
      const what = `${h.pl ? 'costano' : 'costa'} ${Math.abs(d)} ${d < 0 ? 'in meno' : 'in più'}${dur}`;
      const pre = isWhile(p) ? keepPrefix(p) : '';
      const s = each ? `ogni giocatore: ${thirdPerson(h.t)} ${what}.` : `${pre ? h.t : cap1(h.t)} ${what}.`;
      return pre ? pre + s : cap1(s);
    },
    act: (p) => (g, self) => {
      const sides = str(p, 'side') === 'each' ? [self.side, other(self.side)] : [str(p, 'side') === 'foe' ? other(self.side) : self.side];
      const dur = str(p, 'dur');
      const t = dur === 'next' ? g.s.turn + 1 : g.s.turn;
      for (const side of sides) {
        for (const hc of pickHandP(g, side, p, self)) {
          if (dur === 'while') holdCost(g, side, hc, num(p, 'delta'), self, whileKey(p));
          else if (dur === 'next' || dur === 'now') (hc.tmpCost ??= []).push({ d: num(p, 'delta'), from: t, until: t });
          else hc.costMod += num(p, 'delta');
        }
      }
    },
    perSide: (p) => str(p, 'side') === 'each',
  },
  {
    id: 'hand_boost',
    moment: 'arrive',
    label: `${W.pres} alle carte in mano (in più o in meno)`,
    params: [
      ...HAND_PARAMS(),
      int('amount', 'Quanto', 1, 4, 2),
      en('dir', 'In più o in meno', o([['up', 'in più (+N)'], ['down', 'in meno (−N)']])),
      en('side', 'Di chi', o([['own', 'tua'], ['foe', "dell'avversario"], ['both', 'di ogni giocatore (ognuno nella sua mano)']])),
      {
        ...en('how', 'Come', o([['each', 'N a ognuna'], ['spread', 'N in tutto, un punto alla volta a carte a caso']])),
        showIf: (p) => ['all', 'created'].includes(str(p, 'which')) || (HAND_K.includes(str(p, 'which')) && num(p, 'k') > 1),
      },
      { ...en('to', "L'Influenza tolta", o([['none', 'va persa'], ['self', 'va a questa carta']])), showIf: (p) => str(p, 'dir') === 'down' },
      { ...int('n2', 'Anche −N Costo alle stesse carte (0 = no)', 0, 3, 0), showIf: (p) => str(p, 'dir') !== 'down' },
    ],
    text: (p) => {
      const side = str(p, 'side');
      const h = handText(p, side === 'foe' ? 'foe' : 'own');
      const n2 = str(p, 'dir') !== 'down' ? num(p, 'n2') : 0;
      const cheaper = n2 > 0 ? `; ${h.pl ? 'quelle carte costano' : 'quella carta costa'} anche ${n2} in meno` : '';
      const sign = str(p, 'dir') === 'down' ? '−' : '+';
      const n = num(p, 'amount');
      const who = side === 'both' ? h.t.replace(/ nella tua mano$/, ' nella mano di ogni giocatore') : h.t;
      const body = str(p, 'how') === 'spread' && h.pl ? `${sign}${n} ${W.pres} in tutto, un punto alla volta a una carta a caso fra ${who}` : `${sign}${n} ${W.pres} ${a_(who)}`;
      const steal = str(p, 'dir') === 'down' && str(p, 'to') === 'self' ? `: questa carta prende l'${W.pres} tolta` : '';
      return `${body}${steal}${cheaper}.`;
    },
    act: (p) => (g, self) => {
      const sides: Side[] = str(p, 'side') === 'both' ? [self.side, other(self.side)] : [str(p, 'side') === 'foe' ? other(self.side) : self.side];
      const down = str(p, 'dir') === 'down';
      const n = num(p, 'amount');
      const now = (hc: HandCard) => card(g, hc.code).presence + hc.presMod;
      let taken = 0;
      // Toglie al massimo quello che la carta ha (l'Influenza non scende sotto 0).
      const hit = (side: Side, hc: HandCard, d: number) => {
        if (!down) return void boostHand(g, side, hc, d);
        const lost = Math.min(d, Math.max(0, now(hc)));
        hc.presMod -= lost;
        taken += lost;
      };
      for (const side of sides) {
        const picked = pickHandP(g, side, p, self);
        if (str(p, 'how') === 'spread' && picked.length > 1) {
          for (let i = 0; i < n; i++) {
            const pool = down ? picked.filter((hc) => now(hc) > 0) : picked;
            const hc = atRandom(g, pool);
            if (hc) hit(side, hc, 1);
          }
        } else for (const hc of picked) hit(side, hc, n);
        if (!down && num(p, 'n2') > 0) for (const hc of picked) hc.costMod -= num(p, 'n2');
      }
      if (taken > 0 && str(p, 'to') === 'self' && inPlay(g, self)) changePresence(g, self, taken, self.side);
    },
  },
  {
    id: 'reveal',
    moment: 'arrive',
    label: 'Fa vedere qualcosa',
    params: [
      en(
        'what',
        'Che cosa',
        o([
          ['foe_hand_one', 'una carta a caso della mano avversaria'],
          ['foe_hand_all', 'la mano avversaria'],
          ['foe_costs', 'i Costi della mano avversaria'],
          ['foe_top', 'la cima del mazzo avversario'],
          ['own_top', 'la cima del tuo mazzo'],
          ['threats', `gli ${W.threats} non ancora scoperti`],
        ]),
      ),
    ],
    text: (p) =>
      `Vedi ${
        {
          foe_hand_one: 'una carta a caso della mano avversaria',
          foe_hand_all: 'la mano avversaria',
          foe_costs: 'i Costi delle carte nella mano avversaria',
          foe_top: 'la prima carta del mazzo avversario',
          own_top: 'la prima carta del tuo mazzo',
          threats: `gli ${W.threats} non ancora scoperti`,
        }[str(p, 'what')]
      }.`,
    act: (p) => (g, self) => {
      const side = self.side;
      const foe = other(side);
      const fs = g.s.sides[foe];
      switch (str(p, 'what')) {
        case 'foe_hand_one': {
          const hc = atRandom(g, fs.hand);
          if (hc) seen(g, side, `Nella mano avversaria: ${card(g, hc.code).name}`, [hc.code]);
          break;
        }
        case 'foe_hand_all':
          seen(g, side, `Mano avversaria: ${fs.hand.map((h) => card(g, h.code).name).join(', ') || 'vuota'}`, fs.hand.map((h) => h.code));
          break;
        case 'foe_costs':
          seen(g, side, `Costi della mano avversaria: ${fs.hand.map((h) => card(g, h.code).cost + h.costMod).sort((a, b) => a - b).join(', ') || '—'}`);
          break;
        case 'foe_top':
          if (fs.deck[0]) seen(g, side, `Cima del mazzo avversario: ${card(g, fs.deck[0]).name}`, [fs.deck[0]]);
          break;
        case 'own_top': {
          const d = g.s.sides[side].deck[0];
          if (d) seen(g, side, `Cima del tuo mazzo: ${card(g, d).name}`, [d]);
          break;
        }
        case 'threats':
          for (let z = 0; z < CONFIG.zones; z++) {
            if (!g.s.revealed[z] && !g.s.peeked[side][z]) {
              g.s.peeked[side][z] = true;
              seen(g, side, `${W.threat} del ${zoneName(z)}: ${g.s.threats[z].name}`);
            }
          }
          break;
      }
    },
  },
  {
    id: 'reveal_first',
    moment: 'arrive',
    label: 'Ti svela per primo',
    params: [],
    text: () => 'Nel prossimo turno ti sveli per primo.',
    act: () => (g, self) => addMark(g, { kind: 'reveal_first', side: self.side, from: g.s.turn + 1, until: g.s.turn + 1 }),
  },
  {
    id: 'next_card',
    moment: 'arrive',
    label: 'Cambia la prossima carta (o il prossimo turno)',
    params: [
      en('who', 'Di chi', o([['own', 'tua'], ['foe', "dell'avversario"], ['any', 'di chiunque']])),
      en(
        'mode',
        'Che cosa',
        o([
          ['boost', `+N ${W.pres}`],
          ['zero', `${W.pres} scritta 0`],
          ['eliminate', "eliminata dopo l'arrivo"],
          ['bounce', "rimandata in mano dopo l'arrivo"],
          ['silence_arrive', "senza «All'arrivo»"],
          ['delay_arrive', "«All'arrivo» rimandato: Ritardo (N)"],
          ['delay_again', "«All'arrivo» subito e di nuovo con Ritardo (N)"],
          ['silence', 'senza effetto'],
          ['move_left', 'spostata nel rione a sinistra'],
          ['move_right', 'spostata nel rione a destra'],
          ['copy_pres', `con la stessa ${W.pres} di questa carta`],
          ['double', `con l'${W.pres} raddoppiata`],
          ['devour', `eliminata: questa carta prende la sua ${W.pres}`],
          ['give_source', `dà +N ${W.pres} a questa carta`],
          ['cover', 'resta coperta fino alla fine'],
          ['deck_swap', "torna nel mazzo dopo l'arrivo: al suo posto entra una carta a caso del mazzo"],
        ]),
      ),
      int('amount', 'N (per +N)', 1, 6, 2),
      { ...int('wait', 'Ritardo: turni interi', 1, 5, 1), showIf: (p) => ['delay_arrive', 'delay_again'].includes(str(p, 'mode')) },
      en('scope', 'Dove', o([['here', 'qui'], ['anywhere', 'ovunque']])),
      en(
        'span',
        'Quanto dura',
        o([
          ['next', 'solo la prossima carta'],
          ['turn', 'tutte le carte del prossimo turno'],
          ['now', 'le carte di questo turno non ancora svelate'],
        ]),
      ),
      en('nf', 'Solo carte…', NEXT_FILTERS, 'none'),
      { ...int('nn', 'N del filtro', 0, 12, 3), showIf: (p) => FILTER_N.includes(str(p, 'nf')) },
    ],
    text: (p) => {
      const where = str(p, 'scope') === 'here' ? ' qui' : '';
      const pl = str(p, 'span') !== 'next';
      const who = str(p, 'who') === 'foe' ? "l'avversario gioca" : 'giochi';
      const played = str(p, 'who') === 'any' ? ` ${pl ? 'giocate' : 'giocata'}${where} da chiunque` : ` che ${who}${where}`;
      const nf = str(p, 'nf');
      const f = nf && nf !== 'none' ? ` ${filterPhrase(nf, num(p, 'nn'), pl)}` : '';
      const subj = !pl
        ? `La prossima carta${f}${played}`
        : str(p, 'span') === 'now'
          ? `Le carte${f}${played} in questo turno e non sono ancora svelate`
          : `Nel prossimo turno, le carte${f}${played}`;
      const what = {
        boost: `${pl ? 'hanno' : 'ha'} +${num(p, 'amount')} ${W.pres}`,
        zero: `${pl ? 'hanno' : 'ha'} ${W.pres} scritta 0`,
        eliminate: `${pl ? 'vengono eliminate' : 'viene eliminata'} dopo l'arrivo`,
        bounce: `${pl ? 'tornano' : 'torna'} in mano dopo l'arrivo, lasciando un'Esca da 0`,
        silence_arrive: `non ${pl ? 'attivano' : 'attiva'} l'effetto «All'arrivo»`,
        delay_arrive: `${pl ? 'fanno il loro' : 'fa il suo'} «All'arrivo» con Ritardo (${num(p, 'wait')}) invece che subito`,
        delay_again: `${pl ? 'fanno il loro' : 'fa il suo'} «All'arrivo» subito e di nuovo con Ritardo (${num(p, 'wait')})`,
        silence: `${pl ? 'entrano' : 'entra'} senza effetto`,
        move_left: `${pl ? 'vengono spostate' : 'viene spostata'} nel rione alla sua sinistra dopo l'arrivo`,
        move_right: `${pl ? 'vengono spostate' : 'viene spostata'} nel rione alla sua destra dopo l'arrivo`,
        copy_pres: `${pl ? 'entrano' : 'entra'} con la stessa ${W.pres} che ha questa carta in quel momento`,
        double: `${pl ? 'raddoppiano la loro' : 'raddoppia la sua'} ${W.pres} dopo l'arrivo`,
        devour: `${pl ? "vengono eliminate dopo l'arrivo e questa carta prende la loro" : "viene eliminata dopo l'arrivo e questa carta prende la sua"} ${W.pres}`,
        give_source: `${pl ? 'danno' : 'dà'} +${num(p, 'amount')} ${W.pres} a questa carta`,
        cover: `${pl ? 'restano coperte' : 'resta coperta'} per l'altro giocatore fino alla fine della partita`,
        deck_swap: pl
          ? "tornano nel mazzo dopo l'arrivo e al loro posto entrano carte a caso del mazzo, senza «All'arrivo»"
          : "torna nel mazzo dopo l'arrivo e al suo posto entra una carta a caso del mazzo, senza il suo «All'arrivo»",
      }[str(p, 'mode')];
      return `${subj} ${what}.`;
    },
    act: (p) => (g, self) => {
      const next = str(p, 'span') === 'next';
      // «Non ancora svelate»: le carte di questo turno che si svelano dopo questa.
      const now = str(p, 'span') === 'now';
      addMark(g, {
        kind: 'next_card',
        side: str(p, 'who') === 'any' ? null : str(p, 'who') === 'foe' ? other(self.side) : self.side,
        zone: str(p, 'scope') === 'here' ? self.zone : undefined,
        from: next || now ? g.s.turn : g.s.turn + 1,
        until: next ? 99 : now ? g.s.turn : g.s.turn + 1,
        uses: next ? 1 : undefined,
        mode: str(p, 'mode'),
        amount: str(p, 'mode').startsWith('delay_') ? num(p, 'wait') : num(p, 'amount'),
        source: self.uid,
        ...(str(p, 'nf') && str(p, 'nf') !== 'none' ? { filter: str(p, 'nf'), fn: num(p, 'nn') } : {}),
      });
    },
  },
  {
    id: 'no_play',
    moment: 'arrive',
    label: 'Chiude un rione nel prossimo turno',
    params: [
      en('zone', 'Dove', o(CLOSE_WHERE)),
      en('who', 'A chi', o([['foe', "all'avversario"], ['all', 'a tutti']])),
      int('maxCost', 'Solo fino al Costo (0 = tutte)', 0, 9, 0),
      en('dur', 'Per quanto', o([['next', 'solo nel prossimo turno'], ['while', 'dal prossimo turno, a condizione (finché è vera e questa carta è in gioco)']])),
    ],
    text: (p) => {
      const who = str(p, 'who') === 'foe' ? "l'avversario non può" : 'nessuno può';
      const where = Object.fromEntries(CLOSE_WHERE)[str(p, 'zone')];
      const lim = num(p, 'maxCost') > 0 ? ` con Costo ${num(p, 'maxCost')} o meno` : '';
      if (isWhile(p)) return `Dal prossimo turno, ${lowerFirst(keepPrefix(p))}${who} giocare carte${lim} ${where}.`;
      return `Nel prossimo turno ${who} giocare carte${lim} ${where}.`;
    },
    act: (p) => (g, self) => {
      const zones = [0, 1, 2].filter((z) => inScope(self, z, str(p, 'zone')));
      for (const z of zones) {
        addMark(g, {
          kind: 'no_play',
          side: str(p, 'who') === 'foe' ? other(self.side) : null,
          zone: z,
          from: g.s.turn + 1,
          until: isWhile(p) ? FOREVER : g.s.turn + 1,
          maxCost: num(p, 'maxCost') > 0 ? num(p, 'maxCost') : undefined,
          ...(isWhile(p) ? { by: self.uid, c: whileKey(p) } : {}),
        });
      }
    },
  },
  {
    id: 'last_play',
    moment: 'arrive',
    label: "Il prossimo turno è l'ultimo per giocare in un rione",
    params: [
      en('zone', 'Dove', o(CLOSE_WHERE)),
      en('who', 'A chi', o([['all', 'a tutti'], ['foe', "all'avversario"]])),
    ],
    text: (p) => {
      const who = str(p, 'who') === 'foe' ? "l'avversario può" : 'si possono';
      const where = Object.fromEntries(CLOSE_WHERE)[str(p, 'zone')];
      return `Il prossimo turno è l'ultimo in cui ${who} giocare carte ${where}.`;
    },
    act: (p) => (g, self) => {
      const zones = [0, 1, 2].filter((z) => inScope(self, z, str(p, 'zone')));
      for (const z of zones) {
        addMark(g, { kind: 'no_play', side: str(p, 'who') === 'foe' ? other(self.side) : null, zone: z, from: g.s.turn + 2, until: 99 });
      }
    },
  },
  {
    id: 'see_first',
    moment: 'arrive',
    label: 'Vedi la giocata avversaria prima della tua',
    params: [en('when', 'Quando', o([['next', 'nel prossimo turno'], ['perm', 'in ogni turno successivo']]))],
    text: (p) =>
      `${str(p, 'when') === 'perm' ? 'In ogni turno successivo' : 'Nel prossimo turno'} vedi le carte che gioca l'avversario, e dove, prima di scegliere le tue.`,
    act: (p) => (g, self) =>
      addMark(g, { kind: 'see_first', side: self.side, from: g.s.turn + 1, until: str(p, 'when') === 'perm' ? 99 : g.s.turn + 1 }),
  },
  {
    id: 'force_play',
    moment: 'arrive',
    label: 'Obbliga le giocate avversarie del prossimo turno',
    params: [
      en(
        'mode',
        'Come',
        o([
          ['random', 'le gioca il caso'],
          ['must', 'deve giocare almeno una carta'],
          ['elsewhere', `la prima carta va in un altro ${W.zone}`],
          ['here', 'la prima carta va giocata qui, se può'],
        ]),
      ),
    ],
    text: (p) => FORCE_TEXT[str(p, 'mode')],
    act: (p) => (g, self) =>
      addMark(g, {
        kind: 'force',
        side: other(self.side),
        from: g.s.turn + 1,
        until: g.s.turn + 1,
        mode: str(p, 'mode'),
        source: self.uid,
        ...(str(p, 'mode') === 'here' ? { zone: self.zone } : {}),
      }),
  },
  {
    id: 'poison',
    moment: 'arrive',
    label: 'Avvelena carte nella mano avversaria',
    params: [en('which', 'Quali', o([...MARK_WHICH, ['all', 'tutte']])), int('amount', `${W.pres} persa a ogni fine turno`, 1, 3, 1)],
    text: (p) => {
      const all = str(p, 'which') === 'all';
      return `Avvelena ${FOE_HAND_TEXT[str(p, 'which')]}: finché ${all ? 'restano' : 'resta'} in mano ${all ? 'perdono' : 'perde'} ${num(p, 'amount')} ${W.pres} a ogni fine turno.`;
    },
    act: (p) => (g, self) => {
      for (const hc of pickHand(g, other(self.side), str(p, 'which'))) hc.poison = (hc.poison ?? 0) + num(p, 'amount');
    },
  },
  {
    id: 'doom',
    moment: 'arrive',
    label: 'Condanna una carta nella mano avversaria',
    params: [en('which', 'Quale', o(MARK_WHICH))],
    text: (p) => `Condanna ${FOE_HAND_TEXT[str(p, 'which')]}: se non la gioca entro il prossimo turno, la scarta.`,
    act: (p) => (g, self) => {
      const t = g.s.turn + 1;
      for (const hc of pickHand(g, other(self.side), str(p, 'which'))) hc.doomTurn = hc.doomTurn === undefined ? t : Math.min(hc.doomTurn, t);
    },
  },
  {
    id: 'brand',
    moment: 'arrive',
    label: 'Marchia una carta nella mano avversaria',
    params: [en('which', 'Quale', o(MARK_WHICH))],
    text: (p) => `Marchia ${FOE_HAND_TEXT[str(p, 'which')]}: quando l'avversario la gioca, questa carta raddoppia la sua ${W.pres}.`,
    act: (p) => (g, self) => {
      for (const hc of pickHand(g, other(self.side), str(p, 'which'))) (hc.brandBy ??= []).push(self.uid);
    },
  },
  {
    id: 'double_mark',
    moment: 'arrive',
    label: 'Segna «doppio» una tua carta in mano',
    params: [en('which', 'Quale', o(OWN_ONGOING_WHICH))],
    text: (p) => {
      const all = str(p, 'which') === 'all';
      return `Segna «doppio» ${OWN_ONGOING_TEXT[str(p, 'which')]}: quando ${all ? 'le giochi, i loro' : 'la giochi, il suo'} «Sempre» ${all ? 'contano' : 'conta'} doppio.`;
    },
    act: (p) => (g, self) => {
      const withOngoing = (h: HandCard) => !!handFx(g, h)?.ongoing;
      for (const hc of pickHand(g, self.side, str(p, 'which'), withOngoing)) hc.doubled = true;
    },
  },
  {
    id: 'gain_per',
    moment: 'arrive',
    label: `Prende ${W.pres} per ogni…`,
    params: [
      en('count', 'Per ogni', ACT_COUNTS),
      ...PICK_PARAMS('count'),
      int('amount', 'Quanto', 1, 3, 1),
      int('cap', 'Massimo (0 = nessuno)', 0, 20, 0),
      {
        ...en('use', `I ${W.dice} avanzati`, o([['keep', 'restano avanzati'], ['spend', 'li consuma (dopo non risultano più avanzati)']])),
        showIf: (p) => str(p, 'count') === 'leftover',
      },
    ],
    text: (p) => {
      const capText = num(p, 'cap') > 0 ? ` (massimo +${num(p, 'cap')})` : '';
      if (str(p, 'count') === 'leftover' && str(p, 'use') === 'spend')
        return `Consuma tutti i ${W.dice} che ti sono avanzati in questo turno: +${num(p, 'amount')} ${W.pres} per ognuno${capText}.`;
      return `+${num(p, 'amount')} ${W.pres} per ogni ${countLabel(pickKey(p, 'count'))}${capText}.`;
    },
    act: (p) => (g, self) => {
      let v = count(g, self, pickKey(p, 'count')) * num(p, 'amount');
      if (num(p, 'cap') > 0) v = Math.min(v, num(p, 'cap'));
      if (str(p, 'count') === 'leftover' && str(p, 'use') === 'spend') {
        const sd = g.s.sides[self.side];
        if (sd.leftover > 0) log(g, `{0} consuma ${dadi(sd.leftover)} avanzati.`, [self]);
        sd.leftover = 0;
      }
      if (v > 0) changePresence(g, self, v, self.side);
    },
  },
  {
    id: 'destroy_zone',
    moment: 'arrive',
    label: 'Distrugge questo rione o gli altri',
    params: [
      en('which', 'Quali', o([['here', 'questo rione'], ['others', 'gli altri rioni'], ['center', 'il rione centrale'], ['pickz', 'un rione a tua scelta'], ['losing', 'un rione dove stai perdendo'], ['other', 'un altro rione a caso'], ['ev_zone', 'il rione di quella carta']])),
      COND(),
    ],
    text: (p) => {
      const pre = condPrefix(str(p, 'cond'));
      const v = pre ? 'distrugge' : 'Distrugge';
      if (str(p, 'which') === 'others')
        return `${pre}${v} gli altri rioni: tutte le carte lì vengono eliminate, anche quelle protette. Quei rioni non saranno di nessuno.`;
      const one = { center: 'il rione centrale', pickz: 'un rione a tua scelta', losing: 'un rione dove stai perdendo', other: 'un altro rione a caso', ev_zone: 'il rione di quella carta' }[str(p, 'which')];
      if (one) return `${pre}${v} ${one}: tutte le carte lì vengono eliminate, anche quelle protette. Quel rione non sarà di nessuno.`;
      return `${pre}${v} questo rione: tutte le carte qui vengono eliminate, anche quelle protette e anche questa. Il rione non sarà di nessuno.`;
    },
    act: (p) => (g, self) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      if (/^z\d$/.test(str(p, 'which'))) return void destroyZone(g, Number(str(p, 'which')[1]));
      if (str(p, 'which') !== 'others') return void destroyZone(g, self.zone);
      if (self.zone < 0) return;
      for (const z of [0, 1, 2]) if (z !== self.zone && !g.s.zones[z].destroyed) destroyZone(g, z);
    },
  },
  {
    id: 'freeze_total',
    moment: 'arrive',
    label: 'Ferma il totale di un rione',
    params: [
      en('who', 'Di chi', o([['mine', 'il tuo'], ['foe', "quello dell'avversario"], ['both', 'di tutti e due']])),
      en('where', 'Dove', o([['here', 'questo rione'], ['others', 'gli altri rioni'], ['all', 'ogni rione'], ...atOpts(AT_ALL)])),
      COND(),
    ],
    text: (p) => {
      const pre = condPrefix(str(p, 'cond'));
      const who = str(p, 'who');
      const where = { here: 'in questo rione', others: 'negli altri rioni', all: 'in ogni rione' }[str(p, 'where')] ?? AT_TEXT[str(p, 'where')] ?? 'in questo rione';
      const many = who === 'both' || ['others', 'all'].includes(str(p, 'where'));
      const subj =
        who === 'both'
          ? `i totali di tutti e due i giocatori ${where}`
          : who === 'foe'
            ? `${many ? 'i totali' : 'il totale'} dell'avversario ${where}`
            : `${many ? 'i tuoi totali' : 'il tuo totale'} ${where}`;
      const verb = many ? 'restano fermi al valore di adesso: da qui in poi non cambiano più' : 'resta fermo al valore di adesso: da qui in poi non cambia più';
      const s = `${subj} ${verb}, qualunque cosa succeda.`;
      return pre + (pre ? s : s.charAt(0).toUpperCase() + s.slice(1));
    },
    act: (p) => (g, self) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      const where = str(p, 'where');
      if (where === 'here' && self.zone < 0) return;
      const zones = /^z\d$/.test(where) ? [Number(where[1])] : where === 'here' ? [self.zone] : [0, 1, 2].filter((z) => z < g.s.zones.length && (where === 'all' || z !== self.zone));
      const who = str(p, 'who');
      const sides: Side[] = who === 'both' ? [self.side, other(self.side)] : [who === 'foe' ? other(self.side) : self.side];
      for (const z of zones) for (const sd of sides) freezeTotal(g, z, sd, self);
    },
  },
  {
    id: 'extend',
    moment: 'arrive',
    label: 'Allunga (o accorcia) la partita',
    params: [en('delta', 'Come', o([['plus', 'un turno in più'], ['minus', 'un turno in meno']]))],
    text: (p) =>
      str(p, 'delta') === 'minus'
        ? 'La partita dura un turno in meno (mai meno del turno in corso).'
        : `La partita dura un turno in più (al massimo ${CONFIG.maxTurns}).`,
    act: (p) => (g) => {
      const d = str(p, 'delta') === 'minus' ? -1 : 1;
      g.s.lastTurn = Math.max(g.s.turn, Math.min(CONFIG.maxTurns, g.s.lastTurn + d));
      log(g, `La partita ora dura ${g.s.lastTurn} turni.`);
    },
  },
  {
    id: 'return_own',
    moment: 'arrive',
    label: 'Riporta in mano tue carte eliminate o scartate',
    params: [
      en('from', 'Da dove', o([['eliminated', 'dalle eliminate'], ['discard', 'dagli scarti'], ['both', 'dalle eliminate e dagli scarti']])),
      ...PILE_PARAMS(),
      int('costMod', 'Modifica al Costo', -2, 0, 0),
      int('pres', `${W.pres} in più`, 0, 4, 0),
    ],
    text: (p) => {
      const { t, pl } = pileText(p, str(p, 'from'));
      const mods: string[] = [];
      if (num(p, 'costMod') < 0) mods.push(`${pl ? 'costano' : 'costa'} ${-num(p, 'costMod')} in meno`);
      if (num(p, 'pres') > 0) mods.push(`+${num(p, 'pres')} ${W.pres}`);
      return `Riporta in mano ${t}${mods.length ? ` (${mods.join(', ')})` : ''}.`;
    },
    act: (p) => (g, self) => {
      const side = self.side;
      const rf = str(p, 'rf') || 'none';
      const keep = (code: string) => !!g.db.cards[code] && codePasses(g, code, rf, num(p, 'rn'));
      eachPile(g, self, p, str(p, 'from'), keep, 'quale carta riprendere in mano?', (gx, _s, it) => {
        if (gx.s.sides[side].hand.length >= CONFIG.handLimit || !takePile(gx, it)) return false;
        if (addToHand(gx, side, it.code, { costMod: num(p, 'costMod'), presMod: num(p, 'pres') })) return true;
        gx.s.sides[it.side][it.pile].push(it.code);
        return false;
      });
    },
  },
  {
    id: 'move_self',
    moment: 'arrive',
    label: 'Si sposta',
    params: [
      en('dest', 'Dove', DESTS(['random', 'losing', 'choose', 'center', 'left', 'right', 'weakest', 'emptiest', 'lowest_total', 'ev_zone', 'foe_new_stronger', 'game_win', 'game_lose'])),
      { ...en('win', 'Solo se così vinci quel rione', o([['no', 'no'], ['yes', 'sì']])), showIf: (p) => !GAME_DESTS.includes(str(p, 'dest')) },
      en('drag', 'Porta con sé', o(DRAG)),
    ],
    text: (p) => {
      const dest = str(p, 'dest');
      const win = str(p, 'win') === 'yes' && !GAME_DESTS.includes(dest) ? ', se così vinci quel rione' : '';
      const drag = str(p, 'drag');
      const along = drag && drag !== 'none' ? ` e porta con sé ${Object.fromEntries(DRAG)[drag]}` : '';
      return `Si sposta ${DEST_TEXT[dest]}${win}${along}.`;
    },
    act: (p) => (g, self, ev) => {
      // «Si sposta ancora» vale al massimo una volta per turno per ogni carta.
      if (self.data.selfMoveTurn === g.s.turn) return;
      // «Porta con sé»: la carta si sceglie prima di partire, nel rione da cui parte.
      const drag = str(p, 'drag');
      let dragUid: number | undefined;
      if (drag && drag !== 'none' && inPlay(g, self)) {
        const pool = unitsIn(g, self.zone, drag.startsWith('foe_') ? other(self.side) : self.side).filter((u) => u !== self);
        if (pool.length) {
          const b = computeBoard(g);
          const pr = (u: Unit) => b.pres.get(u.uid) ?? 0;
          const best = drag === 'foe_strongest' ? Math.max(...pool.map(pr)) : drag === 'foe_weakest' ? Math.min(...pool.map(pr)) : undefined;
          dragUid = atRandom(g, best === undefined ? pool : pool.filter((u) => pr(u) === best))?.uid;
        }
      }
      const win = str(p, 'win') === 'yes' && !GAME_DESTS.includes(str(p, 'dest'));
      moveTo(
        g,
        self,
        self,
        str(p, 'dest'),
        'dove spostarsi?',
        (_g, s2) => {
          s2.data.selfMoveTurn = g.s.turn;
        },
        {
          ev,
          win,
          then: (g2, moved) => {
            if (dragUid === undefined) return;
            const d = findUnit(g2, dragUid);
            if (d && inPlay(g2, d) && d.zone !== moved.zone) moveUnit(g2, d, moved.zone, moved.side);
          },
        },
      );
    },
  },
  {
    id: 'copy_self',
    moment: 'arrive',
    label: 'Aggiunge una copia in mano',
    params: [int('costMod', 'Modifica al Costo', -2, 1, 0), int('presMod', `Modifica all'${W.pres}`, -3, 3, 0)],
    text: (p) => {
      const mods: string[] = [];
      if (num(p, 'costMod')) mods.push(`costa ${Math.abs(num(p, 'costMod'))} ${num(p, 'costMod') < 0 ? 'in meno' : 'in più'}`);
      if (num(p, 'presMod')) mods.push(`${signed(num(p, 'presMod'))} ${W.pres}`);
      return `Aggiunge alla tua mano una copia di questa carta${mods.length ? ` (${mods.join(', ')})` : ''}.`;
    },
    act: (p) => (g, self) => {
      if (self.code) addToHand(g, self.side, self.code, { costMod: num(p, 'costMod'), presMod: num(p, 'presMod'), created: true });
    },
  },
  {
    id: 'transform',
    moment: 'arrive',
    label: 'Trasforma una carta',
    params: [
      en('target', 'Quale', [{ v: 'self', label: TL('self') }, ...TARGETS_FOE_ONE, ...targetOpts(['own_all_here', 'own_all', 'own_random_here', 'own_random_any'])], 'self'),
      en(
        'into',
        'In cosa',
        o([
          ['random', 'una carta a caso della riserva'],
          ['costlier', 'una carta della riserva più costosa'],
          ['cheaper', 'una carta della riserva più economica'],
          ['cost_plus', 'una carta a caso della riserva che costa esattamente N in più'],
          ['foe_hand', 'una copia di una carta a caso della mano avversaria'],
          ['card', 'una carta precisa'],
          ['next', 'la sua forma successiva (se ne ha una)'],
        ]),
      ),
      { ...int('dn', 'N', 1, 3, 1), showIf: (p) => str(p, 'into') === 'cost_plus' },
      cardParam((p) => str(p, 'into') === 'card'),
    ],
    text: (p) => {
      const t = TL(p.target);
      const pl = /^(le|tutte) /.test(t);
      const each = pl ? ' (una per ognuna)' : '';
      const into =
        str(p, 'into') === 'card'
          ? cardName(str(p, 'code'))
          : {
              random: `una carta a caso della riserva${each}`,
              costlier: `una carta a caso della riserva con Costo più alto${each}`,
              cheaper: `una carta a caso della riserva con Costo più basso${each}`,
              cost_plus: `una carta a caso della riserva che costa esattamente ${num(p, 'dn')} in più${each}, se c'è`,
              foe_hand: `una copia di una carta a caso della mano avversaria${each}`,
            }[str(p, 'into')];
      const how = str(p, 'into') === 'next' ? (pl ? 'nella loro forma successiva' : 'nella sua forma successiva, se ne ha una,') : `in ${into}`;
      return `Trasforma ${t} ${how} (${pl ? 'tengono' : 'tiene'} i bonus, niente «All'arrivo»).`;
    },
    act: (p) => (g, self, ev) => {
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, s, t) => {
          if (!t.code) return;
          const into = str(p, 'into');
          if (into === 'card') {
            const code = str(p, 'code');
            if (g.db.cards[code] && code !== t.code) transform(g, t, code, s.side);
            return;
          }
          if (into === 'foe_hand') {
            const hc = atRandom(g, g.s.sides[other(s.side)].hand.filter((h) => h.code !== t.code && !isEventCode(g, h.code)));
            if (hc) transform(g, t, hc.code, s.side);
            return;
          }
          if (into === 'next') {
            const nx = card(g, t.code).next;
            if (nx && nx !== t.code && g.db.cards[nx] && !isEventCode(g, nx)) transform(g, t, nx, s.side);
            return;
          }
          const c0 = card(g, t.code).cost;
          const list = g.s.pool.filter((code) => {
            const c = card(g, code).cost;
            if (into === 'cost_plus') return c === c0 + num(p, 'dn') && !isEventCode(g, code);
            return into === 'costlier' ? c > c0 : into === 'cheaper' ? c < c0 : code !== t.code;
          });
          const code = atRandom(g, list);
          if (code) transform(g, t, code, s.side);
        },
        'quale carta trasformare?',
      );
    },
  },
  {
    id: 'mark_zone',
    moment: 'arrive',
    label: 'Segna un rione (per un obiettivo)',
    params: [en('which', 'Quale', o(FLAG_WHICH))],
    text: (p) => `Segna ${Object.fromEntries(FLAG_WHICH)[str(p, 'which')]}, per l'obiettivo «condurre il rione segnato».`,
    act: (p) => (g, self) => {
      const side = self.side;
      const zs = [0, 1, 2].filter((z) => z < CONFIG.zones && !g.s.zones[z].destroyed);
      const w = str(p, 'which');
      let pool = zs;
      // Una carta in mano o nel mazzo non ha un rione: «questo rione» diventa un rione a caso.
      if (w === 'here' && self.zone >= 0) pool = [self.zone];
      else if (/^z\d$/.test(w)) pool = zs.filter((z) => z === Number(w[1]));
      else if (w === 'center' || w === 'winning') pool = atZones(g, self, w);
      else if (w === 'empty') pool = zs.filter((z) => !g.s.units.some((u) => u.side === side && u.zone === z));
      else if (w === 'losing') {
        const b = computeBoard(g);
        pool = zs.filter((z) => marginIn(b.rules, z, side, b.totals[z]) < 0);
      }
      if (pool.length === 0) pool = zs;
      const z = atRandom(g, pool);
      if (z === undefined || !self.code) return;
      (g.s.sides[side].flags ??= {})[self.code] = z;
      log(g, `${self.name} segna il ${zoneName(z)}.`, undefined, side);
    },
  },
  {
    id: 'set_text',
    moment: 'arrive',
    label: 'Cambia il testo di carte in gioco',
    params: [
      en('target', 'A chi', [...TARGETS_OWN, ...targetOpts([...T_FOE_ONE, ...T_FOE_GROUP]), ...targetOpts(['all_here', 'all_any'])], 'own_all_here'),
      en('into', 'Con quale testo', TEXT_INTO),
      cardParam((p) => str(p, 'into') === 'card'),
    ],
    text: (p) => `Sostituisce il testo ${di(TL(p.target))} con ${textIntoText(p, true)} (senza rifarne l'«All'arrivo»).`,
    act: (p) => (g, self, ev) => {
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, s, t) => {
          if (!t.code || t === s) return;
          const code = textIntoCode(g, s, p, t.code);
          if (!code || code === (t.text ?? t.code)) return;
          if (code === t.code) delete t.text;
          else t.text = code;
          log(g, `{0} ha ora il testo di ${card(g, code).name}.`, [t]);
          noteTouched(g, t.side, t.code);
          textChanged(g, t, s.side);
        },
        'a quale carta cambiare il testo?',
      );
    },
  },
  {
    id: 'restore_text',
    moment: 'arrive',
    label: 'Rimette il testo originale di carte in gioco',
    params: [en('target', 'A chi', [...TARGETS_OWN, ...targetOpts([...T_FOE_ONE, ...T_FOE_GROUP]), ...targetOpts(['all_here', 'all_any'])], 'self')],
    text: (p) =>
      `Rimette il testo originale ${di(TL(p.target))}: via i testi sostituiti o presi da altre carte, e torna l'effetto se era stato tolto (senza rifarne l'«All'arrivo»).`,
    act: (p) => (g, self, ev) => {
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, _s, t) => {
          if (!t.code || (!t.text && !t.extra?.length && !isMuted(g, t))) return;
          if (t.held) t.held = t.held.filter((h) => h.k !== 'mute');
          delete t.text;
          delete t.extra;
          t.silenced = false;
          delete t.data.muteEnd;
          log(g, '{0} ha di nuovo il suo testo.', [t]);
          noteTouched(g, t.side, t.code);
        },
        'a quale carta rimettere il testo?',
      );
    },
  },
  {
    id: 'summon',
    moment: 'arrive',
    label: 'Mette in gioco una carta',
    params: [
      en(
        'from',
        'Da dove',
        o([
          ['deck_cheapest', 'la carta più economica del tuo mazzo'],
          ['deck_random', 'una carta a caso del tuo mazzo'],
          ['eliminated', "l'ultima tua carta eliminata"],
          ['discard', "l'ultima carta dei tuoi scarti"],
          ['deck_top', 'la carta in cima al tuo mazzo'],
          ['deck_costliest', 'la carta più costosa del tuo mazzo'],
          ['foe_deck_cheapest', "la carta più economica del mazzo dell'avversario"],
          ['foe_deck_random', "una carta a caso del mazzo dell'avversario"],
          ['foe_deck_top', "la carta in cima al mazzo dell'avversario"],
          ['foe_hand_weak', `il personaggio con meno ${W.pres} nella mano dell'avversario`],
          ['foe_hand_strong', `il personaggio con più ${W.pres} nella mano dell'avversario`],
          ['foe_hand_random', "un personaggio a caso della mano dell'avversario"],
          ['card', 'una carta precisa (creata)'],
          ['pick', 'un personaggio a caso, con un filtro (creato; scegli sotto)'],
          ['self_copy', 'una copia di questa carta (creata)'],
        ]),
      ),
      cardParam((p) => str(p, 'from') === 'card'),
      { ...en('rs', 'Fra quali carte', RANDOM_SOURCES), showIf: (p) => str(p, 'from') === 'pick' },
      ...RANDOM_PARAMS((p) => str(p, 'from') === 'pick', false),
      en('where', 'Dove', o(SUMMON_WHERE)),
      en('side', 'Da che parte', o([['own', 'dalla tua parte'], ['foe', "dalla parte dell'avversario"]])),
      en('arrive', "«All'arrivo»", ARRIVE_OPTS),
      ...PRES_PARAMS(),
    ],
    text: (p) => {
      const from = str(p, 'from');
      const src = str(p, 'rs') === 'all' ? 'del catalogo' : 'della riserva';
      const what =
        from === 'card'
          ? cardName(str(p, 'code'))
          : from === 'pick'
            ? `un personaggio a caso ${src}${randomFilterText(p, false)}`
            : {
                deck_cheapest: 'la carta più economica del tuo mazzo',
                deck_random: 'una carta a caso del tuo mazzo',
                eliminated: "l'ultima tua carta eliminata",
                discard: "l'ultima carta dei tuoi scarti",
                deck_top: 'la carta in cima al tuo mazzo',
                deck_costliest: 'la carta più costosa del tuo mazzo',
                foe_deck_cheapest: "la carta più economica del mazzo dell'avversario",
                foe_deck_random: "una carta a caso del mazzo dell'avversario",
                foe_deck_top: "la carta in cima al mazzo dell'avversario",
                foe_hand_weak: `il personaggio con meno ${W.pres} nella mano dell'avversario`,
                foe_hand_strong: `il personaggio con più ${W.pres} nella mano dell'avversario`,
                foe_hand_random: "un personaggio a caso della mano dell'avversario",
                self_copy: 'una copia di questa carta',
              }[from];
      const side = str(p, 'side') !== 'foe' ? '' : from.startsWith('foe_') ? ' dalla sua parte' : " dalla parte dell'avversario";
      const pres = num(p, 'pres') !== 0 ? `, con ${signed(num(p, 'pres'))} ${W.pres}` : '';
      if (str(p, 'where') === 'prev_zones')
        return `Mette in gioco ${what}${side}${presFromText(p)}${pres} al posto di ogni carta colpita dall'effetto prima (nel suo rione), ${arriveText(p, false)}.`;
      return `Mette in gioco ${Object.fromEntries(SUMMON_WHERE)[str(p, 'where')]} ${what}${side}${presFromText(p)}${pres}, ${arriveText(p, false)}.`;
    },
    act: (p) => (g, self, ev) => {
      const sd = g.s.sides[self.side];
      const side = str(p, 'side') === 'foe' ? other(self.side) : self.side;
      const arrive = str(p, 'arrive') === 'yes';
      for (const z of placeZones(g, self, side, str(p, 'where'), ev)) {
        if (freeSlots(g, side, z) <= 0) continue;
        let code: string | undefined;
        let presMod = 0;
        let created = false;
        let muted = false;
        let text: string | undefined;
        let extra: string[] | undefined;
        let by: number | undefined;
        /** Se la carta non riesce a entrare torna dov'era. */
        let back: (() => void) | undefined;
        // Dal mazzo: la carta esce con le sue modifiche (e il suo testo, se è stato cambiato).
        const fromDeck = (from: Side, i: number) => {
          if (i < 0 || i >= g.s.sides[from].deck.length) return;
          const t = takeFromDeck(g, from, i);
          back = () => insertDeckAt(g, from, i, t.code, t.c, t.p, t.t, t.x);
          extra = t.x;
          code = t.code;
          presMod = t.p;
          muted = t.t === '';
          text = t.t || undefined;
        };
        const best = (deck: string[], score: (c: string) => number) =>
          deck.reduce((bi, c, i) => (bi < 0 || score(c) > score(deck[bi]) ? i : bi), -1);
        switch (str(p, 'from')) {
          case 'deck_cheapest':
            fromDeck(self.side, best(sd.deck, (c) => -card(g, c).cost));
            break;
          case 'deck_random':
            if (sd.deck.length) fromDeck(self.side, Math.floor(rand(g) * sd.deck.length));
            break;
          case 'deck_top':
            fromDeck(self.side, 0);
            break;
          case 'deck_costliest':
            fromDeck(self.side, best(sd.deck, (c) => card(g, c).cost));
            break;
          case 'foe_deck_cheapest': {
            const fdeck = g.s.sides[other(self.side)].deck;
            fromDeck(other(self.side), best(fdeck, (c) => -card(g, c).cost));
            break;
          }
          case 'foe_deck_random': {
            const fdeck = g.s.sides[other(self.side)].deck;
            if (fdeck.length) fromDeck(other(self.side), Math.floor(rand(g) * fdeck.length));
            break;
          }
          case 'foe_deck_top':
            fromDeck(other(self.side), 0);
            break;
          case 'foe_hand_weak':
          case 'foe_hand_strong':
          case 'foe_hand_random': {
            // Dalla mano: la carta esce con le sue modifiche (e senza effetto, se l'aveva perso in mano).
            const fhand = g.s.sides[other(self.side)].hand;
            const chars = fhand.filter((h) => !isEventCode(g, h.code));
            const pres = (h: HandCard) => card(g, h.code).presence + h.presMod;
            const from = str(p, 'from');
            const best = from === 'foe_hand_weak' ? Math.min(...chars.map(pres)) : Math.max(...chars.map(pres));
            const hc = atRandom(g, from === 'foe_hand_random' ? chars : chars.filter((h) => pres(h) === best));
            if (!hc) break;
            fhand.splice(fhand.indexOf(hc), 1);
            code = hc.code;
            presMod = hc.presMod;
            created = !!hc.created;
            by = hc.by;
            muted = !!hc.muted;
            text = hc.textOf;
            extra = hc.extra;
            back = () => fhand.push(hc);
            break;
          }
          case 'card':
            if (g.db.cards[str(p, 'code')]) code = str(p, 'code');
            created = true;
            break;
          case 'self_copy':
            if (self.code) code = self.code;
            created = true;
            break;
          case 'pick':
            code = atRandom(g, randomCodes(g, self, p, true));
            created = true;
            break;
          case 'eliminated':
            code = sd.eliminated.pop();
            back = () => sd.eliminated.push(code!);
            break;
          case 'discard':
            code = sd.discard.pop();
            back = () => sd.discard.push(code!);
            break;
        }
        if (code && !putIntoPlay(g, side, z, code, arrive, { presMod: presMod + newCardPres(g, p, code, ev), created, by, muted, text, extra }) && !isEventCode(g, code)) back?.();
      }
    },
  },
];

// =====================================================================
// Sempre
// =====================================================================

const own = o([['own', 'tue'], ['foe', "dell'avversario"]]);

const ONGOING_TEMPLATES: TemplateDef[] = [
  {
    id: 'o_cond',
    moment: 'ongoing',
    label: `Più (o meno) ${W.pres} a una condizione`,
    params: [
      en('how', 'Quanto', o([['n', 'N (scegli sotto)'], ['double', `il doppio della sua ${W.pres}`]]), 'n'),
      { ...int('amount', 'Quanto', -4, 8, 3), showIf: (p) => str(p, 'how') !== 'double' },
      COND('winning_here'),
    ],
    text: (p) => {
      const c = str(p, 'cond') === 'always' ? '' : ` ${condLabel(str(p, 'cond'))}`;
      if (str(p, 'how') === 'double') return `Ha il doppio della sua ${W.pres}${c} (raddoppia quella scritta e le modifiche permanenti, non i «Sempre» di altre carte).`;
      return `${signed(num(p, 'amount'))} ${W.pres}${c}.`;
    },
    build: (p) => ({
      ongoing: (g, self, add) => {
        if (!cond(g, self, str(p, 'cond'))) return;
        add(self, str(p, 'how') === 'double' ? Math.max(0, baseOf(g, self)) : num(p, 'amount'));
      },
    }),
  },
  {
    id: 'o_per',
    moment: 'ongoing',
    label: `${W.pres} per ogni…`,
    params: [
      en('count', 'Per ogni', COUNTS),
      ...PICK_PARAMS('count'),
      int('amount', 'Quanto', 1, 3, 1),
      en('dir', 'In più o in meno', o([['up', 'in più (+N)'], ['down', 'in meno (−N)']])),
      int('cap', 'Massimo (0 = nessuno)', 0, 20, 0),
      en('grow', 'La quantità cresce', o([['no', 'no'], ['text', 'di 1 ogni volta che il testo di questa carta cambia']])),
    ],
    text: (p) => {
      const sg = str(p, 'dir') === 'down' ? '−' : '+';
      const grow = str(p, 'grow') === 'text' ? ` Ogni volta che il testo di questa carta cambia, la quantità per ogni carta cresce di 1.` : '';
      return `${sg}${num(p, 'amount')} ${W.pres} per ogni ${countLabel(pickKey(p, 'count'))}${num(p, 'cap') > 0 ? ` (massimo ${sg}${num(p, 'cap')})` : ''}.${grow}`;
    },
    build: (p) => ({
      ongoing: (g, self, add) => {
        const each = num(p, 'amount') + (str(p, 'grow') === 'text' ? (self.data.textHits ?? 0) : 0);
        let v = count(g, self, pickKey(p, 'count')) * each;
        if (num(p, 'cap') > 0) v = Math.min(v, num(p, 'cap'));
        if (v) add(self, str(p, 'dir') === 'down' ? -v : v);
      },
    }),
  },
  {
    id: 'o_buff',
    moment: 'ongoing',
    label: 'Rinforza (o indebolisce) le tue carte',
    params: [
      en('scope', 'Dove', ZONE_SCOPES),
      en('amtOf', 'Quantità', o([['n', 'un numero fisso (N)'], ['self', `l'${W.pres} di questa carta`], ['count', 'N per ogni … (un conteggio)']]), 'n'),
      { ...int('amount', 'Quanto', -3, 4, 1), showIf: (p) => (str(p, 'amtOf') || 'n') !== 'self' },
      { ...en('per', 'Per ogni', COUNTS.filter((c) => c.v !== 'pick'), 'discard_turns'), showIf: (p) => str(p, 'amtOf') === 'count' },
      en(
        'filter',
        'Quali',
        o([
          ['all', 'tutte'],
          ['tokens', 'solo le pedine'],
          ['family', 'della sua stessa famiglia'],
          ['faction', 'della sua stessa fazione'],
          ['cheap', 'di Costo 2 o meno'],
          ['created', 'solo le carte create (pedine comprese)'],
        ]),
      ),
      ...FILTER_PARAMS(true),
    ],
    text: (p) => {
      const what = {
        all: 'Le tue altre carte',
        tokens: 'Le tue pedine',
        family: 'Le tue altre carte della stessa famiglia',
        faction: 'Le tue altre carte della stessa fazione',
        cheap: 'Le tue altre carte di Costo 2 o meno',
        created: 'Le tue carte create (pedine comprese)',
      }[str(p, 'filter')];
      const where = SCOPE_TEXT[str(p, 'scope')];
      if (str(p, 'amtOf') === 'self') return `${what}${groupFilter(p)} ${where} hanno +X ${W.pres}, dove X è l'${W.pres} di questa carta.`;
      if (str(p, 'amtOf') === 'count') return `${what}${groupFilter(p)} ${where} hanno ${signed(num(p, 'amount'))} ${W.pres} per ogni ${countLabel(str(p, 'per'))}.`;
      return `${what}${groupFilter(p)} ${where} hanno ${signed(num(p, 'amount'))} ${W.pres}.`;
    },
    build: (p) => ({
      ongoing: (g, self, add) => {
        // «La sua Influenza»: quella scritta con i bonus, senza gli effetti «Sempre» (così niente si insegue).
        const amtOf = str(p, 'amtOf');
        const amount = amtOf === 'self' ? Math.max(0, baseOf(g, self)) : amtOf === 'count' ? num(p, 'amount') * count(g, self, str(p, 'per')) : num(p, 'amount');
        if (amount === 0) return;
        const f = str(p, 'filter');
        const fam = self.code ? card(g, self.code).family : null;
        const fac = self.code ? card(g, self.code).faction : null;
        const pres = (x: Unit) => baseOf(g, x);
        const list: Unit[] = [];
        for (const u of visible(g)) {
          if (u === self || u.side !== self.side || !inScope(self, u.zone, str(p, 'scope'))) continue;
          if (f === 'tokens' && u.code) continue;
          if (f === 'family' && (!u.code || card(g, u.code).family !== fam)) continue;
          if (f === 'faction' && (!u.code || card(g, u.code).faction !== fac)) continue;
          if (f === 'cheap' && (!u.code || card(g, u.code).cost > 2)) continue;
          if (f === 'created' && u.code && !u.data.created) continue;
          if (!unitPasses(g, u, str(p, 'tf'), num(p, 'tn'), pres, self)) continue;
          list.push(u);
        }
        for (const u of extremeOnly(list, str(p, 'tf'), pres)) add(u, amount);
      },
    }),
  },
  {
    id: 'o_hand_buff',
    moment: 'ongoing',
    label: `${W.pres} in più alle carte nella tua mano`,
    params: [int('amount', 'Quanto', 1, 4, 2), en('hf', 'Quali', HAND_FILTERS, 'created'), { ...int('hn', 'N del filtro', 0, 12, 3), showIf: (p) => FILTER_N.includes(str(p, 'hf')) }],
    text: (p) => {
      const hf = str(p, 'hf');
      const which = hf === 'created' ? 'Le carte create nella tua mano' : hf && hf !== 'none' ? `Le carte nella tua mano ${filterPhrase(hf, num(p, 'hn'), true)}` : 'Le carte nella tua mano';
      return `${which} hanno +${num(p, 'amount')} ${W.pres} (e la tengono quando le giochi).`;
    },
    build: (p) => ({
      handBonus: (g, self, side, hc) => (side === self.side && handPasses(g, hc, str(p, 'hf'), num(p, 'hn')) ? num(p, 'amount') : 0),
    }),
  },
  {
    id: 'o_debuff',
    moment: 'ongoing',
    label: 'Indebolisce (o rinforza) le carte avversarie',
    params: [
      en('scope', 'Dove', ZONE_SCOPES),
      en(
        'k',
        'Quante',
        o([
          ['all', 'tutte'],
          ['top', `solo quella con più ${W.pres} (a parità, la prima arrivata)`],
          ['low', `solo quella con meno ${W.pres} (a parità, la prima arrivata)`],
        ]),
      ),
      en('amtOf', 'Quantità', o([['n', 'un numero fisso (N)'], ['self', `l'${W.pres} di questa carta (anche negativa)`]]), 'n'),
      { ...int('amount', 'Quanto', 1, 3, 1), showIf: (p) => str(p, 'amtOf') !== 'self' },
      en('dir', 'In più o in meno', o([['down', 'in meno (−N)'], ['up', 'in più (+N)']])),
      ...FILTER_PARAMS(true),
    ],
    text: (p) => {
      const k = str(p, 'k') || 'all';
      const where = SCOPE_TEXT[str(p, 'scope')];
      const one = k !== 'all';
      const subj = one
        ? `La carta avversaria con ${k === 'top' ? 'più' : 'meno'} ${W.pres}${groupFilter(p)} ${where} (a parità, la prima arrivata)`
        : `Le carte avversarie${groupFilter(p)} ${where}`;
      const verb = one ? 'ha' : 'hanno';
      const up = str(p, 'dir') === 'up';
      if (str(p, 'amtOf') === 'self') {
        const back = up ? (one ? 'la perde' : 'la perdono') : one ? 'la prende' : 'la prendono';
        return `${subj} ${verb} ${up ? '+' : '−'}X ${W.pres}, dove X è l'${W.pres} di questa carta (se X è negativa, ${back}).`;
      }
      return `${subj} ${verb} ${up ? '+' : '−'}${num(p, 'amount')} ${W.pres}.`;
    },
    build: (p) => ({
      ongoing: (g, self, add) => {
        const pres = (x: Unit) => baseOf(g, x);
        let list = visible(g).filter(
          (u) => u.side !== self.side && inScope(self, u.zone, str(p, 'scope')) && unitPasses(g, u, str(p, 'tf'), num(p, 'tn'), pres, self),
        );
        list = extremeOnly(list, str(p, 'tf'), pres);
        // Una sola carta: la più forte (o la più debole); a parità la prima arrivata, così il conto è sempre lo stesso.
        const k = str(p, 'k');
        if ((k === 'top' || k === 'low') && list.length > 1) {
          const best = list.reduce((a, b) => (k === 'top' ? pres(b) > pres(a) : pres(b) < pres(a)) ? b : a);
          list = [best];
        }
        const n = str(p, 'amtOf') === 'self' ? baseOf(g, self) : num(p, 'amount');
        const d = str(p, 'dir') === 'up' ? n : -n;
        if (d === 0) return;
        for (const u of list) add(u, d);
      },
    }),
  },
  {
    id: 'o_protect',
    moment: 'ongoing',
    label: 'Protegge',
    params: [
      en(
        'who',
        'Chi',
        o([
          ['self', 'questa carta'],
          ['own_here', 'le tue carte qui'],
          ['own_all', 'tutte le tue carte'],
          ['own_front', 'le tue carte in prima linea'],
          ['all_here', 'tutte le carte qui (di chiunque)'],
        ]),
      ),
      en(
        'from',
        'Da cosa',
        o([
          ['loss', `perdite di ${W.pres}`],
          ['eliminate', 'eliminazione ed esilio'],
          ['destroy', "solo l'eliminazione (non l'esilio)"],
          ['move', 'spostamenti e cambi di lato'],
          ['all', 'tutto questo'],
          ['silence', "perdita dell'effetto (il testo non si può togliere)"],
        ]),
      ),
      en('by', 'Da quali effetti', o([['foe', "solo quelli dell'avversario"], ['any', 'tutti, anche i tuoi']])),
      { ...en('pf', 'Solo carte…', TARGET_FILTERS, 'none'), showIf: (p) => str(p, 'who') !== 'self' },
      { ...int('pn', 'N del filtro', 0, 12, 3), showIf: (p) => str(p, 'who') !== 'self' && FILTER_N.includes(str(p, 'pf')) },
    ],
    text: (p) => {
      const w = str(p, 'who');
      const pf = str(p, 'pf');
      const f = w !== 'self' && pf && pf !== 'none' ? ` ${filterPhrase(pf, num(p, 'pn'), true)}` : '';
      const subj = {
        self: 'Questa carta',
        own_here: 'Le tue carte qui',
        own_all: 'Le tue carte',
        own_front: 'Le tue carte in prima linea',
        all_here: 'Le carte qui',
      }[w];
      const what = {
        loss: `perdere ${W.pres}`,
        eliminate: 'essere eliminate né esiliate',
        destroy: 'essere eliminate',
        move: 'essere spostate né cambiare lato',
        all: `perdere ${W.pres}, essere eliminate, esiliate o spostate`,
        silence: "perdere l'effetto",
      }[str(p, 'from')];
      const fixed = w === 'self' ? what!.replace('eliminate', 'eliminata').replace('esiliate', 'esiliata').replace('spostate', 'spostata') : what;
      const by = str(p, 'by') === 'any' ? '' : w === 'all_here' ? " per effetti dell'altro giocatore" : " per effetti dell'avversario";
      return `${subj}${f} non ${w === 'self' ? 'può' : 'possono'} ${fixed}${by}.`;
    },
    build: (p) => {
      const w = str(p, 'who');
      const pf = str(p, 'pf');
      const any = str(p, 'by') === 'any';
      const covered = (g: G, self: Unit, t: Unit) => {
        const base =
          w === 'self'
            ? t.uid === self.uid
            : w === 'own_here'
              ? t.side === self.side && t.zone === self.zone
              : w === 'own_front'
                ? t.side === self.side && isFrontLine(g, t)
                : w === 'all_here'
                  ? t.zone === self.zone
                  : t.side === self.side;
        if (!base || w === 'self' || !pf || pf === 'none') return base;
        // I «Sempre» che tolgono Influenza si contano sull'Influenza di base: seenPresence evita che il calcolo giri in tondo.
        return unitPasses(g, t, pf, num(p, 'pn'), (x) => seenPresence(g, x));
      };
      const from = str(p, 'from');
      const fx: ZoneEffect = {};
      if (from === 'loss' || from === 'all') {
        fx.guardLoss = (g, self, t, d, by) => (covered(g, self, t) && (any || by !== t.side) ? 0 : d);
      }
      if (from !== 'loss') {
        fx.guard = (g, self, action, t, by) => {
          if (!covered(g, self, t) || (!any && by === t.side)) return false;
          // La perdita dell'effetto si para solo con la sua voce (non con «tutto questo»).
          if (action === 'silence' || from === 'silence') return action === 'silence' && from === 'silence';
          if (from === 'all') return true;
          if (from === 'eliminate') return action === 'eliminate' || action === 'exile';
          if (from === 'destroy') return action === 'eliminate';
          return action === 'move' || action === 'control';
        };
      }
      return fx;
    },
  },
  {
    id: 'o_lock',
    moment: 'ongoing',
    label: 'Chiude il rione',
    params: [
      en('who', 'A chi', o([['foe', "all'avversario"], ['own', 'a te'], ['both', 'a tutti e due']])),
      int('maxCost', 'Costo N (0 = tutte le carte)', 0, 9, 0),
      { ...en('cm', 'Quali carte', o([['le', 'con Costo N o meno'], ['ge', 'con Costo N o più']])), showIf: (p) => num(p, 'maxCost') > 0 },
      { ...en('moves', 'Anche gli spostamenti', o([['no', 'no'], ['yes', 'sì']])), showIf: (p) => str(p, 'who') !== 'own' },
    ],
    text: (p) => {
      const who = str(p, 'who');
      const n = num(p, 'maxCost');
      const filt = n > 0 ? ` con Costo ${n} o ${str(p, 'cm') === 'ge' ? 'più' : 'meno'}` : '';
      const subj = who === 'own' ? 'Non puoi più giocare' : who === 'both' ? 'Nessuno può giocare' : "L'avversario non può giocare";
      const moves = who !== 'own' && str(p, 'moves') === 'yes' ? ' né spostarne qui' : '';
      return `${subj} carte${filt} qui${moves}.`;
    },
    build: (p) => ({
      playRule: (g, self, side, zone, code) => {
        const who = str(p, 'who');
        if (zone !== self.zone || (who === 'foe' && side === self.side) || (who === 'own' && side !== self.side)) return null;
        const c = code && g.db.cards[code] ? g.db.cards[code].cost : 0;
        const n = num(p, 'maxCost');
        if (n > 0 && (str(p, 'cm') === 'ge' ? c < n : c > n)) return null;
        return { blocked: true, blocksMoves: who !== 'own' && str(p, 'moves') === 'yes' } as { blocked: boolean };
      },
    }),
  },
  {
    id: 'o_cost',
    moment: 'ongoing',
    label: 'Sconto (o rincaro) sulle carte da giocare',
    params: [
      en('side', 'Per chi', own),
      int('delta', 'Di quanto', -2, 2, -1),
      en('per', 'Per ogni…', [{ v: 'none', label: 'niente: sempre uguale' }, ...COUNTS], 'none'),
      ...PICK_PARAMS('per'),
      { ...int('cap', 'Di quanto al massimo (0 = senza limite)', 0, 9, 0), showIf: (p) => str(p, 'per') !== 'none' },
      en('scope', 'Dove', o([['here', 'qui'], ['all', 'ovunque']])),
      en('cf', 'Solo carte…', NEXT_FILTERS, 'none'),
      { ...int('cn', 'N del filtro', 0, 12, 1), showIf: (p) => FILTER_N.includes(str(p, 'cf')) },
      { ...int('min', 'Mai sotto il Costo (0 = nessun limite)', 0, 3, 0), showIf: (p) => num(p, 'delta') < 0 },
      en('first', 'Quali carte', o([['all', 'tutte quelle così'], ['first', 'solo la prima così che si gioca in ogni turno']]), 'all'),
    ],
    text: (p) => {
      const d = num(p, 'delta');
      const cf = str(p, 'cf');
      const first = str(p, 'first') === 'first';
      const f = cf && cf !== 'none' ? ` ${filterPhrase(cf, num(p, 'cn'), !first)}` : '';
      const min = d < 0 && num(p, 'min') > 0 ? ` (mai meno di ${num(p, 'min')})` : '';
      const here = str(p, 'scope') === 'here' ? ' qui' : '';
      const cap = num(p, 'cap') > 0 ? ` (al massimo ${num(p, 'cap')})` : '';
      const per = (str(p, 'per') || 'none') === 'none' ? '' : ` per ogni ${countLabel(pickKey(p, 'per'))}${cap}`;
      if (first) {
        const who = str(p, 'side') === 'foe' ? `La prima carta${f} che l'avversario gioca${here} in ogni turno` : `La prima carta${f} che giochi${here} in ogni turno`;
        return `${who} costa ${Math.abs(d)} ${d < 0 ? 'in meno' : 'in più'}${per}${min}.`;
      }
      const who = str(p, 'side') === 'foe' ? `Le carte${f} che l'avversario gioca` : `Le carte${f} che giochi`;
      return `${who}${here} costano ${Math.abs(d)} ${d < 0 ? 'in meno' : 'in più'}${per}${min}.`;
    },
    build: (p) => ({
      playRule: (g, self, side, zone, code, before, hc) => {
        const target = str(p, 'side') === 'foe' ? other(self.side) : self.side;
        if (side !== target || (str(p, 'scope') === 'here' && zone !== self.zone)) return null;
        const cf = str(p, 'cf');
        const passes = (c: string, made: boolean) => !cf || cf === 'none' || allFilters(cf, num(p, 'cn'), (k, m) => (k === 'created' ? made : codePasses(g, c, k, m)));
        if (!passes(code, !!hc?.created)) return null;
        // Solo la prima carta così del turno: nessuna carta così giocata prima (qui, se lo sconto vale solo qui).
        if (str(p, 'first') === 'first' && (before ?? []).some((b) => passes(b.code, !!b.created) && (str(p, 'scope') !== 'here' || b.zone === self.zone))) return null;
        let d = num(p, 'delta');
        if ((str(p, 'per') || 'none') !== 'none') {
          const n = Math.abs(d) * count(g, self, pickKey(p, 'per'));
          d = Math.sign(d) * (num(p, 'cap') > 0 ? Math.min(n, num(p, 'cap')) : n);
        }
        const min = num(p, 'min');
        if (d < 0 && min > 0 && g.db.cards[code]) d = Math.max(d, Math.min(0, min - g.db.cards[code].cost));
        return { costDelta: d };
      },
    }),
  },
  {
    id: 'o_zone_total',
    moment: 'ongoing',
    label: 'Cambia il totale di un rione',
    params: [
      en(
        'where',
        'Dove',
        o([
          ['here', 'qui'],
          ['neighbors', 'nei rioni vicini'],
          ['others', 'negli altri rioni'],
          ['left', 'nel rione a sinistra'],
          ['right', 'nel rione a destra'],
          ['all', 'in ogni rione'],
        ]),
      ),
      en('side', 'Di chi', own),
      int('amount', 'Quanto', -6, 8, 3),
      en('zw', 'Solo nei rioni dove…', o(ZONE_ONLY), 'none'),
    ],
    text: (p) => {
      const zw = str(p, 'zw');
      const only = zw && zw !== 'none' ? `, dove ${ZONE_ONLY_TEXT[zw]},` : '';
      return `${str(p, 'side') === 'foe' ? "Il totale dell'avversario" : 'Il tuo totale'} ${str(p, 'where') === 'all' ? 'in ogni rione' : SCOPE_TEXT[str(p, 'where')]}${only} ha ${signed(num(p, 'amount'))}.`;
    },
    build: (p) => ({
      zoneBonus: (g, self, add) => {
        const side = str(p, 'side') === 'foe' ? other(self.side) : self.side;
        for (let z = 0; z < CONFIG.zones; z++) if (inScope(self, z, str(p, 'where')) && zoneOnly(g, self.side, z, str(p, 'zw'))) add(z, side, num(p, 'amount'));
      },
    }),
  },
  {
    id: 'o_scale',
    moment: 'ongoing',
    label: 'Raddoppia (o dimezza) il totale di un rione',
    params: [en('side', 'Di chi', own), en('mode', 'Come', o([['double', 'raddoppia'], ['halve', 'si dimezza']]))],
    text: (p) => `${str(p, 'side') === 'foe' ? "Il totale dell'avversario" : 'Il tuo totale'} qui ${str(p, 'mode') === 'halve' ? 'si dimezza' : 'raddoppia'}.`,
    build: (p) => ({
      zoneScale: (_g, self, scale) => scale(self.zone, str(p, 'side') === 'foe' ? other(self.side) : self.side, str(p, 'mode') === 'halve' ? 0.5 : 2),
    }),
  },
  {
    id: 'o_tiebreak',
    moment: 'ongoing',
    label: 'Vince le parità',
    params: [en('scope', 'Dove', o([['here', 'in questo rione'], ['all', 'in ogni rione']]))],
    text: (p) => `In caso di parità ${str(p, 'scope') === 'all' ? 'in un rione' : 'in questo rione'}, il rione è tuo.`,
    build: (p) => ({
      tieBreak: (_g, self, z) => (str(p, 'scope') === 'all' || z === self.zone ? self.side : null),
    }),
  },
  {
    id: 'o_nullify',
    moment: 'ongoing',
    label: 'Le carte qui valgono 0',
    params: [en('who', 'Quali', o([['foes', 'le carte avversarie'], ['all', 'tutte, anche le tue']]))],
    text: (p) => (str(p, 'who') === 'all' ? `Tutte le carte qui valgono 0 ${W.pres}, anche questa.` : `Le carte avversarie qui valgono 0 ${W.pres}.`),
    build: (p) => ({ nullifies: str(p, 'who') === 'all' ? 'all' : 'foes' }),
  },
  {
    id: 'o_cap',
    moment: 'ongoing',
    label: 'Mette un tetto alle carte avversarie',
    params: [int('n', 'Tetto', 0, 10, 3)],
    text: (p) => `Nessuna carta avversaria qui supera ${num(p, 'n')} ${W.pres}.`,
    build: (p) => ({ capOpponents: num(p, 'n') }),
  },
  {
    id: 'o_double_ongoing',
    moment: 'ongoing',
    label: 'Raddoppia i «Sempre» vicini',
    params: [],
    text: () => 'Gli effetti «Sempre» delle tue altre carte qui contano doppio.',
    build: () => ({ doublesOngoing: true }),
  },
  {
    id: 'o_borrow',
    moment: 'ongoing',
    label: 'Ha i «Sempre» o gli «A fine turno» di altre carte',
    params: [
      en('who', 'Di quali carte', o(BORROW_WHO)),
      ...FILTER_PARAMS(),
      en(
        'what',
        'Quali effetti',
        o([
          ['pres', `i «Sempre» sull'${W.pres}`],
          ['all', 'tutti i «Sempre» (anche le regole, come «non si può…»)'],
          ['end', 'gli «A fine turno»'],
        ]),
      ),
    ],
    text: (p) => {
      const who = `${Object.fromEntries(BORROW_WHO)[str(p, 'who')]}${groupFilter(p)}`;
      if (str(p, 'what') === 'end') return `Ha anche gli effetti «A fine turno» ${who}: a fine turno li fa come suoi.`;
      return str(p, 'what') === 'all' ? `Ha anche tutti gli effetti «Sempre» ${who}.` : `Ha anche gli effetti «Sempre» sull'${W.pres} ${who}.`;
    },
    build: (p) => {
      const who = str(p, 'who');
      const here = who.endsWith('_here');
      const list = (g: G, self: Unit) =>
        visible(g).filter(
          (u) =>
            u !== self &&
            !!u.code &&
            (here ? u.zone === self.zone : true) &&
            (who.startsWith('own') ? u.side === self.side : who.startsWith('foe') ? u.side !== self.side : true) &&
            unitPasses(g, u, str(p, 'tf'), num(p, 'tn'), (x) => baseOf(g, x), self),
        );
      if (str(p, 'what') === 'all') return { borrows: (g, self) => [...new Set(list(g, self).map((u) => u.text ?? u.code!))].filter((c) => c !== self.code) };
      // «E:codice»: solo gli effetti «A fine turno» di quella carta.
      if (str(p, 'what') === 'end')
        return { borrows: (g, self) => [...new Set(list(g, self).map((u) => u.text ?? u.code!))].filter((c) => c !== self.code).map((c) => `E:${c}`) };
      return {
        ongoing: (g, self, add) => {
          if (borrowing > 0) return;
          const units = list(g, self);
          borrowing++;
          try {
            for (const u of units) fxOf(g, u)?.ongoing?.(g, self, add);
          } finally {
            borrowing--;
          }
        },
      };
    },
  },
  {
    id: 'o_cover',
    moment: 'ongoing',
    label: 'Copre le tue carte',
    params: [],
    text: () => "Le tue altre carte qui restano coperte per l'avversario fino alla fine della partita.",
    build: () => ({ hides: (_g, self, u) => u !== self && u.side === self.side && u.zone === self.zone }),
  },
];

// =====================================================================
// Inizio turno, Obiettivo, Inizio partita, In mano, Allo scarto, Alla pesca, Fine partita
// =====================================================================

interface Goal {
  v: string;
  /** p: i parametri dell'obiettivo (per le mete con un filtro); senza, l'etichetta dell'elenco. */
  label: (n: number, p?: P) => string;
  done: (g: G, side: Side, code: string, unit: Unit | null, n: number, p: P) => boolean;
}

/** «con Costo 4 o più» per la meta «carte in gioco con un filtro». */
const goalFilter = (p?: P) => {
  const gf = p ? str(p, 'gf') : '';
  return gf && gf !== 'none' ? filterPhrase(gf, num(p!, 'gn'), true) : 'con il filtro scelto';
};

const unitsOf = (g: G, side: Side) => visible(g).filter((u) => u.side === side);
const maxSame = (vals: (string | number)[]) => {
  const m = new Map<string | number, number>();
  for (const v of vals) m.set(v, (m.get(v) ?? 0) + 1);
  return Math.max(0, ...m.values());
};

export const GOALS: Goal[] = [
  { v: 'lead_n', label: (n) => `condurre almeno ${n} rioni`, done: (g, side, _c, _u, n) => leadCount(computeBoard(g), side) >= n },
  {
    v: 'lead_more',
    label: () => "condurre più rioni dell'avversario",
    done: (g, side) => {
      const b = computeBoard(g);
      return leadCount(b, side) > leadCount(b, other(side));
    },
  },
  { v: 'lead_center', label: () => 'condurre il rione centrale', done: (g, side) => computeBoard(g).leader[1] === side },
  { v: 'lead_here', label: () => 'condurre il rione di questa carta (in gioco)', done: (g, side, _c, u) => !!u && computeBoard(g).leader[u.zone] === side },
  { v: 'units_n', label: (n) => `avere almeno ${n} carte in gioco`, done: (g, side, _c, _u, n) => unitsOf(g, side).length >= n },
  { v: 'zones_n', label: (n) => `avere carte in almeno ${n} rioni`, done: (g, side, _c, _u, n) => new Set(unitsOf(g, side).map((u) => u.zone)).size >= n },
  {
    v: 'full_n',
    label: (n) => `avere tutti i posti pieni in almeno ${n} rioni`,
    done: (g, side, _c, _u, n) => [0, 1, 2].filter((z) => !g.s.zones[z].destroyed && freeSlots(g, side, z) <= 0).length >= n,
  },
  { v: 'tokens_n', label: (n) => `avere almeno ${n} pedine in gioco`, done: (g, side, _c, _u, n) => unitsOf(g, side).filter((u) => !u.code).length >= n },
  { v: 'hand_n', label: (n) => `avere almeno ${n} carte in mano`, done: (g, side, _c, _u, n) => g.s.sides[side].hand.length >= n },
  { v: 'hand_max', label: (n) => `avere al massimo ${n} carte in mano`, done: (g, side, _c, _u, n) => g.s.sides[side].hand.length <= n },
  { v: 'deck_max', label: (n) => `avere al massimo ${n} carte nel mazzo`, done: (g, side, _c, _u, n) => g.s.sides[side].deck.length <= n },
  { v: 'own_elim_n', label: (n) => `avere almeno ${n} tue carte eliminate`, done: (g, side, _c, _u, n) => g.s.sides[side].eliminated.length >= n },
  { v: 'foe_elim_n', label: (n) => `avere eliminato almeno ${n} carte avversarie`, done: (g, side, _c, _u, n) => g.s.sides[side].foesEliminated >= n },
  { v: 'discarded_n', label: (n) => `avere scartato almeno ${n} carte`, done: (g, side, _c, _u, n) => g.s.sides[side].discarded >= n },
  { v: 'drawn_n', label: (n) => `avere pescato almeno ${n} carte dopo la mano iniziale`, done: (g, side, _c, _u, n) => g.s.sides[side].drawn >= n },
  { v: 'returned_n', label: (n) => `avere almeno ${n} carte tornate in mano`, done: (g, side, _c, _u, n) => g.s.sides[side].returned >= n },
  { v: 'charge_n', label: (n) => `avere almeno ${dadi(n)} in un turno`, done: (g, side, _c, _u, n) => g.s.sides[side].charge >= n },
  { v: 'leftover_n', label: (n) => `avanzare almeno ${dadi(n)} in un turno`, done: (g, side, _c, _u, n) => g.s.sides[side].leftover >= n },
  { v: 'turn_n', label: (n) => `arrivare alla fine del turno ${n}`, done: (g, _s, _c, _u, n) => g.s.turn >= n },
  {
    v: 'total_n',
    label: (n) => `avere almeno ${n} ${W.pres} in tutto`,
    done: (g, side, _c, _u, n) => computeBoard(g).totals.reduce((a, t) => a + t[side], 0) >= n,
  },
  { v: 'zone_n', label: (n) => `avere almeno ${n} ${W.pres} in un rione`, done: (g, side, _c, _u, n) => computeBoard(g).totals.some((t) => t[side] >= n) },
  {
    v: 'unit_n',
    label: (n) => `avere una carta con almeno ${n} ${W.pres}`,
    done: (g, side, _c, _u, n) => {
      const b = computeBoard(g);
      return unitsOf(g, side).some((u) => (b.pres.get(u.uid) ?? 0) >= n);
    },
  },
  {
    v: 'extra_n',
    label: (n) => `avere in tutto almeno ${n} ${W.pres} in più di quella scritta fra le tue carte in gioco`,
    done: (g, side, _c, _u, n) => {
      const b = computeBoard(g);
      const extra = (u: Unit) => Math.max(0, (b.pres.get(u.uid) ?? 0) - (u.code ? card(g, u.code).presence : u.base));
      return unitsOf(g, side).reduce((a, u) => a + extra(u), 0) >= n;
    },
  },
  {
    v: 'doubled_n',
    label: (n) => `avere ${n} altre carte con almeno il doppio della loro ${W.pres} scritta`,
    done: (g, side, code, _u, n) => {
      const b = computeBoard(g);
      return unitsOf(g, side).filter((u) => u.code && u.code !== code && u.base > 0 && (b.pres.get(u.uid) ?? 0) >= 2 * u.base).length >= n;
    },
  },
  {
    v: 'families_n',
    label: (n) => `avere in gioco carte di almeno ${n} famiglie diverse`,
    done: (g, side, _c, _u, n) => new Set(unitsOf(g, side).filter((u) => u.code).map((u) => card(g, u.code!).family)).size >= n,
  },
  {
    v: 'same_family_n',
    label: (n) => `avere in gioco ${n} carte della stessa famiglia`,
    done: (g, side, _c, _u, n) => maxSame(unitsOf(g, side).filter((u) => u.code).map((u) => card(g, u.code!).family)) >= n,
  },
  {
    v: 'same_faction_n',
    label: (n) => `avere in gioco ${n} carte della stessa fazione`,
    done: (g, side, _c, _u, n) => maxSame(unitsOf(g, side).filter((u) => u.code).map((u) => card(g, u.code!).faction)) >= n,
  },
  {
    v: 'same_cost_n',
    label: (n) => `avere in gioco ${n} carte con lo stesso Costo`,
    done: (g, side, _c, _u, n) => maxSame(unitsOf(g, side).filter((u) => u.code).map((u) => card(g, u.code!).cost)) >= n,
  },
  { v: 'objectives_n', label: (n) => `avere completato almeno ${n} altri obiettivi`, done: (g, side, _c, _u, n) => g.s.sides[side].objDone.length >= n },
  {
    v: 'filtered_n',
    label: (n, p) => `avere in gioco almeno ${n} carte ${goalFilter(p)}`,
    done: (g, side, _c, _u, n, p) => {
      const b = computeBoard(g);
      return unitsOf(g, side).filter((u) => unitPasses(g, u, str(p, 'gf'), num(p, 'gn'), (x) => b.pres.get(x.uid) ?? 0)).length >= n;
    },
  },
  {
    v: 'diff_pres_n',
    label: (n) => `avere ${n} valori diversi di ${W.pres} fra le tue altre carte in gioco`,
    done: (g, side, code, u, n) => {
      const b = computeBoard(g);
      const others = unitsOf(g, side).filter((x) => (u ? x !== u : x.code !== code));
      return new Set(others.map((x) => b.pres.get(x.uid) ?? 0)).size >= n;
    },
  },
  {
    v: 'front_full_n',
    label: (n) => `avere la prima linea piena in almeno ${n} rioni`,
    done: (g, side, _c, _u, n) =>
      [0, 1, 2].filter((z) => !g.s.zones[z].destroyed && unitsOf(g, side).filter((u) => u.zone === z && isFrontLine(g, u)).length >= 2).length >= n,
  },
  { v: 'self_pres_n', label: (n) => `avere questa carta in gioco con almeno ${n} ${W.pres}`, done: (g, _s, _c, u, n) => !!u && presenceOf(g, u) >= n },
  { v: 'played_total_n', label: (n) => `avere giocato almeno ${n} carte in questa partita`, done: (g, side, _c, _u, n) => (g.s.sides[side].playedTotal ?? 0) >= n },
  {
    v: 'played_arrive_n',
    label: (n) => `avere giocato almeno ${n} carte con un «All'arrivo»`,
    done: (g, side, _c, _u, n) => (g.s.sides[side].playedArrive ?? 0) >= n,
  },
  { v: 'played_exact_n', label: (n) => `giocare esattamente ${n} carte in un turno`, done: (g, side, _c, _u, n) => g.s.sides[side].playedCodes.length === n },
  { v: 'leftover_streak_n', label: (n) => `avanzare ${W.dice} per ${n} turni di fila`, done: (g, side, _c, _u, n) => (g.s.sides[side].leftoverStreak ?? 0) >= n },
  { v: 'spent_all_n', label: (n) => `spendere tutti i ${W.dice} in almeno ${n} turni`, done: (g, side, _c, _u, n) => (g.s.sides[side].spentAllTurns ?? 0) >= n },
  {
    v: 'inflicted_n',
    label: (n) => `togliere in tutto almeno ${n} ${W.pres} alle carte avversarie`,
    done: (g, side, _c, _u, n) => (g.s.sides[side].inflicted ?? 0) >= n,
  },
  {
    v: 'events_n',
    label: (n) => `avere giocato almeno ${n === 1 ? 'un Evento' : `${n} Eventi`}`,
    done: (g, side, _c, _u, n) => (g.s.sides[side].eventsPlayed ?? 0) >= n,
  },
  {
    v: 'created_cost_n',
    label: (n) => `giocare carte create per un Costo totale di almeno ${n}`,
    done: (g, side, _c, _u, n) => (g.s.sides[side].createdCost ?? 0) >= n,
  },
  {
    v: 'stole_n',
    label: (n) => (n === 1 ? `avere almeno una tua carta che ha rubato ${W.pres}` : `avere almeno ${n} tue carte che hanno rubato ${W.pres}`),
    done: (g, side, _c, _u, n) => (g.s.sides[side].stealers ?? []).length >= n,
  },
  {
    v: 'moves_n',
    label: (n) => (n === 1 ? 'avere una tua carta spostata almeno una volta' : `avere tue carte spostate almeno ${n} volte`),
    done: (g, side, _c, _u, n) => (g.s.sides[side].movedCount ?? 0) >= n,
  },
  {
    v: 'moved_cards_n',
    label: (n) => (n === 1 ? 'avere una tua carta spostata' : `avere almeno ${n} tue carte diverse spostate in questa partita`),
    done: (g, side, _c, _u, n) => (g.s.sides[side].movedUids ?? []).length >= n,
  },
  {
    v: 'hordes_n',
    label: (n) => (n === 1 ? 'avere in gioco una tua Orda' : `avere in gioco almeno ${n} tue Orde (${W.tokens} «Orda»)`),
    done: (g, side, _c, _u, n) => unitsOf(g, side).filter((u) => !u.code && u.name === 'Orda').length >= n,
  },
  {
    v: 'turns_2plays_n',
    label: (n) => `giocare almeno 2 carte ${n === 1 ? 'in un turno' : `in ${n} turni`}`,
    done: (g, side, _c, _u, n) => (g.s.sides[side].turns2 ?? 0) >= n,
  },
  {
    v: 'leftover_turns_n',
    label: (n) => `avanzare ${W.dice} ${n === 1 ? 'in un turno' : `in ${n} turni, anche non di fila`}`,
    done: (g, side, _c, _u, n) => (g.s.sides[side].leftoverTurns ?? 0) >= n,
  },
  {
    v: 'lost_all_n',
    label: (n) => `che le carte in gioco perdano in tutto almeno ${n} ${W.pres} (tue o avversarie)`,
    done: (g, _s, _c, _u, n) => (g.s.lostAll ?? 0) >= n,
  },
  {
    v: 'lead_flag',
    label: () => 'condurre il rione segnato da questa carta',
    done: (g, side, code) => {
      const z = g.s.sides[side].flags?.[code];
      return z !== undefined && computeBoard(g).leader[z] === side;
    },
  },
  {
    v: 'fills_n',
    label: (n) => (n === 1 ? 'avere riempito un rione dalla tua parte' : `avere riempito un rione dalla tua parte almeno ${n} volte in questa partita`),
    done: (g, side, _c, _u, n) => (g.s.sides[side].fills ?? 0) >= n,
  },
  {
    v: 'marked_n',
    label: (n) => (n === 1 ? 'avere in gioco una carta avversaria contrassegnata' : `avere in gioco almeno ${n} carte avversarie contrassegnate`),
    done: (g, side, _c, _u, n) => unitsOf(g, other(side)).filter((u) => u.data.tagged).length >= n,
  },
  {
    v: 'elim_zones_n',
    label: (n) => (n === 1 ? 'avere una tua carta eliminata' : `avere tue carte eliminate in almeno ${n} rioni diversi`),
    done: (g, side, _c, _u, n) => (g.s.sides[side].elimZones ?? []).length >= n,
  },
];

interface Reward {
  v: string;
  /** p: i parametri dell'obiettivo; senza, l'etichetta dell'elenco. */
  label: (n: number, p?: P) => string;
  give: (g: G, side: Side, code: string, unit: Unit | null, n: number, p: P) => void;
  /** Vale solo con la carta in gioco: finché è in mano l'obiettivo aspetta. */
  inPlay?: boolean;
  /** Non usa «Quantità della ricompensa». */
  fixed?: boolean;
}

function selfHandEntries(g: G, side: Side, code: string) {
  return g.s.sides[side].hand.filter((h) => h.code === code);
}

export const REWARDS: Reward[] = [
  { v: 'charge_perm', label: (n) => `+${dadi(n)} in ogni turno successivo`, give: (g, side, _c, _u, n) => (g.s.sides[side].chargePerm += n) },
  { v: 'charge_next', label: (n) => `+${dadi(n)} nel prossimo turno`, give: (g, side, _c, _u, n) => addChargeNext(g, side, n) },
  {
    v: 'draw',
    label: (n) => `peschi ${carte(n)}`,
    give: (g, side, _c, _u, n) => {
      for (let i = 0; i < n; i++) drawCard(g, side);
    },
  },
  {
    v: 'buff_all',
    label: (n) => `+${n} ${W.pres} a tutte le tue carte in gioco`,
    give: (g, side, _c, _u, n) => {
      for (const u of unitsOf(g, side)) changePresence(g, u, n, side);
    },
  },
  {
    v: 'debuff_foes',
    label: (n) => `−${n} ${W.pres} a tutte le carte avversarie`,
    give: (g, side, _c, _u, n) => {
      for (const u of unitsOf(g, other(side))) changePresence(g, u, -n, side);
    },
  },
  {
    v: 'hand_boost',
    label: (n) => `+${n} ${W.pres} alle carte nella tua mano`,
    give: (g, side, _c, _u, n) => {
      for (const h of g.s.sides[side].hand.slice()) boostHand(g, side, h, n);
    },
  },
  {
    v: 'hand_discount',
    label: (n) => `le carte nella tua mano costano ${n} in meno`,
    give: (g, side, _c, _u, n) => {
      for (const h of visibleHand(g, side)) h.costMod -= n;
    },
  },
  {
    v: 'tokens',
    label: (n) => `una ${W.token} da ${n} in ogni rione`,
    give: (g, side, _c, _u, n) => {
      for (let z = 0; z < CONFIG.zones; z++) addToken(g, side, z, 'Gregario', n);
    },
  },
  {
    v: 'self_boost',
    label: (n) => `questa carta ha +${n} ${W.pres}`,
    give: (g, side, code, u, n) => {
      if (u) changePresence(g, u, n, side);
      else for (const h of selfHandEntries(g, side, code)) boostHand(g, side, h, n);
    },
  },
  {
    v: 'self_double',
    fixed: true,
    label: () => `questa carta raddoppia la sua ${W.pres}`,
    give: (g, side, code, u) => {
      if (u) changePresence(g, u, presenceOf(g, u), side);
      else for (const h of selfHandEntries(g, side, code)) boostHand(g, side, h, card(g, code).presence + h.presMod);
    },
  },
  {
    v: 'self_weaken',
    label: (n) => `questa carta ha −${n} ${W.pres}`,
    give: (g, side, code, u, n) => {
      if (u) changePresence(g, u, -n, side);
      else for (const h of selfHandEntries(g, side, code)) h.presMod -= n;
    },
  },
  {
    v: 'self_cheaper',
    label: (n) => `questa carta costa ${n} in meno`,
    give: (g, side, code, u, n) => {
      if (u) u.costMod -= n;
      else for (const h of selfHandEntries(g, side, code)) h.costMod -= n;
    },
  },
  {
    v: 'self_costlier',
    label: (n) => `questa carta costa ${n} in più`,
    give: (g, side, code, u, n) => {
      if (u) u.costMod += n;
      else for (const h of selfHandEntries(g, side, code)) h.costMod += n;
    },
  },
  {
    v: 'self_grow',
    label: (n) => `questa carta ha +${n} ${W.pres} e costa ${n} in più`,
    give: (g, side, code, u, n) => {
      if (u) {
        changePresence(g, u, n, side);
        u.costMod += n;
      } else
        for (const h of selfHandEntries(g, side, code)) {
          h.presMod += n;
          h.costMod += n;
        }
    },
  },
  {
    v: 'self_next',
    fixed: true,
    label: () => 'questa carta si trasforma nella sua forma successiva (anche se è in mano)',
    give: (g, side, code, u) => {
      const nx = card(g, code).next;
      if (!nx || nx === code || !g.db.cards[nx] || isEventCode(g, nx)) return;
      if (u) {
        if (inPlay(g, u)) transform(g, u, nx, side);
        return;
      }
      for (const h of selfHandEntries(g, side, code)) {
        h.code = nx;
        delete h.textOf;
        delete h.muted;
        log(g, `${card(g, code).name} in mano si trasforma in ${card(g, nx).name}.`, undefined, side);
      }
    },
  },
  { v: 'horde', label: (n) => `Orda +${n}`, give: (g, side, _c, u, n) => hordeGive(g, side, u ? u.zone : -1, n) },
  {
    v: 'add_here',
    fixed: true,
    inPlay: true,
    label: (_n, p) => (p ? `aggiunge qui ${cardName(str(p, 'code'))}, che fa subito il suo effetto` : 'aggiunge qui una carta precisa, che fa subito il suo effetto (scegli sotto)'),
    give: (g, side, _c, u, _n, p) => {
      const code = str(p, 'code');
      if (u && g.db.cards[code]) putIntoPlay(g, side, u.zone, code, true, { created: true, by: u.uid });
    },
  },
  { v: 'none', fixed: true, label: () => "ricompensa negli effetti «Dopo l'obiettivo»", give: () => {} },
];

const HAND_COUNTS = COUNTS.filter((c) =>
  [
    'own_any',
    'foe_any',
    'own_elim',
    'foe_elim',
    'discard',
    'hand',
    'zones_led',
    'tokens',
    'turn',
    'created_any',
    'created_played',
    'created_hand',
    'own_boosted',
    'spent_all_turns',
    'leftover_turns',
    'turns_2plays',
    'played_last',
    'leftover_last',
    'own_moves',
    'elim_zones',
    'diff_costs',
    'foe_deck',
    'stealers',
    'discard_turns',
    'foe_discarded',
    'deck_top_cost',
    'movable_played',
  ].includes(c.v),
);

/** «Per ogni» con un filtro scelto da te: carte nella tua mano, tue in gioco o avversarie in gioco. */
const HAND_F_COUNTS: Opt[] = [
  { v: 'hand_f', label: 'altra carta nella tua mano, con un filtro' },
  { v: 'own_f', label: 'tua carta in gioco, con un filtro' },
  { v: 'foe_f', label: 'carta avversaria in gioco, con un filtro' },
];
const HAND_F = HAND_F_COUNTS.map((c) => c.v);
/** Filtri per le carte in mano: quello che c'è scritto sulla carta (Costo, Influenza, tipo di effetto). */
const HAND_CODE_FILTERS = TARGET_FILTERS.filter((f) => CODE_FILTER_KEYS.includes(f.v) && f.v !== 'none');
const handFKey = (p: P) => (str(p, 'count') === 'hand_f' ? str(p, 'cfh') : str(p, 'cf'));

function handFLabel(k: string, f: string, n: number): string {
  const ph = filterPhrase(f, n, false);
  if (k === 'hand_f') return `altra carta ${ph} nella tua mano`;
  if (k === 'own_f') return `tua carta in gioco ${ph}`;
  return `carta avversaria in gioco ${ph}`;
}

function handFCount(g: G, side: Side, hc: HandCard, k: string, f: string, n: number): number {
  if (k === 'hand_f') return g.s.sides[side].hand.filter((h) => h !== hc && allFilters(f, n, (k, m) => (k === 'created' ? !!h.created : codePasses(g, h.code, k, m)))).length;
  const b = computeBoard(g);
  const who = k === 'own_f' ? side : other(side);
  return visible(g).filter((u) => u.side === who && unitPasses(g, u, f, n, (x) => b.pres.get(x.uid) ?? 0)).length;
}

/** Le condizioni che valgono anche per una carta in mano: guardano la partita, non il posto della carta. */
const HAND_CONDS = [
  'drawn_fresh',
  'trailing',
  'leading_more',
  'last_turn',
  'turn4',
  'moved_last',
  'own_moved_any',
  'foe_discarded_any',
  'discarded_any',
  'own_elim_any',
  'own_strongest',
  'stole_any',
  'foe_hand_more',
  'empty_zone',
  'discarded_now',
  'played_last_none',
  'played_last_any',
];

/** Le condizioni per giocare una carta: quelle della partita (non del suo posto). */
/** «Nel turno N», «fino al turno N», «dal turno N in poi». */
const isTurnCond = (v: string) => /^(only|upto|from)_turn_/.test(v);
const PLAY_CONDS = CONDITIONS.filter((c) => c.v === 'always' || HAND_CONDS.includes(c.v) || isTurnCond(c.v));

/** In quale rione si può giocare: per numero, o «non in quel rione». */
const PLAY_ZONES: [string, string][] = [
  ['any', 'ovunque'],
  ['left', 'solo nel rione 1'],
  ['center', 'solo nel rione centrale'],
  ['right', 'solo nel rione 3'],
  ['edges', 'solo nei rioni di lato'],
  ['not_left', 'non nel rione 1'],
  ['not_center', 'non nel rione centrale'],
  ['not_right', 'non nel rione 3'],
];
/** In quali rioni si può giocare, guardando il tabellone quando la giochi. */
const PLAY_WHERE: [string, string][] = [
  ['any', 'in tutti'],
  ['winning', 'dove stai vincendo'],
  ['losing', 'dove stai perdendo'],
  ['foe_here', "dove c'è almeno una carta avversaria"],
  ['no_foe', 'dove non ci sono carte avversarie'],
  ['own_none', 'dove non hai carte'],
  ['own_with', 'dove hai una carta…'],
  ['foe_with', "dove l'avversario ha una carta…"],
];
const PLAY_WITH = ['own_with', 'foe_with'];

function playWhereText(p: P): string {
  const w = str(p, 'zc');
  if (!w || w === 'any') return '';
  if (PLAY_WITH.includes(w)) return `${w === 'own_with' ? 'dove hai una carta' : "dove l'avversario ha una carta"} ${filterPhrase(str(p, 'zf'), num(p, 'zn'), false)}`;
  return PLAY_WHERE.find(([k]) => k === w)?.[1] ?? '';
}

function playWhereOk(g: G, side: Side, zone: number, p: P): boolean {
  const w = str(p, 'zc');
  if (!w || w === 'any') return true;
  const foe = other(side);
  if (w === 'winning' || w === 'losing') {
    const b = computeBoard(g);
    const d = marginIn(b.rules, zone, side, b.totals[zone]);
    return w === 'winning' ? d > 0 : d < 0;
  }
  const here = (s: Side) => visible(g).filter((u) => u.zone === zone && u.side === s);
  if (w === 'foe_here') return here(foe).length > 0;
  if (w === 'no_foe') return here(foe).length === 0;
  if (w === 'own_none') return here(side).length === 0;
  const b = computeBoard(g);
  return here(w === 'own_with' ? side : foe).some((u) => unitPasses(g, u, str(p, 'zf'), num(p, 'zn'), (x) => b.pres.get(x.uid) ?? 0));
}

const OTHER_TEMPLATES: TemplateDef[] = [
  {
    id: 's_charge',
    moment: 'startTurn',
    label: `${W.dice} in più in questo turno`,
    params: [int('n', 'Quanti', 1, 2, 1), COND()],
    text: (p) => `${condPrefix(str(p, 'cond'))}+${dadi(num(p, 'n'))} in questo turno.`,
    build: (p) => ({
      startTurn: (g, self) => {
        if (cond(g, self, str(p, 'cond'))) addChargeNow(g, self.side, num(p, 'n'));
      },
    }),
  },
  {
    id: 'objective',
    moment: 'objective',
    label: 'Obiettivo con ricompensa',
    params: [
      en('goal', 'Meta', GOALS.map((x) => ({ v: x.v, label: x.label(0).replace(/ 0( |$)/, ' N$1') }))),
      // Le mete senza numero («condurre il rione centrale») non chiedono N.
      {
        ...int('n', 'N', 0, 40, 2),
        showIf: (p) => {
          const goal = GOALS.find((x) => x.v === str(p, 'goal'));
          return !goal || goal.label(1, p) !== goal.label(2, p);
        },
      },
      { ...en('gf', 'Quali carte', TARGET_FILTERS.filter((f) => f.v !== 'none'), 'cost_ge'), showIf: (p) => str(p, 'goal') === 'filtered_n' },
      { ...int('gn', 'N del filtro', 0, 12, 4), showIf: (p) => str(p, 'goal') === 'filtered_n' && FILTER_N.includes(str(p, 'gf')) },
      en('reward', 'Ricompensa', REWARDS.map((x) => ({ v: x.v, label: x.label(0).replace(/\b0\b/g, 'N') }))),
      { ...int('amount', 'Quantità della ricompensa', 1, 5, 1), showIf: (p) => !REWARDS.find((x) => x.v === str(p, 'reward'))?.fixed },
      cardParam((p) => str(p, 'reward') === 'add_here'),
    ],
    text: (p) => {
      const goal = GOALS.find((x) => x.v === str(p, 'goal'))!;
      const rew = REWARDS.find((x) => x.v === str(p, 'reward'))!;
      return `${cap1(goal.label(num(p, 'n'), p))} → ${rew.label(num(p, 'amount'), p)}.`;
    },
    build: (p) => {
      const goal = GOALS.find((x) => x.v === str(p, 'goal'))!;
      const rew = REWARDS.find((x) => x.v === str(p, 'reward'))!;
      return {
        objective: {
          done: (g, side, code, unit) => (!rew.inPlay || !!unit) && goal.done(g, side, code, unit, num(p, 'n'), p),
          reward: (g, side, code, unit) => rew.give(g, side, code, unit, num(p, 'amount'), p),
        },
      };
    },
  },
  {
    id: 'gs_in_hand',
    moment: 'gameStart',
    label: 'Parte nella mano iniziale',
    params: [],
    text: () => 'Parte sempre nella mano iniziale.',
    build: () => ({
      gameStart: (g, side, code) => {
        const deck = g.s.sides[side].deck;
        const i = deck.indexOf(code);
        if (i > 0) {
          deck.splice(i, 1);
          deck.unshift(code);
        }
      },
    }),
  },
  {
    id: 'h_cost_per',
    moment: 'hand',
    label: 'Costa meno (o più) per ogni…',
    params: [
      en('count', 'Per ogni', [...HAND_COUNTS, ...HAND_F_COUNTS]),
      { ...en('cfh', 'Quali carte della mano', HAND_CODE_FILTERS, 'cost_ge'), showIf: (p) => str(p, 'count') === 'hand_f' },
      { ...en('cf', 'Quali carte in gioco', TARGET_FILTERS.filter((f) => f.v !== 'none'), 'pres_ge'), showIf: (p) => ['own_f', 'foe_f'].includes(str(p, 'count')) },
      { ...int('cn', 'N del filtro', 0, 12, 4), showIf: (p) => HAND_F.includes(str(p, 'count')) && FILTER_N.includes(handFKey(p)) },
      int('per', 'Di quanto', -2, 2, -1),
      { ...int('cap', 'Di quanto al massimo (0 = senza limite)', 0, 9, 0) },
      en('cond', 'Condizione', PLAY_CONDS, 'always'),
    ],
    text: (p) => {
      const k = str(p, 'count');
      const what = HAND_F.includes(k) ? handFLabel(k, handFKey(p), num(p, 'cn')) : countLabel(k);
      const cap = num(p, 'cap') > 0 ? ` (al massimo ${num(p, 'cap')})` : '';
      return withCondText(str(p, 'cond'), `Costa ${Math.abs(num(p, 'per'))} ${num(p, 'per') < 0 ? 'in meno' : 'in più'} per ogni ${what}${cap}.`);
    },
    build: (p) => ({
      handCost: (g, side, hc) => {
        const k = str(p, 'count');
        const pu = pseudoUnit(side, hc.code, card(g, hc.code).name);
        pu.data.drawnTurn = hc.drawnTurn;
        if (hc.lateDraw) pu.data.lateDraw = 1;
        if (!cond(g, pu, str(p, 'cond'))) return 0;
        const n = HAND_F.includes(k) ? handFCount(g, side, hc, k, handFKey(p), num(p, 'cn')) : k === 'own_any' ? unitsOf(g, side).length : count(g, pu, k);
        const by = n * num(p, 'per');
        return num(p, 'cap') > 0 ? Math.sign(by) * Math.min(Math.abs(by), num(p, 'cap')) : by;
      },
    }),
  },
  {
    id: 'h_cost_if',
    moment: 'hand',
    label: 'Costa N a una condizione',
    params: [
      en('how', 'Come', o([['set', 'costa N'], ['less', 'costa N in meno']]), 'set'),
      int('cost', 'N (il Costo, o lo sconto)', 0, 6, 1),
      en(
        'cond',
        'Condizione',
        CONDITIONS.filter((c) => HAND_CONDS.includes(c.v) || isTurnCond(c.v)),
      ),
    ],
    text: (p) => (str(p, 'how') === 'less' ? `Costa ${num(p, 'cost')} in meno ${condLabel(str(p, 'cond'))}.` : `Costa ${num(p, 'cost')} ${condLabel(str(p, 'cond'))}.`),
    build: (p) => ({
      handCost: (g, side, hc) => {
        const pu = pseudoUnit(side, hc.code, '');
        pu.data.drawnTurn = hc.drawnTurn;
        if (hc.lateDraw) pu.data.lateDraw = 1;
        if (!cond(g, pu, str(p, 'cond'))) return 0;
        if (str(p, 'how') === 'less') return -num(p, 'cost');
        return num(p, 'cost') - (card(g, hc.code).cost + hc.costMod);
      },
    }),
  },
  {
    id: 'h_autoplay',
    moment: 'hand',
    label: 'Finché è in mano, le tue carte le gioca il caso o il bot',
    params: [
      en('when', 'In quali turni', o([['even', 'nei turni pari'], ['odd', 'nei turni dispari'], ['all', 'in ogni turno']])),
      en('who', 'Chi le gioca', o([['random', 'il caso'], ['bot', 'il bot, al posto tuo']])),
    ],
    text: (p) =>
      `Finché è nella tua mano, ${{ even: 'nei turni pari', odd: 'nei turni dispari', all: 'in ogni turno' }[str(p, 'when')] ?? 'nei turni pari'} le tue carte le gioca ${str(p, 'who') === 'bot' ? 'il bot al posto tuo' : 'il caso'} (anche questa).`,
    build: (p) => ({
      autoplay: (g) => {
        const w = str(p, 'when');
        const on = w === 'all' || (w === 'odd' ? g.s.turn % 2 === 1 : g.s.turn % 2 === 0);
        return on ? (str(p, 'who') === 'bot' ? 'bot' : 'random') : null;
      },
    }),
  },
  {
    id: 'h_play_only',
    moment: 'hand',
    label: 'Si gioca solo in certi rioni, turni o casi',
    params: [
      en('zones', 'Dove', o(PLAY_ZONES)),
      en('zc', 'In quali rioni', o(PLAY_WHERE), 'any'),
      { ...en('zf', 'Quale carta', TARGET_FILTERS.filter((f) => f.v !== 'none'), 'cost_eq'), showIf: (p) => PLAY_WITH.includes(str(p, 'zc')) },
      { ...int('zn', 'N del filtro', 0, 12, 1), showIf: (p) => PLAY_WITH.includes(str(p, 'zc')) && FILTER_N.includes(str(p, 'zf')) },
      int('fromTurn', 'Dal turno', 1, 6, 1),
      int('toTurn', 'Fino al turno (0 = fino alla fine)', 0, 6, 0),
      en('pc', 'Solo se', PLAY_CONDS, 'always'),
    ],
    text: (p) => {
      const pos: string[] = [];
      const zk = str(p, 'zones');
      const z = PLAY_ZONES.find(([k]) => k === zk)?.[1] ?? '';
      let neg = '';
      if (zk.startsWith('not_')) neg = z.replace(/^non /, '');
      else if (z && zk !== 'any') pos.push(z);
      const w = playWhereText(p);
      if (w) pos.push(`solo nei rioni ${w}`);
      if (num(p, 'fromTurn') > 1) pos.push(`solo dal turno ${num(p, 'fromTurn')}`);
      if (num(p, 'toTurn') > 0) pos.push(`solo fino al turno ${num(p, 'toTurn')}`);
      const pc = str(p, 'pc');
      if (pc && pc !== 'always') pos.push(`solo ${condLabel(pc)}`);
      if (!pos.length && !neg) return 'Si gioca ovunque.';
      if (!pos.length) return `Non si gioca ${neg}.`;
      return `Si gioca ${pos.join(' e ')}${neg ? `, ma non ${neg}` : ''}.`;
    },
    build: (p) => ({
      // Vale quando la giochi (non si ricontrolla allo svelamento).
      playSelf: (g, side, zone, code) => {
        if (g.s.turn < num(p, 'fromTurn')) return false;
        if (num(p, 'toTurn') > 0 && g.s.turn > num(p, 'toTurn')) return false;
        const zk = str(p, 'zones');
        const only = { left: 0, center: 1, right: 2 }[zk as 'left'];
        if (only !== undefined && zone !== only) return false;
        if (zk === 'edges' && zone === 1) return false;
        const not = { not_left: 0, not_center: 1, not_right: 2 }[zk as 'not_left'];
        if (not !== undefined && zone === not) return false;
        if (!playWhereOk(g, side, zone, p)) return false;
        const pc = str(p, 'pc');
        if (pc && pc !== 'always' && !cond(g, pseudoUnit(side, code, ''), pc)) return false;
        return true;
      },
    }),
  },
  {
    id: 'd_effect',
    moment: 'discard',
    label: 'Agisce quando viene scartata',
    params: [
      en(
        'mode',
        'Che cosa fa',
        o([
          ['enter', 'entra in gioco'],
          ['hand', 'torna in mano'],
          ['deck', 'torna nel mazzo'],
          ['copies', 'aggiunge copie di sé alla tua mano'],
        ]),
      ),
      { ...en('where', 'Dove', o(D_WHERE)), showIf: (p) => str(p, 'mode') === 'enter' },
      { ...int('n', 'Quante copie', 1, 3, 2), showIf: (p) => str(p, 'mode') === 'copies' },
      { ...int('pres', `${W.pres} in più`, 0, 4, 0), showIf: (p) => str(p, 'mode') !== 'deck' },
      { ...int('costMod', 'Modifica al Costo', -3, 0, 0), showIf: (p) => str(p, 'mode') === 'hand' || str(p, 'mode') === 'copies' },
    ],
    text: (p) => {
      const pres = num(p, 'pres');
      const mods = (pl: boolean) => {
        const parts = [
          ...(num(p, 'costMod') < 0 ? [`${pl ? 'costano' : 'costa'} ${-num(p, 'costMod')} in meno`] : []),
          ...(pres > 0 ? [`+${pres} ${W.pres}`] : []),
        ];
        return parts.length ? ` (${parts.join(', ')})` : '';
      };
      switch (str(p, 'mode')) {
        case 'enter': {
          const where = str(p, 'where');
          return `Entra in gioco ${Object.fromEntries(D_WHERE)[where]} (${where === 'center' ? 'se hai posto' : 'dove hai posto'})${pres > 0 ? `, con +${pres} ${W.pres}` : ''}.`;
        }
        case 'hand':
          return `Torna in mano${mods(false)}.`;
        case 'copies': {
          const n = num(p, 'n');
          return `Aggiunge alla tua mano ${n === 1 ? 'una copia' : `${n} copie`} di questa carta${mods(n > 1)}.`;
        }
      }
      return 'Torna nel tuo mazzo, in un punto a caso.';
    },
    build: (p) => ({
      discarded: (g, side, code) => {
        const sd = g.s.sides[side];
        const i = sd.discard.lastIndexOf(code);
        if (i < 0) return;
        const mode = str(p, 'mode');
        const pres = num(p, 'pres');
        if (mode === 'enter') {
          const free = [0, 1, 2].filter((z) => !g.s.zones[z].destroyed && freeSlots(g, side, z) >= sizeOfCode(g, code));
          let zones = free;
          const where = str(p, 'where');
          if (where === 'center') zones = free.filter((z) => z === 1);
          else if (where === 'weakest' || where === 'emptiest') {
            const b = computeBoard(g);
            const score = (z: number) => (where === 'weakest' ? b.totals[z][side] : g.s.units.filter((u) => u.zone === z && u.side === side).length);
            const min = Math.min(...free.map(score));
            zones = free.filter((z) => score(z) === min);
          }
          const z = atRandom(g, zones);
          if (z === undefined) return;
          sd.discard.splice(i, 1);
          const u = putIntoPlay(g, side, z, code, true, { presMod: pres });
          // Se non è potuta entrare (e non è un Evento) resta negli scarti.
          if (!u && !isEventCode(g, code)) sd.discard.splice(i, 0, code);
        } else if (mode === 'hand') {
          if (sd.hand.length >= CONFIG.handLimit) return;
          sd.discard.splice(i, 1);
          addToHand(g, side, code, { costMod: num(p, 'costMod'), presMod: pres });
        } else if (mode === 'copies') {
          for (let k = 0; k < num(p, 'n'); k++) addToHand(g, side, code, { costMod: num(p, 'costMod'), presMod: pres, created: true });
        } else {
          sd.discard.splice(i, 1);
          sd.deck.splice(Math.floor(rand(g) * (sd.deck.length + 1)), 0, code);
        }
      },
    }),
  },
  {
    id: 'd_action',
    moment: 'discard',
    label: "Fa un'azione quando viene scartata",
    params: [
      en('what', 'Che cosa', o(D_ACTIONS.map(([k, l]) => [k, l] as [string, string]))),
      { ...en('who', 'A chi', o(D_OWN_TARGETS), 'own_random_any'), showIf: (p) => str(p, 'what') === 'give' },
      { ...en('foe', 'A chi', o(D_FOE_TARGETS), 'foe_random_any'), showIf: (p) => str(p, 'what') === 'take' },
      cardParam((p) => str(p, 'what') === 'add_card'),
      { ...int('n', 'N', 1, 8, 2), showIf: (p) => !['fill', 'next_form', 'add_card'].includes(str(p, 'what')) },
    ],
    text: (p) => {
      const n = num(p, 'n');
      const cards = (k: number) => (k === 1 ? 'una carta' : `${k} carte`);
      switch (str(p, 'what')) {
        case 'give':
          return `+${n} ${W.pres} ${a_(Object.fromEntries(D_OWN_TARGETS)[str(p, 'who')])}.`;
        case 'take':
          return `−${n} ${W.pres} ${a_(Object.fromEntries(D_FOE_TARGETS)[str(p, 'foe')])}.`;
        case 'split':
          return `−${n} ${W.pres} divisa a caso fra le carte avversarie.`;
        case 'charge':
          return `+${dadi(n)} nel prossimo turno.`;
        case 'draw':
          return `Peschi ${cards(n)}.`;
        case 'create':
          return `Aggiunge alla tua mano ${n === 1 ? 'una carta' : `${n} carte`} a caso della riserva.`;
        case 'fill':
          return 'Riempie la tua mano di carte a caso della riserva.';
        case 'add_card':
          return `Aggiunge alla tua mano ${cardName(str(p, 'code'))}.`;
        case 'foe_discard':
          return `L'avversario scarta ${n === 1 ? 'una carta' : `${n} carte`} a caso dalla mano.`;
        case 'chain':
          return `Scarti dalla tua mano ${n === 1 ? "un'altra carta" : `altre ${n} carte`} con un effetto «Allo scarto», a caso.`;
        case 'next_form':
          return 'Torna nella tua mano nella sua forma successiva (se ne ha una).';
      }
      return '';
    },
    build: (p) => ({
      discarded: (g, side, code) => {
        if ((g.rt.discardDepth ?? 0) >= 3) return;
        g.rt.discardDepth = (g.rt.discardDepth ?? 0) + 1;
        try {
          const n = num(p, 'n');
          // La carta scartata non è in gioco: agisce come una carta «fantasma» senza rione.
          const ghost = makeUnit(g, side, 1, code, card(g, code).name, 0);
          const foe = other(side);
          switch (str(p, 'what')) {
            case 'give':
              forTargets(g, ghost, str(p, 'who'), undefined, (g, s, t) => changePresence(g, t, n, s.side), `+${n} ${W.pres} a quale carta?`);
              break;
            case 'take':
              forTargets(g, ghost, str(p, 'foe'), undefined, (g, s, t) => changePresence(g, t, -n, s.side), `−${n} ${W.pres} a quale carta?`);
              break;
            case 'split':
              for (let k = 0; k < n; k++) {
                const t = atRandom(
                  g,
                  visible(g).filter((u) => u.side === foe),
                );
                if (t) changePresence(g, t, -1, side);
              }
              break;
            case 'charge':
              addChargeNext(g, side, n);
              break;
            case 'draw':
              for (let k = 0; k < n; k++) drawCard(g, side);
              break;
            case 'create':
            case 'fill': {
              const k = str(p, 'what') === 'fill' ? CONFIG.handLimit - g.s.sides[side].hand.length : n;
              for (let j = 0; j < k; j++) {
                const c = atRandom(g, g.s.pool);
                if (c) addToHand(g, side, c, { created: true });
              }
              break;
            }
            case 'add_card':
              if (g.db.cards[str(p, 'code')]) addToHand(g, side, str(p, 'code'), { created: true });
              break;
            case 'foe_discard':
              for (let k = 0; k < n; k++) {
                const [hc] = pickHand(g, foe, 'random');
                if (hc) discardFromHand(g, foe, hc.hid, side);
              }
              break;
            case 'chain':
              for (let k = 0; k < n; k++) {
                const [hc] = pickHand(g, side, 'random', (h) => handPasses(g, h, 'discard_fx', 0));
                if (hc) discardFromHand(g, side, hc.hid, side);
              }
              break;
            case 'next_form': {
              const nx = card(g, code).next;
              const disc = g.s.sides[side].discard;
              const i = disc.lastIndexOf(code);
              if (!nx || nx === code || !g.db.cards[nx] || i < 0 || g.s.sides[side].hand.length >= CONFIG.handLimit) break;
              disc.splice(i, 1);
              addToHand(g, side, nx);
              log(g, `${card(g, code).name} torna in mano come ${card(g, nx).name}.`, undefined, side);
              break;
            }
          }
        } finally {
          g.rt.discardDepth = (g.rt.discardDepth ?? 1) - 1;
        }
      },
    }),
  },
  {
    id: 'dr_effect',
    moment: 'draw',
    label: 'Agisce quando la peschi',
    params: [en('mode', 'Che cosa fa', o([['boost', `+N ${W.pres}`], ['cheaper', 'costa N in meno'], ['charge', `+N ${W.dice} nel prossimo turno`]])), int('n', 'N', 1, 3, 1)],
    text: (p) =>
      ({
        boost: `+${num(p, 'n')} ${W.pres} a questa carta.`,
        cheaper: `Questa carta costa ${num(p, 'n')} in meno.`,
        charge: `+${dadi(num(p, 'n'))} nel prossimo turno.`,
      })[str(p, 'mode')]!,
    build: (p) => ({
      drawn: (g, side, hc) => {
        const n = num(p, 'n');
        if (str(p, 'mode') === 'boost') boostHand(g, side, hc, n);
        else if (str(p, 'mode') === 'cheaper') hc.costMod -= n;
        else addChargeNext(g, side, n);
      },
    }),
  },
  {
    id: 'ge_mode',
    moment: 'gameEnd',
    label: 'Agisce a fine partita',
    params: [
      en(
        'mode',
        'Che cosa fa',
        o([
          ['boost', `+N ${W.pres}`],
          ['double', `raddoppia la sua ${W.pres}`],
          ['token', `una ${W.token} con la sua ${W.pres} in un altro rione`],
          ['dice', 'lancia un dado: 4-6 raddoppia, 1-3 sparisce'],
          ['flip', "passa all'avversario"],
        ]),
      ),
      int('n', 'N (solo per +N)', 1, 8, 3),
    ],
    text: (p) =>
      ({
        boost: `+${num(p, 'n')} ${W.pres}.`,
        double: `Raddoppia la sua ${W.pres}.`,
        token: `Mette in un altro rione (dove hai posto) una ${W.token} «Eco» con la sua ${W.pres}.`,
        dice: `Lancia un dado: con 4, 5 o 6 raddoppia la sua ${W.pres}, con 1, 2 o 3 sparisce.`,
        flip: "Passa dalla parte dell'avversario.",
      })[str(p, 'mode')]!,
    build: (p) => ({
      gameEnd: (g, self) => {
        const mode = str(p, 'mode');
        if (mode === 'boost') changePresence(g, self, num(p, 'n'), self.side);
        else if (mode === 'double') changePresence(g, self, presenceOf(g, self), self.side);
        else if (mode === 'token') {
          const z = atRandom(
            g,
            [0, 1, 2].filter((z) => z !== self.zone && freeSlots(g, self.side, z) > 0),
          );
          if (z !== undefined) addToken(g, self.side, z, 'Eco', presenceOf(g, self));
        } else if (mode === 'dice') {
          if (rollDie(g, self) >= 4) changePresence(g, self, presenceOf(g, self), self.side);
          else eliminate(g, self, null, true);
        } else if (mode === 'flip') changeSide(g, self, null);
      },
    }),
  },
  {
    id: 'none',
    moment: 'none',
    label: 'Nessun effetto',
    params: [],
    text: () => 'Nessun effetto.',
    build: () => ({}),
  },
];

// =====================================================================
// Meccaniche aggiunte (sezione 7.4): Influenza impostata, copiata, scambiata o rubata; Costo impostato;
// scarto dalla tua mano; testo copiato; Dadi tolti; copie; ritorno in mano; cambio di lato; Imprevisti;
// mazzo; ripetizioni; fusione; Orda; scambi di carte; spostamenti; inizio partita.
// =====================================================================

/** «Se stai vincendo questo rione, ruba…» oppure «Ruba…». */
const lead = (p: P, t: string) => {
  const c = condPrefix(str(p, 'cond'));
  return c ? c + t : cap1(t);
};
const OWN_OTHERS = [
  'own_weakest_here',
  'own_strongest_here',
  'own_random_here',
  'own_cheapest_here',
  'own_costliest_here',
  'own_random_any',
  'own_choose_any',
  'own_last',
  'own_weakest_else',
  'own_strongest_else',
  'own_random_else',
  'own_choose_else',
  'own_first_here',
  'own_last_here',
  'own_last_played',
  'own_last_moved',
  'own_front',
  'own_behind',
];
const MAX_EXTRA = 3; // testi copiati al massimo su una carta

/** Esegue un «All'arrivo» dentro una ripetizione: niente ripetizioni dentro le ripetizioni. */
/** «Orda +N»: N alla tua prima Orda; se non ce l'hai, prima mette una pedina «Orda» da 0 in un altro rione. */
function hordeGive(g: G, side: Side, nearZone: number, n: number) {
  let h = g.s.units.find((u) => u.side === side && !u.code && u.name === 'Orda');
  if (!h) {
    const free = [0, 1, 2].filter((z) => freeSlots(g, side, z) > 0);
    const elsewhere = free.filter((x) => x !== nearZone);
    const z = atRandom(g, elsewhere.length ? elsewhere : free);
    if (z === undefined) return;
    h = addToken(g, side, z, 'Orda', 0) ?? undefined;
  }
  if (h) changePresence(g, h, n, side);
}

/** Quante volte di fila si usa l'«All'arrivo» di una carta unita (una carta unita che ne unisce un'altra). */
let rearrDepth = 0;

function repeating(g: G, fn: () => void) {
  if (g.rt.repeating > 0) return;
  g.rt.repeating++;
  try {
    fn();
  } finally {
    g.rt.repeating--;
  }
}

const SET_TARGETS = TARGETS_DOUBLE;
const SWAP_TARGETS = [...TARGETS_FOE_ONE, ...targetOpts(['own_strongest_here', 'own_weakest_here', 'own_front', 'own_behind', 'own_choose_any'])];
const COPY_SOURCES = targetOpts([
  'any_strongest_here',
  'foe_strongest_here',
  'own_strongest_here',
  'foe_strongest_any',
  'own_front',
  'own_behind',
  'foe_choose_any',
  'own_choose_any',
  'foe_choose_here',
  'own_last_played',
  'own_costliest_any',
  'any_last_here',
  'event_unit',
]);
/** Carte fuori dal tabellone da cui copiare: l'ultima giocata, la cima del mazzo, la mano (tua o avversaria). */
const CODE_SOURCES: Opt[] = [
  { v: 'last_played', label: "l'ultima carta che hai giocato prima di questa" },
  { v: 'foe_last_played', label: "l'ultima carta giocata dall'avversario" },
  { v: 'deck_top', label: 'la carta in cima al tuo mazzo' },
  { v: 'own_hand_first', label: 'la carta più a sinistra della tua mano' },
  { v: 'own_hand_costliest', label: 'la carta più costosa della tua mano' },
  { v: 'own_hand_choose', label: 'una carta della tua mano a tua scelta' },
  { v: 'own_hand', label: 'una carta a caso della tua mano' },
  { v: 'foe_hand_costliest', label: 'la carta più costosa della mano avversaria' },
  { v: 'foe_hand_cheapest', label: 'la carta più economica della mano avversaria' },
  { v: 'foe_hand', label: 'una carta a caso della mano avversaria' },
  { v: 'deck_random', label: 'una carta a caso del tuo mazzo' },
  { v: 'catalog_random', label: 'carte a caso di tutto il catalogo' },
];
const ALL_HAND: Opt = { v: 'own_hand_all', label: 'ogni carta della tua mano' };
const isCodeSource = (k: string) => k === ALL_HAND.v || CODE_SOURCES.some((x) => x.v === k);
/** Fonti di una carta sola: il filtro diventa «, se ha…». */
const SINGLE_SOURCES = ['event_unit', 'prev_unit', 'own_front', 'own_behind', 'last_played', 'foe_last_played', 'deck_top'];
/** Il filtro sulla carta da copiare: quelli delle carte in mano (Costo, Influenza scritta, tipo di effetto, Eventi). */
const SOURCE_FILTERS = HAND_FILTERS.filter((f) => f.v !== 'created');
const SOURCE_FILTER_PARAMS = (): ParamDef[] => [
  en('sf', 'Solo se la carta da copiare…', SOURCE_FILTERS, 'none'),
  { ...int('sn', 'N del filtro', 0, 12, 3), showIf: (p) => FILTER_N.includes(str(p, 'sf')) },
];
const CARD_SOURCES: Opt[] = [
  ...targetOpts(['own_strongest_here', 'own_front', 'own_choose_any', 'own_last', 'own_all_here', 'foe_strongest_here', 'foe_choose_any', 'foe_last']),
  ...targetOpts(['any_random_new_here', 'foe_random_new_here', 'foe_top_new', 'event_unit']),
  ...CODE_SOURCES,
  ALL_HAND,
];
/** Come si chiama la fonte nel testo, con il filtro: «la carta in cima al tuo mazzo, se ha Costo 3 o meno». */
const SOURCE_NAMES: Record<string, string> = { own_all_here: 'ogni tua altra carta qui' };
function sourceText(p: P): string {
  const k = str(p, 'source');
  const base = SOURCE_NAMES[k] ?? [...CODE_SOURCES, ALL_HAND].find((x) => x.v === k)?.label ?? TL(k);
  const f = str(p, 'sf');
  if (!f || f === 'none') return base;
  const ph = filterPhrase(f, num(p, 'sn'), false);
  if (!SINGLE_SOURCES.includes(k)) return `${base} ${ph}`;
  if (ph.startsWith('con ')) return `${base}, se ha ${ph.slice(4)}`;
  if (ph.startsWith('che non è ')) return `${base}, se non è ${ph.slice(10)}`;
  if (ph.startsWith('che è ')) return `${base}, se è ${ph.slice(6)}`;
  return `${base}, se è ${ph}`;
}

/**
 * «Quella carta» (o quella colpita dall'effetto prima) che non è in gioco (eliminata, scartata, pescata…): il suo codice, se passa il filtro.
 * undefined se la fonte non è questa (o la carta è ancora in gioco), '' se non c'è niente da copiare.
 */
function goneEventCode(g: G, src: string, ev: Ev | undefined, sf: string, sn: number): string | undefined {
  if (src === 'prev_unit') {
    const hits = g.rt.prev;
    if (!hits.length || hits.some((h) => h.uid !== undefined && findUnit(g, h.uid))) return undefined;
    const hit = hits.find((h) => h.code)?.code;
    return hit && codePasses(g, hit, sf || 'none', sn) ? hit : '';
  }
  if (src !== 'event_unit' || !ev || (ev.unit && g.s.units.includes(ev.unit))) return undefined;
  const code = ev.unit ? ev.unit.code : ev.code;
  return code && codePasses(g, code, sf || 'none', sn) ? code : '';
}

/** Per ogni carta fuori dal tabellone indicata dalla fonte (con il filtro), chiama fn col suo codice. */
function forCodes(
  g: G,
  self: Unit,
  key: string,
  sf: string,
  sn: number,
  fn: (g: G, s: Unit, code: string) => void,
  title: string,
  k = 1,
  extra?: (code: string) => boolean,
) {
  const mine = self.side;
  const sides = g.s.sides;
  const ok = (code: string | undefined): code is string => !!code && codePasses(g, code, sf || 'none', sn) && (!extra || extra(code));
  const one = (code: string | undefined) => {
    if (ok(code)) fn(g, self, code);
  };
  if (key === 'last_played') return one(sides[mine].lastPlayed);
  if (key === 'foe_last_played') return one(sides[other(mine)].lastPlayed);
  if (key === 'deck_top') return one(sides[mine].deck[0]);
  if (key === 'deck_random') return one(atRandom(g, sides[mine].deck.filter((c) => ok(c))));
  if (key === 'catalog_random') {
    // k carte diverse, mai questa.
    const pool = catalogCodes(g.db).filter((c) => c !== self.code && ok(c));
    for (let i = 0; i < k && pool.length; i++) fn(g, self, pool.splice(Math.floor(rand(g) * pool.length), 1)[0]);
    return;
  }
  const hand = visibleHand(g, key.startsWith('foe_') ? other(mine) : mine).filter((h) => ok(h.code));
  if (hand.length === 0) return;
  const costOf = (h: HandCard) => card(g, h.code).cost + h.costMod;
  switch (key) {
    case 'own_hand_all':
      for (const h of hand) fn(g, self, h.code);
      return;
    case 'own_hand_first':
      return fn(g, self, hand[0].code);
    case 'own_hand_costliest':
    case 'foe_hand_costliest':
      return fn(g, self, hand.reduce((b, h) => (costOf(h) > costOf(b) ? h : b)).code);
    case 'foe_hand_cheapest':
      return fn(g, self, hand.reduce((b, h) => (costOf(h) < costOf(b) ? h : b)).code);
    case 'own_hand_choose': {
      const options = hand.map((h) => ({ uid: h.hid, label: `${card(g, h.code).name} (Costo ${costOf(h)})` }));
      const apply = (g2: G, i: number) => fn(g2, findUnit(g2, self.uid) ?? { ...self }, hand[i].code);
      const idx = hand.length === 1 ? 0 : g.decide[mine](g, mine, { title: `${self.name}: ${title}`, options, optional: false }, apply);
      if (idx >= 0 && idx < hand.length) fn(g, self, hand[idx].code);
      return;
    }
  }
  const h = atRandom(g, hand);
  if (h) fn(g, self, h.code);
}

const DECK_ORDER: Record<string, (n: number) => string> = {
  top_costly: () => 'Mette in cima al tuo mazzo la sua carta più costosa.',
  top_cheap: () => 'Mette in cima al tuo mazzo la sua carta più economica.',
  top_strong: () => `Mette in cima al tuo mazzo la sua carta con più ${W.pres}.`,
  foe_bottom: () => "La prima carta del mazzo dell'avversario va in fondo.",
  mill_foe: (n) => `L'avversario scarta ${n === 1 ? 'la prima carta' : `le prime ${n} carte`} del suo mazzo.`,
  mill_own: (n) => `Scarti ${n === 1 ? 'la prima carta' : `le prime ${n} carte`} del tuo mazzo.`,
  cycle_hand: () => 'Rimescola la tua mano nel mazzo e peschi altrettante carte.',
};

const MORE_ACTION_TEMPLATES: TemplateDef[] = [
  {
    id: 'set_pres',
    moment: 'arrive',
    label: `Imposta l'${W.pres}`,
    params: [
      en('target', 'A chi', SET_TARGETS, 'foe_strongest_here'),
      en('mode', 'Come', o([['set', 'la porta a N'], ['base', `la riporta alla sua ${W.pres} scritta`], ['self', `la porta all'${W.pres} di questa carta`]])),
      { ...int('n', 'N', 0, 12, 3), showIf: (p) => str(p, 'mode') === 'set' },
      COND(),
    ],
    text: (p) =>
      str(p, 'mode') === 'base'
        ? lead(p, `${TL(p.target)} torna alla sua ${W.pres} scritta: perde i bonus (e i malus).`)
        : str(p, 'mode') === 'self'
          ? lead(p, `l'${W.pres} ${di(TL(p.target))} diventa uguale a quella di questa carta.`)
          : lead(p, `l'${W.pres} ${di(TL(p.target))} diventa ${num(p, 'n')}.`),
    act: (p) => (g, self, ev) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      // «Uguale a questa carta»: il valore di adesso, preso una volta sola prima di cambiare le altre.
      const n = str(p, 'mode') === 'self' ? (g.s.units.includes(self) ? presenceOf(g, self) : self.base + self.bonus) : num(p, 'n');
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, s, t) => {
          if (str(p, 'mode') === 'base') {
            if (t.bonus !== 0) changePresence(g, t, -t.bonus, s.side);
          } else if (str(p, 'mode') !== 'self' || t !== s) {
            const now = presenceOf(g, t);
            if (now !== n) changePresence(g, t, n - now, s.side);
          }
        },
        `di quale carta cambiare l'${W.pres}?`,
      );
    },
  },
  {
    id: 'copy_pres',
    moment: 'arrive',
    label: `Copia l'${W.pres} di un'altra carta`,
    params: [en('source', 'Da chi', COPY_SOURCES, 'any_strongest_here'), ...FILTER_PARAMS(true), en('mode', 'Come', o([['equal', 'prende la stessa'], ['add', 'la aggiunge alla sua']]))],
    text: (p) =>
      insertFilter(
        str(p, 'mode') === 'add'
          ? `Ottiene tanta ${W.pres} quanta ne ha ${TL(p.source)}.`
          : `La sua ${W.pres} diventa uguale a quella ${di(TL(p.source))}.`,
        str(p, 'source'),
        str(p, 'tf'),
        num(p, 'tn'),
      ),
    act: (p) => (g, self, ev) => {
      forTargets(
        g,
        self,
        withFilter(str(p, 'source'), str(p, 'tf'), num(p, 'tn')),
        ev,
        (g, s, t) => {
          if (t === s) return;
          const v = presenceOf(g, t);
          const d = str(p, 'mode') === 'add' ? v : v - presenceOf(g, s);
          if (d !== 0) changePresence(g, s, d, s.side);
        },
        `da quale carta copiare l'${W.pres}?`,
      );
    },
  },
  {
    id: 'swap_pres',
    moment: 'arrive',
    label: `Scambia l'${W.pres} con un'altra carta`,
    params: [en('target', 'Con chi', SWAP_TARGETS, 'foe_strongest_here')],
    text: (p) => `Scambia la sua ${W.pres} con quella ${di(TL(p.target))}.`,
    act: (p) => (g, self, ev) => {
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, s, t) => {
          if (t === s) return;
          const a = presenceOf(g, s);
          const b = presenceOf(g, t);
          if (a === b) return;
          // Se l'altra carta è protetta e non può cambiare, non cambia neanche questa.
          if (changePresence(g, t, a - b, s.side) === 0) return;
          changePresence(g, s, b - a, s.side);
        },
        `con quale carta scambiare l'${W.pres}?`,
      );
    },
  },
  {
    id: 'steal_pres',
    moment: 'arrive',
    label: `Ruba ${W.pres}`,
    params: [
      en('target', 'A chi', TARGETS_FOE, 'foe_strongest_here'),
      en('how', 'Quanta', o([['n', 'N (scegli sotto)'], ['gained', `tutta l'${W.pres} guadagnata (oltre a quella scritta)`]]), 'n'),
      { ...int('amount', 'N', 1, 6, 2), showIf: (p) => str(p, 'how') !== 'gained' },
      en('to', 'A chi la dà', targetOpts(['self', 'own_weakest_here', 'own_random_any', 'own_front', 'own_behind']), 'self'),
      COND(),
    ],
    text: (p) =>
      lead(
        p,
        `ruba ${str(p, 'how') === 'gained' ? `tutta l'${W.pres} guadagnata (oltre a quella scritta)` : `${num(p, 'amount')} ${W.pres}`} ${a_(TL(p.target))} e ${str(p, 'to') === 'self' ? 'la tiene' : `la dà ${a_(TL(p.to))}`} (solo quella che toglie davvero).`,
      ),
    act: (p) => (g, self, ev) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, s, t) => {
          const n = str(p, 'how') === 'gained' ? gainedOf(g, t) : num(p, 'amount');
          // Si ruba solo l'Influenza che la carta ha davvero (sotto 0 non dà niente).
          const had = Math.max(0, presenceOf(g, t));
          const got = Math.min(had, -changePresence(g, t, -Math.min(n, had), s.side));
          if (got <= 0) return;
          noteSteal(g, s);
          const [r] = selectTargets(g, s, str(p, 'to'));
          if (r) changePresence(g, r, got, s.side);
        },
        `a quale carta rubare ${W.pres}?`,
      );
    },
  },
  {
    id: 'spread_pres',
    moment: 'arrive',
    label: `Divide la sua ${W.pres} fra le tue carte`,
    params: [en('to', 'Fra chi', targetOpts(['own_all_here', 'own_all', 'own_neighbors']))],
    text: (p) => `Divide la sua ${W.pres} fra ${TL(p.to)}, in parti uguali; lei resta a 0.`,
    act: (p) => (g, self) => {
      const list = selectTargets(g, self, str(p, 'to')).filter((u) => u !== self);
      const v = presenceOf(g, self);
      if (list.length === 0 || v <= 0) return;
      changePresence(g, self, -v, self.side);
      const each = Math.floor(v / list.length);
      let rest = v - each * list.length;
      for (const u of list) {
        const d = each + (rest > 0 ? 1 : 0);
        rest--;
        if (d > 0) changePresence(g, u, d, self.side);
      }
    },
  },
  {
    id: 'set_cost',
    moment: 'arrive',
    label: `Imposta Costo o ${W.pres} di carte in mano`,
    params: [
      ...HAND_PARAMS('costly'),
      en('side', 'Di chi', o([['own', 'tua'], ['foe', "dell'avversario"]])),
      en('mode', 'Come', o([['set', 'Costo N'], ['pres', `${W.pres} N`], ['swap', `scambia Costo e ${W.pres}`]])),
      { ...int('n', 'N', 0, 9, 1), showIf: (p) => str(p, 'mode') !== 'swap' },
    ],
    text: (p) => {
      const h = handText(p, str(p, 'side') === 'foe' ? 'foe' : 'own');
      const who = cap1(h.t);
      const mode = str(p, 'mode');
      if (mode === 'swap') return `${who} ${h.pl ? 'scambiano' : 'scambia'} Costo e ${W.pres}.`;
      if (mode === 'pres') return `${who} ${h.pl ? 'hanno' : 'ha'} ${W.pres} ${num(p, 'n')}.`;
      return `${who} ${h.pl ? 'costano' : 'costa'} ${num(p, 'n')}.`;
    },
    act: (p) => (g, self) => {
      const side = str(p, 'side') === 'foe' ? other(self.side) : self.side;
      for (const hc of pickHandP(g, side, p, self)) {
        const c = card(g, hc.code);
        const mode = str(p, 'mode');
        if (mode === 'swap') {
          const cost = c.cost + hc.costMod;
          const pres = c.presence + hc.presMod;
          hc.costMod = pres - c.cost;
          hc.presMod = cost - c.presence;
        } else if (mode === 'pres') hc.presMod = num(p, 'n') - c.presence;
        else hc.costMod = num(p, 'n') - c.cost;
      }
    },
  },
  {
    id: 'discard_own',
    moment: 'arrive',
    label: 'Scarti carte dalla tua mano',
    params: [
      { ...int('n', 'Quante', 1, 3, 1), showIf: (p) => str(p, 'which') !== 'all' },
      en('which', 'Quali', o(OWN_DISCARD_WHICH)),
      ...DISCARD_FILTER_PARAMS(),
      en(
        'refill',
        'Poi',
        o([
          ['none', 'niente'],
          ['same_cost', 'al loro posto carte a caso dello stesso Costo'],
          ['draw', 'peschi una carta per ogni carta scartata'],
        ]),
      ),
      COND(),
    ],
    text: (p) => {
      const n = num(p, 'n');
      const w = str(p, 'which');
      const all = w === 'all';
      const pl = all || n > 1;
      const f = discardFilter(p, pl);
      const body = all
        ? f
          ? `scarti dalla tua mano tutte le carte${f}`
          : 'scarti tutta la tua mano'
        : n === 1
          ? `scarti ${OWN_DISCARD_ONE[w]}${f ? `, fra quelle${f}` : ''}`
          : `scarti ${n} carte${f} dalla tua mano (${OWN_DISCARD_MANY[w]})`;
      const refill = {
        none: '',
        same_cost: pl ? ' e al loro posto prendi carte a caso dello stesso Costo' : ' e al suo posto prendi una carta a caso dello stesso Costo',
        draw: pl ? ' e peschi una carta per ogni carta scartata' : ' e peschi una carta',
      }[str(p, 'refill')];
      return lead(p, `${body}${refill ?? ''}.`);
    },
    act: (p) => (g, self) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      const side = self.side;
      const keep = discardKeep(g, p);
      const w = str(p, 'which');
      const gone: string[] = [];
      const drop = (g2: G, hid: number) => {
        const hc = g2.s.sides[side].hand.find((h) => h.hid === hid);
        if (hc && discardFromHand(g2, side, hid, side)) return hc.code;
        return null;
      };
      if (w === 'all') {
        for (const hc of g.s.sides[side].hand.filter(keep)) {
          const c = drop(g, hc.hid);
          if (c) gone.push(c);
        }
      } else
        for (let i = 0; i < num(p, 'n'); i++) {
          let hid: number | undefined;
          if (w === 'choose') {
            const list = g.s.sides[side].hand.filter(keep);
            if (list.length === 0) break;
            const options = list.map((h) => ({ uid: h.hid, label: `${card(g, h.code).name} (Costo ${card(g, h.code).cost + h.costMod})` }));
            const idx = list.length === 1 ? 0 : g.decide[side](g, side, { title: `${self.name}: quale carta scartare?`, options, optional: false }, (g2, k) => void drop(g2, list[k].hid));
            hid = list[Math.max(0, Math.min(list.length - 1, idx))].hid;
          } else hid = pickHand(g, side, w, keep)[0]?.hid;
          if (hid === undefined) break;
          const c = drop(g, hid);
          if (c) gone.push(c);
        }
      const refill = str(p, 'refill');
      for (const code of gone) {
        if (refill === 'draw') drawCard(g, side);
        else if (refill === 'same_cost') {
          const cost = card(g, code).cost;
          const pick = atRandom(
            g,
            g.s.pool.filter((c) => card(g, c).cost === cost),
          );
          if (pick) addToHand(g, side, pick, { created: true });
        }
      }
    },
  },
  {
    id: 'copy_fx',
    moment: 'arrive',
    label: "Copia l'effetto di un'altra carta",
    params: [
      en(
        'source',
        'Di chi',
        [
          ...targetOpts(['own_strongest_here', 'own_front', 'own_behind', 'own_choose_any', 'own_last', 'foe_strongest_here', 'foe_choose_any', 'foe_last']),
          ...targetOpts(['own_cheapest_here', 'own_costliest_any', 'own_last_here', 'any_last_here', 'own_last_played']),
          ...targetOpts(['any_strongest_here', 'any_random_new_here', 'event_unit']),
          ...targetOpts(['own_all', 'own_all_here']),
          ...CODE_SOURCES,
        ],
        'own_front',
      ),
      { ...int('sk', 'Quante carte', 1, 3, 1), showIf: (p) => str(p, 'source') === 'catalog_random' },
      ...SOURCE_FILTER_PARAMS(),
      {
        ...en('sg', 'N cresce di 1 per ogni…', [{ v: 'none', label: 'non cresce' }, ...ACT_COUNTS.filter((c) => c.v !== 'pick')], 'none'),
        showIf: (p) => FILTER_N.includes(str(p, 'sf')) && (isCodeSource(str(p, 'source')) || str(p, 'source') === 'event_unit'),
      },
      en('mode', 'Che cosa', o([['text', 'ottiene anche il suo testo'], ['arrive', "fa scattare come suo il suo «All'arrivo»"], ['ongoing', 'ottiene solo i suoi effetti «Sempre»']])),
      { ...en('ch', 'Solo personaggi', o([['no', 'no (anche gli Eventi)'], ['yes', 'sì (niente Eventi)']])), showIf: (p) => isCodeSource(str(p, 'source')) },
    ],
    text: (p) => {
      const k = num(p, 'sk') || 1;
      const group = ['own_all', 'own_all_here'].includes(str(p, 'source'));
      const many = (str(p, 'source') === 'catalog_random' && k > 1) || group;
      const sg = str(p, 'sg');
      const grows = !!sg && sg !== 'none' && FILTER_N.includes(str(p, 'sf'));
      // N che cresce: «con Costo N (N: 1 per ogni Dado che ti è avanzato)».
      let src = grows ? sourceText({ ...p, sn: -999 }).replace('-999', 'N') : sourceText(p);
      if (str(p, 'source') === 'catalog_random') src = src.replace(/^carte a caso di tutto il catalogo/, many ? `${k} carte a caso del catalogo` : 'una carta a caso del catalogo');
      if (grows) src += ` (N: ${num(p, 'sn') > 0 ? `${num(p, 'sn')}, più ` : ''}1 per ogni ${countLabel(sg)})`;
      if (str(p, 'ch') === 'yes' && isCodeSource(str(p, 'source'))) src += ' (solo personaggi)';
      if (str(p, 'mode') === 'arrive') return many ? `Fa scattare come suoi gli «All'arrivo» ${di(src)}.` : `Fa scattare come suo l'«All'arrivo» ${di(src)}.`;
      if (str(p, 'mode') === 'ongoing') return `Ottiene anche gli effetti «Sempre» ${di(src)}.`;
      if (group) return `Ottiene anche i testi ${di(src)} (al massimo ${MAX_EXTRA}), senza rifarne gli «All'arrivo».`;
      return `Ottiene anche il testo ${di(src)}, senza rifarne l'«All'arrivo».`;
    },
    act: (p) => (g, self, ev) => {
      const copy = (g: G, s: Unit, code: string, t?: Unit) => {
        const name = t ? '{1}' : card(g, code).name;
        const refs = t ? [s, t] : [s];
        if (str(p, 'mode') === 'arrive') {
          const fx = g.db.fx[code];
          if (!fx?.arrive) return;
          repeating(g, () => {
            log(g, `{0} usa come suo l'«All'arrivo» di ${name}.`, refs);
            fx.arrive!(g, s);
          });
          return;
        }
        // L'effetto raddoppiato non occupa il posto di un testo copiato.
        const room = MAX_EXTRA - extraTexts(s).length;
        if (!s.code || room <= 0) return;
        const add = (str(p, 'mode') === 'ongoing' ? [`S:${code}`] : [code, ...(t ? extraTexts(t) : [])]).filter((c) => c !== s.code && !(s.extra ?? []).includes(c));
        if (add.length === 0) return;
        s.extra = [...(s.extra ?? []), ...add.slice(0, room)];
        log(g, `{0} ottiene anche il testo di ${name}.`, refs);
        textChanged(g, s, s.side);
      };
      const src = str(p, 'source');
      const sg = str(p, 'sg');
      const sn = num(p, 'sn') + (sg && sg !== 'none' ? count(g, self, sg) : 0);
      if (isCodeSource(src)) {
        const onlyChar = str(p, 'ch') === 'yes' ? (code: string) => !isEventCode(g, code) : undefined;
        forCodes(g, self, src, str(p, 'sf'), sn, copy, "di quale carta copiare l'effetto?", num(p, 'sk') || 1, onlyChar);
        return;
      }
      const gone = goneEventCode(g, src, ev, str(p, 'sf'), sn);
      if (gone !== undefined) {
        if (gone) copy(g, self, gone);
        return;
      }
      forTargets(
        g,
        self,
        withFilter(src, str(p, 'sf'), sn),
        ev,
        (g, s, t) => {
          if (t.code && t !== s) copy(g, s, t.code, t);
        },
        "di quale carta copiare l'effetto?",
      );
    },
  },
  {
    id: 'drain',
    moment: 'arrive',
    label: `Toglie ${W.dice} all'avversario`,
    params: [int('n', 'Quanti', 1, 2, 1), en('when', 'Quando', o([['next', 'nel prossimo turno'], ['perm', 'in ogni turno successivo']]))],
    text: (p) => `L'avversario ha ${dadi(num(p, 'n'))} in meno ${str(p, 'when') === 'perm' ? 'in ogni turno successivo' : 'nel prossimo turno'}.`,
    act: (p) => (g, self) => {
      const foe = other(self.side);
      if (str(p, 'when') === 'perm') g.s.sides[foe].chargePerm -= num(p, 'n');
      else addChargeNext(g, foe, -num(p, 'n'));
    },
  },
  {
    id: 'dice_bonus',
    moment: 'arrive',
    label: `${W.dice} in più dell'avversario`,
    params: [
      en(
        'mode',
        'Cosa fa',
        o([
          ['cancel', `la prossima volta che avrebbe ${W.dice} in più, non li riceve`],
          ['steal', `gli ruba ${W.dice} in più di questo turno`],
        ]),
      ),
      { ...int('n', 'Quanti (al massimo)', 1, 2, 1), showIf: (p) => str(p, 'mode') === 'steal' },
    ],
    text: (p) =>
      str(p, 'mode') === 'steal'
        ? `Se in questo turno l'avversario ha ${W.dice} in più, gliene rubi ${num(p, 'n') === 1 ? 'uno' : `fino a ${num(p, 'n')}`}.`
        : `La prossima volta che l'avversario dovrebbe iniziare un turno con ${W.dice} in più, non li riceve.`,
    act: (p) => (g, self) => {
      const foe = g.s.sides[other(self.side)];
      if (str(p, 'mode') !== 'steal') {
        foe.cancelBonus = (foe.cancelBonus ?? 0) + 1;
        return;
      }
      // I Dadi in più: quelli oltre il numero del turno.
      const take = Math.min(num(p, 'n'), Math.max(0, foe.charge - g.s.turn));
      if (take <= 0) return;
      foe.charge -= take;
      addChargeNow(g, self.side, take);
      log(g, `${self.name} ruba ${dadi(take)} in più.`);
    },
  },
  {
    id: 'copy_card',
    moment: 'arrive',
    label: "Copia un'altra carta",
    params: [
      en('source', 'Quale', CARD_SOURCES, 'own_strongest_here'),
      ...SOURCE_FILTER_PARAMS(),
      en(
        'dest',
        'Dove va la copia',
        o([
          ['hand', 'nella tua mano'],
          ['deck', 'nel tuo mazzo'],
          ['here', "in gioco qui (senza «All'arrivo»)"],
          ['other', "in gioco in un altro rione a caso (senza «All'arrivo»)"],
          ['others', "in gioco in ogni altro rione (senza «All'arrivo»)"],
          ['its_zone', "in gioco dalla tua parte, nel rione della carta copiata (senza «All'arrivo»)"],
        ]),
      ),
      { ...en('ch', 'Costo (solo in mano)', o([['mod', 'quello della carta copiata, più o meno N'], ['set', 'un numero preciso']])), showIf: (p) => str(p, 'dest') === 'hand' },
      { ...int('costMod', 'Modifica al Costo (solo in mano)', -2, 1, 0), showIf: (p) => str(p, 'ch') !== 'set' || str(p, 'dest') !== 'hand' },
      { ...int('cset', 'Costo della copia', 0, 9, 1), showIf: (p) => str(p, 'dest') === 'hand' && str(p, 'ch') === 'set' },
      {
        ...en('ph', `${W.pres} (solo in mano)`, o([['mod', 'quella della carta copiata, più o meno N'], ['half', 'metà, arrotondata per eccesso']])),
        showIf: (p) => str(p, 'dest') === 'hand',
      },
      { ...int('presMod', `Modifica all'${W.pres} (solo in mano)`, -2, 3, 0), showIf: (p) => str(p, 'dest') === 'hand' && str(p, 'ph') !== 'half' },
      {
        ...en('temp', 'Temporanea (solo in mano)', o([['no', 'no'], ['yes', 'sì: se non la giochi nel primo turno in cui puoi, esce dal gioco']])),
        showIf: (p) => str(p, 'dest') === 'hand',
      },
    ],
    text: (p) => {
      const what = `una copia ${di(sourceText(p))}`;
      const set = str(p, 'ch') === 'set';
      const cm = num(p, 'costMod');
      const half = str(p, 'ph') === 'half';
      const pm = num(p, 'presMod');
      const mods = [
        set ? `costa ${num(p, 'cset')}` : cm ? `costa ${Math.abs(cm)} ${cm < 0 ? 'in meno' : 'in più'}` : '',
        half ? `con metà della sua ${W.pres}, per eccesso` : pm ? `${signed(pm)} ${W.pres}` : '',
      ].filter(Boolean);
      const mod = str(p, 'dest') === 'hand' && mods.length ? ` (${mods.join(', ')})` : '';
      const temp = str(p, 'temp') === 'yes' ? ' È temporanea: se non la giochi nel primo turno in cui puoi, esce dal gioco.' : '';
      return {
        hand: `Aggiunge alla tua mano ${what}${mod}.${temp}`,
        deck: `Mescola nel tuo mazzo ${what}.`,
        here: `Mette in gioco qui ${what}, senza il suo «All'arrivo».`,
        other: `Mette in gioco in un altro rione a caso ${what}, senza il suo «All'arrivo».`,
        others: `Mette in gioco in ogni altro rione ${what}, senza il suo «All'arrivo».`,
        its_zone: `Mette in gioco dalla tua parte ${what}, nel suo rione e senza il suo «All'arrivo».`,
      }[str(p, 'dest')]!;
    },
    act: (p) => (g, self, ev) => {
      const dest = str(p, 'dest');
      const put = (g: G, s: Unit, code: string | null, token?: Unit) => {
        if (dest === 'hand' || dest === 'deck') {
          if (!code) return;
          if (dest === 'hand') {
            const c = card(g, code);
            const costMod = str(p, 'ch') === 'set' ? num(p, 'cset') - c.cost : num(p, 'costMod');
            const presMod = str(p, 'ph') === 'half' ? Math.ceil(c.presence / 2) - c.presence : num(p, 'presMod');
            addToHand(g, s.side, code, { costMod, presMod, created: true, temp: str(p, 'temp') === 'yes' });
          }
          else addToDeck(g, s.side, code, 'shuffle');
          return;
        }
        const zones = dest === 'its_zone' ? (token && token.zone >= 0 ? [token.zone] : []) : placeZones(g, s, s.side, dest);
        for (const z of zones) {
          if (code) putIntoPlay(g, s.side, z, code, false, { created: true });
          else if (token) addToken(g, s.side, z, token.name, token.base);
        }
      };
      const src = str(p, 'source');
      if (isCodeSource(src)) {
        forCodes(g, self, src, str(p, 'sf'), num(p, 'sn'), (g, s, code) => put(g, s, code), 'quale carta copiare?');
        return;
      }
      const gone = goneEventCode(g, src, ev, str(p, 'sf'), num(p, 'sn'));
      if (gone !== undefined) {
        if (gone) put(g, self, gone);
        return;
      }
      forTargets(g, self, withFilter(src, str(p, 'sf'), num(p, 'sn')), ev, (g, s, t) => put(g, s, t.code, t), 'quale carta copiare?');
    },
  },
  {
    id: 'return_board',
    moment: 'arrive',
    label: 'Riporta in mano una tua carta in gioco',
    params: [
      en('target', 'Quale', targetOpts(['self', ...OWN_OTHERS, 'own_all_here', 'own_all', 'own_all_others', 'event_unit']), 'own_weakest_here'),
      int('costMod', 'Modifica al Costo', -2, 2, 0),
      { ...en('cdur', 'Il Costo cambiato vale', o([['perm', 'finché resta in mano'], ['next', 'solo nel prossimo turno']])), showIf: (p) => num(p, 'costMod') !== 0 },
      int('presMod', `Modifica all'${W.pres}`, -2, 3, 0),
    ],
    text: (p) => {
      const mods: string[] = [];
      const next = str(p, 'cdur') === 'next' ? ' nel prossimo turno' : '';
      if (num(p, 'costMod')) mods.push(`costa ${Math.abs(num(p, 'costMod'))} ${num(p, 'costMod') < 0 ? 'in meno' : 'in più'}${next}`);
      if (num(p, 'presMod')) mods.push(`${signed(num(p, 'presMod'))} ${W.pres}`);
      return `Riporta in mano ${TL(p.target)}${mods.length ? ` (${mods.join(', ')})` : ''}.`;
    },
    act: (p) => (g, self, ev) => {
      const next = str(p, 'cdur') === 'next' && num(p, 'costMod') !== 0;
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, s, t) => {
          const owner = t.owner;
          if (!returnToHand(g, t, s.side, { costMod: next ? 0 : num(p, 'costMod'), presMod: num(p, 'presMod') }) || !next) return;
          const hc = g.s.sides[owner].hand[g.s.sides[owner].hand.length - 1];
          if (hc) (hc.tmpCost ??= []).push({ d: num(p, 'costMod'), from: g.s.turn + 1, until: g.s.turn + 1 });
        },
        'quale carta riportare in mano?',
      );
    },
  },
  {
    id: 'revive',
    moment: 'arrive',
    label: 'Riporta in gioco carte eliminate o scartate',
    params: [
      en(
        'from',
        'Da dove',
        o([
          ['eliminated', 'dalle tue carte eliminate'],
          ['discard', 'dai tuoi scarti'],
          ['both', 'dalle tue eliminate e dai tuoi scarti'],
          ['foe', "dalle eliminate e dagli scarti dell'avversario (dalla tua parte)"],
        ]),
      ),
      ...PILE_PARAMS(),
      en('where', 'Dove', o(PLACE_WHERE)),
      en(
        'pm',
        W.pres,
        o([
          ['same', "com'è scritta"],
          ['plus', '+N'],
          ['double', 'raddoppiata'],
          ['set', 'uguale a N'],
        ]),
      ),
      { ...int('pres', 'N', 1, 8, 2), showIf: (p) => ['plus', 'set'].includes(str(p, 'pm')) },
      en('arrive', "«All'arrivo»", ARRIVE_OPTS),
      { ...en('me', 'Questa stessa carta, se è stata eliminata', o([['yes', 'può tornare'], ['no', 'non può tornare']]), 'yes'), showIf: (p) => ['eliminated', 'both'].includes(str(p, 'from')) },
    ],
    text: (p) => {
      const from = str(p, 'from');
      const pile = pileText(p, from);
      const pl = pile.pl;
      const t = str(p, 'me') === 'no' && ['eliminated', 'both'].includes(from) ? `${pile.t} (non questa)` : pile.t;
      const mods: string[] = [];
      const pm = str(p, 'pm');
      if (pm === 'plus') mods.push(`con +${num(p, 'pres')} ${W.pres}`);
      else if (pm === 'double') mods.push(`con l'${W.pres} raddoppiata`);
      else if (pm === 'set') mods.push(`con l'${W.pres} a ${num(p, 'pres')}`);
      mods.push(arriveText(p, pl));
      return `Riporta in gioco ${placeText(str(p, 'where'), pl)}${from === 'foe' ? ', dalla tua parte,' : ''} ${t}, ${mods.join(' e ')}.`;
    },
    act: (p) => (g, self, ev) => {
      if ((g.rt.reviveDepth ?? 0) >= 3) return;
      const side = self.side;
      const rf = str(p, 'rf') || 'none';
      // Gli Eventi non restano in gioco: si riportano solo i personaggi.
      const keep = (code: string) => !!g.db.cards[code] && !isEventCode(g, code) && codePasses(g, code, rf, num(p, 'rn'));
      const one = (gx: G, sx: Unit, it: PileItem): boolean => {
        const size = sizeOfCode(gx, it.code);
        const [z] = placeZones(gx, sx, side, str(p, 'where'), ev, size);
        if (z === undefined || freeSlots(gx, side, z) < size || enterBlocked(gx, side, z) || !takePile(gx, it)) return false;
        const c = card(gx, it.code);
        const pm = str(p, 'pm');
        const presMod = pm === 'plus' ? num(p, 'pres') : pm === 'double' ? c.presence : pm === 'set' ? num(p, 'pres') - c.presence : 0;
        gx.rt.reviveDepth = (gx.rt.reviveDepth ?? 0) + 1;
        try {
          const u = putIntoPlay(gx, side, z, it.code, str(p, 'arrive') === 'yes', { presMod });
          if (!u) gx.s.sides[it.side][it.pile].push(it.code);
          return !!u;
        } finally {
          gx.rt.reviveDepth = (gx.rt.reviveDepth ?? 1) - 1;
        }
      };
      const gone = str(p, 'me') === 'no' && !g.s.units.includes(self) ? (self.code ?? '') : '';
      eachPile(g, self, p, str(p, 'from'), keep, 'quale carta riportare in gioco?', one, gone);
    },
  },
  {
    id: 'put_from',
    moment: 'arrive',
    label: 'Mette in gioco carte dalla mano o dal mazzo',
    params: [
      en(
        'src',
        'Da dove',
        o([
          ['hand', 'dalla tua mano'],
          ['deck', 'dal tuo mazzo'],
          ['hand_deck', 'dalla tua mano o, se non basta, dal mazzo'],
        ]),
      ),
      en('which', 'Quale', o(PUT_WHICH)),
      int('n', 'Quante', 1, 3, 1),
      en('hf', 'Solo carte…', PUT_FILTERS, 'none'),
      { ...int('hn', 'N del filtro', 0, 12, 3), showIf: (p) => FILTER_N.includes(str(p, 'hf')) },
      en('where', 'Dove', o([...PLACE_WHERE, ['others', 'una in ogni altro rione']])),
      int('pres', `${W.pres} in più`, 0, 4, 0),
      en('arrive', "«All'arrivo»", ARRIVE_OPTS),
      en('cover', "Coperta per l'avversario", o([['no', 'no'], ['yes', 'sì, fino alla fine della partita']])),
    ],
    text: (p) => {
      const src = str(p, 'src');
      const w = str(p, 'which');
      const each = str(p, 'where') === 'others';
      const n = each ? 1 : Math.max(1, num(p, 'n') || 1);
      const hf = str(p, 'hf');
      const has = !!hf && hf !== 'none';
      const pl = n > 1;
      let t: string;
      if (pl) {
        const how = w === 'first' ? (src === 'deck' ? 'dalla cima' : 'le più a sinistra') : PUT_MANY[w];
        t = `${n} carte${has ? ` ${filterPhrase(hf, num(p, 'hn'), true)}` : ''} ${PUT_SRC_MANY[src]} (${how})`;
      } else {
        t = (w === 'first' ? PUT_FIRST[src] : `${PUT_ONE[w]} ${PUT_SRC_ONE[src]}`) + (has ? `, fra quelle ${filterPhrase(hf, num(p, 'hn'), true)}` : '');
      }
      const mods = [...(num(p, 'pres') > 0 ? [`con +${num(p, 'pres')} ${W.pres}`] : []), arriveText(p, pl)];
      const cover = str(p, 'cover') === 'yes' ? `, ${pl ? 'coperte' : 'coperta'} per l'avversario fino alla fine della partita` : '';
      if (each) return `In ogni altro rione mette in gioco ${t}, ${mods.join(' e ')}${cover}.`;
      return `Mette in gioco ${placeText(str(p, 'where'), pl)} ${t}, ${mods.join(' e ')}${cover}.`;
    },
    act: (p) => (g, self, ev) => {
      const side = self.side;
      const src = str(p, 'src');
      const w = str(p, 'which');
      const hf = str(p, 'hf') || 'none';
      const arrive = str(p, 'arrive') === 'yes';
      // Coperta: l'avversario non deve leggerne il nome nemmeno nel registro.
      const cover = str(p, 'cover') === 'yes';
      const list = (gx: G): PutItem[] => {
        if (src === 'deck') return putItems(gx, side, 'deck', hf, num(p, 'hn'));
        const h = putItems(gx, side, 'hand', hf, num(p, 'hn'));
        return h.length || src === 'hand' ? h : putItems(gx, side, 'deck', hf, num(p, 'hn'));
      };
      // «Una in ogni altro rione»: una carta per rione, nell'ordine dei rioni.
      const zonesEach = str(p, 'where') === 'others' ? placeZones(g, self, side, 'others', ev) : null;
      let zi = 0;
      const one = (gx: G, sx: Unit, it: PutItem): boolean => {
        const size = sizeOfCode(gx, it.code);
        const [z] = zonesEach ? [zonesEach[zi]] : placeZones(gx, sx, side, str(p, 'where'), ev, size);
        if (z === undefined || freeSlots(gx, side, z) < size || enterBlocked(gx, side, z)) return false;
        const sd = gx.s.sides[side];
        if (it.hid !== undefined) {
          const k = sd.hand.findIndex((h) => h.hid === it.hid);
          if (k < 0) return false;
          const [hc] = sd.hand.splice(k, 1);
          log(gx, cover ? 'Una carta esce dalla mano.' : `${card(gx, hc.code).name} esce dalla mano.`, undefined, side);
          if (putIntoPlay(gx, side, z, hc.code, arrive, { presMod: hc.presMod + num(p, 'pres'), created: !!hc.created, by: hc.by, muted: !!hc.muted, text: hc.textOf, extra: hc.extra, covered: cover })) return true;
          sd.hand.splice(k, 0, hc);
          return false;
        }
        if (it.i === undefined || sd.deck[it.i] !== it.code) return false;
        const t = takeFromDeck(gx, side, it.i);
        const made = takeCreated(gx, side, t.code);
        log(gx, cover ? 'Una carta esce dal mazzo.' : `${card(gx, t.code).name} esce dal mazzo.`, undefined, side);
        if (putIntoPlay(gx, side, z, t.code, arrive, { presMod: t.p + num(p, 'pres'), created: !!made, by: made?.by, muted: t.t === '', text: t.t || undefined, extra: t.x, covered: cover })) return true;
        insertDeckAt(gx, side, it.i, t.code, t.c, t.p, t.t, t.x);
        if (made) noteCreated(gx, side, t.code, made.by);
        return false;
      };
      const times = zonesEach ? zonesEach.length : Math.max(1, num(p, 'n') || 1);
      for (let k = 0; k < times; k++) {
        zi = k;
        if (zonesEach && (freeSlots(g, side, zonesEach[k]) <= 0 || enterBlocked(g, side, zonesEach[k]))) continue;
        const items = list(g);
        if (items.length === 0) return;
        let it: PutItem | undefined;
        if (w === 'choose') {
          const options = items.map((x) => ({ label: `${card(g, x.code).name} (Costo ${x.cost}, ${W.pres} ${x.pres})${x.hid === undefined ? ' — dal mazzo' : ''}` }));
          const idx =
            items.length === 1
              ? 0
              : g.decide[side](g, side, { title: `${self.name}: quale carta mettere in gioco?`, options, optional: false }, (g2, j) => void one(g2, findUnit(g2, self.uid) ?? { ...self }, items[j]));
          it = items[Math.max(0, Math.min(items.length - 1, idx))];
        } else it = pickPut(g, items, w);
        if (!it || !one(g, self, it)) return;
      }
    },
  },
  {
    id: 'give_side',
    moment: 'arrive',
    label: "Dà una tua carta all'avversario",
    params: [en('target', 'Quale', targetOpts(['self', 'own_weakest_here', 'own_random_here', 'own_random_any', 'own_choose_any', 'own_front', 'event_unit']), 'self')],
    text: (p) => `${cap1(TL(p.target))} passa dalla parte dell'avversario (se lì c'è posto).`,
    act: (p) => (g, self, ev) => {
      forTargets(g, self, str(p, 'target'), ev, (g, s, t) => changeSide(g, t, s.side), "quale carta dare all'avversario?");
    },
  },
  {
    id: 'threat_change',
    moment: 'arrive',
    label: `Cambia un ${W.threat}`,
    params: [
      en(
        'mode',
        'Come',
        o([
          ['replace', 'lo sostituisce con uno di riserva'],
          ['swap', 'lo scambia con quello di un altro rione'],
          ['pick', `lo sostituisce con un ${W.threat} preciso`],
          ['copy', `gli altri rioni prendono l'${W.threat} di questo`],
        ]),
      ),
      { ...en('tid', `Quale ${W.threat}`, THREAT_OPTS), showIf: (p) => str(p, 'mode') === 'pick' },
      {
        ...en(
          'where',
          'Quale',
          o([
            ['here', 'di questo rione'],
            ['other', 'di un altro rione a caso'],
            ['zone0', 'del primo rione (quello a sinistra)'],
            ['zone1', 'del rione centrale'],
            ['zone2', 'del terzo rione (quello a destra)'],
            ['pickz', 'di un rione a tua scelta'],
            ['losing', 'di un rione dove stai perdendo'],
            ['winning', 'di un rione dove stai vincendo'],
            ['ev_zone', 'del rione di quella carta'],
          ]),
        ),
        showIf: (p) => str(p, 'mode') !== 'copy',
      },
      COND(),
    ],
    text: (p) => {
      const pre = condPrefix(str(p, 'cond'));
      const cap = (x: string) => (pre ? x : x.charAt(0).toUpperCase() + x.slice(1));
      const wh = { here: 'di questo rione', zone0: 'del primo rione', zone1: 'del rione centrale', zone2: 'del terzo rione', pickz: 'di un rione a tua scelta', losing: 'di un rione dove stai perdendo', winning: 'di un rione dove stai vincendo', ev_zone: 'del rione di quella carta' }[str(p, 'where')] ?? 'di un altro rione a caso';
      switch (str(p, 'mode')) {
        case 'swap':
          return pre + cap(`scambia l'${W.threat} ${wh} con quello di un altro rione.`);
        case 'pick':
          return pre + cap(`l'${W.threat} ${wh} diventa «${threatNameOf(str(p, 'tid'))}».`);
        case 'copy':
          return pre + cap(`gli altri rioni prendono l'${W.threat} di questo rione (con le sue regole, se è scoperto).`);
      }
      return pre + cap(`l'${W.threat} ${wh} viene sostituito da uno di riserva.`);
    },
    act: (p) => (g, self) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      const s = g.s;
      const alive = [0, 1, 2].filter((z) => !s.zones[z].destroyed);
      // Chi aveva sbirciato un Imprevisto coperto non sa più cosa c'è.
      const forget = (zz: number) => {
        if (!s.revealed[zz]) for (const side of [0, 1] as Side[]) s.peeked[side][zz] = false;
      };
      const say = (zz: number) =>
        log(g, s.revealed[zz] ? `Nel ${zoneName(zz)} ora c'è un altro ${W.threat}: ${s.threats[zz].name}.` : `L'${W.threat} coperto del ${zoneName(zz)} cambia.`);
      // Un Imprevisto speciale non resta fra quelli di riserva: torna solo con un'altra carta.
      const retire = (t: Threat) => {
        if (!t.special) s.reserve.push(t);
      };
      const mode = str(p, 'mode');
      if (mode === 'copy') {
        if (self.zone < 0 || s.zones[self.zone].destroyed) return;
        for (const z of alive) {
          if (z === self.zone) continue;
          retire(s.threats[z]);
          s.threats[z] = s.threats[self.zone];
          s.revealed[z] = s.revealed[self.zone];
          forget(z);
          say(z);
        }
        return;
      }
      const where = str(p, 'where');
      const z = where === 'here' ? self.zone : /^z(one)?\d$/.test(where) ? Number(where.slice(-1)) : atRandom(g, alive.filter((x) => x !== self.zone));
      if (z === undefined || z < 0 || s.zones[z].destroyed) return;
      if (mode === 'pick') {
        const nt = g.db.threats.find((t) => t.id === str(p, 'tid'));
        if (!nt || s.threats[z].id === nt.id) return;
        const ri = s.reserve.findIndex((t) => t.id === nt.id);
        if (ri >= 0) s.reserve.splice(ri, 1);
        retire(s.threats[z]);
        s.threats[z] = nt;
        forget(z);
        say(z);
        return;
      }
      if (mode === 'swap') {
        const z2 = atRandom(g, alive.filter((x) => x !== z));
        if (z2 === undefined) return;
        [s.threats[z], s.threats[z2]] = [s.threats[z2], s.threats[z]];
        forget(z);
        forget(z2);
        say(z);
        say(z2);
        return;
      }
      const nt = s.reserve.shift();
      if (!nt) return;
      retire(s.threats[z]);
      s.threats[z] = nt;
      forget(z);
      say(z);
    },
  },
  {
    id: 'deck_add',
    moment: 'arrive',
    label: 'Mette carte create in un mazzo',
    params: [
      en(
        'what',
        'Che cosa',
        o([['self', 'copie di questa carta'], ['this', 'questa stessa carta (lascia il gioco)'], ['pool', 'carte a caso della riserva'], ['card', 'una carta precisa']]),
      ),
      cardParam((p) => str(p, 'what') === 'card'),
      { ...int('n', 'Quante', 1, 6, 1), showIf: notThis },
      { ...en('side', 'In quale mazzo', o([['own', 'nel tuo'], ['foe', "in quello dell'avversario"], ['zone_losers', 'per ogni rione, in quello di chi lo sta perdendo']])), showIf: notThis },
      { ...en('where', 'Dove', o([['shuffle', 'mescolate'], ['top', 'in cima'], ['bottom', 'in fondo']])), showIf: notThis },
      { ...int('pm', `${W.pres} in più (o in meno)`, -2, 4, 0), showIf: notThis },
      { ...int('cm', 'Modifica al Costo', -2, 2, 0), showIf: notThis },
    ],
    text: (p) => {
      if (!notThis(p)) return 'Questa carta torna nel tuo mazzo, in un punto a caso.';
      const n = num(p, 'n');
      const mods = [num(p, 'pm') ? `${signed(num(p, 'pm'))} ${W.pres}` : '', num(p, 'cm') ? `Costo ${signed(num(p, 'cm'))}` : ''].filter(Boolean).join(' e ');
      const what0 =
        str(p, 'what') === 'card'
          ? copiesOf(n, str(p, 'code'))
          : str(p, 'what') === 'self'
            ? n === 1
              ? 'una copia di questa carta'
              : `${n} copie di questa carta`
            : `${carte(n)} a caso della riserva`;
      const what = mods ? `${what0} (${mods})` : what0;
      if (str(p, 'side') === 'zone_losers') {
        const how = { shuffle: 'mescola', top: 'mette in cima', bottom: 'mette in fondo' }[str(p, 'where')] ?? 'mescola';
        return `Per ogni rione, ${how} ${what} nel mazzo di chi lo sta perdendo.`;
      }
      const deck = str(p, 'side') === 'foe' ? "nel mazzo dell'avversario" : 'nel tuo mazzo';
      const deckOf = str(p, 'side') === 'foe' ? "al mazzo dell'avversario" : 'al tuo mazzo';
      return { shuffle: `Mescola ${what} ${deck}.`, top: `Mette ${what} in cima ${deckOf}.`, bottom: `Mette ${what} in fondo ${deckOf}.` }[str(p, 'where')]!;
    },
    act: (p) => (g, self) => {
      if (!notThis(p)) {
        if (self.code && returnToDeck(g, self, self.side)) noteTouched(g, self.side, self.code);
        return;
      }
      const where = str(p, 'where') as 'shuffle' | 'top' | 'bottom';
      const put = (side: Side) => {
        for (let i = 0; i < num(p, 'n'); i++) {
          const w = str(p, 'what');
          const code = w === 'self' ? self.code : w === 'card' ? (g.db.cards[str(p, 'code')] ? str(p, 'code') : null) : atRandom(g, g.s.pool);
          if (!code) continue;
          const pm = num(p, 'pm');
          const cm = num(p, 'cm');
          if (!pm && !cm) {
            addToDeck(g, side, code, where);
            continue;
          }
          // Con Influenza o Costo cambiati: la copia porta con sé le sue modifiche.
          const deck = g.s.sides[side].deck;
          const at = where === 'top' ? 0 : where === 'bottom' ? deck.length : randInt(g, deck.length + 1);
          insertDeckAt(g, side, at, code, cm, pm);
          noteCreated(g, side, code);
        }
      };
      if (str(p, 'side') === 'zone_losers') {
        // Chi perde ogni rione adesso (a parità nessuno).
        const b = computeBoard(g);
        for (let z = 0; z < CONFIG.zones; z++) {
          if (g.s.zones[z].destroyed) continue;
          const lead = b.leader[z];
          if (lead !== null && lead !== undefined) put(other(lead));
        }
        return;
      }
      put(str(p, 'side') === 'foe' ? other(self.side) : self.side);
    },
  },
  {
    id: 'deck_order',
    moment: 'arrive',
    label: 'Riordina o consuma un mazzo',
    params: [
      en(
        'mode',
        'Che cosa',
        o([
          ['top_costly', 'la tua carta più costosa in cima al mazzo'],
          ['top_cheap', 'la tua carta più economica in cima al mazzo'],
          ['top_strong', `la tua carta con più ${W.pres} in cima al mazzo`],
          ['foe_bottom', 'la cima del mazzo avversario va in fondo'],
          ['mill_foe', "l'avversario scarta dalla cima del mazzo"],
          ['mill_own', 'scarti dalla cima del tuo mazzo'],
          ['cycle_hand', 'rimescoli la mano nel mazzo e peschi'],
        ]),
      ),
      int('n', 'Quante (solo per gli scarti)', 1, 3, 1),
    ],
    text: (p) => DECK_ORDER[str(p, 'mode')](num(p, 'n')),
    act: (p) => (g, self) => {
      const side = self.side;
      const sd = g.s.sides[side];
      const fd = g.s.sides[other(side)];
      const mode = str(p, 'mode');
      const toTop = (score: (code: string) => number) => {
        if (sd.deck.length < 2) return;
        const best = sd.deck.reduce((a, b) => (score(b) > score(a) ? b : a));
        sd.deck.splice(sd.deck.indexOf(best), 1);
        sd.deck.unshift(best);
      };
      if (mode === 'top_costly') toTop((c) => card(g, c).cost);
      else if (mode === 'top_cheap') toTop((c) => -card(g, c).cost);
      else if (mode === 'top_strong') toTop((c) => card(g, c).presence);
      else if (mode === 'foe_bottom') {
        if (fd.deck.length > 1) fd.deck.push(fd.deck.shift()!);
      } else if (mode === 'mill_foe') discardFromDeck(g, other(side), num(p, 'n'), side);
      else if (mode === 'mill_own') discardFromDeck(g, side, num(p, 'n'), side);
      else if (mode === 'cycle_hand') {
        const old = sd.hand.splice(0, sd.hand.length);
        for (const hc of old) addToDeck(g, side, hc.code, 'shuffle', !!hc.created);
        for (let i = 0; i < old.length; i++) drawCard(g, side);
        log(g, `${side === 0 ? 'A' : 'B'} rimescola ${carte(old.length)} nel mazzo e ne pesca altrettante.`, undefined, side);
      }
    },
  },
  {
    id: 'repeat_arrive',
    moment: 'arrive',
    label: "Ripete l'«All'arrivo» di un'altra carta",
    params: [en('target', 'Di chi', targetOpts(['own_all_here', 'own_strongest_here', 'own_random_any', 'own_choose_any', 'own_front', 'own_behind', 'event_unit']), 'own_all_here'), int('wait', 'Con Ritardo (0 = subito)', 0, 5, 0)],
    text: (p) => `Ripete l'«All'arrivo» ${di(TL(p.target))}${num(p, 'wait') > 0 ? `, con Ritardo (${num(p, 'wait')})` : ''}.`,
    act: (p) => (g, self, ev) => {
      if (g.rt.repeating > 0) return;
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, s, t) => {
          const fx = fxOf(g, t);
          if (t === s || !fx?.arrive) return;
          if (num(p, 'wait') > 0) {
            delayArrive(g, t, num(p, 'wait'));
            return;
          }
          repeating(g, () => {
            log(g, "{0} ripete l'«All'arrivo» di {1}.", [s, t]);
            fx.arrive!(g, t);
          });
        },
        "di quale carta ripetere l'«All'arrivo»?",
        (u) => !!fxOf(g, u)?.arrive,
      );
    },
  },
  {
    id: 'fuse',
    moment: 'arrive',
    label: "Si unisce con un'altra tua carta",
    params: [
      en(
        'target',
        'Con chi',
        targetOpts([
          'own_weakest_here',
          'own_strongest_here',
          'own_random_here',
          'own_choose_here',
          'own_cheapest_here',
          'own_costliest_here',
          'own_first_here',
          'own_last_here',
          'own_front',
          'own_behind',
          'own_random_any',
          'own_choose_any',
          'event_unit',
        ]),
        'own_weakest_here',
      ),
      en('text', 'Prende anche il testo', o([['yes', 'sì'], ['no', 'no'], ['twice', 'sì, due volte (i suoi effetti contano doppio)']])),
      int('bonus', `${W.pres} in più quando si unisce`, 0, 4, 0),
      int('rearr', "Poi usa come suo l'«All'arrivo» di quella carta (volte, 0 = no)", 0, 3, 0),
    ],
    text: (p) => {
      const t = str(p, 'text');
      const what = t === 'twice' ? ' e due copie del testo (i suoi effetti contano doppio)' : t === 'yes' ? ' e il testo' : '';
      const r = num(p, 'rearr');
      const again = r > 0 ? ` Poi usa come suo l'«All'arrivo» di quella carta${r === 1 ? '' : r === 2 ? ' due volte' : ` ${r} volte`}.` : '';
      return `Si unisce con ${TL(p.target)}: ne prende l'${W.pres}${what}, e quella carta esce dal gioco (senza essere eliminata).${num(p, 'bonus') > 0 ? ` Quando si unisce ottiene anche +${num(p, 'bonus')} ${W.pres}.` : ''}${again}`;
    },
    act: (p) => (g, self, ev) => {
      const key = str(p, 'target');
      forTargets(
        g,
        self,
        key,
        ev,
        (g, s, t) => {
          // «Quella carta» solo se è qui; le altre fonti scelgono già dove.
          if (t.side !== s.side || (key.startsWith('event_unit') && t.zone !== s.zone)) return;
          const tx = str(p, 'text');
          const r = num(p, 'rearr');
          // L'«All'arrivo» di quella carta, preso prima che esca dal gioco.
          const arr = r > 0 && rearrDepth < 2 ? fxOf(g, t)?.arrive : undefined;
          if (!fuseInto(g, s, t, tx === 'twice' ? 2 : tx === 'yes')) return;
          if (num(p, 'bonus') > 0) changePresence(g, s, num(p, 'bonus'), s.side);
          if (!arr) return;
          rearrDepth++;
          try {
            for (let i = 0; i < r && inPlay(g, s); i++) {
              log(g, "{0} usa come suo l'«All'arrivo» di {1}.", [s, t]);
              arr(g, s);
            }
          } finally {
            rearrDepth--;
          }
        },
        'con quale carta unirsi?',
      );
    },
  },
  {
    id: 'fuse_into',
    moment: 'arrive',
    label: "Si unisce in un'altra carta (anche appena eliminata)",
    params: [
      en(
        'target',
        'In quale',
        targetOpts([
          'own_random_here',
          'own_choose_here',
          'own_strongest_here',
          'own_weakest_here',
          'own_cheapest_here',
          'own_costliest_here',
          'own_front',
          'own_behind',
          'own_random_any',
          'own_choose_any',
          'any_random_here',
          'any_choose_here',
          'any_choose_any',
        ]),
        'own_random_here',
      ),
      en('text', 'Le dà anche il testo', o([['yes', 'sì, quello di questa carta'], ['no', 'no'], ['card', 'sì, quello di una carta precisa']])),
      cardParam((p) => str(p, 'text') === 'card'),
    ],
    text: (p) =>
      `Si unisce in ${TL(p.target)}: quella carta prende l'${W.pres} di questa${str(p, 'text') === 'yes' ? ' e il suo testo' : str(p, 'text') === 'card' ? ` e il testo di ${cardName(str(p, 'code'))}` : ''}, e questa esce dalla partita (anche se è appena stata eliminata: conta l'${W.pres} che aveva).`,
    act: (p) => (g, self, ev) => {
      // L'Influenza che aveva: quella del momento dell'eliminazione, se è appena stata eliminata.
      const gone = !g.s.units.includes(self);
      const had = gone && ev?.unit?.uid === self.uid && ev.pres !== undefined ? ev.pres : self.base + self.bonus;
      let done = false;
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, s, t) => {
          if (done || t === s) return;
          const tx = str(p, 'text') === 'yes';
          done = gone ? fuseGone(g, t, s, Math.max(0, had), tx) : fuseInto(g, t, s, tx);
          const give = str(p, 'text') === 'card' ? str(p, 'code') : '';
          if (!done || !g.db.cards[give] || !inPlay(g, t) || !t.code || (t.extra ?? []).includes(give)) return;
          t.extra = [...(t.extra ?? []), give];
          log(g, `{0} ottiene anche il testo di ${card(g, give).name}.`, [t]);
          textChanged(g, t, s.side);
        },
        'in quale carta unirsi?',
      );
    },
  },
  {
    id: 'fuse_deck',
    moment: 'arrive',
    label: 'Si unisce con carte del tuo mazzo',
    params: [int('n', `Finché ha guadagnato almeno N ${W.pres}`, 1, 20, 10), en('which', 'Quali', o([['top', 'dalla cima del mazzo'], ['random', 'a caso']]))],
    text: (p) =>
      `Si unisce con carte del tuo mazzo (${str(p, 'which') === 'random' ? 'a caso' : 'dalla cima'}), una alla volta, finché non ha guadagnato almeno ${num(p, 'n')} ${W.pres}: ne prende l'${W.pres} e quelle carte escono dalla partita.`,
    act: (p) => (g, self) => {
      if (!g.s.units.includes(self)) return;
      const sd = g.s.sides[self.side];
      let got = 0;
      let k = 0;
      while (got < num(p, 'n') && sd.deck.length > 0 && k++ < 40) {
        const i = str(p, 'which') === 'random' ? randInt(g, sd.deck.length) : 0;
        const t = takeFromDeck(g, self.side, i);
        takeCreated(g, self.side, t.code);
        sd.exiled.push(t.code);
        const v = isEventCode(g, t.code) ? 0 : Math.max(0, card(g, t.code).presence + t.p);
        got += v;
        noteTouched(g, self.side, t.code);
        if (v > 0) changePresence(g, self, v, self.side);
      }
      if (k > 0) log(g, `{0} si unisce con ${nCards(k)} del mazzo.`, [self]);
    },
  },
  {
    id: 'herald',
    moment: 'arrive',
    label: 'Araldo: il prossimo personaggio che giochi',
    params: [],
    text: () => "Il suo araldo è il prossimo personaggio che giochi (per «se stai vincendo il rione del tuo araldo»).",
    act: () => (g, self) => {
      if (!self.code) return;
      const h = (g.s.sides[self.side].heraldFor ??= {});
      if (h[self.code] === undefined) h[self.code] = -1;
    },
  },
  {
    id: 'tag_draws',
    moment: 'arrive',
    label: 'Segna i prossimi personaggi che peschi',
    params: [int('n', 'Quanti', 1, 8, 6)],
    text: (p) =>
      `I prossimi ${num(p, 'n')} personaggi che peschi sono segnati. Quando li hai giocati tutti, quelli ancora in gioco si uniscono in questa carta (ne prende l'${W.pres}), che entra in gioco nel rione dell'ultimo, senza il suo «All'arrivo» (se è nella tua mano o nel tuo mazzo).`,
    act: (p) => (g, self) => {
      if (!self.code) return;
      const sd = g.s.sides[self.side];
      if ((sd.tags ?? []).some((t) => t.code === self.code)) return;
      sd.tags = [...(sd.tags ?? []), { code: self.code, need: num(p, 'n'), drawn: 0, played: 0, uids: [] }];
    },
  },
  {
    id: 'end_twice',
    moment: 'arrive',
    label: "In questo turno i tuoi «A fine turno» scattano due volte",
    params: [],
    text: () => 'In questo turno i tuoi effetti «A fine turno» scattano due volte.',
    act: () => (g, self) => {
      g.s.sides[self.side].endTwice = g.s.turn;
    },
  },
  {
    id: 'activate_others',
    moment: 'arrive',
    label: "Fa scattare gli «Attiva» delle tue altre carte",
    params: [en('scope', 'Di quali', o([['here', 'le tue altre carte qui'], ['all', 'le tue altre carte ovunque'], ['prev_unit', "la stessa carta (colpita dall'effetto prima), se è tua"]]))],
    text: (p) =>
      `Fa scattare subito l'effetto «Attiva» ${str(p, 'scope') === 'prev_unit' ? 'della stessa carta' : `delle tue altre carte${str(p, 'scope') === 'here' ? ' qui' : ''}`}, senza usarlo (si potrà ancora attivare).`,
    act: (p) => (g, self) => {
      const all = str(p, 'scope') !== 'here';
      const hit = str(p, 'scope') === 'prev_unit' ? new Set(g.rt.prev.map((h) => h.uid)) : null;
      // Niente catene: un «Attiva» fatto scattare così non ne fa scattare altri.
      repeating(g, () => {
        for (const u of visible(g).slice()) {
          if (u === self || u.side !== self.side || (!all && u.zone !== self.zone) || (hit && !hit.has(u.uid)) || !g.s.units.includes(u)) continue;
          const fx = fxOf(g, u);
          if (!fx?.activate) continue;
          log(g, "{0} fa scattare l'«Attiva» di {1}.", [self, u]);
          fx.activate(g, u);
        }
      });
    },
  },
  {
    id: 'judge',
    moment: 'arrive',
    label: 'Giudica carte a caso (+N alle tue, −N alle avversarie)',
    params: [
      int('n', 'Quante carte', 1, 6, 4),
      int('amount', 'N', 1, 4, 1),
      en('where', 'Dove', o([['any', 'in gioco, ovunque'], ['here', 'qui'], ...atOpts(AT_ALL)])),
    ],
    text: (p) => {
      const n = num(p, 'n');
      const a = num(p, 'amount');
      const where = str(p, 'where') === 'here' ? ' qui' : ` ${AT_TEXT[str(p, 'where')] ?? 'in gioco'}`;
      const what = n === 1 ? `un'altra carta a caso${where}` : `${n} altre carte a caso${where}, tue o avversarie`;
      return `Giudica ${what}: +${a} ${W.pres} a ${n === 1 ? 'quella carta se è tua' : 'quelle tue'}, −${a} ${W.pres} a ${n === 1 ? 'quella carta se è avversaria' : 'quelle avversarie'}.`;
    },
    act: (p) => (g, self) => {
      const w = str(p, 'where');
      const pool = visible(g).filter((u) => u !== self && (w === 'any' || inScope(self, u.zone, w)));
      const a = num(p, 'amount');
      for (let k = 0; k < num(p, 'n') && pool.length; k++) {
        const t = pool.splice(randInt(g, pool.length), 1)[0];
        changePresence(g, t, t.side === self.side ? a : -a, self.side);
      }
    },
  },
  {
    id: 'horde',
    moment: 'arrive',
    label: 'Orda +N',
    params: [int('amount', 'N', 1, 6, 2), COND()],
    text: (p) =>
      lead(p, `Orda +${num(p, 'amount')}: dà ${num(p, 'amount')} ${W.pres} alla tua Orda (se non ce l'hai, prima mette una ${W.token} «Orda» da 0 in un altro rione).`),
    act: (p) => (g, self) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      hordeGive(g, self.side, self.zone, num(p, 'amount'));
    },
  },
  {
    id: 'swap_cards',
    moment: 'arrive',
    label: 'Scambia carte fra mano, mazzo e tabellone',
    params: [
      en(
        'mode',
        'Come',
        o([
          ['hand_here', 'torna in mano e al suo posto entra la tua carta più costosa in mano'],
          ['deck_here', 'torna nel mazzo e al suo posto entra una carta del mazzo'],
          ['deck_last', "l'ultima carta che hai giocato torna nel mazzo e al suo posto entra una carta del mazzo"],
          ['foe_hand', 'una carta della tua mano con una della mano avversaria'],
          ['deck_weakest', 'la tua carta più debole in gioco torna nel mazzo e al suo posto entra una carta del mazzo'],
        ]),
      ),
      {
        ...en('pick', 'Quale carta del mazzo', o([['top', 'la prima'], ['random', 'una a caso'], ['ge', 'una a caso che costa uguale o di più']])),
        showIf: (p) => ['deck_here', 'deck_last', 'deck_weakest'].includes(str(p, 'mode')),
      },
    ],
    text: (p) => {
      const pick =
        { random: 'una carta a caso del mazzo', ge: 'una carta a caso del mazzo che costa uguale o di più' }[str(p, 'pick')] ?? 'la prima carta del mazzo';
      return {
        hand_here: "Torna in mano e al suo posto entra la carta più costosa della tua mano, senza il suo «All'arrivo».",
        deck_here: `Torna nel tuo mazzo e al suo posto entra ${pick}, senza il suo «All'arrivo».`,
        deck_last: `L'ultima altra carta che hai giocato torna nel tuo mazzo e al suo posto entra ${pick}, senza il suo «All'arrivo».`,
        foe_hand: "Scambia una carta a caso della tua mano con una carta a caso della mano dell'avversario.",
        deck_weakest: `La tua carta più debole in gioco (anche questa) torna nel tuo mazzo e al suo posto entra ${pick}, senza il suo «All'arrivo».`,
      }[str(p, 'mode')]!;
    },
    act: (p) => (g, self) => {
      const side = self.side;
      const sd = g.s.sides[side];
      const mode = str(p, 'mode');
      if (mode === 'foe_hand') {
        const fh = g.s.sides[other(side)].hand;
        const a = atRandom(g, sd.hand);
        const b = atRandom(g, fh);
        if (!a || !b) return;
        sd.hand.splice(sd.hand.indexOf(a), 1);
        fh.splice(fh.indexOf(b), 1);
        addToHand(g, side, b.code, { created: b.created });
        addToHand(g, other(side), a.code, { created: a.created });
        log(g, `${side === 0 ? 'A' : 'B'} scambia una carta della sua mano con una della mano avversaria.`, undefined, side);
        return;
      }
      if (mode === 'deck_last') {
        // L'ultima carta giocata dalla mano (non questa): ha il turno di gioco ed è la più recente.
        let last: Unit | undefined;
        for (const u of visible(g)) if (u.side === side && u !== self && u.code && u.data.played !== undefined && (!last || u.uid > last.uid)) last = u;
        if (last) swapWithDeck(g, side, last, str(p, 'pick'));
        return;
      }
      if (mode === 'deck_weakest') {
        // La più debole fra le tue carte in gioco (non le pedine); a pari merito la prima arrivata.
        let weak: Unit | undefined;
        for (const u of visible(g)) if (u.side === side && u.code && (!weak || presenceOf(g, u) < presenceOf(g, weak))) weak = u;
        if (weak) swapWithDeck(g, side, weak, str(p, 'pick'));
        return;
      }
      if (!self.code || !g.s.units.includes(self)) return;
      const z = self.zone;
      if (mode === 'hand_here') {
        const [hc] = pickHand(g, side, 'costly');
        if (!hc) return;
        sd.hand.splice(sd.hand.indexOf(hc), 1);
        if (!returnToHand(g, self, side)) {
          sd.hand.push(hc);
          return;
        }
        if (!putIntoPlay(g, side, z, hc.code, false, { created: hc.created, by: hc.by, presMod: hc.presMod, extra: hc.extra })) sd.hand.push(hc);
        return;
      }
      swapWithDeck(g, side, self, str(p, 'pick'));
    },
  },
  {
    id: 'move_own',
    moment: 'arrive',
    label: "Sposta un'altra tua carta",
    params: [
      en(
        'target',
        'Quale',
        targetOpts([...OWN_OTHERS, 'own_choose_here', 'own_all_here', 'own_all', 'own_all_others', 'own_all_left', 'own_all_right', 'own_strongest_each', 'own_weakest_each', 'event_unit']),
        'own_random_any',
      ),
      en('dest', 'Dove', DESTS([...MOVE_DESTS, 'here'])),
    ],
    text: (p) => (str(p, 'dest') === 'here' ? `Porta qui ${TL(p.target)}.` : `Sposta ${TL(p.target)} ${DEST_TEXT[str(p, 'dest')]}.`),
    act: (p) => (g, self, ev) => {
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, s, t) => {
          if (t === s) return;
          if (str(p, 'dest') === 'here') {
            if (t.zone !== s.zone) moveUnit(g, t, s.zone, s.side);
            return;
          }
          moveTo(g, s, t, str(p, 'dest'), `dove spostare ${t.name}?`);
        },
        'quale carta spostare?',
        (u) => str(p, 'dest') !== 'here' || u.zone !== self.zone,
      );
    },
  },
];

const MOVE_TIMES: Record<string, string> = { once: 'una volta per partita', twice: 'due volte per partita', each: 'una volta per turno' };

const MORE_OTHER_TEMPLATES: TemplateDef[] = [
  {
    id: 'o_double_arrive',
    moment: 'ongoing',
    label: "Gli «All'arrivo» qui scattano due volte",
    params: [],
    text: () => "Gli effetti «All'arrivo» delle tue altre carte qui scattano due volte.",
    build: () => ({ doublesArrive: true }),
  },
  {
    id: 'movable',
    moment: 'ongoing',
    label: 'Spostabile',
    params: [en('mode', 'Quante volte', o([['once', 'una volta per partita'], ['twice', 'due volte per partita'], ['each', 'una volta per turno']])), COND()],
    text: (p) => {
      const k = str(p, 'cond');
      const when = k && k !== 'always' ? ` (${condLabel(k)})` : '';
      return `Spostabile${when}: puoi spostarla tu in un altro rione ${MOVE_TIMES[str(p, 'mode')] ?? MOVE_TIMES.once}, dal turno dopo l'arrivo (si sposta prima che si svelino le tue carte).`;
    },
    build: (p) => {
      const k = str(p, 'cond');
      const movable = str(p, 'mode') === 'each' ? 'each' : str(p, 'mode') === 'twice' ? 'twice' : 'once';
      return k && k !== 'always' ? { movable, movableIf: (g, u) => cond(g, u, k) } : { movable };
    },
  },
  {
    id: 'give_movable',
    moment: 'arrive',
    label: 'Rende Spostabile una carta',
    params: [
      en('target', 'Quale', targetOpts(['self', ...OWN_OTHERS, 'own_choose_here', 'own_all_here', 'own_all', 'own_all_others', 'all_here', 'event_unit']), 'self'),
      en('dur', 'Per quanto', o([['next', 'solo nel prossimo turno'], ['perm', 'per il resto della partita'], WHILE_OPT])),
      { ...en('mode', 'Quante volte', o([['once', 'una volta'], ['twice', 'due volte'], ['each', 'una volta per turno']])), showIf: (p) => str(p, 'dur') === 'perm' },
      int('mb', `${W.pres} in più la prima volta che si sposta`, 0, 3, 0),
    ],
    text: (p) => {
      const t = TL(p.target);
      const pl = /^(le|tutte|i|gli) /.test(t);
      // «Tutte le altre carte qui»: anche quelle avversarie, e ognuno sposta le sue.
      const both = bareTarget(String(p.target)) === 'all_here';
      const can = both ? 'ogni giocatore può spostare le sue' : pl ? 'puoi spostarle tu' : 'puoi spostarla tu';
      const mb = num(p, 'mb') > 0 ? ` La prima volta che si sposta${pl ? ', ognuna' : ''} ottiene +${num(p, 'mb')} ${W.pres}.` : '';
      if (isWhile(p)) return `${keepPrefix(p)}${t} ${pl ? 'sono Spostabili' : 'è Spostabile'}: ${can} in un altro rione, una volta per turno${pl ? ' ciascuna' : ''}.${mb}`;
      if (str(p, 'dur') !== 'perm') return `Nel prossimo turno ${t} ${pl ? 'sono Spostabili' : 'è Spostabile'}: ${can} in un altro rione.${mb}`;
      const how = { once: 'una volta', twice: 'due volte', each: 'una volta per turno' }[str(p, 'mode')] ?? 'una volta';
      return `${cap1(t)} ${pl ? 'diventano Spostabili' : 'diventa Spostabile'}: ${can} in un altro rione ${how}${pl ? ' ciascuna' : ''}, prima che si svelino ${both ? 'le' : 'le tue'} carte.${mb}`;
    },
    act: (p) => (g, self, ev) => {
      const next = str(p, 'dur') !== 'perm';
      const mode = next ? 'once' : str(p, 'mode');
      const both = bareTarget(str(p, 'target')) === 'all_here';
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, s, t) => {
          if (t.side !== s.side && !both) return;
          const d = t.data;
          if (isWhile(p)) {
            if (holdOn(g, t, { by: s.uid, n: 1, c: whileKey(p), k: 'move' }, '{0} è Spostabile') && num(p, 'mb') > 0) d.mvBoost = (d.mvBoost ?? 0) + num(p, 'mb');
            return;
          }
          const from = next ? g.s.turn + 1 : g.s.turn;
          d.gMoveFrom = d.gMoveFrom === undefined ? from : Math.min(d.gMoveFrom, from);
          d.gMoveUntil = Math.max(d.gMoveUntil ?? 0, next ? g.s.turn + 1 : 99);
          if (mode === 'each') d.gMoveEach = 1;
          else d.gMoveLeft = (d.gMoveLeft ?? 0) + (mode === 'twice' ? 2 : 1);
          if (num(p, 'mb') > 0) d.mvBoost = (d.mvBoost ?? 0) + num(p, 'mb');
        },
        'quale carta rendere Spostabile?',
      );
    },
  },
  {
    id: 'o_movable',
    moment: 'ongoing',
    label: 'Rende Spostabili le tue altre carte',
    params: [
      en('scope', 'Dove', o([['here', 'qui'], ['all', 'ovunque']])),
      ...FILTER_PARAMS(),
      {
        ...en('pc', `${W.pres} che conta per il filtro`, o([['base', 'senza i «Sempre»'], ['board', 'con i «Sempre» (quella sul tabellone)']])),
        showIf: (p) => PRES_FILTERS.includes(str(p, 'tf')) || (str(p, 'tf') !== 'none' && PRES_FILTERS.includes(str(p, 'tf2'))),
      },
    ],
    text: (p) => {
      const withOngoing = str(p, 'pc') === 'board' && hasFilter(str(p, 'tf'), PRES_FILTERS) ? ' (contando anche i «Sempre»)' : '';
      return `Le tue altre carte${groupFilter(p)}${withOngoing}${str(p, 'scope') === 'here' ? ' qui' : ''} sono Spostabili: puoi spostarle tu in un altro rione, una volta per turno ciascuna.`;
    },
    build: (p) => {
      const board = str(p, 'pc') === 'board' && hasFilter(str(p, 'tf'), PRES_FILTERS);
      return {
        grantsMove: (g, self, u) =>
          u.side === self.side &&
          u !== self &&
          (str(p, 'scope') === 'all' || u.zone === self.zone) &&
          unitPasses(g, u, str(p, 'tf'), num(p, 'tn'), (x) => (board ? presenceOf(g, x) : baseOf(g, x))),
      };
    },
  },
  {
    id: 'move_window',
    moment: 'arrive',
    label: 'Apre un rione agli spostamenti nel prossimo turno',
    params: [en('who', 'Di chi', o([['own', 'le tue carte'], ['both', 'le carte di tutti e due']])), en('where', 'Verso quale rione', o([['here', 'qui'], ...atOpts(AT_ALL)]))],
    text: (p) =>
      (str(p, 'who') === 'both'
        ? 'Nel prossimo turno ogni giocatore può spostare qui una o più carte sue dagli altri rioni, come se fossero Spostabili.'
        : 'Nel prossimo turno puoi spostare qui una o più tue carte dagli altri rioni, come se fossero Spostabili.'
      ).replace(' qui ', ` ${AT_TEXT[str(p, 'where')] ?? 'qui'} `),
    act: (p) => (g, self) =>
      addMark(g, { kind: 'move_into', side: str(p, 'who') === 'both' ? null : self.side, zone: /^z\d$/.test(str(p, 'where')) ? Number(str(p, 'where')[1]) : self.zone, from: g.s.turn + 1, until: g.s.turn + 1 }),
  },
  {
    id: 'gs_effect',
    moment: 'gameStart',
    label: 'Prepara la partita',
    params: [
      en(
        'mode',
        'Che cosa fa',
        o([
          ['copies', 'copie di questa carta nel tuo mazzo'],
          ['foe_pool', 'carte della riserva nel mazzo avversario'],
          ['charge', `${W.dice} in più nel primo turno`],
          ['perm_from', `${W.dice} in più per sempre da un turno`],
          ['draw_turn', 'la peschi a un turno preciso, non prima'],
        ]),
      ),
      { ...int('n', 'Quante', 1, 2, 1), showIf: (p) => str(p, 'mode') !== 'draw_turn' },
      { ...int('from', 'Dal turno', 2, 6, 3), showIf: (p) => str(p, 'mode') === 'perm_from' },
      { ...int('at', 'Al turno', 1, 6, 2), showIf: (p) => str(p, 'mode') === 'draw_turn' },
    ],
    text: (p) => {
      const n = num(p, 'n');
      return {
        copies: `Mescola ${n === 1 ? 'una copia' : `${n} copie`} di questa carta nel tuo mazzo.`,
        foe_pool: `Mescola ${carte(n)} a caso della riserva nel mazzo dell'avversario.`,
        charge: `+${dadi(n)} nel primo turno.`,
        perm_from: `Dal turno ${num(p, 'from')}, +${dadi(n)} in ogni turno.`,
        draw_turn: `Peschi questa carta all'inizio del turno ${num(p, 'at')}, non prima.`,
      }[str(p, 'mode')]!;
    },
    build: (p) => ({
      gameStart: (g, side, code) => {
        const n = num(p, 'n');
        const mode = str(p, 'mode');
        if (mode === 'charge') {
          addChargeNext(g, side, n);
          return;
        }
        if (mode === 'perm_from') {
          const next = g.s.sides[side].chargeNext;
          for (let t = num(p, 'from'); t <= CONFIG.maxTurns; t++) next[t] = (next[t] ?? 0) + n;
          return;
        }
        if (mode === 'draw_turn') {
          (g.s.sides[side].pinned ??= {})[code] = num(p, 'at');
          return;
        }
        for (let i = 0; i < n; i++) {
          if (mode === 'copies') addToDeck(g, side, code, 'shuffle');
          else {
            const c = atRandom(g, g.s.pool);
            if (c) addToDeck(g, other(side), c, 'shuffle');
          }
        }
      },
    }),
  },
];

// ---------- Azioni sui mazzi ----------

const DECK_SIDES = o([['own', 'il tuo'], ['foe', "quello dell'avversario"]]);
const DECK_WHICH = o([
  ['top', 'in cima'],
  ['bottom', 'in fondo'],
  ['cheapest', 'la più economica'],
  ['costliest', 'la più costosa'],
  ['strongest', `quella con più ${W.pres}`],
  ['random', 'a caso'],
  ['all', 'tutte'],
  ['prev_deck', "la carta colpita dall'effetto prima (serve «Se lo fai»)"],
]);
export const DECK_FILTERS = HAND_FILTERS;

function deckParams(all: boolean): ParamDef[] {
  return [
    en('side', 'Quale mazzo', DECK_SIDES),
    en('which', 'Quali carte', all ? DECK_WHICH : DECK_WHICH.filter((x) => x.v !== 'all')),
    en('df', 'Solo carte…', DECK_FILTERS, 'none'),
    { ...int('dn', 'N del filtro', 0, 12, 3), showIf: (p) => FILTER_N.includes(str(p, 'df')) },
    { ...int('k', 'Quante carte', 1, 3, 1), showIf: (p) => !['all', 'prev_deck'].includes(str(p, 'which')) },
  ];
}

const deckSide = (self: Unit, p: P): Side => (str(p, 'side') === 'foe' ? other(self.side) : self.side);

/** Il filtro su una carta del mazzo: Costo e Influenza contano le modifiche fatte nel mazzo. */
function deckPasses(g: G, side: Side, i: number, kind: string, n: number): boolean {
  const sd = g.s.sides[side];
  const code = sd.deck[i];
  if (kind.includes('+')) return allFilters(kind, n, (k, m) => deckPasses(g, side, i, k, m));
  if (kind === 'created') return sd.createdDeck.includes(code);
  const c = card(g, code);
  const m = deckModAt(g, side, i);
  if (kind.startsWith('cost_') || kind.startsWith('pres_')) {
    const fake = { ...c, cost: c.cost + m.c, presence: c.presence + m.p };
    return codePasses({ ...g, db: { ...g.db, cards: { ...g.db.cards, [code]: fake } } }, code, kind, n);
  }
  return codePasses(g, code, kind, n);
}

/** Le posizioni nel mazzo scelte dall'effetto, nell'ordine in cui le sceglie. */
function pickDeck(g: G, side: Side, p: P, skip?: (code: string) => boolean): number[] {
  const deck = g.s.sides[side].deck;
  const which = str(p, 'which');
  const k = which === 'all' ? deck.length : num(p, 'k');
  const idx = deck.map((_, i) => i).filter((i) => !skip?.(deck[i]) && deckPasses(g, side, i, str(p, 'df'), num(p, 'dn')));
  const cost = (i: number) => card(g, deck[i]).cost + deckModAt(g, side, i).c;
  const pres = (i: number) => card(g, deck[i]).presence + deckModAt(g, side, i).p;
  switch (which) {
    case 'bottom':
      return idx.reverse().slice(0, k);
    case 'cheapest':
      return idx.sort((a, b) => cost(a) - cost(b) || a - b).slice(0, k);
    case 'costliest':
      return idx.sort((a, b) => cost(b) - cost(a) || a - b).slice(0, k);
    case 'strongest':
      return idx.sort((a, b) => pres(b) - pres(a) || a - b).slice(0, k);
    case 'random': {
      const out: number[] = [];
      while (idx.length && out.length < k) out.push(idx.splice(Math.floor(rand(g) * idx.length), 1)[0]);
      return out;
    }
    case 'prev_deck': {
      // Le carte del mazzo colpite dall'effetto prima (di una copia uguale, la più in alto).
      const out: number[] = [];
      for (const h of g.rt.prev) {
        if (!h.code || h.uid !== undefined || h.side !== side) continue;
        const i = idx.find((j) => deck[j] === h.code && !out.includes(j));
        if (i !== undefined) out.push(i);
      }
      return out;
    }
  }
  return idx.slice(0, k);
}

/** «la carta più economica con Costo 3 o meno del tuo mazzo», «le 2 carte in cima al mazzo dell'avversario»… */
function deckNoun(p: P): string {
  const which = str(p, 'which');
  const k = which === 'all' ? 0 : num(p, 'k');
  const many = which === 'all' || k > 1;
  const kind = str(p, 'df');
  const f = kind && kind !== 'none' ? ` ${filterPhrase(kind, num(p, 'dn'), many)}` : '';
  const foe = str(p, 'side') === 'foe';
  const of = foe ? "del mazzo dell'avversario" : 'del tuo mazzo';
  const at = foe ? "al mazzo dell'avversario" : 'al tuo mazzo';
  switch (which) {
    case 'prev_deck':
      return `la carta colpita dall'effetto prima${f} (se è ancora nel mazzo)`;
    case 'top':
      if (f) return k > 1 ? `le prime ${k} carte${f} ${of}` : `la prima carta${f} ${of}`;
      return k > 1 ? `le ${k} carte in cima ${at}` : `la carta in cima ${at}`;
    case 'bottom':
      if (f) return k > 1 ? `le ultime ${k} carte${f} ${of}` : `l'ultima carta${f} ${of}`;
      return k > 1 ? `le ${k} carte in fondo ${at}` : `la carta in fondo ${at}`;
    case 'cheapest':
      return k > 1 ? `le ${k} carte più economiche${f} ${of}` : `la carta più economica${f} ${of}`;
    case 'costliest':
      return k > 1 ? `le ${k} carte più costose${f} ${of}` : `la carta più costosa${f} ${of}`;
    case 'strongest':
      return k > 1 ? `le ${k} carte con più ${W.pres}${f} ${of}` : `la carta con più ${W.pres}${f} ${of}`;
    case 'random':
      return k > 1 ? `${k} carte a caso${f} ${of}` : `una carta a caso${f} ${of}`;
  }
  return `tutte le carte${f} ${of}`;
}

const nCards = (n: number) => (n === 1 ? 'una carta' : `${n} carte`);

/** Il testo di «Cambia carte in un mazzo» (senza le aggiunte). */
function deckBuffText(p: P): string {
  const x = deckNoun(p);
  const n = num(p, 'n');
  switch (str(p, 'what')) {
    case 'pres_down':
      return `−${n} ${W.pres} ${a_(x)}.`;
    case 'cost_down':
      return `−${n} Costo ${a_(x)}.`;
    case 'cost_up':
      return `+${n} Costo ${a_(x)}.`;
    case 'set_pres':
      return `Porta a ${n} l'${W.pres} ${di(x)}.`;
    case 'set_cost':
      return `Porta a ${n} il Costo ${di(x)}.`;
    case 'steal':
      return `Ruba ${n} ${W.pres} ${a_(x)} e le dà a questa carta.`;
    case 'mute':
      return `Toglie il testo ${a_(x)}: quando vengono giocate, entrano senza effetto.`;
    case 'text_up':
      return `Sostituisce il testo ${di(x)} con quello di una carta a caso del catalogo che costa ${n} in più (Costo e ${W.pres} restano quelli).`;
  }
  return `+${n} ${W.pres} ${a_(x)}.`;
}

/** L'azione di «Cambia carte in un mazzo»: restituisce le posizioni delle carte cambiate. */
function deckBuffAct(p: P, g: G, self: Unit): number[] {
  const side = deckSide(self, p);
  const sd = g.s.sides[side];
  const n = num(p, 'n');
  const what = str(p, 'what');
  const idx = pickDeck(g, side, p);
  let stolen = 0;
  for (const i of idx) {
    const c = card(g, sd.deck[i]);
    const m = deckModAt(g, side, i);
    const cost = c.cost + m.c;
    const pres = c.presence + m.p;
    if (what === 'pres_up') changeDeckCard(g, side, i, 0, n);
    else if (what === 'pres_down') changeDeckCard(g, side, i, 0, -Math.min(n, Math.max(0, pres)));
    else if (what === 'cost_down') changeDeckCard(g, side, i, -Math.min(n, Math.max(0, cost)), 0);
    else if (what === 'cost_up') changeDeckCard(g, side, i, Math.max(0, Math.min(n, 9 - cost)), 0);
    else if (what === 'set_pres') changeDeckCard(g, side, i, 0, n - pres);
    else if (what === 'set_cost') changeDeckCard(g, side, i, n - cost, 0);
    else if (what === 'mute') setDeckText(g, side, i, '');
    else if (what === 'text_up') {
      const t = atRandom(
        g,
        catalogCodes(g.db).filter((x) => x !== sd.deck[i] && !isEventCode(g, x) && card(g, x).cost === c.cost + n),
      );
      if (t) setDeckText(g, side, i, t);
    }
    else if (what === 'steal') {
      const t = Math.min(n, Math.max(0, pres));
      changeDeckCard(g, side, i, 0, -t);
      stolen += t;
    }
  }
  if (idx.length) log(g, `{0} cambia ${nCards(idx.length)} di un mazzo.`, [self]);
  if (stolen > 0) {
    noteSteal(g, self);
    // A inizio partita questa carta è nel mazzo: l'Influenza rubata va lì.
    const at = self.data.gs ? g.s.sides[self.side].deck.indexOf(self.code ?? '') : -1;
    // Alla pesca questa carta è in mano: l'Influenza rubata va lì.
    const hc = self.data.hid !== undefined ? g.s.sides[self.side].hand.find((h) => h.hid === self.data.hid) : undefined;
    if (at >= 0) changeDeckCard(g, self.side, at, 0, stolen);
    else if (hc) boostHand(g, self.side, hc, stolen);
    else changePresence(g, self, stolen, self.side);
  }
  return idx;
}

const DECK_TEMPLATES: TemplateDef[] = [
  {
    id: 'mark_deck',
    moment: 'arrive',
    label: 'Segna carte del tuo mazzo',
    params: [
      int('n', 'Quante', 1, 8, 6),
      en('pick', 'Quali', o([['random', 'a caso'], ['choose', 'a tua scelta']])),
      en('df', 'Solo carte…', DECK_FILTERS, 'none'),
      { ...int('dn', 'N del filtro', 0, 12, 3), showIf: (p) => FILTER_N.includes(str(p, 'df')) },
    ],
    text: (p) =>
      `Segna ${num(p, 'n') === 1 ? 'un altro personaggio' : `altri ${num(p, 'n')} personaggi`} ${str(p, 'pick') === 'choose' ? 'a tua scelta' : 'a caso'} del tuo mazzo${str(p, 'df') !== 'none' ? ` ${filterPhrase(str(p, 'df'), num(p, 'dn'), num(p, 'n') > 1)}` : ''} (per «trasforma le carte segnate»).`,
    act: (p) => (g, self) => {
      const code = self.code;
      if (!code) return;
      const side = self.side;
      const sd = g.s.sides[side];
      const free = (gg: G) =>
        gg.s.sides[side].deck
          .map((_, i) => i)
          .filter((i) => {
            const c = gg.s.sides[side].deck[i];
            return c !== code && !isEventCode(gg, c) && !(deckModAt(gg, side, i).mk ?? []).includes(code) && deckPasses(gg, side, i, str(p, 'df'), num(p, 'dn'));
          });
      for (let k = 0; k < num(p, 'n'); k++) {
        const idx = free(g);
        if (!idx.length) return;
        if (str(p, 'pick') !== 'choose') {
          markDeckCard(g, side, idx[randInt(g, idx.length)], code);
          continue;
        }
        // A tua scelta: un personaggio per volta (fra le copie dello stesso, una a caso). Prima i più deboli.
        const codes = [...new Set(idx.map((i) => sd.deck[i]))].sort((a, b) => {
          const ca = card(g, a);
          const cb = card(g, b);
          return ca.cost - cb.cost || ca.presence - cb.presence || ca.name.localeCompare(cb.name);
        });
        const mark = (gg: G, j: number) => {
          const at = free(gg).filter((i) => gg.s.sides[side].deck[i] === codes[j]);
          if (at.length) markDeckCard(gg, side, at[randInt(gg, at.length)], code);
        };
        const options = codes.map((c) => ({ label: `${card(g, c).name} (Costo ${card(g, c).cost}, ${W.pres} ${card(g, c).presence})` }));
        const j = codes.length === 1 ? 0 : g.decide[side](g, side, { title: `${self.name}: quale personaggio del mazzo segnare? (${k + 1} di ${num(p, 'n')})`, options, optional: false }, mark);
        mark(g, Math.max(0, j));
      }
    },
  },
  {
    id: 'xform_marked',
    moment: 'arrive',
    label: 'Trasforma le carte segnate in copie di questa',
    params: [],
    text: () => 'Trasforma le carte che ha segnato (nel tuo mazzo e nella tua mano) in copie di questa carta.',
    act: () => (g, self) => {
      const code = self.code;
      if (!code) return;
      const sd = g.s.sides[self.side];
      let done = 0;
      for (let i = 0; i < sd.deck.length; i++) {
        const m = deckModAt(g, self.side, i);
        if (!(m.mk ?? []).includes(code) || sd.deck[i] === code) continue;
        const t = takeFromDeck(g, self.side, i);
        insertDeckAt(g, self.side, i, code, t.c, t.p, undefined, t.x);
        done++;
      }
      for (const hc of sd.hand) {
        if (!(hc.mk ?? []).includes(code) || hc.code === code) continue;
        hc.code = code;
        delete hc.textOf;
        delete hc.muted;
        hc.mk = hc.mk!.filter((x) => x !== code);
        done++;
      }
      if (done) log(g, `{0} trasforma ${nCards(done)} in copie di sé.`, [self]);
    },
  },
  {
    id: 'deck_buff',
    moment: 'arrive',
    label: 'Cambia carte in un mazzo',
    params: [
      ...deckParams(true),
      en(
        'what',
        'Che cosa',
        o([
          ['pres_up', `+N ${W.pres}`],
          ['pres_down', `−N ${W.pres}`],
          ['cost_down', '−N Costo'],
          ['cost_up', '+N Costo'],
          ['set_pres', `${W.pres} a N`],
          ['set_cost', 'Costo a N'],
          ['steal', `ruba N ${W.pres} (le prende questa carta)`],
          ['mute', 'toglie il testo (giocate, entrano senza effetto)'],
          ['text_up', 'prende il testo di una carta a caso che costa N in più (tiene Costo e Influenza)'],
        ]),
      ),
      { ...int('n', 'N', 0, 9, 1), showIf: (p) => str(p, 'what') !== 'mute' },
      int('n2', 'Anche −N Costo (0 = no)', 0, 3, 0),
      {
        ...en('chain', 'Quando giochi quella carta', o([['no', 'niente'], ['yes', 'ripete questo effetto (con quella carta)']])),
        showIf: (p) => str(p, 'side') !== 'foe',
      },
    ],
    text: (p) => {
      const base = deckBuffText(p);
      const n2 = num(p, 'n2') > 0 && !['cost_down', 'cost_up', 'set_cost'].includes(str(p, 'what')) ? ` Anche −${num(p, 'n2')} Costo.` : '';
      const chain = str(p, 'chain') === 'yes' && str(p, 'side') !== 'foe' ? ` Quando giochi ${/^(le|tutte) /.test(deckNoun(p)) ? 'una di quelle carte' : 'quella carta'}, ripete questo effetto.` : '';
      return `${base}${n2}${chain}`;
    },
    act: (p) => (g, self) => {
      const picked = deckBuffAct(p, g, self);
      const side = deckSide(self, p);
      if (side !== self.side) return;
      const n2 = num(p, 'n2');
      const chain = str(p, 'chain') === 'yes';
      if (!n2 && !chain) return;
      const sd = g.s.sides[side];
      for (const i of picked) {
        if (i >= sd.deck.length) continue;
        if (n2 > 0 && !['cost_down', 'cost_up', 'set_cost'].includes(str(p, 'what'))) {
          const cost = card(g, sd.deck[i]).cost + deckModAt(g, side, i).c;
          changeDeckCard(g, side, i, -Math.min(n2, Math.max(0, cost)), 0);
        }
        if (chain) chainDeckCard(g, side, i, { tid: 'deck_buff', p: { ...p } });
      }
    },
  },
  {
    id: 'deck_draw',
    moment: 'arrive',
    label: 'Pesca carte scelte da un mazzo',
    params: deckParams(true).map((d) => (d.key === 'k' ? { ...int('k', 'Quante carte', 1, 6, 1), showIf: d.showIf } : d)),
    text: (p) => (str(p, 'side') === 'foe' ? `Prendi in mano ${deckNoun(p)}.` : `Peschi ${deckNoun(p)}.`),
    act: (p) => (g, self) => {
      const from = deckSide(self, p);
      // Con la mano quasi piena si pescano le prime scelte.
      const room = Math.max(0, CONFIG.handLimit - g.s.sides[self.side].hand.length);
      const idx = pickDeck(g, from, p).slice(0, room);
      // Dal basso verso l'alto, così le posizioni restano giuste.
      let got = 0;
      for (const i of idx.slice().sort((a, b) => b - a)) if (drawAt(g, self.side, i, from)) got++;
      if (got && from !== self.side) log(g, `{0} prende ${nCards(got)} dal mazzo avversario.`, [self]);
    },
  },
  {
    id: 'rerun_prev',
    moment: 'arrive',
    label: "Quando giochi la carta colpita, rifà il suo «All'arrivo»",
    params: [],
    text: () => "Quando giochi la carta colpita dall'effetto prima (in mano o nel tuo mazzo), questa carta, se è ancora in gioco, rifà il suo «All'arrivo».",
    act: () => (g, self) => {
      if (self.zone < 0 || !self.code) return;
      const sd = g.s.sides[self.side];
      const ch = { tid: '@arrive', p: { src: self.uid } };
      for (const h of g.rt.prev) {
        if (!h.code || h.uid !== undefined || h.side !== self.side) continue;
        // Appena pescata o presa in mano: è l'ultima con quel nome in mano.
        const hc = h.how === 'drawn' || h.how === 'hand_added' ? [...sd.hand].reverse().find((x) => x.code === h.code) : undefined;
        if (hc) {
          hc.chain = [...(hc.chain ?? []), ch].slice(-3);
          continue;
        }
        const i = sd.deck.indexOf(h.code);
        if (i >= 0) chainDeckCard(g, self.side, i, ch);
      }
    },
  },
  {
    id: 'deck_remove',
    moment: 'arrive',
    label: 'Toglie o sposta carte in un mazzo',
    params: [...deckParams(true), en('how', 'Che cosa ne fa', o([['exile', 'le esilia'], ['discard', 'le scarta'], ['top', 'le mette in cima'], ['bottom', 'le mette in fondo']]))],
    text: (p) => {
      const x = deckNoun(p);
      const how = str(p, 'how');
      return how === 'exile' ? `Esilia ${x}.` : how === 'discard' ? `Scarta ${x}.` : how === 'top' ? `Mette in cima ${x}.` : `Mette in fondo ${x}.`;
    },
    act: (p) => (g, self) => {
      const side = deckSide(self, p);
      const sd = g.s.sides[side];
      const idx = pickDeck(g, side, p);
      const how = str(p, 'how');
      const down = idx.slice().sort((a, b) => b - a);
      if (how === 'discard') {
        for (const i of down) discardDeckAt(g, side, i, self.side);
        return;
      }
      const taken = new Map<number, ReturnType<typeof takeFromDeck>>();
      for (const i of down) taken.set(i, takeFromDeck(g, side, i));
      const list = idx.map((i) => taken.get(i)!);
      if (how === 'exile') {
        for (const t of list) {
          sd.exiled.push(t.code);
          noteTouched(g, side, t.code);
          takeCreated(g, side, t.code);
        }
        if (list.length) log(g, `{0} esilia ${nCards(list.length)} da un mazzo.`, [self]);
        return;
      }
      // In cima (la prima scelta resta sopra) o in fondo, con le loro modifiche.
      for (const t of how === 'top' ? list.slice().reverse() : list) {
        if (how === 'top') sd.deck.unshift(t.code);
        else sd.deck.push(t.code);
        changeDeckCard(g, side, how === 'top' ? 0 : sd.deck.length - 1, t.c, t.p);
      }
      if (list.length) log(g, `{0} sposta ${nCards(list.length)} in un mazzo.`, [self]);
    },
  },
  {
    id: 'deck_copy',
    moment: 'arrive',
    label: 'Copia in mano carte di un mazzo',
    params: [...deckParams(false), int('costMod', 'Modifica al Costo', -2, 0, 0)],
    text: (p) => {
      const k = num(p, 'k');
      const c = num(p, 'costMod') < 0 ? ` (${k === 1 ? 'costa' : 'costano'} ${-num(p, 'costMod')} in meno)` : '';
      return `Aggiunge alla tua mano ${k === 1 ? 'una copia' : 'una copia ciascuna'} ${di(deckNoun(p))}${c}.`;
    },
    act: (p) => (g, self) => {
      const side = deckSide(self, p);
      const deck = g.s.sides[side].deck;
      for (const i of pickDeck(g, side, p)) addToHand(g, self.side, deck[i], { costMod: num(p, 'costMod'), created: true });
    },
  },
  {
    id: 'deck_values',
    moment: 'arrive',
    label: `Rimescola o scambia Costo e ${W.pres} nel mazzo`,
    params: [
      ...deckParams(true).map((d) =>
        d.key === 'which' ? { ...d, def: 'all' } : d.key === 'k' ? { ...int('k', 'Quante carte', 2, 6, 3), showIf: d.showIf } : d,
      ),
      en('how', 'Che cosa', o([['shuffle_cost', 'rimescola i Costi fra queste carte'], ['shuffle_pres', `rimescola l'${W.pres} fra queste carte`], ['swap', `scambia Costo e ${W.pres} di ogni carta`]])),
    ],
    text: (p) => {
      const x = di(deckNoun(p));
      return { shuffle_cost: `Rimescola i Costi ${x}.`, shuffle_pres: `Rimescola l'${W.pres} ${x}.` }[str(p, 'how')] ?? `Scambia Costo e ${W.pres} ${x}.`;
    },
    act: (p) => (g, self) => {
      const side = deckSide(self, p);
      const sd = g.s.sides[side];
      const idx = pickDeck(g, side, p);
      if (idx.length === 0) return;
      const cost = (i: number) => card(g, sd.deck[i]).cost + deckModAt(g, side, i).c;
      const pres = (i: number) => card(g, sd.deck[i]).presence + deckModAt(g, side, i).p;
      const how = str(p, 'how');
      if (how === 'swap') {
        // Il Costo resta fra 0 e 9; l'Influenza nuova è il vecchio Costo.
        for (const i of idx) {
          const c = cost(i);
          const pr = pres(i);
          changeDeckCard(g, side, i, Math.min(9, Math.max(0, pr)) - c, Math.max(0, c) - pr);
        }
      } else {
        const val = how === 'shuffle_cost' ? cost : pres;
        const vals = shuffleInPlace(g, idx.map(val));
        idx.forEach((i, j) => {
          const d = vals[j] - val(i);
          if (d !== 0) changeDeckCard(g, side, i, how === 'shuffle_cost' ? d : 0, how === 'shuffle_pres' ? d : 0);
        });
      }
      log(g, `{0} cambia ${nCards(idx.length)} di un mazzo.`, [self]);
    },
  },
  {
    id: 'hand_to_deck',
    moment: 'arrive',
    label: 'Rimette nel mazzo carte della mano',
    params: [
      ...HAND_PARAMS('first'),
      en('side', 'Di chi', o([['own', 'tua'], ['foe', "dell'avversario"]])),
      en('where', 'Dove', o([['top', 'in cima al mazzo'], ['bottom', 'in fondo al mazzo'], ['shuffle', 'in un punto a caso del mazzo']])),
      int('n', `${W.pres} in più (0 = niente)`, 0, 5, 0),
    ],
    text: (p) => {
      const foe = str(p, 'side') === 'foe';
      const h = handText(p, foe ? 'foe' : 'own');
      const m = foe ? 'suo mazzo' : 'tuo mazzo';
      const where = { bottom: `in fondo al ${m}`, shuffle: `nel ${m}, in un punto a caso` }[str(p, 'where')] ?? `in cima al ${m}`;
      const n = num(p, 'n');
      return `Mette ${h.t} ${where}${n > 0 ? `, con +${n} ${W.pres}` : ''}.`;
    },
    act: (p) => (g, self) => {
      const side = str(p, 'side') === 'foe' ? other(self.side) : self.side;
      const sd = g.s.sides[side];
      const n = num(p, 'n');
      // Alla pesca questa carta è in mano: non rimette sé stessa.
      const list = pickHandP(g, side, p, self).filter((h) => h && h.hid !== self.data.hid);
      const where = str(p, 'where');
      // In cima la prima scelta resta sopra.
      for (const hc of where === 'top' ? list.slice().reverse() : list) {
        const at = sd.hand.indexOf(hc);
        if (at < 0) continue;
        sd.hand.splice(at, 1);
        const i = where === 'top' ? 0 : where === 'bottom' ? sd.deck.length : randInt(g, sd.deck.length + 1);
        insertDeckAt(g, side, i, hc.code, hc.costMod, hc.presMod + n, hc.muted ? '' : hc.textOf, hc.extra);
        if (hc.created) noteCreated(g, side, hc.code, hc.by);
      }
      if (list.length) log(g, `{0} rimette ${nCards(list.length)} nel mazzo.`, [self]);
    },
  },
  {
    id: 'deck_swap',
    moment: 'arrive',
    label: 'Copia o scambia i mazzi',
    params: [
      en('mode', 'Che cosa', o([['copy_start', "il tuo mazzo diventa una copia del mazzo iniziale dell'avversario"], ['swap', "scambi il tuo mazzo con quello dell'avversario"]])),
      int('costMod', 'Modifica al Costo', -2, 0, 0),
    ],
    text: (p) => {
      const c = num(p, 'costMod') < 0 ? `, e le sue carte costano ${-num(p, 'costMod')} in meno` : '';
      return str(p, 'mode') === 'swap'
        ? `Scambi il tuo mazzo con quello dell'avversario${c}.`
        : `Il tuo mazzo diventa una copia mescolata del mazzo con cui l'avversario ha cominciato la partita${c}.`;
    },
    act: (p) => (g, self) => {
      const side = self.side;
      const sd = g.s.sides[side];
      const fd = g.s.sides[other(side)];
      if (str(p, 'mode') === 'swap') {
        [sd.deck, fd.deck] = [fd.deck, sd.deck];
        [sd.createdDeck, fd.createdDeck] = [fd.createdDeck, sd.createdDeck];
        [sd.createdBy, fd.createdBy] = [fd.createdBy, sd.createdBy];
        [sd.deckMods, fd.deckMods] = [fd.deckMods, sd.deckMods];
        for (const code of new Set([...sd.deck, ...fd.deck])) {
          noteTouched(g, side, code);
        }
      } else {
        const list = shuffleInPlace(g, (fd.startDeck ?? fd.deck).slice());
        sd.deck = [];
        sd.createdDeck = [];
        delete sd.createdBy;
        delete sd.deckMods;
        for (const code of list) insertDeckAt(g, side, sd.deck.length, code);
        for (const code of list) noteCreated(g, side, code);
      }
      const d = num(p, 'costMod');
      if (d < 0) for (let i = 0; i < sd.deck.length; i++) changeDeckCard(g, side, i, -Math.min(-d, Math.max(0, card(g, sd.deck[i]).cost + deckModAt(g, side, i).c)), 0);
      log(g, `{0} cambia il mazzo.`, [self]);
    },
  },
  {
    id: 'deck_xform',
    moment: 'arrive',
    label: 'Trasforma carte di un mazzo',
    params: [
      ...deckParams(true).map((d) => (d.key === 'k' ? { ...int('k', 'Quante carte', 1, 6, 1), showIf: d.showIf } : d)),
      en(
        'into',
        'In cosa',
        o([
          ['self', 'copie di questa carta'],
          ['up', 'carte a caso della riserva che costano almeno N in più'],
          ['same', 'carte a caso della riserva con lo stesso Costo'],
          ['cost', 'carte a caso della riserva di Costo N'],
          ['card', 'una carta precisa'],
          ['next', 'la loro forma successiva (le carte che ne hanno una)'],
        ]),
      ),
      { ...int('xn', 'N', 0, 5, 1), showIf: (p) => ['up', 'cost'].includes(str(p, 'into')) },
      cardParam((p) => str(p, 'into') === 'card'),
    ],
    text: (p) => {
      const one = str(p, 'which') !== 'all' && num(p, 'k') === 1;
      const n = num(p, 'xn');
      const into = {
        self: one ? 'una copia di questa carta' : 'copie di questa carta',
        up: one ? `una carta a caso della riserva che costa almeno ${n} in più` : `carte a caso della riserva che costano almeno ${n} in più`,
        same: one ? 'una carta a caso della riserva con lo stesso Costo' : 'carte a caso della riserva con lo stesso Costo',
        cost: one ? `una carta a caso della riserva di Costo ${n}` : `carte a caso della riserva di Costo ${n}`,
        card: one ? cardName(str(p, 'code')) : `copie di ${cardName(str(p, 'code'))}`,
        next: one ? 'la sua forma successiva' : 'la loro forma successiva (quelle che ne hanno una)',
      }[str(p, 'into')];
      return `Trasforma ${deckNoun(p)} in ${into}.`;
    },
    act: (p) => (g, self) => {
      const side = deckSide(self, p);
      const sd = g.s.sides[side];
      const into = str(p, 'into');
      const n = num(p, 'xn');
      let done = 0;
      // Le carte che sono già quello in cui si trasformerebbero non contano fra quelle scelte; a inizio partita
      // nemmeno questa carta, che è ancora nel mazzo.
      const same = into === 'self' ? self.code : into === 'card' ? str(p, 'code') : null;
      const mine = self.data.gs && side === self.side ? self.code : null;
      // Ogni carta cambia al suo posto: le posizioni delle altre non si muovono.
      const nextOf = (c: string) => {
        const nx = card(g, c).next;
        return nx && nx !== c && g.db.cards[nx] ? nx : null;
      };
      for (const i of pickDeck(g, side, p, (c) => c === same || c === mine || (into === 'next' && !nextOf(c)))) {
        const old = sd.deck[i];
        const c0 = card(g, old).cost;
        let code: string | null = null;
        if (into === 'next') code = nextOf(old);
        else if (into === 'self') code = self.code;
        else if (into === 'card') code = g.db.cards[str(p, 'code')] ? str(p, 'code') : null;
        else
          code = atRandom(
            g,
            g.s.pool.filter((x) => {
              const c = card(g, x).cost;
              return into === 'up' ? c >= c0 + Math.max(1, n) : into === 'same' ? c === c0 && x !== old : c === n;
            }),
          ) ?? null;
        if (!code || code === old) continue;
        const t = takeFromDeck(g, side, i);
        const made = takeCreated(g, side, old);
        insertDeckAt(g, side, i, code, t.c, t.p, undefined, t.x);
        // La forma successiva è la stessa carta: è creata solo se lo era già.
        if (into !== 'next' || made) noteCreated(g, side, code, made?.by);
        done++;
      }
      if (done) log(g, `{0} trasforma ${nCards(done)} di un mazzo.`, [self]);
    },
  },
];

// ---------- Dalla mano o dal mazzo ----------

export const HIDDEN_WHEN: Record<string, string> = {
  own_elim: 'Quando una tua carta in gioco viene eliminata',
  foe_elim: 'Quando una carta avversaria in gioco viene eliminata',
  own_play: 'Quando giochi una carta',
  own_play_fresh: 'Quando giochi una carta pescata in questo turno',
  foe_play: "Quando l'avversario gioca una carta",
  own_moved: 'Quando una tua carta viene spostata',
  own_draw: "Quando peschi un'altra carta",
  own_discard: 'Quando scarti una carta',
  foe_discard: "Quando l'avversario scarta una carta",
  own_activated: "Quando usi l'«Attiva» di una carta",
  turn_start: 'A inizio turno',
  turn_end: 'A fine turno',
  game_end: 'A fine partita, prima del conteggio',
  self_returned: 'Quando questa carta torna nella tua mano dal tabellone',
  self_gained: `Quando questa carta guadagna ${W.pres}`,
};
/** Gli inneschi con una carta in gioco (hanno un rione: «entra in quel rione»). */
const HIDDEN_UNIT = ['own_elim', 'foe_elim', 'own_play', 'own_play_fresh', 'foe_play', 'own_moved', 'own_activated'];
/** Gli inneschi con una carta da filtrare. */
export const HIDDEN_CARD = [...HIDDEN_UNIT, 'own_draw', 'own_discard', 'foe_discard'];
/** Le azioni che valgono solo per la carta in mano. */
const X_HAND_ONLY = ['steal_hand', 'discard_self', 'reroll'];
export const HIDDEN_WHERE: Record<string, string> = { hand: 'nella tua mano', deck: 'nel tuo mazzo', both: 'nella tua mano o nel tuo mazzo' };
/** Le condizioni di una carta in mano o nel mazzo: quelle della partita, più i Dadi e le carte giocate nel turno. */
const X_CONDS = CONDITIONS.filter(
  (c) =>
    c.v === 'always' ||
    HAND_CONDS.includes(c.v) ||
    isTurnCond(c.v) ||
    ['leftover', 'foe_leftover', 'spent_all', 'played_alone', 'played_2', 'played_3', 'event_turn', 'created_turn', 'herald_win'].includes(c.v),
);

/** «Quando scarti una carta con Costo 3 o più, se questa carta è nella tua mano». */
export function hiddenLabel(when: string, where: string, ef?: string, en?: number): string {
  let head = HIDDEN_WHEN[when] ?? when;
  if (ef && ef !== 'none' && HIDDEN_CARD.includes(when)) head = head.replace(/\b(carta avversaria|carta)\b/, `$1 ${filterPhrase(ef, en ?? 0, false)}`);
  return when === 'self_returned' ? head : `${head}, se questa carta è ${HIDDEN_WHERE[where] ?? HIDDEN_WHERE.both}`;
}

export function hiddenTest(when: string, g: G, side: Side, code: string, where: 'hand' | 'deck', ev: Ev, hc?: HandCard, index?: number): boolean {
  const isPlay = ev.type === 'arrived' && !!ev.played;
  switch (when) {
    case 'own_elim':
      return ev.type === 'eliminated' && ev.unit?.side === side;
    case 'foe_elim':
      return ev.type === 'eliminated' && !!ev.unit && ev.unit.side !== side;
    case 'own_play':
      return isPlay && ev.unit?.side === side;
    case 'own_play_fresh':
      return isPlay && ev.unit?.side === side && ev.unit.data.drawnTurn === g.s.turn;
    case 'foe_play':
      return isPlay && ev.unit?.side !== side;
    case 'own_moved':
      return ev.type === 'moved' && ev.unit?.side === side;
    case 'own_draw': {
      if (ev.type !== 'drawn' || ev.side !== side) return false;
      const hand = g.s.sides[side].hand;
      return !(where === 'hand' && ev.code === code && hand[hand.length - 1] === hc);
    }
    case 'own_discard':
      return ev.type === 'discarded' && ev.side === side;
    case 'foe_discard':
      return ev.type === 'discarded' && ev.side !== side;
    case 'own_activated':
      return ev.type === 'activated' && ev.side === side;
    case 'turn_start':
      return ev.type === 'turn_start';
    case 'turn_end':
      return ev.type === 'turn_end';
    case 'game_end':
      return ev.type === 'game_end';
    case 'self_returned': {
      // La carta appena tornata in mano è l'ultima della mano.
      if (ev.type !== 'returned' || ev.unit?.owner !== side || ev.unit.code !== code || where !== 'hand') return false;
      const hand = g.s.sides[side].hand;
      return hand[hand.length - 1] === hc;
    }
    case 'self_gained':
      // Proprio questa copia: in mano per hid, nel mazzo per posizione.
      if (ev.type !== 'gained' || ev.unit || ev.side !== side || ev.code !== code) return false;
      return where === 'hand' ? ev.fromWhere === 'hand' && ev.hid === hc?.hid : ev.fromWhere === 'deck' && ev.index === index;
  }
  return false;
}

/** Il rione dove entra: quello dell'evento (se c'è posto), altrimenti dove hai meno Influenza o uno a caso. */
function hiddenZone(g: G, side: Side, dest: string, ev: Ev, size: number): number | undefined {
  const free = [0, 1, 2].filter((z) => !g.s.zones[z].destroyed && freeSlots(g, side, z) >= size);
  if (free.length === 0) return undefined;
  if (dest === 'there') {
    const z = ev.type === 'moved' ? ev.to : (ev.zone ?? ev.unit?.zone);
    if (z !== undefined && free.includes(z)) return z;
    if (z !== undefined) return undefined;
  }
  if (dest === 'random') return free[Math.floor(rand(g) * free.length)];
  const b = computeBoard(g);
  return free.reduce((a, z) => (b.totals[z][side] < b.totals[a][side] ? z : a));
}

const HIDDEN_TEMPLATES: TemplateDef[] = [
  {
    id: 'x_effect',
    moment: 'hidden',
    label: 'Agisce mentre è in mano o nel mazzo',
    params: [
      en('when', 'Quando', o(Object.entries(HIDDEN_WHEN).map(([k, v]) => [k, v.replace(/^Quando /, 'quando ').replace(/^A (fine|inizio)/, 'a $1')] as [string, string]))),
      {
        ...en('where', 'Se questa carta è', o([['both', 'in mano o nel mazzo'], ['hand', 'in mano'], ['deck', 'nel mazzo']])),
        showIf: (p) => str(p, 'when') !== 'self_returned' && !X_HAND_ONLY.includes(str(p, 'what')),
      },
      en('xc', 'E se…', X_CONDS, 'always'),
      { ...en('xf', 'Solo se quella carta è…', NEXT_FILTERS, 'none'), showIf: (p) => HIDDEN_CARD.includes(str(p, 'when')) },
      { ...int('xn', 'N del filtro', 0, 12, 3), showIf: (p) => HIDDEN_CARD.includes(str(p, 'when')) && FILTER_N.includes(str(p, 'xf')) },
      en(
        'what',
        'Che cosa fa',
        o([
          ['there', 'entra in gioco dove è successo (al posto della carta eliminata)'],
          ['weakest', `entra in gioco dove hai meno ${W.pres}`],
          ['random', 'entra in gioco in un rione a caso'],
          ['boost', `prende +N ${W.pres}`],
          ['cheaper', 'costa N in meno'],
          ['pricier', 'costa N in più'],
          ['reroll', `Costo e ${W.pres} a caso fra due numeri (solo se è in mano)`],
          ['draw_self', 'dal mazzo finisce in mano'],
          ['steal_hand', `ruba N ${W.pres} alle carte nella mano avversaria (solo se è in mano)`],
          ['create', 'aggiunge alla tua mano una carta precisa (creata)'],
          ['create_rand', 'aggiunge alla tua mano un personaggio a caso, con un filtro (creato)'],
          ['discard_self', 'si scarta (solo se è in mano)'],
          ['charge', 'carica un colpo (si contano con «colpo caricato da questa carta»)'],
        ]),
      ),
      cardParam((p) => str(p, 'what') === 'create'),
      { ...en('rs', 'Fra quali carte', RANDOM_SOURCES), showIf: (p) => str(p, 'what') === 'create_rand' },
      ...RANDOM_PARAMS((p) => str(p, 'what') === 'create_rand', false),
      {
        ...en('same', `${W.pres} in più`, o([['no', 'niente'], ['yes', 'quanta ne ha guadagnata questa carta (con «quando guadagna»)']])),
        showIf: (p) => str(p, 'what') === 'create_rand',
      },
      { ...en('arrive', "Con il suo «All'arrivo»", o([['no', 'no'], ['yes', 'sì']])), showIf: (p) => ['there', 'weakest', 'random'].includes(str(p, 'what')) },
      { ...int('n', 'N', 1, 4, 1), showIf: (p) => ['boost', 'cheaper', 'pricier', 'steal_hand'].includes(str(p, 'what')) },
      { ...int('c1', 'Costo: da', 0, 9, 0), showIf: (p) => str(p, 'what') === 'reroll' },
      { ...int('c2', 'Costo: fino a', 0, 9, 3), showIf: (p) => str(p, 'what') === 'reroll' },
      { ...int('p1', `${W.pres}: da`, 0, 15, 1), showIf: (p) => str(p, 'what') === 'reroll' },
      { ...int('p2', `${W.pres}: fino a`, 0, 15, 8), showIf: (p) => str(p, 'what') === 'reroll' },
    ],
    text: (p) => {
      const when = str(p, 'when');
      const xf = str(p, 'xf');
      let head = HIDDEN_WHEN[when] ?? when;
      if (HIDDEN_CARD.includes(when) && xf && xf !== 'none') head = head.replace(/\b(carta avversaria|carta)\b/, `$1 ${filterPhrase(xf, num(p, 'xn'), false)}`);
      let what = str(p, 'what');
      if (what === 'there' && !HIDDEN_UNIT.includes(when)) what = 'weakest';
      const where = what === 'draw_self' ? 'deck' : X_HAND_ONLY.includes(what) || when === 'self_returned' ? 'hand' : str(p, 'where');
      const [c1, c2] = [num(p, 'c1'), num(p, 'c2')].sort((a, b) => a - b);
      const [p1, p2] = [num(p, 'p1'), num(p, 'p2')].sort((a, b) => a - b);
      const arrive = str(p, 'arrive') === 'yes' ? ", con il suo «All'arrivo»" : " (senza il suo «All'arrivo»)";
      const xc = str(p, 'xc');
      const cl = xc && xc !== 'always' ? condLabel(xc) : '';
      const extra = !cl ? '' : cl.startsWith('se ') ? ` e ${cl.slice(3)}` : `, ${cl}`;
      const body = {
        there: (when === 'own_elim' ? 'entra in gioco al suo posto' : 'entra in gioco in quel rione') + arrive,
        weakest: `entra in gioco nel rione dove hai meno ${W.pres}${arrive}`,
        random: `entra in gioco in un rione a caso${arrive}`,
        boost: `prende +${num(p, 'n')} ${W.pres}`,
        cheaper: `costa ${num(p, 'n')} in meno`,
        pricier: `costa ${num(p, 'n')} in più`,
        reroll: `il suo Costo diventa un numero a caso da ${c1} a ${c2} e la sua ${W.pres} un numero a caso da ${p1} a ${p2}`,
        draw_self: 'finisce nella tua mano',
        steal_hand: `ruba ${num(p, 'n')} ${W.pres}, un punto alla volta, a carte a caso nella mano avversaria`,
        create: `aggiunge alla tua mano ${cardName(str(p, 'code'))}`,
        discard_self: 'la scarti',
        charge: 'carica un colpo',
        create_rand: `aggiunge alla tua mano un personaggio a caso ${str(p, 'rs') === 'all' ? 'del catalogo' : 'della riserva'}${randomFilterText(p, false)}${str(p, 'same') === 'yes' ? `, con le ${W.pres} che ha guadagnato questa carta` : ''}`,
      }[what];
      if (when === 'self_returned') return `${head}${cl ? `, ${cl}` : ''}, ${body}.`;
      return `${head}, se questa carta è ${HIDDEN_WHERE[where]}${extra}, ${body}.`;
    },
    build: (p) => ({
      hidden: (g, side, code, where, ev, ref) => {
        const w = str(p, 'where');
        const what = str(p, 'what');
        const when = str(p, 'when');
        const handOnly = X_HAND_ONLY.includes(what) || when === 'self_returned';
        if (what === 'draw_self' ? where !== 'deck' : handOnly ? where !== 'hand' : w !== 'both' && w !== where) return;
        if (!hiddenTest(when, g, side, code, where, ev, ref.hc, ref.index)) return;
        const xf = str(p, 'xf');
        if (HIDDEN_CARD.includes(when) && xf && xf !== 'none' && !evPasses(g, ev, xf, num(p, 'xn'))) return;
        const xc = str(p, 'xc');
        if (xc && xc !== 'always' && !cond(g, pseudoUnit(side, code, card(g, code).name), xc)) return;
        const sd = g.s.sides[side];
        const n = num(p, 'n');
        if (what === 'create') {
          if (g.db.cards[str(p, 'code')]) addToHand(g, side, str(p, 'code'), { created: true });
          return;
        }
        if (what === 'discard_self') {
          if (ref.hc) discardFromHand(g, side, ref.hc.hid, side);
          return;
        }
        if (what === 'charge') {
          const ch = (sd.charges ??= {});
          ch[code] = (ch[code] ?? 0) + 1;
          return;
        }
        if (what === 'create_rand') {
          const c = atRandom(g, randomCodes(g, pseudoUnit(side, code, card(g, code).name), p, true));
          const amt = str(p, 'same') === 'yes' && ev?.type === 'gained' ? (ev.amount ?? 0) : 0;
          if (c) addToHand(g, side, c, { created: true, presMod: amt });
          return;
        }
        if (what === 'boost' || what === 'cheaper' || what === 'pricier') {
          if (where === 'hand' && ref.hc) {
            if (what === 'boost') boostHand(g, side, ref.hc, n);
            else ref.hc.costMod += what === 'pricier' ? n : -n;
          } else if (ref.index !== undefined) changeDeckCard(g, side, ref.index, what === 'cheaper' ? -n : what === 'pricier' ? n : 0, what === 'boost' ? n : 0);
          return;
        }
        if (what === 'reroll') {
          // Costo e Influenza nuovi, presi a caso negli intervalli scelti (le modifiche di prima si perdono).
          if (where !== 'hand' || !ref.hc) return;
          const c = card(g, code);
          const [c1, c2] = [num(p, 'c1'), num(p, 'c2')].sort((a, b) => a - b);
          const [p1, p2] = [num(p, 'p1'), num(p, 'p2')].sort((a, b) => a - b);
          ref.hc.costMod = c1 + Math.floor(rand(g) * (c2 - c1 + 1)) - c.cost;
          ref.hc.presMod = p1 + Math.floor(rand(g) * (p2 - p1 + 1)) - c.presence;
          return;
        }
        if (what === 'draw_self') {
          if (ref.index !== undefined) drawAt(g, side, ref.index);
          return;
        }
        if (what === 'steal_hand') {
          if (where !== 'hand' || !ref.hc) return;
          const fhand = g.s.sides[other(side)].hand;
          for (let i = 0; i < n; i++) {
            const hc = atRandom(g, fhand.filter((h) => card(g, h.code).presence + h.presMod > 0));
            if (!hc) break;
            hc.presMod--;
            ref.hc.presMod++;
          }
          return;
        }
        const z = hiddenZone(g, side, what === 'there' && !HIDDEN_UNIT.includes(when) ? 'weakest' : what, ev, sizeOfCode(g, code));
        if (z === undefined) return;
        let presMod = 0;
        let created = false;
        let by: number | undefined;
        let extra: string[] | undefined;
        if (where === 'hand' && ref.hc) {
          const i = sd.hand.indexOf(ref.hc);
          if (i < 0) return;
          sd.hand.splice(i, 1);
          presMod = ref.hc.presMod;
          created = !!ref.hc.created;
          by = ref.hc.by;
          extra = ref.hc.extra;
        } else if (ref.index !== undefined) {
          const t = takeFromDeck(g, side, ref.index);
          presMod = t.p;
          extra = t.x;
          const made = takeCreated(g, side, code);
          created = !!made;
          by = made?.by;
        } else return;
        log(g, `${card(g, code).name} esce ${where === 'hand' ? 'dalla mano' : 'dal mazzo'}.`, undefined, side);
        putIntoPlay(g, side, z, code, str(p, 'arrive') === 'yes', { presMod, created, by, extra });
      },
    }),
  },
];

// ---------- Carte in mano bloccate e regole finché è in gioco ----------

const RULE_TEMPLATES: TemplateDef[] = [
  {
    id: 'hand_mute',
    moment: 'arrive',
    label: "Toglie l'effetto a carte in mano",
    params: [...HAND_PARAMS('all'), en('side', 'Di chi', o([['foe', "dell'avversario"], ['own', 'tua'], ['both', 'di ogni giocatore (ognuno nella sua mano)']]))],
    text: (p) => {
      const side = str(p, 'side');
      const h = handText(p, side === 'foe' ? 'foe' : 'own');
      const who = side === 'both' ? h.t.replace(/ nella tua mano$/, ' nella mano di ogni giocatore') : h.t;
      return `${cap1(who)} ${h.pl ? 'perdono' : 'perde'} l'effetto.`;
    },
    act: (p) => (g, self) => {
      const sides: Side[] = str(p, 'side') === 'both' ? [self.side, other(self.side)] : [str(p, 'side') === 'own' ? self.side : other(self.side)];
      for (const side of sides) for (const hc of pickHandP(g, side, p, self)) hc.muted = true;
    },
  },
  {
    id: 'hand_text',
    moment: 'arrive',
    label: 'Cambia il testo di carte in mano',
    params: [
      ...HAND_PARAMS('all').map((d) => (d.key === 'which' ? en('which', 'Quali', [...HAND_WHICH, { v: 'self', label: 'questa carta (quando è in mano: per «Alla pesca»)' }], 'all') : d)),
      { ...en('side', 'Di chi', o([['own', 'tua'], ['foe', "dell'avversario"], ['both', 'di ogni giocatore (ognuno nella sua mano)']])), showIf: (p) => str(p, 'which') !== 'self' },
      en('into', 'Con quale testo', TEXT_INTO),
      cardParam((p) => str(p, 'into') === 'card'),
    ],
    text: (p) => {
      if (str(p, 'which') === 'self') return `Sostituisce il testo di questa carta con ${textIntoText(p, false)}.`;
      const side = str(p, 'side');
      const h = handText(p, side === 'foe' ? 'foe' : 'own');
      const who = side === 'both' ? h.t.replace(/ nella tua mano$/, ' nella mano di ogni giocatore') : h.t;
      return `Sostituisce il testo ${di(who)} con ${textIntoText(p, h.pl)}.`;
    },
    act: (p) => (g, self) => {
      const sides: Side[] = str(p, 'side') === 'both' ? [self.side, other(self.side)] : [str(p, 'side') === 'foe' ? other(self.side) : self.side];
      const mine = str(p, 'which') === 'self';
      for (const side of mine ? [self.side] : sides)
        for (const hc of mine ? g.s.sides[side].hand.filter((h) => h.hid === self.data.hid) : pickHandP(g, side, p, self)) {
          const code = textIntoCode(g, self, p, hc.code);
          if (!code) continue;
          if (code === hc.code) delete hc.textOf;
          else hc.textOf = code;
          delete hc.muted;
        }
    },
  },
  {
    id: 'hand_lock',
    moment: 'arrive',
    label: 'Blocca carte in mano per il prossimo turno',
    params: [...HAND_PARAMS(), en('side', 'Di chi', o([['foe', "dell'avversario"], ['own', 'tua']]))],
    text: (p) => {
      const h = handText(p, str(p, 'side') === 'own' ? 'own' : 'foe');
      return `${cap1(h.t)} non ${h.pl ? 'si possono' : 'si può'} giocare nel prossimo turno.`;
    },
    act: (p) => (g, self) => {
      const side = str(p, 'side') === 'own' ? self.side : other(self.side);
      for (const hc of pickHandP(g, side, p, self)) hc.lockedTurn = g.s.turn + 1;
    },
  },
  {
    id: 'cost_next',
    moment: 'arrive',
    label: 'Cambia i Costi per un turno',
    params: [
      en('who', 'Per chi', o([['own', 'per te'], ['foe', "per l'avversario"], ['both', 'per tutti e due']])),
      en('mode', 'Come', o([['delta', 'N in più o in meno'], ['cap', 'al massimo N']])),
      { ...int('delta', 'Di quanto', -3, 3, -1), showIf: (p) => str(p, 'mode') !== 'cap' },
      { ...int('cap', 'Costo massimo', 0, 6, 3), showIf: (p) => str(p, 'mode') === 'cap' },
      en('scope', 'Dove', o([['anywhere', 'ovunque'], ['here', 'qui']])),
      en('when', 'Quando', o([['next', 'nel prossimo turno'], ['now', 'in questo turno']])),
      en('nf', 'Solo carte…', NEXT_FILTERS, 'none'),
      { ...int('nn', 'N del filtro', 0, 12, 3), showIf: (p) => FILTER_N.includes(str(p, 'nf')) },
    ],
    text: (p) => {
      const nf = str(p, 'nf');
      const f = nf && nf !== 'none' ? ` ${filterPhrase(nf, num(p, 'nn'), true)}` : '';
      const where = str(p, 'scope') === 'here' ? ' qui' : '';
      const who = str(p, 'who');
      const subj = who === 'both' ? `tutte le carte${f} giocate${where}` : `le carte${f} che ${who === 'foe' ? "l'avversario gioca" : 'giochi'}${where}`;
      const d = num(p, 'delta');
      const what = str(p, 'mode') === 'cap' ? `costano al massimo ${num(p, 'cap')}` : `costano ${Math.abs(d)} ${d < 0 ? 'in meno' : 'in più'}`;
      return `${str(p, 'when') === 'now' ? 'In questo turno' : 'Nel prossimo turno'} ${subj} ${what}.`;
    },
    act: (p) => (g, self) => {
      const t = str(p, 'when') === 'now' ? g.s.turn : g.s.turn + 1;
      const who = str(p, 'who');
      const nf = str(p, 'nf');
      addMark(g, {
        kind: 'cost',
        side: who === 'both' ? null : who === 'foe' ? other(self.side) : self.side,
        zone: str(p, 'scope') === 'here' ? self.zone : undefined,
        from: t,
        until: t,
        ...(str(p, 'mode') === 'cap' ? { maxCost: num(p, 'cap') } : { amount: num(p, 'delta') }),
        ...(nf && nf !== 'none' ? { filter: nf, fn: num(p, 'nn') } : {}),
      });
    },
  },
  {
    id: 'o_force',
    moment: 'ongoing',
    label: 'Obbliga le giocate finché è in gioco',
    params: [
      en(
        'mode',
        'Come',
        o([
          ['first', 'la prima carta di ogni turno la gioca il caso'],
          ['random', 'tutte le carte le gioca il caso'],
          ['must', 'bisogna giocare almeno una carta'],
          ['elsewhere', `la prima carta va in un altro ${W.zone}`],
        ]),
      ),
      en('who', 'Per chi', o([['own', 'per te'], ['foe', "per l'avversario"], ['all', 'per tutti e due']])),
    ],
    text: (p) => O_FORCE_TEXT[str(p, 'who')]?.[str(p, 'mode')] ?? '',
    build: (p) => {
      const mode = str(p, 'mode') as ForceMode;
      const w = str(p, 'who');
      return { forces: (_g, self, side) => (w === 'all' || (w === 'foe' ? side !== self.side : side === self.side) ? [mode] : null) };
    },
  },
  {
    id: 'o_rule',
    moment: 'ongoing',
    label: 'Regola finché è in gioco',
    params: [
      en(
        'mode',
        'Quale regola',
        o([
          ['no_play_here', 'qui nessuno può più giocare carte'],
          ['no_enter', 'le carte entrano in gioco solo giocandole'],
          ['cost_lock', 'i tuoi Costi non salgono, quelli avversari non scendono'],
          ['pin_foe_here', 'le carte avversarie qui non si spostano'],
          ['no_arrive_here', "qui non scattano gli «All'arrivo» delle altre carte"],
          ['first_here', 'la prima carta di ogni turno va giocata qui'],
          ['one_play', 'si gioca al massimo N carte per turno'],
          ['free_play', 'nessun effetto ti chiude un rione'],
          ['move_only_here', 'qui si entra e si esce solo spostandosi'],
          ['free_self', 'questa carta si gioca e si sposta ovunque'],
          ['split_total', `la tua ${W.pres} totale si divide in parti uguali fra i rioni`],
          ['amp_self', `gli aumenti di ${W.pres} di questa carta valgono doppio`],
          ['amp_own', `gli aumenti di ${W.pres} delle tue altre carte valgono doppio`],
          ['amp_foe', `le riduzioni di ${W.pres} alle carte avversarie valgono doppio`],
          ['no_add_hand', 'nessuno può aggiungere carte alla mano, tranne pescandole'],
        ]),
      ),
      {
        ...en('who', 'Per chi', o([['all', 'per tutti'], ['foe', "solo per l'avversario"]])),
        showIf: (p) => ['no_enter', 'no_arrive_here', 'first_here'].includes(str(p, 'mode')),
      },
      { ...en('lw', 'Per chi', o([['own', 'per te'], ['foe', "per l'avversario"], ['all', 'per tutti']])), showIf: (p) => str(p, 'mode') === 'one_play' },
      { ...int('lim', 'Quante carte al massimo', 1, 3, 1), showIf: (p) => str(p, 'mode') === 'one_play' },
    ],
    text: (p) => {
      switch (str(p, 'mode')) {
        case 'no_play_here':
          return 'Nessuno può più giocare carte qui.';
        case 'no_enter':
          return str(p, 'who') === 'foe'
            ? "Le carte dell'avversario entrano in gioco solo se giocate dalla mano (niente pedine né carte messe in gioco dagli effetti)."
            : 'Le carte entrano in gioco solo se giocate dalla mano (niente pedine né carte messe in gioco dagli effetti).';
        case 'cost_lock':
          return 'Il Costo delle tue carte non può salire e quello delle carte avversarie non può scendere.';
        case 'pin_foe_here':
          return "Le carte avversarie qui non possono essere spostate, neanche dall'avversario.";
        case 'no_arrive_here':
          return str(p, 'who') === 'foe'
            ? "Qui non scattano gli «All'arrivo» delle carte avversarie, né i loro Eventi giocati qui."
            : "Qui non scattano gli «All'arrivo» delle altre carte, né gli Eventi giocati qui.";
        case 'first_here':
          return str(p, 'who') === 'foe'
            ? "L'avversario deve giocare qui la prima carta di ogni turno, se può."
            : 'Ogni giocatore deve giocare qui la prima carta di ogni turno, se può.';
        case 'one_play': {
          const n = Math.max(1, num(p, 'lim'));
          const what = `al massimo ${n === 1 ? 'una carta' : `${n} carte`} per turno`;
          const lw = str(p, 'lw');
          return lw === 'foe' ? `L'avversario può giocare ${what}.` : lw === 'all' ? `Ogni giocatore può giocare ${what}.` : `Puoi giocare ${what}.`;
        }
        case 'free_play':
          return 'Nessun effetto può impedirti di giocare le tue carte in un rione: bastano i posti liberi.';
        case 'free_self':
          return 'Questa carta si può giocare e spostare anche dove un effetto lo vieta (rioni chiusi o bloccati): bastano i posti liberi.';
        case 'split_total':
          return `La tua ${W.pres} totale si divide in parti uguali fra i rioni (quella che avanza va prima al centro).`;
        case 'amp_self':
          return `Gli aumenti di ${W.pres} di questa carta valgono doppio (anche quelli dei «Sempre»).`;
        case 'amp_own':
          return `Gli aumenti di ${W.pres} delle tue altre carte valgono doppio (anche quelli dei «Sempre»).`;
        case 'amp_foe':
          return `Le riduzioni di ${W.pres} alle carte avversarie valgono doppio (anche quelle dei «Sempre»).`;
        case 'no_add_hand':
          return 'Nessun giocatore può aggiungere carte alla propria mano, tranne pescandole dai mazzi (niente carte create in mano, né carte che tornano in mano).';
        case 'move_only_here':
          return 'Qui le carte entrano ed escono solo spostandosi: nessuno può giocarle qui, niente arriva qui in altro modo e niente le elimina, le rimanda in mano o le fa cambiare lato.';
      }
      return '';
    },
    build: (p) => {
      switch (str(p, 'mode')) {
        case 'no_play_here':
          return { playRule: (_g, self, _side, zone) => (zone === self.zone ? { blocked: true } : null) };
        case 'no_enter':
          return { blocksEnter: (_g, self, side) => str(p, 'who') !== 'foe' || side !== self.side };
        case 'cost_lock':
          return { playRule: (_g, self, side) => (side === self.side ? { costCeil: true } : { costFloor: true }) };
        case 'pin_foe_here':
          return { pins: (_g, self, u) => u.side !== self.side && u.zone === self.zone };
        case 'no_arrive_here': {
          const foeOnly = str(p, 'who') === 'foe';
          return { stopsArrive: (_g, self, u) => u !== self && u.zone === self.zone && (!foeOnly || u.side !== self.side) };
        }
        case 'first_here': {
          const foeOnly = str(p, 'who') === 'foe';
          return { firstHere: (_g, self, side) => !foeOnly || side !== self.side };
        }
        case 'one_play': {
          const n = Math.max(1, num(p, 'lim'));
          const lw = str(p, 'lw');
          return { playLimit: (_g, self, side) => (lw === 'all' || (lw === 'foe' ? side !== self.side : side === self.side) ? n : null) };
        }
        case 'free_play':
          return { freePlay: (_g, self, side) => side === self.side };
        case 'free_self':
          return { freeSelf: true };
        case 'split_total':
          return { splitTotal: true };
        case 'amp_self':
          return { amplify: 'self_gain' as const };
        case 'amp_own':
          return { amplify: 'own_gain' as const };
        case 'amp_foe':
          return { amplify: 'foe_loss' as const };
        case 'no_add_hand':
          return { handLock: true };
        case 'move_only_here':
          return {
            playRule: (_g, self, _side, zone) => (zone === self.zone ? { blocked: true } : null),
            blocksEnter: (_g, self, _side, zone) => zone === self.zone,
            anchors: (_g, self, u) => u.zone === self.zone,
          };
      }
      return {};
    },
  },
];

// ---------- Rioni scambiati, Influenza invertita, Costi ridotti il doppio ----------

const LAST_TEMPLATES: TemplateDef[] = [
  {
    id: 'zones_swap',
    moment: 'arrive',
    label: 'Scambia di posto due rioni',
    params: [en('which', 'Quali', o([['others', 'gli altri due rioni'], ['here', 'questo rione e un altro a caso']])), COND()],
    text: (p) => {
      const pre = condPrefix(str(p, 'cond'));
      const what = str(p, 'which') === 'here' ? 'questo rione e un altro rione a caso' : 'gli altri due rioni';
      return `${pre}${pre ? 'scambia' : 'Scambia'} di posto ${what}, con le loro carte e i loro ${W.threats}.`;
    },
    act: (p) => (g, self) => {
      if (!cond(g, self, str(p, 'cond')) || self.zone < 0) return;
      const others = [0, 1, 2].filter((z) => z !== self.zone);
      if (str(p, 'which') === 'here') {
        const z = atRandom(g, others);
        if (z !== undefined) swapZones(g, self.zone, z);
      } else swapZones(g, others[0], others[1]);
    },
  },
  {
    id: 'invert_pres',
    moment: 'arrive',
    label: `Inverte l'${W.pres}`,
    params: [
      en('target', 'A chi', [{ v: 'low_all', label: `le altre carte con meno ${W.pres} qui (tutte quelle a pari merito)` }, { v: 'self', label: 'questa carta' }, ...TARGETS_ANY_ONE], 'low_all'),
      COND(),
    ],
    text: (p) => {
      const pre = condPrefix(str(p, 'cond'));
      const who = str(p, 'target') === 'low_all' ? `delle altre carte con meno ${W.pres} qui (tutte quelle a pari merito)` : di(TL(p.target));
      return `${pre}${pre ? 'inverte' : 'Inverte'} l'${W.pres} ${who}: se è positiva diventa negativa, e viceversa.`;
    },
    act: (p) => (g, self, ev) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      // L'Influenza di quel momento cambia segno: da +3 a −3 (e da −3 a +3). Una carta invertita può scendere sotto 0.
      const flip = (gx: G, by: Side, t: Unit) => {
        const now = presenceOf(gx, t);
        if (now === 0 || !inPlay(gx, t)) return;
        const had = t.data.neg;
        t.data.neg = 1;
        if (changePresence(gx, t, -2 * now, by) === 0 && !had) delete t.data.neg;
      };
      if (str(p, 'target') !== 'low_all') return void forTargets(g, self, str(p, 'target'), ev, (gx, s, t) => flip(gx, s.side, t), `a chi invertire l'${W.pres}?`);
      if (!inPlay(g, self)) return;
      const b = computeBoard(g);
      const pool = unitsIn(g, self.zone).filter((u) => u !== self);
      if (pool.length === 0) return;
      const min = Math.min(...pool.map((u) => b.pres.get(u.uid) ?? 0));
      for (const t of pool.filter((u) => (b.pres.get(u.uid) ?? 0) === min)) flip(g, self.side, t);
    },
  },
  {
    id: 'h_cut_double',
    moment: 'hand',
    label: 'Le riduzioni di Costo valgono doppio',
    params: [],
    text: () => 'Le riduzioni di Costo di questa carta valgono doppio.',
    build: () => ({ handCost: (_g, _side, hc) => Math.min(0, hc.costMod) }),
  },
];

// ---------- Il lancio del dado ----------

/** Come si lancia: il testo sulla carta e il risultato più alto che può uscire. */
const ROLL_HOW: Record<string, { label: string; text: string; max: number }> = {
  one: { label: 'un dado', text: 'Lancia un dado', max: 6 },
  best: { label: 'due dadi, conta il più alto', text: 'Lancia due dadi: conta il più alto', max: 6 },
  worst: { label: 'due dadi, conta il più basso', text: 'Lancia due dadi: conta il più basso', max: 6 },
  sum: { label: 'due dadi, si sommano', text: 'Lancia due dadi e somma i risultati', max: 12 },
  again1: { label: 'un dado: se esce 1, si rilancia (una volta)', text: 'Lancia un dado (se esce 1, lo rilancia una volta)', max: 6 },
  again3: { label: 'un dado: se esce 3 o meno, si rilancia (una volta)', text: 'Lancia un dado (se esce 3 o meno, lo rilancia una volta)', max: 6 },
  ask: { label: 'un dado: puoi rilanciarlo una volta', text: 'Lancia un dado (puoi rilanciarlo una volta)', max: 6 },
};

/** Il risultato più alto di un effetto «Lancia un dado»; ripetuto più volte, i risultati si sommano. */
export function rollMax(p: P): number {
  return pickKey(p, 'each') && pickKey(p, 'each') !== 'none' ? Infinity : (ROLL_HOW[str(p, 'how')] ?? ROLL_HOW.one).max;
}

const ROLL_TEMPLATES: TemplateDef[] = [
  {
    id: 'roll',
    moment: 'arrive',
    label: 'Lancia un dado (gli effetti legati ne usano il risultato)',
    params: [en('how', 'Come', Object.entries(ROLL_HOW).map(([v, x]) => ({ v, label: x.label })), 'one')],
    text: (p) => `${(ROLL_HOW[str(p, 'how')] ?? ROLL_HOW.one).text}.`,
    act: (p) => (g, self) => {
      const how = str(p, 'how');
      const a = dieFace(g);
      if (how === 'best' || how === 'worst' || how === 'sum') {
        const b = dieFace(g);
        const v = how === 'sum' ? a + b : how === 'best' ? Math.max(a, b) : Math.min(a, b);
        rolled(g, self, v, `lancia due dadi, ${a} e ${b}: ${how === 'sum' ? 'in tutto' : 'conta il'} ${v}.`);
        return;
      }
      const again = (g2: G, s2: Unit) => {
        const b = dieFace(g2);
        rolled(g2, s2, b, `lancia il dado: ${a}. Lo rilancia: ${b}.`);
      };
      if (how === 'ask') {
        const rest = g.rt.rest;
        const idx = g.decide[self.side](
          g,
          self.side,
          { title: `${self.name}: è uscito ${a}. Vuoi rilanciare?`, options: [{ label: `Tieni il ${a}` }, { label: 'Rilancia' }], optional: false },
          (g2, i) => {
            // Il bot guarda anche che cosa farebbero dopo gli effetti legati, con quel risultato.
            const s2 = findUnit(g2, self.uid) ?? structuredClone(self);
            if (i === 1) again(g2, s2);
            else rolled(g2, s2, a);
            rest?.(g2);
          },
        );
        if (idx === 1) return again(g, self);
      } else if (a <= (how === 'again1' ? 1 : how === 'again3' ? 3 : 0)) return again(g, self);
      rolled(g, self, a);
    },
  },
];

// ---------- Affinità e talenti ----------

const ABILITY_OPTS: [string, string][] = ABILITIES.map((a) => [a, ABILITY_NAMES[a]]);
/** Quanti talenti può chiedere al massimo un Imprevisto cambiato da un effetto. */
const MAX_ASKED = 4;
const AFF_WHO: Record<string, { label: string; text: string; test: (self: Unit, u: Unit) => boolean }> = {
  self: { label: 'questa carta', text: 'di questa carta', test: (s, u) => u === s },
  own_here: { label: 'le tue carte qui (anche questa)', text: 'delle tue carte qui', test: (s, u) => u.side === s.side && u.zone === s.zone },
  own_all: { label: 'tutte le tue carte (anche questa)', text: 'di tutte le tue carte', test: (s, u) => u.side === s.side },
  foe_here: { label: 'le carte avversarie qui', text: 'delle carte avversarie qui', test: (s, u) => u.side !== s.side && u.zone === s.zone },
  foe_all: { label: 'tutte le carte avversarie', text: 'di tutte le carte avversarie', test: (s, u) => u.side !== s.side },
};

const AFFINITY_TEMPLATES: TemplateDef[] = [
  {
    id: 'ability',
    moment: 'arrive',
    label: 'Dà o toglie un talento',
    params: [
      en('target', 'A chi', [...TARGETS_OWN, ...targetOpts([...T_FOE_ONE, ...T_FOE_GROUP]), ...targetOpts(['all_here', 'all_any'])], 'own_random_here'),
      en('ab', 'Quale talento', o([...ABILITY_OPTS, ['asked', `tutti quelli chiesti dall'${W.threat} del suo rione`]]), 'str'),
      en('dir', 'Che cosa fa', o([['up', 'lo dà'], ['down', 'lo toglie']])),
      KEEP(),
    ],
    text: (p) => {
      const down = str(p, 'dir') === 'down';
      if (isWhile(p)) {
        const t = TL(p.target);
        const pl = /^(le|tutte|i|gli|\d+) /.test(t);
        const what = str(p, 'ab') === 'asked' ? `i talenti chiesti dall'${W.threat} ${pl ? 'del loro' : 'del suo'} rione` : `il talento ${ABILITY_NAMES[str(p, 'ab') as Ability]}`;
        return `${keepPrefix(p)}${t} ${down ? (pl ? 'perdono' : 'perde') : pl ? 'hanno' : 'ha'} ${what}.`;
      }
      const verb = down ? 'Toglie' : 'Dà';
      const who = a_(TL(p.target));
      return str(p, 'ab') === 'asked'
        ? `${verb} ${who} i talenti chiesti dall'${W.threat} ${/^(alle|a tutte|a \d)/.test(who) ? 'del loro' : 'del suo'} rione.`
        : `${verb} il talento ${ABILITY_NAMES[str(p, 'ab') as Ability]} ${who}.`;
    },
    act: (p) => (g, self, ev) => {
      const on = str(p, 'dir') !== 'down';
      const ab = str(p, 'ab');
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, _s, t) => {
          // «Tutti quelli chiesti»: solo se l'Imprevisto del rione della carta è già scoperto.
          const list = ab === 'asked' ? (g.s.revealed[t.zone] ? g.s.threats[t.zone].abilities : []) : [ab as Ability];
          if (isWhile(p)) {
            for (const a of list) if (t.code && hasTalent(g, t, a) !== on) holdOn(g, t, { by: _s.uid, n: on ? 1 : -1, c: whileKey(p), k: `tal:${a}` }, `{0} ${on ? 'ha' : 'perde'} il talento ${ABILITY_NAMES[a]}`);
            return;
          }
          const done = list.filter((a) => setTalent(g, t, a, on)).map((a) => ABILITY_NAMES[a]);
          if (done.length) log(g, `{0} ${on ? 'ottiene' : 'perde'} ${done.length > 1 ? 'i talenti' : 'il talento'} ${done.join(', ')}.`, [t]);
        },
        str(p, 'dir') === 'down' ? 'a quale carta togliere il talento?' : 'a quale carta dare il talento?',
      );
    },
  },
  {
    id: 'threat_ask',
    moment: 'arrive',
    label: `Cambia i talenti chiesti da un ${W.threat}`,
    params: [
      en('where', `Quale ${W.threat}`, o([['here', 'di questo rione (se è scoperto)'], ['other', 'di un altro rione a caso (fra gli scoperti)'], ['all', 'di ogni rione (fra gli scoperti)']])),
      en('mode', 'Come', o([['add', `chiede anche questo talento (al massimo ${MAX_ASKED} in tutto)`], ['only', 'chiede solo questo talento'], ['drop', 'non chiede più questo talento']])),
      en('ab', 'Quale talento', o([...ABILITY_OPTS, ['best', 'il primo talento di questa carta']]), 'str'),
    ],
    text: (p) => {
      const who = { here: `L'${W.threat} di questo rione`, other: `L'${W.threat} di un altro rione a caso (fra quelli scoperti)`, all: `Ogni ${W.threat} scoperto` }[str(p, 'where')]!;
      const verb = { add: 'chiede anche', only: 'chiede solo', drop: 'non chiede più' }[str(p, 'mode')]!;
      const ab = str(p, 'ab') === 'best' ? 'il primo talento di questa carta' : ABILITY_NAMES[str(p, 'ab') as Ability];
      return `${who} ${verb} ${ab}${str(p, 'where') === 'here' ? ', se è scoperto' : ''}.`;
    },
    act: (p) => (g, self) => {
      const ab = str(p, 'ab') === 'best' ? mainTalent(g, self) : (str(p, 'ab') as Ability);
      if (!ab) return;
      const mode = str(p, 'mode');
      const next = (now: Ability[]): Ability[] =>
        mode === 'only' ? [ab] : mode === 'drop' ? now.filter((a) => a !== ab) : now.includes(ab) || now.length >= MAX_ASKED ? now : [...now, ab];
      const s = g.s;
      const open = [0, 1, 2].filter((z) => s.revealed[z] && !s.zones[z].destroyed && next(s.threats[z].abilities).join() !== s.threats[z].abilities.join());
      const where = str(p, 'where');
      const other = where === 'other' ? atRandom(g, open.filter((z) => z !== self.zone)) : undefined;
      for (const z of where === 'all' ? open : open.filter((z) => z === (where === 'other' ? other : self.zone))) {
        // Una copia: l'Imprevisto del catalogo non cambia.
        s.threats[z] = { ...s.threats[z], abilities: next(s.threats[z].abilities) };
        const list = s.threats[z].abilities.map((a) => ABILITY_NAMES[a]).join(', ');
        log(g, `L'${W.threat} del ${zoneName(z)} ora ${list ? `chiede: ${list}` : 'non chiede nessun talento'}.`);
      }
    },
  },
  {
    id: 'o_affinity',
    moment: 'ongoing',
    label: "L'affinità vale doppio, o non conta",
    params: [
      en('who', 'Di chi', Object.entries(AFF_WHO).map(([v, x]) => ({ v, label: x.label })), 'own_here'),
      en('mode', 'Come', o([['double', 'vale doppio'], ['none', 'non conta']])),
    ],
    text: (p) => {
      const who = AFF_WHO[str(p, 'who')]?.text ?? '';
      return str(p, 'mode') === 'none' ? `L'affinità ${who} non conta.` : `L'affinità ${who} vale doppio (fino a +${CONFIG.affinity.max * 2}).`;
    },
    build: (p) => ({
      affinity: (_g, self, u) => (AFF_WHO[str(p, 'who')]?.test(self, u) ? (str(p, 'mode') === 'none' ? 0 : 2) : undefined),
    }),
  },
];

// ---------- Carte GIGANTI, che si rigenerano, che ottengono abilità… ----------

/** Il testo di una carta diviso per momento: il prefisso dice quale parte (vedi `extra` di una carta in gioco). */
export const PART_OF: Record<string, (e: EffectSpec) => boolean> = {
  S: (e) => TEMPLATES[e.template]?.moment === 'ongoing',
  E: (e) => specMoment(e) === 'endTurn',
  A: (e) => specMoment(e) === 'arrive' && !e.after,
  I: (e) => specMoment(e) === 'startTurn' && !e.after,
  // Con l'Obiettivo vengono anche i suoi effetti «solo dopo l'obiettivo».
  O: (e) => specMoment(e) === 'objective' || e.after === 'objective',
  V: (e) => specMoment(e) === 'activate' && !e.after,
};
/** Le sei abilità che una carta può ottenere a caso. */
const GAINED: [string, string][] = [
  ['S', '«Sempre»'],
  ['I', '«A inizio turno»'],
  ['E', '«A fine turno»'],
  ['O', '«Obiettivo»'],
  ['A', "«All'arrivo»"],
  ['V', '«Attiva»'],
];
/** Il nome di ogni parte di testo, per le etichette di una carta che ne ha preso solo una. */
export const PART_NAMES: Record<string, string> = Object.fromEntries(GAINED);
/** Una carta che continua a ottenere abilità non ne tiene più di così. */
const MAX_ABILITIES = 8;
const PARTS = new WeakMap<Db, Record<string, string[]>>();
/** Le carte del catalogo (non gli Eventi) che hanno quella parte di testo: si cercano una volta sola per partita. */
function withPart(g: G, k: string): string[] {
  let all = PARTS.get(g.db);
  if (!all) PARTS.set(g.db, (all = {}));
  return (all[k] ??= Object.values(g.db.cards)
    .filter((c) => {
      if (c.kind === 'event' || c.only) return false;
      // Diventare GIGANTE o intoccabile per caso cambierebbe i posti e le regole di chi la riceve: queste carte restano fuori.
      if (k === 'S' && (g.db.fx[c.code]?.large || g.db.fx[c.code]?.untouchable)) return false;
      return c.effects.some((e) => PART_OF[k](e) && (k !== 'O' || !e.after));
    })
    .map((c) => c.code));
}

type PileName = 'eliminated' | 'exiled' | 'discard';
/** Toglie una copia di questa carta dalla pila dov'è finita. Restituisce come rimetterla a posto, o null se non c'è. */
function fromPiles(g: G, side: Side, code: string, order: PileName[]): (() => void) | null {
  const sd = g.s.sides[side];
  for (const k of order) {
    const i = sd[k].lastIndexOf(code);
    if (i < 0) continue;
    sd[k].splice(i, 1);
    return () => void sd[k].splice(i, 0, code);
  }
  return null;
}
/** L'Influenza che questa carta aveva quando è uscita dal gioco (o quella che ha adesso). */
const hadPres = (g: G, self: Unit, ev?: Ev) =>
  g.s.units.includes(self) ? presenceOf(g, self) : ev?.unit?.uid === self.uid && ev.pres !== undefined ? ev.pres : self.base + self.bonus;

/** Dove vale una regola di rione. */
const RULE_WHERE: [string, string, string][] = [
  ['here', 'in questo rione', 'questo rione vale'],
  ['left', 'nel rione a sinistra', 'il rione a sinistra vale'],
  ['right', 'nel rione a destra', 'il rione a destra vale'],
  ['neighbors', 'nei rioni vicini', 'i rioni vicini valgono'],
  ['others', 'negli altri rioni', 'gli altri rioni valgono'],
  ['all', 'in ogni rione', 'ogni rione vale'],
];

const NEW_TEMPLATES: TemplateDef[] = [
  {
    id: 'shield',
    moment: 'arrive',
    label: 'Dà uno Scudo (assorbe la prossima perdita)',
    params: [en('target', 'A chi', TARGETS_OWN, 'self'), int('n', 'Quanti Scudi', 1, 3, 1), COND()],
    text: (p) => {
      const pre = condPrefix(str(p, 'cond'));
      const n = num(p, 'n');
      const t = str(p, 'target');
      const plural = /^(le|tutte|i|gli|\d+) /.test(TL(t));
      const what = n === 1 ? (pre ? 'uno Scudo' : 'Uno Scudo') : `${n} Scudi`;
      return `${pre}${what} ${a_(TL(t))}: ${n === 1 ? 'la prossima volta' : `le prossime ${n} volte`} che ${plural ? 'perdono' : 'perde'} ${W.pres}, non la ${plural ? 'perdono' : 'perde'}.`;
    },
    act: (p) => (g, self, ev) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      forTargets(g, self, str(p, 'target'), ev, (g, _s, t) => addShield(g, t, num(p, 'n')), 'a quale carta dare lo Scudo?');
    },
  },
  {
    id: 'guard_card',
    moment: 'arrive',
    label: 'Protegge una carta scelta',
    params: [
      en('target', 'Chi', TARGETS_OWN, 'own_choose_here'),
      en('from', 'Da cosa', o(Object.entries(SAFE_WHAT).map(([k, x]): [string, string] => [k, x.pick]))),
      en('by', 'Da quali effetti', o([['foe', "solo quelli dell'avversario"], ['any', 'tutti, anche i tuoi']])),
      en('dur', 'Per quanto', o([['next', 'fino alla fine del prossimo turno'], ['turn', 'fino alla fine di questo turno'], ['ever', 'per il resto della partita'], WHILE_OPT])),
    ],
    text: (p) => {
      const t = TL(p.target);
      const pl = /^(le|tutte|i|gli|\d+) /.test(t);
      const what = SAFE_WHAT[str(p, 'from')] ?? SAFE_WHAT.loss;
      const span = isWhile(p) ? '' : ({ turn: ' fino alla fine di questo turno', ever: ' per il resto della partita' }[str(p, 'dur')] ?? ' fino alla fine del prossimo turno');
      const pre = isWhile(p) ? keepPrefix(p) : '';
      return `${pre}${pre ? t : cap1(t)} non ${pl ? 'possono' : 'può'} ${pl ? what.many : what.one}${str(p, 'by') === 'any' ? '' : " per effetti dell'avversario"}${span}.`;
    },
    act: (p) => (g, self, ev) => {
      const k = `safe:${str(p, 'from')}:${str(p, 'by')}`;
      const until = isWhile(p) ? undefined : str(p, 'dur') === 'ever' ? FOREVER : g.s.turn + (str(p, 'dur') === 'turn' ? 0 : 1);
      const what = `{0} non può ${(SAFE_WHAT[str(p, 'from')] ?? SAFE_WHAT.loss).one}`;
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, s, t) => holdOn(g, t, until === undefined ? { by: s.uid, n: 1, c: whileKey(p), k } : { by: -1, n: 1, c: 'always', k, until }, what),
        'quale carta proteggere?',
      );
    },
  },
  {
    id: 'swap_hands',
    moment: 'arrive',
    label: 'I giocatori si scambiano le mani',
    params: [en('what', 'Che cosa', o([['all', 'tutta la mano'], ['n', 'N carte a caso per uno']])), { ...int('n', 'N', 1, 3, 1), showIf: (p) => str(p, 'what') === 'n' }, COND()],
    text: (p) => {
      const pre = condPrefix(str(p, 'cond'));
      const what = str(p, 'what') === 'n' ? `${num(p, 'n') === 1 ? 'una carta a caso' : `${num(p, 'n')} carte a caso`} della mano` : 'le mani';
      return `${pre}${pre ? 'tu' : 'Tu'} e l'avversario vi scambiate ${what}.`;
    },
    act: (p) => (g, self) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      swapHands(g, self, str(p, 'what') === 'n' ? num(p, 'n') : 'all');
    },
  },
  {
    id: 'o_zone_rule',
    moment: 'ongoing',
    label: 'Cambia la regola di un rione (vince chi ha meno, vale doppio)',
    params: [
      en('rule', 'Che regola', o([['low', `vince chi ha meno ${W.pres}`], ['double', 'vale doppio, come 2 rioni']])),
      en('where', 'Dove', o(RULE_WHERE.map(([k, l]) => [k, l] as [string, string]))),
    ],
    text: (p) => {
      const w = RULE_WHERE.find(([k]) => k === str(p, 'where')) ?? RULE_WHERE[0];
      return str(p, 'rule') === 'double' ? `${cap1(w[2])} doppio: chi li vince ne conquista 2.`.replace(/chi li vince/, /^(i|gli) /.test(w[2]) ? 'chi li vince' : 'chi lo vince') : `${cap1(w[1])} vince chi ha meno ${W.pres}.`;
    },
    build: (p) => ({
      zoneRule: (_g, self, set) => {
        for (let z = 0; z < CONFIG.zones; z++) if (inScope(self, z, str(p, 'where'))) set(z, str(p, 'rule') === 'double' ? 'double' : 'low');
      },
    }),
  },
  {
    id: 'kill_pending',
    moment: 'arrive',
    label: 'Elimina una carta non ancora svelata',
    params: [
      en('side', 'Di chi', o([['foe', "dell'avversario"], ['any', 'di chiunque'], ['own', 'tua']]), 'foe'),
      en('where', 'Dove', o([['here', 'qui'], ['any', 'ovunque'], ...atOpts(AT_ALL)])),
    ],
    text: (p) => {
      const who = ({ foe: 'una carta avversaria', own: 'una tua carta' } as Record<string, string>)[str(p, 'side')] ?? 'una carta';
      return `Elimina ${who} a caso non ancora svelata${str(p, 'where') === 'here' ? ' qui' : AT_TEXT[str(p, 'where')] ? ` ${AT_TEXT[str(p, 'where')]}` : ''}${str(p, 'side') === 'any' ? ' (tua o avversaria)' : ''}: non entra in gioco.`;
    },
    act: (p) => (g, self) => {
      const list: { side: Side; i: number }[] = [];
      for (const side of [0, 1] as Side[]) {
        if (str(p, 'side') !== 'any' && (str(p, 'side') === 'own') !== (side === self.side)) continue;
        g.rt.pending?.[side].forEach((x, i) => {
          if ((str(p, 'where') === 'any' || inScope(self, x.zone, str(p, 'where'))) && !g.db.untouchable?.has(x.hc.code)) list.push({ side, i });
        });
      }
      const t = atRandom(g, list);
      if (t) eliminatePending(g, t.side, t.i, self.side);
    },
  },
  {
    id: 'exile_hand',
    moment: 'arrive',
    label: 'Esilia carte dalla mano',
    params: [...HAND_PARAMS('last'), en('side', 'Di chi', o([['own', 'tua'], ['foe', "dell'avversario"]]))],
    text: (p) => {
      const h = handText(p, str(p, 'side') === 'foe' ? 'foe' : 'own');
      return `Esilia ${lowerFirst(h.t)} (${h.pl ? 'lasciano' : 'lascia'} la partita per sempre).`;
    },
    act: (p) => (g, self) => {
      const side = str(p, 'side') === 'foe' ? other(self.side) : self.side;
      for (const hc of pickHandP(g, side, p, self)) if (hc.hid !== self.data.hid) exileFromHand(g, side, hc.hid, self.side);
    },
  },
  {
    id: 'self_to_hand',
    moment: 'arrive',
    label: 'Questa carta torna nella tua mano (anche da fuori gioco)',
    params: [
      en(
        'pm',
        W.pres,
        o([
          ['card', "com'è scritta"],
          ['had', 'quella che aveva'],
          ['from_prev_pres', "quella della carta colpita dall'effetto prima"],
        ]),
      ),
      int('costMod', 'Modifica al Costo (si somma ogni volta)', -3, 3, 0),
    ],
    text: (p) => {
      const pm = str(p, 'pm');
      const n = num(p, 'costMod');
      const pres = pm === 'had' ? ` con l'${W.pres} che aveva` : pm === 'from_prev_pres' ? ` con l'${W.pres} della carta colpita` : '';
      return `Questa carta torna nella tua mano${pres}${n ? `${pres ? ' e' : ','} costa ${Math.abs(n)} ${n < 0 ? 'in meno' : 'in più'}` : ''}.`;
    },
    act: (p) => (g, self, ev) => {
      const code = self.code;
      if (!code) return;
      const pm = str(p, 'pm');
      const pres = pm === 'had' ? hadPres(g, self, ev) : pm === 'from_prev_pres' ? amountOf(g, self, ev, 'prev') : card(g, code).presence;
      const presMod = pres - card(g, code).presence;
      if (g.s.units.includes(self)) {
        returnToHand(g, self, self.side, { costMod: num(p, 'costMod'), presMod });
        return;
      }
      // Unita, eliminata, esiliata o scartata: si riprende da dov'è finita (se non l'ha già presa qualcun altro).
      const back = fromPiles(g, self.owner, code, ['exiled', 'eliminated', 'discard']);
      if (!back) return;
      if (addToHand(g, self.owner, code, { costMod: self.costMod + num(p, 'costMod'), presMod, created: !!self.data.created, ...usedLimits(self) })) log(g, '{0} torna in mano.', [self]);
      else back();
    },
  },
  {
    id: 'self_revive',
    moment: 'arrive',
    label: 'Questa carta si rigenera (torna in gioco dopo essere stata eliminata)',
    params: [
      en('where', 'Dove', o(PLACE_WHERE), 'other'),
      en(
        'pm',
        W.pres,
        o([
          ['same', "com'è scritta"],
          ['had', 'quella che aveva'],
          ['double', 'il doppio di quella scritta'],
          ['double_had', 'il doppio di quella che aveva'],
        ]),
      ),
      en(
        'then',
        'Poi',
        o([
          ['no', 'niente'],
          ['arrive', "rifà il suo «All'arrivo»"],
          ['copy', "copia il testo della carta che l'ha eliminata e ne usa l'«All'arrivo»"],
          ['random', "usa un «All'arrivo» a caso del catalogo"],
        ]),
      ),
    ],
    text: (p) => {
      const pres = { had: ` con l'${W.pres} che aveva`, double: ` con il doppio dell'${W.pres} scritta`, double_had: ` con il doppio dell'${W.pres} che aveva` }[str(p, 'pm')] ?? '';
      const then =
        {
          arrive: ", poi rifà il suo «All'arrivo»",
          copy: ", poi copia il testo della carta che l'ha eliminata e ne usa subito l'«All'arrivo»",
          random: ", poi usa un «All'arrivo» a caso del catalogo",
        }[str(p, 'then')] ?? '';
      return `Si rigenera ${placeText(str(p, 'where'), false)}${pres}${then}.`;
    },
    act: (p) => (g, self, ev) => {
      const code = self.code;
      if (!code || g.s.units.includes(self) || isEventCode(g, code) || (g.rt.reviveDepth ?? 0) >= 3) return;
      const size = sizeOfCode(g, code);
      const [z] = placeZones(g, self, self.side, str(p, 'where'), ev, size);
      if (z === undefined || freeSlots(g, self.side, z) < size || enterBlocked(g, self.side, z)) return;
      const back = fromPiles(g, self.owner, code, ['eliminated', 'discard', 'exiled']);
      if (!back) return;
      const written = card(g, code).presence;
      const pm = str(p, 'pm');
      const pres = pm === 'had' ? hadPres(g, self, ev) : pm === 'double_had' ? 2 * hadPres(g, self, ev) : pm === 'double' ? 2 * written : written;
      g.rt.reviveDepth = (g.rt.reviveDepth ?? 0) + 1;
      try {
        const u = putIntoPlay(g, self.side, z, code, false, { presMod: pres - written, created: !!self.data.created, by: self.data.by });
        if (!u) return back();
        Object.assign(u.data, usedLimits(self).lim);
        const then = str(p, 'then');
        if (then === 'no' || !inPlay(g, u)) return;
        if (then === 'arrive') return triggerArrive(g, u);
        if (then === 'random') {
          const pick = atRandom(g, withPart(g, 'A').filter((c) => c !== code));
          if (!pick) return;
          log(g, `{0} usa l'«All'arrivo» di ${card(g, pick).name}.`, [u]);
          triggerArrive(g, u, g.db.fx[pick]);
          return;
        }
        // Il testo di chi l'ha eliminata: quello che ha adesso, se è ancora in gioco. Un Imprevisto non ha un testo da copiare.
        const src = ev?.src && (findUnit(g, ev.src.uid)?.text ?? ev.src.code);
        if (!src || !g.db.cards[src]) return;
        if (src !== code && !(u.extra ?? []).includes(src)) {
          u.extra = [...(u.extra ?? []), src];
          log(g, `{0} ottiene anche il testo di ${card(g, src).name}.`, [u]);
          textChanged(g, u, u.side);
        }
        triggerArrive(g, u, g.db.fx[src]);
      } finally {
        g.rt.reviveDepth = (g.rt.reviveDepth ?? 1) - 1;
      }
    },
  },
  {
    id: 'gain_ability',
    moment: 'arrive',
    label: "Ottiene un'abilità a caso",
    params: [en('ab', 'Quale', o([['any', 'una qualsiasi'], ...GAINED]))],
    text: (p) => {
      const ab = str(p, 'ab');
      const now = " Se è già in gioco quando ottiene un «All'arrivo», lo usa subito.";
      if (ab !== 'any') return `Ottiene un effetto ${Object.fromEntries(GAINED)[ab]} a caso di una carta del catalogo.${ab === 'A' ? now : ''}`;
      const names = GAINED.map(([, x]) => x);
      return `Ottiene un'abilità a caso di una carta del catalogo, fra ${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}.${now}`;
    },
    act: (p) => (g, self) => {
      const code = self.code;
      if (!code) return;
      const sd = g.s.sides[self.side];
      // La carta può essere in gioco, in mano (alla pesca) o nel mazzo (a inizio partita).
      const live = g.s.units.includes(self);
      const hc = live || self.data.hid === undefined ? undefined : sd.hand.find((h) => h.hid === self.data.hid);
      const at = !live && !hc && self.data.gs ? sd.deck.indexOf(code) : -1;
      if (!live && !hc && at < 0) return;
      const has = (live ? self.extra : hc ? hc.extra : deckModAt(g, self.side, at).x) ?? [];
      if (has.filter((x) => !x.startsWith('D:')).length >= MAX_ABILITIES) return;
      const now = g.db.combo?.([code, ...has]);
      const ab = str(p, 'ab');
      const kinds = GAINED.map(([k]) => k).filter((k) => (ab === 'any' || k === ab) && !(k === 'V' && now?.activate) && !(k === 'O' && now?.objective));
      const pools = kinds.map((k) => ({ k, list: withPart(g, k).filter((c) => c !== code && !has.includes(`${k}:${c}`)) })).filter((x) => x.list.length);
      // Prima il tipo di abilità, poi la carta: ogni tipo ha la stessa probabilità.
      const kind = atRandom(g, pools);
      if (!kind) return;
      const from = atRandom(g, kind.list)!;
      const x = `${kind.k}:${from}`;
      if (at >= 0) return addDeckText(g, self.side, at, x);
      if (hc) {
        hc.extra = [...has, x];
        return;
      }
      self.extra = [...has, x];
      log(g, `{0} ottiene l'effetto ${Object.fromEntries(GAINED)[kind.k]} di ${card(g, from).name}.`, [self]);
      textChanged(g, self, self.side);
      if (kind.k === 'A') triggerArrive(g, self, g.db.combo?.([x]));
    },
  },
  {
    id: 'pick_card',
    moment: 'arrive',
    label: 'Scegli una carta (gli effetti legati la usano)',
    params: [
      en(
        'target',
        'Fra quali',
        targetOpts(['any_choose_any', 'any_choose_here', 'own_choose_any', 'own_choose_here', 'foe_choose_any', 'foe_choose_here', 'foe_fchoose_any', 'foe_fchoose_here', 'own_fchoose_any', 'own_fchoose_here', 'any_random_here', 'own_random_any', 'own_random_here', 'own_costliest_any', 'foe_random_any', 'foe_random_here', 'foe_costliest_here']),
        'any_choose_any',
      ),
    ],
    text: (p) => {
      const k = str(p, 'target');
      if (k.includes('_fchoose_')) return `L'avversario sceglie ${k.startsWith('foe') ? 'una sua carta' : "un'altra tua carta"}${/_here/.test(k) ? ` ${TL(p.target).includes(' qui ') ? 'qui' : (AT_TEXT[k.split('@')[1]] ?? 'qui')}` : ''}.`;
      return `${k.includes('_choose_') ? 'Scegli' : 'Sceglie'} ${TL(p.target)}.`;
    },
    act: (p) => (g, self, ev) => {
      const rest = g.rt.rest;
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (gx, _s, t) => {
          noteTouched(gx, t.side, t.code ?? '', t);
          // Il bot, per scegliere, prova anche che cosa farebbero dopo gli effetti legati con quella carta.
          if (gx !== g) rest?.(gx, [{ uid: t.uid, code: t.code ?? '', side: t.side, how: 'touched', zone: t.zone }]);
        },
        'quale carta?',
      );
    },
  },
  {
    id: 'grow_large',
    moment: 'arrive',
    label: 'Una tua carta diventa GIGANTE',
    params: [
      en(
        'target',
        'Quale',
        targetOpts(['self', 'own_first_here', 'own_last_here', 'own_strongest_here', 'own_weakest_here', 'own_random_here', 'own_choose_here', 'own_random_any', 'own_choose_any', 'own_last_played', 'event_unit']),
        'own_first_here',
      ),
      en('dbl', `Raddoppia anche l'${W.pres}`, o([['yes', 'sì'], ['no', 'no']])),
      en('dfx', "Raddoppia anche l'effetto", o([['yes', 'sì'], ['no', 'no']])),
      en('arr', "Poi fa scattare il suo «All'arrivo»", o([['yes', 'sì'], ['no', 'no']])),
    ],
    text: (p) => {
      const more = [
        ...(str(p, 'dbl') === 'yes' ? [`la sua ${W.pres} raddoppia`] : []),
        ...(str(p, 'dfx') === 'yes' ? ['il suo effetto raddoppia'] : []),
        ...(str(p, 'arr') === 'yes' ? ["il suo «All'arrivo» scatta di nuovo"] : []),
      ];
      const list = more.length > 1 ? `${more.slice(0, -1).join(', ')} e ${more[more.length - 1]}` : (more[0] ?? '');
      return `${cap1(TL(p.target))} diventa GIGANTE (occupa due posti, se c'è spazio)${list ? `: ${list}` : ''}.`;
    },
    act: (p) => (g, self, ev) => {
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, s, t) => {
          if (isUntouchable(g, t) && t !== s) return;
          if (growLarge(g, t)) {
            log(g, '{0} diventa GIGANTE.', [t]);
            noteTouched(g, t.side, t.code ?? '', t);
          }
          if (str(p, 'dbl') === 'yes') changePresence(g, t, presenceOf(g, t), s.side);
          if (!inPlay(g, t) || !t.code || t.silenced) return;
          const own = t.text ?? t.code;
          const had = t.extra ?? [];
          // Una volta sola: un effetto già raddoppiato non raddoppia ancora.
          if (str(p, 'dfx') === 'yes' && !had.some((x) => x.startsWith('D:'))) {
            const twice = [own, ...had].filter((x) => x !== own || (g.db.cards[own]?.effects ?? []).some((e) => e.template !== 'none')).map((x) => `D:${x}`);
            if (twice.length) {
              t.extra = [...had, ...twice];
              log(g, "L'effetto di {0} raddoppia.", [t]);
              textChanged(g, t, s.side);
            }
          }
          // Una volta sola di fila: un «All'arrivo» rifatto qui dentro non ne rifà altri (due carte così si rincorrerebbero all'infinito).
          if (str(p, 'arr') !== 'yes' || !inPlay(g, t) || g.rt.growing) return;
          g.rt.growing = 1;
          try {
            triggerArrive(g, t);
          } finally {
            g.rt.growing = 0;
          }
        },
        'quale carta far diventare GIGANTE?',
      );
    },
  },
  {
    id: 'survive',
    moment: 'ongoing',
    label: 'Resiste alla prima eliminazione',
    params: [int('n', 'Quante volte', 1, 3, 1), int('gain', `${W.pres} che ottiene quando resiste`, 0, 10, 0)],
    text: (p) => {
      const n = num(p, 'n');
      const gain = num(p, 'gain') > 0 ? ` e ottiene +${num(p, 'gain')} ${W.pres}` : '';
      return n === 1 ? `La prima volta che sta per essere eliminata, resta in gioco${gain}.` : `Le prime ${n} volte che sta per essere eliminata, resta in gioco${gain}.`;
    },
    build: (p) => ({ survive: { n: num(p, 'n'), gain: num(p, 'gain') } }),
  },
  {
    id: 'stand_in',
    moment: 'ongoing',
    label: 'Si fa eliminare al posto delle tue altre carte',
    params: [en('scope', 'Quali carte salva', o([['here', 'le tue altre carte qui'], ['any', 'le tue altre carte ovunque']]))],
    text: (p) => `Se un'altra tua carta${str(p, 'scope') === 'any' ? '' : ' qui'} sta per essere eliminata, viene eliminata questa al suo posto.`,
    build: (p) => ({ standIn: str(p, 'scope') === 'any' ? 'any' : 'here' }),
  },
  {
    id: 'mark_card',
    moment: 'arrive',
    label: 'Contrassegna carte in gioco',
    params: [en('target', 'Quali', targetOpts([...T_FOE_ONE, ...T_FOE_GROUP, ...T_OWN_ONE, ...T_OWN_GROUP, ...T_ANY, 'event_unit']), 'foe_cheapest_here')],
    text: (p) => `Contrassegna ${TL(p.target)}, fra quelle non ancora contrassegnate.`,
    act: (p) => (g, self, ev) => {
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, _s, t) => {
          if (t.data.tagged || shielded(g, t)) return;
          t.data.tagged = 1;
          log(g, '{0} è contrassegnata.', [t]);
          noteTouched(g, t.side, t.code ?? '', t);
        },
        'quale carta contrassegnare?',
        (u) => !u.data.tagged,
      );
    },
  },
  {
    id: 'gs_quest',
    moment: 'gameStart',
    label: 'Lascia il mazzo e torna in gioco dopo un compito',
    params: [
      en('rs', 'La carta a caso che mette nel tuo mazzo', RANDOM_SOURCES),
      int('n', 'Altre carte create da giocare', 0, 6, 3),
      en('arrive', "Quando torna: «All'arrivo»", ARRIVE_OPTS),
    ],
    text: (p) => {
      const n = num(p, 'n');
      const more = n === 0 ? '' : n === 1 ? " e un'altra carta creata" : ` e altre ${n} carte create`;
      return `Si esilia e mette nel tuo mazzo una carta a caso ${str(p, 'rs') === 'all' ? 'del catalogo' : 'della riserva'}. Quando hai giocato quella carta${more}, torna in gioco in un rione a caso, ${arriveText(p, false)}.`;
    },
    build: (p) => ({
      gameStart: (g, side, code) => {
        const deck = g.s.sides[side].deck;
        const list = randomBase(g, p).filter((c) => c !== code && !deck.includes(c) && !g.db.untouchable?.has(c));
        const key = atRandom(g, list);
        if (!key) return;
        startQuest(g, side, code, key, num(p, 'n'), str(p, 'arrive') === 'yes');
        seen(g, side, `${card(g, code).name} è in esilio: tornerà dopo il suo compito. Nel tuo mazzo ora c'è ${card(g, key).name}.`, [key]);
      },
    }),
  },
  {
    id: 'large',
    moment: 'ongoing',
    label: 'GIGANTE (occupa due posti)',
    params: [],
    text: () => 'GIGANTE: occupa due posti del rione.',
    build: () => ({ large: true }),
  },
  {
    id: 'untouchable',
    moment: 'ongoing',
    label: 'Intoccabile (nessun effetto la vede o la cambia)',
    params: [COND()],
    text: (p) => `Intoccabile${str(p, 'cond') && str(p, 'cond') !== 'always' ? ` ${condLabel(str(p, 'cond'))}` : ''}: nessun effetto di un'altra carta o di un ${W.threat} la vede, la sceglie, la conta o la cambia (esce dal gioco solo se il suo rione viene distrutto).`,
    build: (p) => condGate({ untouchable: true }, str(p, 'cond')),
  },
];

export const TEMPLATE_LIST: TemplateDef[] = [...ACTION_TEMPLATES, ...MORE_ACTION_TEMPLATES, ...DECK_TEMPLATES, ...ONGOING_TEMPLATES, ...OTHER_TEMPLATES, ...MORE_OTHER_TEMPLATES, ...HIDDEN_TEMPLATES, ...RULE_TEMPLATES, ...LAST_TEMPLATES, ...NEW_TEMPLATES, ...ROLL_TEMPLATES, ...AFFINITY_TEMPLATES];

// ---------- Filtri e condizione per tutti i modelli ----------

/** Modelli fatti solo di regole fisse (niente da accendere o spegnere con una condizione). */
const FLAG_ONLY = new Set(['movable', 'large']);
/** Parole che restano maiuscole anche dopo «Se …,». */
const KEEP_CAPS = [W.pres, W.dice, W.die, W.threat, 'Orda'];

export function lowerFirst(t: string): string {
  if (KEEP_CAPS.some((w) => t.startsWith(w))) return t;
  return t.charAt(0).toLowerCase() + t.slice(1);
}

/** «Se stai vincendo questo rione, » davanti al testo del modello. */
function withCondText(key: string, body: string): string {
  const pre = condPrefix(key);
  return pre ? pre + lowerFirst(body) : body;
}

/** Inserisce il filtro subito dopo il bersaglio: «la carta avversaria più debole qui con Costo 3 o meno». */
function insertFilter(text: string, target: string, kind: string, n: number): string {
  if (!kind || kind === 'none' || target === 'self') return text;
  const label = TL(target);
  const plural = /^(le|tutte|i|gli|\d+) /.test(label);
  let phrase: string;
  if (target === 'event_unit' || target === 'prev_unit') {
    // «quella carta, se ha Costo 3 o meno» (con due filtri: «, se ha Costo 3 o meno ed è creata da un effetto»)
    const is = (t: string) =>
      t.startsWith('con ') ? `ha ${t.slice(4)}` : t.startsWith('che non è ') ? `non è ${t.slice(10)}` : t.startsWith('che è ') ? `è ${t.slice(6)}` : t.startsWith('che ') ? t.slice(4) : `è ${t}`;
    phrase = `, se ${filterParts(kind, n)
      .map(([k, m]) => is(filterPhrase(k, m, plural)))
      .reduce((a, b) => `${a} ${b.startsWith('è') ? 'ed' : 'e'} ${b}`)}`;
  } else phrase = ` ${filterPhrase(kind, n, plural)}`;
  const core = label.replace(/^(il |lo |la |i |gli |le |l'|un'|una |uno |un )/, '');
  const i = text.toLowerCase().indexOf(core.toLowerCase());
  if (i < 0) return text.replace(/\.$/, '') + ` (solo carte ${filterPhrase(kind, n, true)}).`;
  const end = i + core.length;
  return text.slice(0, end) + phrase + text.slice(end);
}

/** Ripetizioni al massimo per «una volta per ogni…» (anche se il conteggio è più alto). */
const EACH_CAP = 10;

/** «…, una volta per ogni carta nella tua mano.» (o davanti, se il testo ha più frasi). */
function withEach(body: string, key: string, max: number, third = false): string {
  if (!key || key === 'none') return body;
  const what = `una volta per ogni ${third ? thirdPerson(countLabel(key)) : countLabel(key)}${max > 0 ? ` (al massimo ${max === 1 ? 'una volta' : `${max} volte`})` : ''}`;
  const core = body.replace(/\.$/, '');
  if (!/[.:] [A-ZÀ-Ý«+−]/.test(core)) return `${core}, ${what}.`;
  return `${cap1(what)}: ${lowerFirst(body)}`;
}

/** «la tua mano», «le tue carte» → «la sua mano», «le sue carte»: per i testi «Ogni giocatore: …». */
function thirdPerson(s: string): string {
  return s
    .replace(/\btue\b/g, 'sue')
    .replace(/\btua\b/g, 'sua')
    .replace(/\btuoi\b/g, 'suoi')
    .replace(/\btuo\b/g, 'suo')
    .replace(/\bhai\b/g, 'ha')
    .replace(/\bconduci\b/g, 'conduce')
    .replace(/\bti\b/g, 'gli');
}

/** Una condizione per un effetto «Sempre» o «Fine partita»: ogni parte agisce solo se è vera. */
function condGate(part: ZoneEffect, key: string): ZoneEffect {
  if (!key || key === 'always') return part;
  const ok = (g: G, u: Unit) => cond(g, u, key);
  const out: ZoneEffect = { ...part };
  const hooks = ['arrive', 'ongoing', 'endTurn', 'startTurn', 'activate', 'react', 'gameEnd', 'zoneBonus', 'zoneScale', 'zoneRule', 'hides', 'tieBreak', 'guardLoss', 'guard', 'playRule', 'grantsMove', 'blocksEnter', 'stopsArrive', 'firstHere', 'playLimit', 'freePlay', 'anchors', 'forces', 'affinity'] as const;
  for (const k of hooks) {
    const f = part[k] as ((...a: unknown[]) => unknown) | undefined;
    if (!f) continue;
    (out as Record<string, unknown>)[k] = (g: G, u: Unit, ...rest: unknown[]) => {
      if (ok(g, u)) return f(g, u, ...rest);
      if (k === 'guardLoss') return rest[1];
      if (k === 'tieBreak' || k === 'playRule') return null;
      if (['guard', 'hides', 'grantsMove', 'blocksEnter', 'stopsArrive', 'firstHere', 'freePlay', 'anchors'].includes(k)) return false;
      return undefined;
    };
  }
  if (part.activate) {
    const f = part.canActivate;
    out.canActivate = (g, u) => ok(g, u) && (!f || f(g, u));
  }
  if (part.nullifies || part.capOpponents !== undefined || part.doublesOngoing || part.doublesArrive || part.survive || part.standIn || part.untouchable) out.flagIf = ok;
  return out;
}

/**
 * Ogni modello con un bersaglio riceve il filtro («Solo carte…»); ogni modello d'azione, «Sempre» o
 * «Fine partita» senza una sua condizione riceve la condizione. Testo e motore si aggiornano da soli.
 */
// ---------- Quantità uguale all'Influenza di una carta ----------

const AMT_OF: [string, string][] = [
  ['n', 'un numero fisso (N)'],
  ['self', `l'${W.pres} di questa carta`],
  ['gained', `l'${W.pres} guadagnata da questa carta (oltre a quella scritta)`],
  ['event', `l'${W.pres} della carta che fa scattare l'effetto`],
  ['prev', `l'${W.pres} delle carte colpite dall'effetto prima`],
  ['prev_elim', `l'${W.pres} delle carte eliminate dall'effetto prima`],
  ['prev_disc', `l'${W.pres} delle carte scartate dall'effetto prima`],
  ['prev_cost', "il Costo delle carte colpite dall'effetto prima"],
  ['elim_all', `l'${W.pres} scritta di tutte le carte eliminate`],
  ['roll', 'il risultato del dado lanciato'],
  ['ev_amount', `l'${W.pres} persa o guadagnata nel fatto che fa scattare l'effetto`],
  ['card', `l'${W.pres} di una carta precisa`],
];
const AMT_TEXT: Record<string, string> = {
  self: `l'${W.pres} di questa carta`,
  gained: `l'${W.pres} guadagnata da questa carta (oltre a quella scritta)`,
  event: `l'${W.pres} di quella carta`,
  prev: `l'${W.pres} totale delle carte colpite`,
  prev_elim: `l'${W.pres} totale delle carte eliminate`,
  prev_disc: `l'${W.pres} totale delle carte scartate`,
  prev_cost: 'il Costo totale delle carte colpite',
  elim_all: `l'${W.pres} scritta di tutte le carte eliminate in questa partita`,
  roll: 'il risultato del dado',
  ev_amount: `l'${W.pres} persa (o guadagnata) in quel momento`,
};
/** Il parametro che diventa «X» in ogni modello che può usare l'Influenza di una carta. */
const AMT_KEYS: Record<string, string> = { give: 'amount', take: 'amount', tokens: 'pres', hand_boost: 'amount', return_own: 'pres', deck_buff: 'n' };
/** L'Influenza guadagnata da una carta, in mano o in gioco: tutta quella oltre la scritta (senza «Sempre» né affinità). */
const gainedOf = (g: G, u: Unit): number => Math.max(0, u.base + u.bonus - (u.code ? card(g, u.code).presence : u.base));
/** Quanto vale X: l'Influenza della carta indicata (mai sotto 0). */
export function amountOf(g: G, self: Unit, ev: Ev | undefined, src: string): number {
  const live = (uid: number | undefined) => (uid === undefined ? undefined : findUnit(g, uid));
  if (src.startsWith('card@')) {
    // La tua copia in gioco, se c'è (la più forte); altrimenti l'Influenza scritta.
    const code = src.slice(5);
    const mine = visible(g, self).filter((u) => u.side === self.side && u.code === code);
    return Math.max(0, mine.length ? Math.max(...mine.map((u) => presenceOf(g, u))) : (g.db.cards[code]?.presence ?? 0));
  }
  switch (src) {
    case 'ev_amount':
      return Math.max(0, ev?.amount ?? 0);
    case 'self':
      return Math.max(0, g.s.units.includes(self) ? presenceOf(g, self) : self.base + self.bonus);
    case 'gained':
      return gainedOf(g, self);
    case 'event': {
      const u = live(ev?.unit?.uid);
      if (u) return Math.max(0, presenceOf(g, u));
      if (ev?.unit) return Math.max(0, ev.pres ?? ev.unit.base + ev.unit.bonus);
      return Math.max(0, ev?.pres ?? (ev?.code ? (g.db.cards[ev.code]?.presence ?? 0) : 0));
    }
    case 'prev':
    case 'prev_elim':
    case 'prev_disc': {
      let sum = 0;
      for (const h of g.rt.prev) {
        if (src === 'prev_elim' && h.how !== 'eliminated') continue;
        if (src === 'prev_disc' && h.how !== 'discarded') continue;
        const u = live(h.uid);
        sum += Math.max(0, u ? presenceOf(g, u) : (h.pres ?? g.db.cards[h.code]?.presence ?? 0));
      }
      return sum;
    }
    case 'prev_cost':
      return g.rt.prev.reduce((a, h) => a + Math.max(0, g.db.cards[h.code]?.cost ?? 0), 0);
    case 'roll':
      return g.rt.roll ?? 0;
    case 'elim_all':
      return g.s.sides.reduce((a, sd) => a + sd.eliminated.reduce((b, c) => b + Math.max(0, g.db.cards[c]?.presence ?? 0), 0), 0);
  }
  return 0;
}
/** Aggiunge «Quantità» (un numero o l'Influenza di una carta, con un massimo) ai modelli di AMT_KEYS. */
function withAmountOf(t: TemplateDef) {
  const key = AMT_KEYS[t.id];
  const i = t.params.findIndex((d) => d.key === key);
  if (!key || !t.act || i < 0) return;
  const d = t.params[i];
  const old = d.showIf;
  const isN = (p: P) => (str(p, 'amtOf') || 'n') === 'n';
  t.params.splice(
    i,
    1,
    en('amtOf', 'Quantità', o(AMT_OF), 'n'),
    { ...d, showIf: (p) => isN(p) && (!old || old(p)) },
    { key: 'amtCard', label: 'Quale carta (per la quantità)', type: 'card', def: DEFAULT_CARD, showIf: (p) => str(p, 'amtOf') === 'card' },
    { ...int('amtMax', 'X al massimo (0 = senza limite)', 0, 20, 0), showIf: (p) => !isN(p) },
  );
  const act = t.act;
  const text = t.text;
  t.act = (p) => {
    if (isN(p)) return act(p);
    const src = str(p, 'amtOf') === 'card' ? `card@${str(p, 'amtCard')}` : str(p, 'amtOf');
    const max = num(p, 'amtMax');
    return (g, self, ev) => {
      const x = amountOf(g, self, ev, src);
      act({ ...p, [key]: max > 0 ? Math.min(x, max) : x })(g, self, ev);
    };
  };
  t.text = (p) => {
    if (isN(p)) return text(p);
    const s = text({ ...p, [key]: 7777 }).replace(/7777/g, 'X');
    const max = num(p, 'amtMax');
    const of = str(p, 'amtOf') === 'card' ? `l'${W.pres} di ${cardName(str(p, 'amtCard'))} (se non ne hai una in gioco, quella scritta)` : (AMT_TEXT[str(p, 'amtOf')] ?? 'X');
    const tail = `, dove X è ${of}${max > 0 ? ` (al massimo ${max})` : ''}`;
    return s.endsWith('.') ? `${s.slice(0, -1)}${tail}.` : `${s}${tail}`;
  };
}

/** I modelli che possono colpire N carte diverse («Quante carte»): il loro testo regge anche il plurale. */
const COUNT_TEMPLATES = ['give', 'take', 'eliminate', 'exile', 'move_foe', 'bounce', 'steal', 'move_own', 'return_board', 'repeat_arrive'];

/**
 * Le azioni su un rione intero (o che mettono carte in un rione): quale parametro dice dove, e che cosa si chiede se è
 * «a tua scelta». Il rione trovato arriva all'azione come «z0», «z1» o «z2».
 */
export const ZONE_KEY: Record<string, { key: string; ask: string; free?: (p: P, side: Side) => Side[] }> = {
  no_play: { key: 'zone', ask: 'quale rione chiudere?' },
  last_play: { key: 'zone', ask: 'quale rione chiudere dopo il prossimo turno?' },
  destroy_zone: { key: 'which', ask: 'quale rione distruggere?' },
  freeze_total: { key: 'where', ask: 'il totale di quale rione fermare?' },
  mark_zone: { key: 'which', ask: 'quale rione segnare?' },
  threat_change: { key: 'where', ask: `l'${W.threat} di quale rione cambiare?` },
  judge: { key: 'where', ask: 'in quale rione?' },
  kill_pending: { key: 'where', ask: 'in quale rione?' },
  move_window: { key: 'where', ask: 'verso quale rione?' },
  tokens: { key: 'where', ask: `dove mettere le ${W.tokens}?`, free: (p, side) => (str(p, 'side') === 'both' ? [0, 1] : [str(p, 'side') === 'foe' ? other(side) : side]) },
  summon: { key: 'where', ask: 'in quale rione?', free: (p, side) => [str(p, 'side') === 'foe' ? other(side) : side] },
  revive: { key: 'where', ask: 'in quale rione?', free: (_p, side) => [side] },
  put_from: { key: 'where', ask: 'in quale rione?', free: (_p, side) => [side] },
  self_revive: { key: 'where', ask: 'in quale rione?', free: (_p, side) => [side] },
};
function withZoneKey(t: TemplateDef) {
  const zk = ZONE_KEY[t.id];
  if (!zk || !t.act) return;
  const act = t.act;
  t.act = (p) => {
    const k = str(p, zk.key);
    // Chi mette carte trova da sé i rioni con un posto libero: qui serve solo la scelta.
    if (!AT_TEXT[k] || (zk.free && k !== 'pickz') || (t.id === 'mark_zone' && k !== 'pickz') || (t.id === 'threat_change' && k === 'other')) return act(p);
    return (g, self, ev) => {
      // Se la condizione non è vera non si chiede niente.
      if (p.cond !== undefined && !cond(g, self, str(p, 'cond'))) return;
      const ok = (z: number) => !zk.free || zk.free(p, self.side).some((sd) => freeSlots(g, sd, z) > 0);
      atZone(g, self, k, ev, zk.ask, ok, (g2, s2, z) => act({ ...p, [zk.key]: `z${z}` })(g2, s2, ev));
    };
  };
}

/** Le azioni che spostano: «la carta avversaria più forte che è nel rione centrale», per non confondere da dove e verso dove. */
const MOVERS = ['move_foe', 'move_own'];
/** I bersagli «qui» che si possono cercare anche in un altro rione («In quale rione»). Unirsi vale solo con le carte di qui. */
const NO_TZ = ['fuse', 'fuse_into'];

function enhance(t: TemplateDef) {
  withZoneKey(t);
  withAmountOf(t);
  const ti = t.params.findIndex((d) => d.key === 'target');
  if (t.act && ti >= 0) {
    const counts = COUNT_TEMPLATES.includes(t.id);
    const td = t.params[ti];
    const elsewhere = !NO_TZ.includes(t.id) && (td.options ?? []).some((x) => isHere(x.v));
    t.params.splice(
      ti + 1,
      0,
      ...(elsewhere
        ? [{ ...en('tz', 'In quale rione', o([['here', 'qui'], ...atOpts(AT_ALL)]), 'here'), showIf: (p: P) => isHere(str(p, 'target')) && (!td.showIf || td.showIf(p)) }]
        : []),
      // Su «questa carta» il filtro non conta: non si mostra.
      ...FILTER_PARAMS(true).map((d) => ({ ...d, showIf: (p: P) => str(p, 'target') !== 'self' && (!d.showIf || d.showIf(p)) })),
      ...(counts ? [{ ...int('tk', 'Quante carte', 1, 4, 1), showIf: (p: P) => COUNTABLE.includes(str(p, 'target')) }] : []),
    );
    // «Quante carte»: il bersaglio diventa «own_random_any#3».
    const tgt = (p: P) => (counts && num(p, 'tk') > 1 && COUNTABLE.includes(str(p, 'target')) ? `${str(p, 'target')}#${num(p, 'tk')}` : str(p, 'target'));
    // «In quale rione»: «foe_weakest_here@center» nel testo, «foe_weakest_here@1» quando il rione è trovato.
    const at = (p: P) => (elsewhere && isHere(str(p, 'target')) && !!AT_TEXT[str(p, 'tz')] ? str(p, 'tz') : '');
    const act = t.act;
    const text = t.text;
    t.act = (p) => {
      const target = withFilter(tgt(p), str(p, 'tf'), num(p, 'tn'));
      const k = at(p);
      if (!k) return act({ ...p, target });
      return (g, self, ev) => {
        if (p.cond !== undefined && !isWhile(p) && !cond(g, self, str(p, 'cond'))) return;
        const good = zonesWith(g, self, target, ev);
        atZone(g, self, k, ev, 'in quale rione?', (z) => good.includes(z), (g2, s2, z) => act({ ...p, target: inZone(target, z) })(g2, s2, ev));
      };
    };
    t.text = (p) => {
      const k = at(p);
      const target = k ? `${tgt(p)}@${k}` : tgt(p);
      const s = insertFilter(text({ ...p, target }), target, str(p, 'tf'), num(p, 'tn'));
      if (!k || !MOVERS.includes(t.id)) return s;
      return s.replace(AT_TEXT[k], `${/^(le|tutte|i|gli|\d+) /.test(TL(target)) ? 'che sono' : 'che è'} ${AT_TEXT[k]}`);
    };
  }
  // «Ripeti per ogni…»: ogni azione senza un suo conteggio può ripetersi una volta per ogni …
  const hasTarget = ti >= 0;
  if (t.act && !t.params.some((d) => d.key === 'count')) {
    t.params.push(
      en('each', 'Ripeti per ogni…', [{ v: 'none', label: 'una volta sola' }, ...ACT_COUNTS], 'none'),
      ...PICK_PARAMS('each'),
      { ...int('eachMax', 'Volte al massimo, 0 = senza limite', 0, 6, 0), showIf: (p) => str(p, 'each') !== 'none' },
      ...(hasTarget
        ? [{ ...en('eachDiff', 'Su carte sempre diverse', o([['no', 'no'], ['yes', 'sì (anche da quelle colpite prima)']])), showIf: (p: P) => str(p, 'each') !== 'none' }]
        : []),
    );
    const act = t.act;
    const text = t.text;
    t.act = (p) => {
      const a0 = act(p);
      const k = pickKey(p, 'each');
      if (!k || k === 'none') return a0;
      // «Su carte sempre diverse»: ogni ripetizione salta le carte già colpite (e quelle colpite dall'effetto prima).
      const a: typeof a0 =
        hasTarget && str(p, 'eachDiff') === 'yes'
          ? (g, self, ev) => {
              if (!g.rt.exclude) g.rt.exclude = new Set(g.rt.prev.flatMap((h) => (h.uid === undefined ? [] : [h.uid])));
              a0(g, self, ev);
            }
          : a0;
      const max = num(p, 'eachMax');
      const cap = (n: number) => Math.min(n, max > 0 ? max : EACH_CAP);
      if (t.perSide?.(p)) {
        // Ogni giocatore conta le sue carte e lo fa a sé: per l'avversario, «tue» sono le sue.
        const mine = act({ ...p, side: 'own' });
        return (g, self, ev) => {
          for (const who of [self, { ...self, side: other(self.side) }]) {
            const n = cap(count(g, who, k));
            for (let i = 0; i < n; i++) mine(g, who, ev);
          }
        };
      }
      return (g, self, ev) => {
        const n = cap(count(g, self, k));
        const saved = g.rt.exclude;
        g.rt.exclude = undefined;
        try {
          let sum = 0;
          for (let i = 0; i < n; i++) {
            a(g, self, ev);
            if (t.id === 'roll') sum += g.rt.roll ?? 0;
          }
          // Più lanci di seguito: il risultato è la somma.
          if (t.id === 'roll' && n > 0) g.rt.roll = sum;
        } finally {
          g.rt.exclude = saved;
        }
      };
    };
    t.text = (p) => {
      const s = withEach(text(p), pickKey(p, 'each'), num(p, 'eachMax'), !!t.perSide?.(p));
      if (t.id === 'roll' && pickKey(p, 'each') !== 'none') return s.replace(/\.$/, ', e somma i risultati.');
      return hasTarget && str(p, 'eachDiff') === 'yes' && pickKey(p, 'each') !== 'none' ? s.replace(/\.$/, ', su carte sempre diverse.') : s;
    };
  }
  const hasCond = t.params.some((d) => d.key === 'cond');
  const eligible = !hasCond && (!!t.act || (!!t.build && (t.moment === 'ongoing' || t.moment === 'gameEnd') && !FLAG_ONLY.has(t.id)));
  if (!eligible) return;
  t.params.push(COND());
  const text = t.text;
  // «A condizione»: la condizione la guarda l'effetto stesso, di continuo.
  t.text = (p) => (isWhile(p) ? text(p) : withCondText(str(p, 'cond'), text(p)));
  if (t.act) {
    const act = t.act;
    t.act = (p) => {
      const a = act(p);
      if (isWhile(p)) return a;
      const k = str(p, 'cond');
      return (g, self, ev) => {
        if (cond(g, self, k)) a(g, self, ev);
      };
    };
  } else {
    const build = t.build!;
    t.build = (p) => condGate(build(p), str(p, 'cond'));
  }
}
TEMPLATE_LIST.forEach(enhance);

/** Anche gli effetti «Allo scarto» e «Alla pesca» già pronti possono avere una condizione (senza rione: quelle della partita). */
for (const id of ['d_effect', 'd_action', 'dr_effect']) {
  const t = TEMPLATE_LIST.find((x) => x.id === id)!;
  const { text, build } = t;
  t.params = [...t.params, en('xc', 'Solo se…', X_CONDS, 'always')];
  t.text = (p) => withCondText(str(p, 'xc'), text(p));
  t.build = (p) => {
    const b = build!(p);
    const xc = str(p, 'xc');
    if (!xc || xc === 'always') return b;
    const ok = (g: G, side: Side, code: string) => cond(g, pseudoUnit(side, code, card(g, code).name), xc);
    return {
      ...(b.discarded ? { discarded: (g: G, side: Side, code: string, from: 'hand' | 'deck') => (ok(g, side, code) ? b.discarded!(g, side, code, from) : undefined) } : {}),
      ...(b.drawn ? { drawn: (g: G, side: Side, hc: HandCard) => (ok(g, side, hc.code) ? b.drawn!(g, side, hc) : undefined) } : {}),
    };
  };
}

/** Un filtro completo, con la sua carta e il secondo filtro: «named@C01+cost_le=2». */
const filterFull = (p: P, k: string) => (CARD_FILTERS.includes(str(p, k)) ? `${str(p, k)}@${str(p, `${k}c`) || DEFAULT_CARD}` : str(p, k));
const filterKey = (p: P, k: string) => (p[`${k}2`] === undefined ? filterFull(p, k) : joinFilters(filterFull(p, k), filterFull(p, `${k}2`), num(p, `${k}2n`)));

/** La condizione di un effetto, con la seconda se c'è («a&b»). */
export const condKey = (p: P) => {
  const one = (k: string, not: unknown) => {
    const full = k === 'roll_in' ? `roll~${p.rmin ?? 5}~${p.rmax ?? 6}` : k;
    return not === 'yes' && k && k !== 'always' ? `${NOT}${full}` : full;
  };
  const than = p.qw === undefined || p.qw === 'n' ? num(p, 'qn') : `@${str(p, 'qw')}`;
  const counted = str(p, 'qk') === 'pick' ? `pick:${str(p, 'qpw') || 'own'}:${str(p, 'qpz') || 'any'}:${filterKey(p, 'qpf') || 'none'}:${p.qpn ?? 3}` : str(p, 'qk') || 'own_here';
  const first = str(p, 'cond') === 'count_cmp' ? `cnt~${counted}~${str(p, 'qc') || 'ge'}~${than}` : one(str(p, 'cond'), p.cnot);
  return joinCond(first, p.cond2 === undefined ? undefined : one(str(p, 'cond2'), p.cnot2), str(p, 'cj') === 'or');
};

/**
 * Ogni modello con una condizione ne riceve una seconda («E anche…»): l'effetto scatta solo se sono vere
 * tutte e due. Testo e motore la vedono come una condizione sola («a&b»), quindi non cambiano.
 */
function addSecondCond(t: TemplateDef) {
  const i = t.params.findIndex((d) => d.key === 'cond');
  if (i < 0) return;
  const first = t.params[i];
  const canBeAlways = first.options!.some((o) => o.v === 'always');
  const counted = first.options!.some((o) => o.v === 'count_cmp');
  const isCmp = (p: P) => str(p, 'cond') === 'count_cmp';
  const isPick = (p: P) => isCmp(p) && str(p, 'qk') === 'pick';
  const isNot = (p: P) => p.cnot === 'yes' && str(p, 'cond') !== 'always' && !isCmp(p);
  const notOpts = o([['no', 'è vera'], ['yes', 'non è vera (al contrario)']]);
  const isRoll = (p: P) => str(p, 'cond') === 'roll_in' || (str(p, 'cond') !== 'always' && p.cond2 !== undefined && str(p, 'cond2') === 'roll_in');
  t.params.splice(
    i + 1,
    0,
    { ...en('cnot', 'Vale se la condizione', notOpts, 'no'), showIf: (p: P) => str(p, 'cond') !== 'always' && !isCmp(p) },
    ...(counted
      ? [
          { ...en('qk', 'Che cosa conti', CMP_COUNTS, 'own_here'), showIf: isCmp },
          { ...en('qpw', 'Conta le carte', PICK_WHO, 'own'), showIf: isPick },
          { ...en('qpz', 'Conta le carte che sono', PICK_WHERE, 'any'), showIf: isPick },
          { ...en('qpf', 'Conta solo le carte…', EVENT_FILTERS, 'none'), showIf: isPick },
          { ...int('qpn', 'N del filtro (carte contate)', 0, 12, 3), showIf: (p: P) => isPick(p) && FILTER_N.includes(str(p, 'qpf')) },
          { ...en('qc', 'Confronto', CMP_OPS, 'ge'), showIf: isCmp },
          { ...en('qw', 'Rispetto a', CMP_WITH, 'n'), showIf: isCmp },
          { ...int('qn', 'Numero', 0, 20, 2), showIf: (p: P) => isCmp(p) && (p.qw === undefined || p.qw === 'n') },
        ]
      : []),
    {
      key: 'cond2',
      label: 'Seconda condizione',
      type: 'enum',
      options: [{ v: 'always', label: 'nessuna' }, ...first.options!.filter((o) => o.v !== 'always' && o.v !== 'count_cmp')],
      def: 'always',
      ...(canBeAlways ? { showIf: (p: P) => str(p, 'cond') !== 'always' } : {}),
    },
    {
      ...en('cnot2', 'La seconda vale se', notOpts, 'no'),
      showIf: (p: P) => (!canBeAlways || str(p, 'cond') !== 'always') && p.cond2 !== undefined && str(p, 'cond2') !== 'always',
    },
    {
      ...en('cj', 'Come si legano', o([['and', 'devono essere vere tutte e due'], ['or', 'basta che una sia vera (oppure)']]), 'and'),
      showIf: (p: P) => (!canBeAlways || str(p, 'cond') !== 'always') && p.cond2 !== undefined && str(p, 'cond2') !== 'always',
    },
    ...(first.options!.some((o) => o.v === 'roll_in')
      ? [
          { ...int('rmin', 'Il dado dà da…', 1, 12, 5), showIf: isRoll },
          { ...int('rmax', '…a', 1, 12, 6), showIf: isRoll },
        ]
      : []),
  );
  const merged = (p: P): P => ((str(p, 'cond2') === 'always' || p.cond2 === undefined) && !isCmp(p) && !isRoll(p) && !isNot(p) ? p : { ...p, cond: condKey(p) });
  const text = t.text;
  t.text = (p) => text(merged(p));
  if (t.act) {
    const act = t.act;
    t.act = (p) => act(merged(p));
  }
  if (t.build) {
    const build = t.build;
    t.build = (p) => build(merged(p));
  }
}
TEMPLATE_LIST.forEach(addSecondCond);

/**
 * Filtri «con il nome di una carta precisa» e «della squadra di una carta precisa»: accanto a ogni filtro
 * compare la scelta della carta («tf» → «tfc»). Testi e motore ricevono il filtro già completo («named@C01»).
 * Ogni filtro può averne anche un secondo («tf2», con il suo N «tf2n» e la sua carta «tf2c»): la carta deve passarli tutti
 * e due. Anche quello arriva già unito («named@C01+cost_le=2»).
 */
function addCardFilters(t: TemplateDef) {
  const keys: string[] = [];
  for (let i = 0; i < t.params.length; i++) {
    const d = t.params[i];
    if (d.type !== 'enum' || !d.options!.some((x) => x.v === 'named')) continue;
    const key = d.key;
    const show = d.showIf;
    // Il filtro delle carte contate da una condizione lo completa già condKey.
    if (key !== 'qpf') keys.push(key);
    t.params.splice(i + 1, 0, {
      key: `${key}c`,
      label: 'Quale carta (per il filtro)',
      type: 'card',
      def: DEFAULT_CARD,
      showIf: (p) => (!show || show(p)) && CARD_FILTERS.includes(str(p, key)),
    });
    i++;
    // Il secondo filtro va dopo il numero N del primo, se c'è.
    const next = t.params[i + 1];
    const at = next?.type === 'int' && next.label.startsWith('N del filtro') ? i + 2 : i + 1;
    const two = (p: P) => (!show || show(p)) && str(p, key) !== 'none';
    const k2 = `${key}2`;
    t.params.splice(
      at,
      0,
      { key: k2, label: 'E anche… (secondo filtro)', type: 'enum', options: [{ v: 'none', label: 'nessun altro filtro' }, ...d.options!.filter((x) => x.v !== 'none')], def: 'none', showIf: two },
      { key: `${k2}c`, label: 'Quale carta (per il secondo filtro)', type: 'card', def: DEFAULT_CARD, showIf: (p) => two(p) && CARD_FILTERS.includes(str(p, k2)) },
      { ...int(`${k2}n`, 'N del secondo filtro', 0, 12, 3), showIf: (p) => two(p) && FILTER_N.includes(str(p, k2)) },
    );
    i = at + 2;
  }
  if (!keys.length) return;
  const norm = (p: P): P => {
    let q = p;
    for (const k of keys) {
      const f = filterKey(p, k);
      if (f !== str(p, k)) q = { ...q, [k]: f };
    }
    return q;
  };
  const text = t.text;
  t.text = (p) => text(norm(p));
  if (t.act) {
    const act = t.act;
    t.act = (p) => act(norm(p));
  }
  if (t.build) {
    const build = t.build;
    t.build = (p) => build(norm(p));
  }
}
TEMPLATE_LIST.forEach(addCardFilters);

export const TEMPLATES: Record<string, TemplateDef> = Object.fromEntries(TEMPLATE_LIST.map((t) => [t.id, t]));

/** Il numero principale di un modello d'azione, quello che «migliora» ogni N volte: «Quanto» o «Quanti». */
export function amountKey(t: TemplateDef): string | undefined {
  return t.params.find((d) => d.type === 'int' && (d.key === 'amount' || d.key === 'n'))?.key;
}

// ---------- Momenti alternativi (`on`) per i modelli d'azione ----------

export interface Trigger {
  v: string;
  label: string;
  test: (g: G, self: Unit, ev: Ev) => boolean;
  /** L'evento ha una carta (giocata, eliminata, pescata…) che si può filtrare. */
  filterable?: boolean;
  /** Si può dire «dove»: succede in un rione («in»), o la carta parte da un rione («from»). */
  at?: 'in' | 'from';
  /** Vale per le carte di chiunque: si può dire «di chi». */
  sides?: boolean;
}

const isPlay = (ev: Ev) => ev.type === 'arrived' && !!ev.played;

export const TRIGGERS: Trigger[] = [
  { v: 'own_play_here', label: "Quando giochi un'altra carta qui", test: (_g, s, e) => isPlay(e) && e.unit!.side === s.side && e.unit!.zone === s.zone && e.unit !== s , filterable: true },
  { v: 'own_play_any', at: 'in', label: "Quando giochi un'altra carta", test: (_g, s, e) => isPlay(e) && e.unit!.side === s.side && e.unit !== s , filterable: true },
  { v: 'foe_play_here', label: "Quando l'avversario gioca una carta qui", test: (_g, s, e) => isPlay(e) && e.unit!.side !== s.side && e.unit!.zone === s.zone , filterable: true },
  { v: 'own_event', at: 'in', label: 'Quando giochi un Evento', test: (_g, s, e) => e.type === 'event_played' && e.side === s.side, filterable: true },
  { v: 'foe_event', at: 'in', label: "Quando l'avversario gioca un Evento", test: (_g, s, e) => e.type === 'event_played' && e.side !== s.side, filterable: true },
  { v: 'foe_play_any', at: 'in', label: "Quando l'avversario gioca una carta", test: (_g, s, e) => isPlay(e) && e.unit!.side !== s.side , filterable: true },
  { v: 'self_eliminated', label: 'Quando viene eliminata', test: (_g, s, e) => e.type === 'eliminated' && e.unit?.uid === s.uid },
  { v: 'own_eliminated', at: 'in', label: "Quando un'altra tua carta viene eliminata", test: (_g, s, e) => e.type === 'eliminated' && e.unit!.side === s.side && e.unit!.uid !== s.uid , filterable: true },
  { v: 'foe_eliminated', at: 'in', label: 'Quando una carta avversaria viene eliminata', test: (_g, s, e) => e.type === 'eliminated' && e.unit!.side !== s.side , filterable: true },
  { v: 'any_eliminated', at: 'in', sides: true, label: "Quando un'altra carta viene eliminata", test: (_g, s, e) => e.type === 'eliminated' && e.unit?.uid !== s.uid, filterable: true },
  { v: 'self_moved', label: 'Quando viene spostata', test: (_g, s, e) => e.type === 'moved' && e.unit?.uid === s.uid },
  { v: 'moved_here', sides: true, label: 'Quando una carta si sposta qui', test: (_g, s, e) => e.type === 'moved' && e.to === s.zone && e.unit?.uid !== s.uid , filterable: true },
  { v: 'any_moved', sides: true, at: 'from', label: "Quando un'altra carta viene spostata", test: (_g, s, e) => e.type === 'moved' && e.unit?.uid !== s.uid, filterable: true },
  { v: 'own_moved', at: 'from', label: 'Quando una tua carta viene spostata (anche questa)', test: (_g, s, e) => e.type === 'moved' && !!e.unit && e.unit.side === s.side, filterable: true },
  { v: 'foe_moved', at: 'from', label: 'Quando una carta avversaria viene spostata', test: (_g, s, e) => e.type === 'moved' && !!e.unit && e.unit.side !== s.side, filterable: true },
  { v: 'own_draw', label: 'Quando peschi', test: (_g, s, e) => e.type === 'drawn' && e.side === s.side , filterable: true },
  { v: 'foe_draw', label: "Quando l'avversario pesca", test: (_g, s, e) => e.type === 'drawn' && e.side !== s.side , filterable: true },
  { v: 'own_discard', label: 'Quando scarti una carta', test: (_g, s, e) => e.type === 'discarded' && e.side === s.side , filterable: true },
  { v: 'self_gained', label: `Quando guadagna ${W.pres}`, test: (_g, s, e) => e.type === 'gained' && e.unit?.uid === s.uid },
  { v: 'self_lost', label: `Quando perde ${W.pres}`, test: (_g, s, e) => e.type === 'lost' && e.unit?.uid === s.uid },
  {
    v: 'self_text',
    label: 'Quando il suo testo cambia (sostituito, tolto o con un testo in più)',
    test: (_g, s, e) => e.type === 'text_changed' && e.unit?.uid === s.uid,
  },
  { v: 'any_returned', sides: true, at: 'from', label: 'Quando una carta torna in mano', test: (_g, _s, e) => e.type === 'returned' , filterable: true },
  { v: 'any_silenced', sides: true, at: 'in', label: "Quando una carta perde l'effetto", test: (_g, s, e) => e.type === 'silenced' && e.unit?.uid !== s.uid , filterable: true },
  { v: 'self_fused', label: "Quando si unisce con un'altra carta", test: (_g, s, e) => e.type === 'fused' && (e.unit?.uid === s.uid || e.other?.uid === s.uid) },
  { v: 'own_gained', at: 'in', label: `Quando un'altra tua carta guadagna ${W.pres}`, test: (_g, s, e) => e.type === 'gained' && !!e.unit && e.unit.side === s.side && e.unit.uid !== s.uid, filterable: true },
  {
    v: 'side_full',
    label: 'Quando il tuo lato qui si riempie',
    test: (g, s, e) => (e.type === 'arrived' || e.type === 'moved' || e.type === 'side_changed') && !!e.unit && e.unit.side === s.side && e.unit.zone === s.zone && freeSlots(g, s.side, s.zone) <= 0,
  },
  {
    v: 'foe_side_full',
    label: 'Quando il lato avversario qui si riempie',
    test: (g, s, e) => (e.type === 'arrived' || e.type === 'moved' || e.type === 'side_changed') && !!e.unit && e.unit.side !== s.side && e.unit.zone === s.zone && freeSlots(g, e.unit.side, s.zone) <= 0,
  },
  { v: 'lead_here', label: 'Quando passi in testa in questo rione', test: (_g, s, e) => e.type === 'lead' && e.side === s.side && e.zone === s.zone },
  { v: 'unlead_here', label: 'Quando perdi il comando di questo rione', test: (_g, s, e) => e.type === 'lead' && e.was === s.side && e.zone === s.zone },
  { v: 'lead_any', label: 'Quando passi in testa in un rione', test: (_g, s, e) => e.type === 'lead' && e.side === s.side },
  { v: 'unlead_any', label: 'Quando perdi il comando di un rione', test: (_g, s, e) => e.type === 'lead' && e.was === s.side },
  {
    v: 'self_kills', at: 'in',
    label: "Quando elimina un'altra carta",
    test: (_g, s, e) => e.type === 'eliminated' && e.unit?.uid !== s.uid && e.src?.uid === s.uid,
    filterable: true,
  },
  {
    v: 'own_hand_in',
    label: 'Quando una carta entra nella tua mano non dal tuo mazzo',
    test: (_g, s, e) => (e.type === 'hand_added' && e.side === s.side) || (e.type === 'returned' && !!e.unit?.code && e.unit.owner === s.side),
  },
  {
    v: 'own_created_in', at: 'in',
    label: "Quando un'altra carta creata entra in gioco dalla tua parte",
    test: (_g, s, e) => (e.type === 'arrived' || e.type === 'side_changed') && !!e.unit && e.unit.uid !== s.uid && e.unit.side === s.side && (!e.unit.code || !!e.unit.data.created),
    filterable: true,
  },
  {
    v: 'foe_created_in', at: 'in',
    label: "Quando una carta creata entra in gioco dalla parte dell'avversario",
    test: (_g, s, e) => (e.type === 'arrived' || e.type === 'side_changed') && !!e.unit && e.unit.side !== s.side && (!e.unit.code || !!e.unit.data.created),
    filterable: true,
  },
  { v: 'own_play_else', label: "Quando giochi un'altra carta in un altro rione", test: (_g, s, e) => isPlay(e) && e.unit!.side === s.side && e.unit!.zone !== s.zone, filterable: true },
  { v: 'threat_revealed', label: `Quando si scopre un ${W.threat}`, test: (_g, _s, e) => e.type === 'threat_revealed' },
  { v: 'threat_here', label: `Quando si scopre l'${W.threat} di questo rione`, test: (_g, s, e) => e.type === 'threat_revealed' && e.zone === s.zone },
  { v: 'own_roll', label: 'Quando lanci un dado', test: (_g, s, e) => e.type === 'rolled' && e.side === s.side },
  { v: 'own_roll_6', label: 'Quando lanci un dado ed esce 6', test: (_g, s, e) => e.type === 'rolled' && e.side === s.side && e.amount === 6 },
  { v: 'own_roll_1', label: 'Quando lanci un dado ed esce 1', test: (_g, s, e) => e.type === 'rolled' && e.side === s.side && e.amount === 1 },
  { v: 'foe_roll', label: "Quando l'avversario lancia un dado", test: (_g, s, e) => e.type === 'rolled' && e.side !== s.side },
  { v: 'foe_discard', label: "Quando l'avversario scarta una carta", test: (_g, s, e) => e.type === 'discarded' && e.side !== s.side, filterable: true },
  { v: 'own_lost', at: 'in', label: `Quando un'altra tua carta perde ${W.pres}`, test: (_g, s, e) => e.type === 'lost' && !!e.unit && e.unit.side === s.side && e.unit.uid !== s.uid, filterable: true },
  { v: 'foe_lost', at: 'in', label: `Quando una carta avversaria perde ${W.pres}`, test: (_g, s, e) => e.type === 'lost' && !!e.unit && e.unit.side !== s.side, filterable: true },
  { v: 'foe_gained', at: 'in', label: `Quando una carta avversaria guadagna ${W.pres}`, test: (_g, s, e) => e.type === 'gained' && !!e.unit && e.unit.side !== s.side, filterable: true },
  { v: 'self_exiled', label: 'Quando viene esiliata', test: (_g, s, e) => e.type === 'exiled' && e.unit?.uid === s.uid },
  { v: 'any_exiled', sides: true, at: 'in', label: "Quando un'altra carta viene esiliata", test: (_g, s, e) => e.type === 'exiled' && e.unit?.uid !== s.uid, filterable: true },
  { v: 'any_transformed', sides: true, at: 'in', label: "Quando un'altra carta si trasforma", test: (_g, s, e) => e.type === 'transformed' && e.unit?.uid !== s.uid, filterable: true },
  { v: 'self_side', label: 'Quando cambia lato', test: (_g, s, e) => e.type === 'side_changed' && e.unit?.uid === s.uid },
  // «side» è il lato nuovo: chi la riceve e chi la perde.
  { v: 'side_to_own', at: 'in', label: 'Quando una carta avversaria passa dalla tua parte', test: (_g, s, e) => e.type === 'side_changed' && e.unit?.uid !== s.uid && e.side === s.side, filterable: true },
  { v: 'side_to_foe', at: 'in', label: "Quando un'altra tua carta passa all'avversario", test: (_g, s, e) => e.type === 'side_changed' && e.unit?.uid !== s.uid && e.side !== s.side, filterable: true },
  { v: 'own_activated', at: 'in', label: "Quando usi l'«Attiva» di un'altra tua carta", test: (_g, s, e) => e.type === 'activated' && e.side === s.side && e.unit?.uid !== s.uid, filterable: true },
  { v: 'self_shield', label: 'Quando il suo Scudo assorbe una perdita', test: (_g, s, e) => e.type === 'shielded' && e.unit?.uid === s.uid },
  { v: 'foe_activated', at: 'in', label: "Quando l'avversario usa l'«Attiva» di una carta", test: (_g, s, e) => e.type === 'activated' && e.side !== s.side, filterable: true },
  { v: 'self_objective', label: 'Quando completi il suo obiettivo', test: (_g, s, e) => e.type === 'objective' && e.side === s.side && e.code === s.code },
  { v: 'own_objective', label: 'Quando completi un obiettivo (di una carta qualsiasi)', test: (_g, s, e) => e.type === 'objective' && e.side === s.side },
  { v: 'foe_objective', label: "Quando l'avversario completa un obiettivo", test: (_g, s, e) => e.type === 'objective' && e.side !== s.side },
];
/** Gli inneschi a un obiettivo completato (il motore lo annuncia solo se una carta ne ha uno). */
export const GOAL_TRIGGERS = ['self_objective', 'own_objective', 'foe_objective'];
/** Di chi è la carta di una reazione «di chiunque», e dove deve succedere. */
export const TRIG_SIDES: Opt[] = [
  { v: 'any', label: 'di chiunque' },
  { v: 'own', label: 'solo le tue' },
  { v: 'foe', label: "solo quelle dell'avversario" },
];
export const TRIG_PLACES: Opt[] = [
  { v: 'any', label: 'dovunque' },
  { v: 'here', label: 'solo in questo rione' },
  { v: 'else', label: 'solo negli altri rioni' },
  { v: 'near', label: 'solo nei rioni vicini' },
];
const PLACE_TEXT: Record<string, Record<string, string>> = {
  in: { here: 'qui', else: 'in un altro rione', near: 'in un rione vicino' },
  from: { here: 'da qui', else: 'da un altro rione', near: 'da un rione vicino' },
};
/** La carta della reazione è del lato giusto e nel posto giusto? */
export function trigFits(trig: Trigger, s: Unit, e: Ev, es?: string, ew?: string): boolean {
  if (es && trig.sides && (e.unit ? e.unit.side === s.side : e.side === s.side) !== (es === 'own')) return false;
  if (!ew || !trig.at) return true;
  const z = e.type === 'moved' ? e.from : (e.zone ?? e.unit?.zone);
  if (z === undefined || z < 0) return false;
  return ew === 'here' ? z === s.zone : ew === 'else' ? z !== s.zone : Math.abs(z - s.zone) === 1;
}
/** Gli inneschi a chi passa in testa in un rione (il motore lo controlla solo se una carta ne ha uno). */
export const LEAD_TRIGGERS = ['lead_here', 'unlead_here', 'lead_any', 'unlead_any'];
/** Gli inneschi che riguardano un rione, senza una carta: lì «nel rione di quella carta» si legge «in quel rione». */
export const ZONE_TRIGGERS = [...LEAD_TRIGGERS, 'threat_revealed', 'threat_here'];
/** Gli inneschi di un lancio: gli effetti possono usarne il risultato. */
export const ROLL_TRIGGERS = ['own_roll', 'own_roll_6', 'own_roll_1', 'foe_roll'];

/** L'etichetta dell'innesco con di chi, dove e il filtro sulla carta: «Quando giochi un'altra carta con Costo 3 o meno qui». */
export function triggerLabel(on: string, ef?: string, en?: number, es?: string, ew?: string): string {
  const trig = TRIGGERS.find((t) => t.v === on);
  let label = trig?.label ?? on;
  if (es && trig?.sides) label = label.replace(/(un'altra|una) carta/, (_m, art: string) => (es === 'foe' ? 'una carta avversaria' : `${art} tua carta`));
  const place = (ew && trig?.at && PLACE_TEXT[trig.at][ew]) || '';
  // «Quando una tua carta viene spostata da qui (anche questa)».
  if (place) label = label.includes(' (') ? label.replace(' (', ` ${place} (`) : `${label} ${place}`;
  if (!ef || ef === 'none') return label;
  const phrase = filterPhrase(ef, en ?? 0, false);
  const m = /\b(carta avversaria|carta|Evento)\b/.exec(label);
  if (!m) return `${label} una carta ${phrase}`;
  const end = m.index + m[0].length;
  // «Quando giochi qui un'altra carta con Costo 3 o meno»: il «qui» va prima, così il filtro chiude la frase.
  const tail = label.slice(end);
  if (tail === ' qui' || (place && tail === ` ${place}`)) {
    const head = label.slice(0, m.index);
    const art = /(un'altra tua |una tua |un'altra |una |un |la )$/.exec(head);
    if (art) return `${head.slice(0, art.index)}${tail.trim()} ${art[0]}${m[0]} ${phrase}`;
  }
  return `${label.slice(0, end)} ${phrase}${label.slice(end)}`;
}

/** Le azioni che hanno senso a inizio partita, quando nessuna carta è in gioco: mano, mazzi, Dadi, Imprevisti. */
/** I rioni in cui «Mette in gioco» può mettere una carta a inizio partita o alla pesca (la carta non ha ancora un rione). */
export const GS_PLACE = ['random', 'center', 'zone0', 'zone2', 'weakest', 'all'];
export const GS_ACTIONS = ['gain_ability', 'summon', 'create', 'draw', 'deck_add', 'deck_buff', 'deck_draw', 'deck_remove', 'deck_copy', 'deck_order', 'deck_xform', 'deck_values', 'charge_perm', 'reveal', 'mark_zone', 'herald', 'tag_draws', 'mark_deck', 'roll'];
/** Le azioni che possono scattare quando la carta viene pescata: quelle di inizio partita, più mani e Dadi. */
export const DRAW_ACTIONS = [...GS_ACTIONS, 'hand_cost', 'hand_boost', 'hand_to_deck', 'discard_foe', 'charge_next', 'deck_swap', 'hand_text'];

/** I momenti in cui la carta non è in un rione: in mano, nel mazzo o appena scartata. */
export const OFF_MOMENTS = ['draw', 'discard', 'hidden'];
/** Le azioni che hanno bisogno di questa carta in gioco: mentre è in mano, nel mazzo o negli scarti non valgono. */
/** Le azioni su un rione che da fuori valgono, ma solo con un rione che non dipende da dove si trova la carta. */
export const OFF_ZONES = ['no_play', 'last_play', 'freeze_total', 'destroy_zone', 'move_window'];
export const OFF_NEVER = ['copy_fx', 'fuse', 'fuse_into', 'fuse_deck', 'tag_draws', 'horde', 'self_to_hand', 'self_revive', 'move_self', 'gain_per', 'gain_ability', 'spread_pres', 'copy_pres', 'give_movable', 'brand', 'freeze_total', 'no_play', 'last_play', 'destroy_zone', 'zones_swap', 'move_window', 'rerun_prev'];

export const ON_MOMENTS: { v: string; label: string; moment: MomentKey }[] = [
  { v: 'arrive', label: "All'arrivo", moment: 'arrive' },
  { v: 'endTurn', label: 'A fine turno', moment: 'endTurn' },
  { v: 'nextEnd', label: 'Alla fine del prossimo turno', moment: 'nextEnd' },
  { v: 'delay', label: 'Ritardo (N)', moment: 'delay' },
  { v: 'startTurn', label: 'A inizio turno', moment: 'startTurn' },
  { v: 'gameEnd', label: 'A fine partita', moment: 'gameEnd' },
  { v: 'gameStart', label: 'Inizio partita', moment: 'gameStart' },
  { v: 'draw', label: 'Alla pesca', moment: 'draw' },
  { v: 'discard', label: 'Allo scarto', moment: 'discard' },
  { v: 'hidden', label: 'Dalla mano o dal mazzo', moment: 'hidden' },
  { v: 'activate', label: 'Attiva', moment: 'activate' },
  ...TRIGGERS.map((t) => ({ v: t.v, label: t.label, moment: 'react' as MomentKey })),
];

/** Il momento di un effetto: quello scelto con `on`, o quello del suo modello. */
export function specMoment(spec: EffectSpec): MomentKey {
  const t = TEMPLATES[spec.template];
  if (!t) return 'none';
  if (t.act && spec.on && spec.on !== 'arrive') return ON_MOMENTS.find((m) => m.v === spec.on)?.moment ?? t.moment;
  return t.moment;
}
