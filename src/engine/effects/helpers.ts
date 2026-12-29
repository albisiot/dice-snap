// Mattoni comuni ai modelli di effetto: bersagli, condizioni, conteggi e scelte.
import { CONFIG } from '../config';
import {
  affinityOf,
  baseLeaders,
  baseOf,
  isMuted,
  baseTotals,
  card,
  cloneG,
  computeBoard,
  findUnit,
  freeSlots,
  fxOf,
  isFrontLine,
  isUntouchable,
  seenBy,
  handUntouchable,
  hasTalent,
  lineNeighbor,
  marginIn,
  neighbors,
  objDone,
  other,
  atRandom,
  randInt,
  unitFamily,
  unitsIn,
  zoneRules,
  type BoardInfo,
} from '../core';
import { ABILITIES, FAMILIES, type Ability, type Ev, type Faction, type G, type Rarity, type Side, type Unit } from '../types';
import { ABILITY_NAMES, FACTION_NAMES, FAMILY_NAMES, RARITY_NAMES, W } from '../theme';

export type P = Record<string, number | string>;
export const num = (p: P, k: string) => Number(p[k] ?? 0);
export const str = (p: P, k: string) => String(p[k] ?? '');

export interface Opt {
  v: string;
  label: string;
}

// ---------- Bersagli ----------

export const TARGET_LABELS: Record<string, string> = {
  self: 'questa carta',
  own_random_here: "un'altra tua carta a caso qui",
  own_weakest_here: 'la tua altra carta più debole qui',
  own_strongest_here: 'la tua altra carta più forte qui',
  own_random_any: "un'altra tua carta a caso",
  own_choose_any: "un'altra tua carta a tua scelta",
  own_choose_here: "un'altra tua carta qui a tua scelta",
  // Le sceglie l'avversario («fchoose»): le sue, o le tue.
  own_fchoose_any: "un'altra tua carta a scelta dell'avversario",
  own_fchoose_here: "un'altra tua carta qui a scelta dell'avversario",
  own_all_here: 'le tue altre carte qui',
  own_all: 'tutte le tue altre carte',
  own_neighbors: 'le tue carte nei rioni vicini',
  foe_strongest_here: 'la carta avversaria più forte qui',
  foe_weakest_here: 'la carta avversaria più debole qui',
  foe_random_here: 'una carta avversaria a caso qui',
  foe_strongest_any: 'la carta avversaria più forte',
  foe_weakest_any: 'la carta avversaria più debole',
  foe_random_any: 'una carta avversaria a caso',
  foe_choose_here: 'una carta avversaria qui a tua scelta',
  foe_choose_any: 'una carta avversaria a tua scelta',
  foe_fchoose_here: "una carta avversaria qui a scelta dell'avversario",
  foe_fchoose_any: "una carta avversaria a scelta dell'avversario",
  foe_all_here: 'tutte le carte avversarie qui',
  foe_all: 'tutte le carte avversarie',
  foe_neighbors: 'le carte avversarie nei rioni vicini',
  all_here: 'tutte le altre carte qui',
  any_strongest_here: 'la carta più forte qui (di chiunque)',
  own_front: 'la tua carta davanti a questa',
  own_behind: 'la tua carta dietro a questa',
  own_cheapest_here: 'la tua altra carta più economica qui',
  own_costliest_here: 'la tua altra carta più costosa qui',
  own_costliest_any: 'la tua altra carta più costosa',
  own_last: "l'ultima altra tua carta arrivata in gioco",
  own_weakest_else: 'la tua carta più debole negli altri rioni',
  own_all_others: 'le tue carte negli altri rioni',
  foe_cheapest_here: 'la carta avversaria più economica qui',
  foe_costliest_here: 'la carta avversaria più costosa qui',
  foe_cheapest_any: 'la carta avversaria più economica',
  foe_costliest_any: 'la carta avversaria più costosa',
  foe_last: "l'ultima carta avversaria arrivata in gioco",
  foe_strongest_else: 'la carta avversaria più forte negli altri rioni',
  foe_weakest_else: 'la carta avversaria più debole negli altri rioni',
  foe_all_others: 'le carte avversarie negli altri rioni',
  any_weakest_here: 'la carta più debole qui (di chiunque)',
  all_any: 'tutte le altre carte in gioco',
  own_all_left: 'le tue carte nel rione a sinistra',
  own_all_right: 'le tue carte nel rione a destra',
  foe_all_left: 'le carte avversarie nel rione a sinistra',
  foe_all_right: 'le carte avversarie nel rione a destra',
  own_weakest_each: 'la tua carta più debole in ogni rione',
  own_strongest_each: 'la tua carta più forte in ogni rione',
  own_random_each: 'una tua carta a caso in ogni rione',
  own_random_other_each: "un'altra tua carta a caso in ogni rione",
  foe_top_new: `le carte con più ${W.pres} giocate dall'avversario in questo turno (tutte quelle a pari merito)`,
  foe_weakest_each: 'la carta avversaria più debole in ogni rione',
  foe_strongest_each: 'la carta avversaria più forte in ogni rione',
  own_alone_else: 'le tue carte rimaste da sole negli altri rioni',
  any_random_new_here: "un'altra carta a caso, tua o avversaria, giocata qui in questo turno",
  foe_random_new_here: 'una carta avversaria a caso giocata qui in questo turno',
  half_each: 'metà delle altre carte in gioco di ogni giocatore, a caso, arrotondando per difetto',
  own_strongest_else: 'la tua carta più forte negli altri rioni',
  own_random_else: 'una tua carta a caso negli altri rioni',
  own_random_evelse: 'una tua carta a caso in un rione diverso da quello di quella carta',
  own_choose_else: 'una tua carta negli altri rioni a tua scelta',
  own_first_here: 'la tua prima altra carta arrivata qui',
  own_last_here: "l'ultima altra tua carta arrivata qui",
  any_last_here: "l'ultima altra carta arrivata qui (di chiunque)",
  own_last_played: "l'ultima altra carta che hai giocato",
  foe_last_played: "l'ultima carta giocata dall'avversario",
  own_last_moved: "l'ultima tua carta spostata",
  any_choose_any: 'una carta in gioco a tua scelta (tua o avversaria)',
  any_choose_here: 'una carta qui a tua scelta (tua o avversaria)',
  any_random_here: "un'altra carta a caso qui (di chiunque)",
  all_here_self: 'tutte le carte qui (anche questa)',
  foe_random_back: 'una carta avversaria a caso nel rione da cui questa si è spostata',
  foe_strongest_back: 'la carta avversaria più forte nel rione da cui questa si è spostata',
  foe_weakest_back: 'la carta avversaria più debole nel rione da cui questa si è spostata',
  foe_all_back: 'le carte avversarie nel rione da cui questa si è spostata',
  event_creator: 'la carta che ha creato quella carta',
  event_unit: 'quella carta',
  prev_unit: 'la stessa carta',
};
/** Nell'EDITOR alcune scelte hanno un nome più lungo del testo della carta. */
const TARGET_HINTS: Record<string, string> = { prev_unit: "la stessa carta (colpita dall'effetto prima)" };

/** Dove c'è «quella carta» c'è anche «la stessa carta» dell'effetto prima (solo negli effetti legati con «Se lo fai»). */
const opts = (keys: string[]): Opt[] => (keys.includes('event_unit') && !keys.includes('prev_unit') ? [...keys, 'prev_unit'] : keys).map((v) => ({ v, label: TARGET_HINTS[v] ?? TARGET_LABELS[v] }));

export const T_OWN_ONE = [
  'self',
  'own_random_here',
  'own_weakest_here',
  'own_strongest_here',
  'own_cheapest_here',
  'own_costliest_here',
  'own_costliest_any',
  'own_random_any',
  'own_choose_any',
  'own_choose_here',
  'own_fchoose_any',
  'own_fchoose_here',
  'own_last',
  'own_weakest_else',
  'own_strongest_else',
  'own_random_else',
  'own_random_evelse',
  'own_choose_else',
  'own_first_here',
  'own_last_here',
  'own_last_played',
  'own_last_moved',
  'own_front',
  'own_behind',
];
export const T_OWN_GROUP = [
  'own_all_here',
  'own_all',
  'own_neighbors',
  'own_all_others',
  'own_all_left',
  'own_all_right',
  'own_weakest_each',
  'own_strongest_each',
  'own_random_each',
  'own_random_other_each',
  'own_alone_else',
];
export const T_FOE_ONE = [
  'foe_strongest_here',
  'foe_weakest_here',
  'foe_random_here',
  'foe_cheapest_here',
  'foe_costliest_here',
  'foe_strongest_any',
  'foe_weakest_any',
  'foe_random_any',
  'foe_cheapest_any',
  'foe_costliest_any',
  'foe_last',
  'foe_last_played',
  'foe_strongest_else',
  'foe_weakest_else',
  'foe_choose_here',
  'foe_choose_any',
  'foe_fchoose_here',
  'foe_fchoose_any',
  'foe_random_back',
  'foe_strongest_back',
  'foe_weakest_back',
];
export const T_FOE_GROUP = ['foe_all_here', 'foe_all', 'foe_neighbors', 'foe_all_others', 'foe_all_left', 'foe_all_right', 'foe_weakest_each', 'foe_strongest_each', 'foe_all_back'];
/** Bersagli di entrambe le parti. */
export const T_ANY = ['all_here', 'all_here_self', 'all_any', 'any_strongest_here', 'any_weakest_here', 'any_random_here', 'any_choose_here', 'any_choose_any'];

export const TARGETS_OWN = opts([...T_OWN_ONE, ...T_OWN_GROUP, 'event_unit', 'event_creator']);
export const TARGETS_FOE = opts([...T_FOE_ONE, ...T_FOE_GROUP, 'event_unit']);
export const TARGETS_FOE_ONE = opts([...T_FOE_ONE, 'event_unit']);
export const TARGETS_ANY_ONE = opts([...T_FOE_ONE, 'own_weakest_here', 'own_random_any', 'own_choose_any', 'any_random_here', 'any_choose_here', 'any_choose_any', 'event_unit']);
export const TARGETS_SILENCE = opts([...T_FOE_ONE, 'foe_all_here', 'all_here', 'event_unit']);
export const TARGETS_DOUBLE = opts(['self', 'own_strongest_here', 'own_weakest_here', 'own_choose_any', 'own_front', 'own_behind', ...T_FOE_ONE, 'own_all_here', 'foe_all_here', 'all_here', 'all_here_self', 'event_unit']);
/** Un elenco di bersagli a scelta, per i modelli che ne usano solo alcuni. */
export const targetOpts = opts;

export function isChoose(key: string) {
  return key.includes('choose');
}
/** Chi sceglie il bersaglio: chi ha la carta, o l'avversario. */
const chooserOf = (key: string, self: Unit): Side => (key.includes('fchoose') ? other(self.side) : self.side);

/** Aggiunge un filtro al bersaglio: «foe_all_here» + Costo 3 o meno → «foe_all_here|cost_le:3». */
export function withFilter(key: string, kind: string, n: number): string {
  if (!kind || kind === 'none' || key === 'self') return key;
  return `${key.split('|')[0]}|${kind}:${n}`;
}

/** «In quale rione»: dove guardano i bersagli «qui» (e le azioni su un rione) quando non è il rione di questa carta. */
export const AT_TEXT: Record<string, string> = {
  center: 'nel rione centrale',
  pickz: 'in un rione a tua scelta',
  losing: 'in un rione dove stai perdendo',
  winning: 'in un rione dove stai vincendo',
  other: 'in un altro rione a caso',
  left: 'nel rione a sinistra',
  right: 'nel rione a destra',
  ev_zone: 'nel rione di quella carta',
  prev_zone: 'nel rione della carta colpita',
};
/** Un bersaglio «qui» si può cercare anche in un altro rione: «foe_weakest_here» + «center» → «foe_weakest_here@center». */
export const isHere = (key: string) => /_here(_self)?$/.test(key);
/** I rioni dove c'è almeno una carta per quel bersaglio. */
export const zonesWith = (g: G, self: Unit, target: string, ev?: Ev): number[] =>
  [0, 1, 2].filter((z) => z < CONFIG.zones && !g.s.zones[z]?.destroyed && candidates(g, self, inZone(target, z), ev).length > 0);
/** Il bersaglio cercato nel rione z: «foe_weakest_here|cost_le:3» → «foe_weakest_here@1|cost_le:3». */
export const inZone = (target: string, z: number | string): string => {
  const [base, f] = target.split('|');
  return `${base.split('@')[0]}@${z}${f === undefined ? '' : `|${f}`}`;
};
/** Il bersaglio senza filtri, «Quante carte» e rione. */
export const bareTarget = (key: string): string => key.split(/[|#@]/)[0];

/** Le carte candidate per un bersaglio (filtrate, prima di scegliere la più forte/debole). */
function candidates(g: G, self: Unit, key: string, ev?: Ev): Unit[] {
  const [base, f] = key.split('|');
  const ex = g.rt.exclude;
  let list = ex ? baseCandidates(g, self, base, ev).filter((u) => !ex.has(u.uid)) : baseCandidates(g, self, base, ev);
  // Le carte intoccabili non si vedono e non si scelgono (tranne questa stessa carta).
  if (g.db.untouchable?.size) list = list.filter((u) => u.uid === self.uid || !isUntouchable(g, u));
  if (!f || list.length === 0) return list;
  const [kind, n] = f.split(':');
  const board = computeBoard(g);
  const pres = (x: Unit) => board.pres.get(x.uid) ?? 0;
  const out = list.filter((u) => unitPasses(g, u, kind, Number(n), pres, self));
  return hasFilter(kind, ['top_pres']) ? topOnly(out, pres) : hasFilter(kind, ['low_pres']) ? topOnly(out, (u) => -pres(u)) : out;
}

/** «con l'Influenza più alta»: solo le carte che hanno il valore più alto del gruppo (anche a pari merito). */
export function topOnly(list: Unit[], presOf: (u: Unit) => number): Unit[] {
  if (list.length === 0) return list;
  const m = Math.max(...list.map(presOf));
  return list.filter((u) => presOf(u) === m);
}

/** «2 altre tue carte a caso», «le 3 carte avversarie più forti qui»: il bersaglio con «Quante carte». */
const COUNTED: Record<string, (k: number) => string> = {
  own_random_here: (k) => `${k} altre tue carte a caso qui`,
  own_random_any: (k) => `${k} altre tue carte a caso`,
  own_random_else: (k) => `${k} tue carte a caso negli altri rioni`,
  own_random_evelse: (k) => `${k} tue carte a caso in rioni diversi da quello di quella carta`,
  own_weakest_here: (k) => `le tue ${k} altre carte più deboli qui`,
  own_strongest_here: (k) => `le tue ${k} altre carte più forti qui`,
  own_cheapest_here: (k) => `le tue ${k} altre carte più economiche qui`,
  own_costliest_here: (k) => `le tue ${k} altre carte più costose qui`,
  own_costliest_any: (k) => `le tue ${k} altre carte più costose`,
  own_weakest_else: (k) => `le tue ${k} carte più deboli negli altri rioni`,
  own_strongest_else: (k) => `le tue ${k} carte più forti negli altri rioni`,
  foe_random_here: (k) => `${k} carte avversarie a caso qui`,
  foe_random_any: (k) => `${k} carte avversarie a caso`,
  foe_strongest_here: (k) => `le ${k} carte avversarie più forti qui`,
  foe_weakest_here: (k) => `le ${k} carte avversarie più deboli qui`,
  foe_cheapest_here: (k) => `le ${k} carte avversarie più economiche qui`,
  foe_costliest_here: (k) => `le ${k} carte avversarie più costose qui`,
  foe_strongest_any: (k) => `le ${k} carte avversarie più forti`,
  foe_weakest_any: (k) => `le ${k} carte avversarie più deboli`,
  foe_cheapest_any: (k) => `le ${k} carte avversarie più economiche`,
  foe_costliest_any: (k) => `le ${k} carte avversarie più costose`,
  foe_strongest_else: (k) => `le ${k} carte avversarie più forti negli altri rioni`,
  foe_weakest_else: (k) => `le ${k} carte avversarie più deboli negli altri rioni`,
  any_strongest_here: (k) => `le ${k} carte più forti qui (di chiunque)`,
  any_weakest_here: (k) => `le ${k} carte più deboli qui (di chiunque)`,
};
/** I bersagli che accettano «Quante carte». */
export const COUNTABLE = Object.keys(COUNTED);
/** L'etichetta di un bersaglio, anche con «Quante carte» («own_random_any#3»). */
export function countedLabel(base: string, k: number): string {
  return COUNTED[base]?.(k) ?? TARGET_LABELS[base] ?? base;
}

function baseCandidates(g: G, self: Unit, key: string, ev?: Ev): Unit[] {
  const s = g.s;
  const mine = self.side;
  const foe = other(mine);
  // «own_weakest_here@1»: «qui» è il rione 1, non quello di questa carta.
  const at = key.indexOf('@');
  const z = at < 0 ? self.zone : Number(key.slice(at + 1));
  if (at >= 0) key = key.slice(0, at);
  switch (key.replace('fchoose', 'choose')) {
    case 'self':
      return s.units.includes(self) ? [self] : [];
    case 'event_unit':
      return ev?.unit && s.units.includes(ev.unit) ? [ev.unit] : [];
    case 'prev_unit':
      return s.units.filter((u) => g.rt.prev.some((p) => p.uid === u.uid));
    case 'own_random_here':
    case 'own_weakest_here':
    case 'own_strongest_here':
    case 'own_choose_here':
    case 'own_all_here':
      return unitsIn(g, z, mine).filter((u) => u !== self);
    case 'own_random_any':
    case 'own_choose_any':
    case 'own_costliest_any':
    case 'own_all':
      return s.units.filter((u) => u.side === mine && u !== self);
    case 'own_neighbors':
      return s.units.filter((u) => u.side === mine && neighbors(z).includes(u.zone));
    case 'foe_strongest_here':
    case 'foe_weakest_here':
    case 'foe_random_here':
    case 'foe_choose_here':
    case 'foe_all_here':
      return unitsIn(g, z, foe);
    case 'foe_strongest_any':
    case 'foe_weakest_any':
    case 'foe_random_any':
    case 'foe_choose_any':
    case 'foe_all':
      return s.units.filter((u) => u.side === foe);
    case 'foe_neighbors':
      return s.units.filter((u) => u.side === foe && neighbors(z).includes(u.zone));
    case 'all_here':
      return unitsIn(g, z).filter((u) => u !== self);
    case 'any_strongest_here':
      return unitsIn(g, z).filter((u) => u !== self);
    case 'own_front':
    case 'own_behind': {
      const u = lineNeighbor(g, self, key === 'own_front' ? 'front' : 'behind');
      return u ? [u] : [];
    }
    case 'own_cheapest_here':
    case 'own_costliest_here':
      return unitsIn(g, z, mine).filter((u) => u !== self);
    case 'own_last':
      return s.units.filter((u) => u.side === mine && u !== self);
    case 'own_weakest_else':
    case 'own_strongest_else':
    case 'own_random_else':
    case 'own_choose_else':
    case 'own_all_others':
      return s.units.filter((u) => u.side === mine && u.zone !== z);
    case 'own_random_evelse': {
      // Il rione di «quella carta» (anche appena eliminata o spostata via): le tue carte negli altri.
      const ez = ev?.zone ?? ev?.unit?.zone;
      return ez === undefined ? [] : s.units.filter((u) => u.side === mine && u.zone !== ez);
    }
    case 'own_first_here':
    case 'own_last_here':
      return unitsIn(g, z, mine).filter((u) => u !== self);
    case 'any_last_here':
      return unitsIn(g, z).filter((u) => u !== self);
    case 'own_last_played':
      return s.units.filter((u) => u.side === mine && u !== self && !!u.code && u.data.played !== undefined);
    case 'foe_last_played':
      return s.units.filter((u) => u.side === foe && !!u.code && u.data.played !== undefined);
    case 'own_last_moved':
      return s.units.filter((u) => u.side === mine && u.data.movedAt !== undefined);
    case 'foe_cheapest_here':
    case 'foe_costliest_here':
      return unitsIn(g, z, foe);
    case 'foe_cheapest_any':
    case 'foe_costliest_any':
    case 'foe_last':
      return s.units.filter((u) => u.side === foe);
    case 'foe_strongest_else':
    case 'foe_weakest_else':
    case 'foe_all_others':
      return s.units.filter((u) => u.side === foe && u.zone !== z);
    case 'any_weakest_here':
      return unitsIn(g, z).filter((u) => u !== self);
    case 'own_all_left':
    case 'own_all_right':
      return unitsIn(g, z + (key === 'own_all_left' ? -1 : 1), mine);
    case 'foe_all_left':
    case 'foe_all_right':
      return unitsIn(g, z + (key === 'foe_all_left' ? -1 : 1), foe);
    case 'own_weakest_each':
    case 'own_strongest_each':
    case 'own_random_each':
      return s.units.filter((u) => u.side === mine);
    case 'own_random_other_each':
      return s.units.filter((u) => u.side === mine && u !== self);
    case 'foe_top_new': {
      const list = s.units.filter((u) => u.side === foe && u.data.played === s.turn);
      const b = computeBoard(g);
      return topOnly(list, (x) => b.pres.get(x.uid) ?? 0);
    }
    case 'foe_weakest_each':
    case 'foe_strongest_each':
      return s.units.filter((u) => u.side === foe);
    case 'own_alone_else':
      return s.units.filter((u) => u.side === mine && u.zone !== z && unitsIn(g, u.zone, mine).length === 1);
    case 'any_random_new_here':
      return unitsIn(g, z).filter((u) => u !== self && u.data.played === s.turn);
    case 'foe_random_new_here':
      return unitsIn(g, z, foe).filter((u) => u.data.played === s.turn);
    case 'all_any':
    case 'any_choose_any':
      return s.units.filter((u) => u !== self);
    case 'any_choose_here':
    case 'any_random_here':
      return unitsIn(g, z).filter((u) => u !== self);
    case 'all_here_self':
      return unitsIn(g, z);
    case 'foe_random_back':
    case 'foe_strongest_back':
    case 'foe_weakest_back':
    case 'foe_all_back':
      return self.data.prevZone === undefined ? [] : unitsIn(g, self.data.prevZone, foe);
    case 'event_creator': {
      // Chi ha creato «quella carta», se è ancora in gioco.
      const by = ev?.unit?.data.by;
      return by === undefined ? [] : s.units.filter((u) => u.uid === by);
    }
  }
  return [];
}

// Il Costo di una carta in gioco: quello scritto, più i cambi fatti mentre è in gioco («Cambia il Costo di carte in
// gioco»). Gli sconti che aveva in mano non contano qui.
const costOfUnit = (g: G, u: Unit) => (u.code ? Math.max(0, card(g, u.code).cost + (u.data.costShift ?? 0)) : 0);

/** Come si sceglie fra i candidati: la più forte, la più debole, la più economica, a caso, l'ultima arrivata, oppure tutte. */
function pickMode(key: string): 'strong' | 'weak' | 'cheap' | 'costly' | 'random' | 'last' | 'first' | 'played' | 'moved' | 'all' {
  const base = key.split(/[|@]/)[0];
  if (base === 'own_first_here') return 'first';
  if (base === 'own_last_here' || base === 'any_last_here') return 'last';
  if (base === 'own_last_played' || base === 'foe_last_played') return 'played';
  if (base === 'own_last_moved') return 'moved';
  if (base.includes('_strongest_')) return 'strong';
  if (base.includes('_weakest_')) return 'weak';
  if (base.includes('_cheapest_')) return 'cheap';
  if (base.includes('_costliest_')) return 'costly';
  if (base.includes('_random_')) return 'random';
  if (base.endsWith('_last')) return 'last';
  return 'all';
}

function pickExtreme(list: Unit[], board: BoardInfo, strongest: boolean): Unit | undefined {
  let best: Unit | undefined;
  let bestP = 0;
  for (const u of list) {
    const p = board.pres.get(u.uid) ?? 0;
    // A parità vince la prima rivelata (l'elenco è già in ordine di arrivo).
    if (!best || (strongest ? p > bestP : p < bestP)) {
      best = u;
      bestP = p;
    }
  }
  return best;
}

/** I bersagli (senza scelte della persona). */
export function selectTargets(g: G, self: Unit, key: string, ev?: Ev, filter?: (u: Unit, b: BoardInfo) => boolean): Unit[] {
  const out = selectTargets0(g, self, key, ev, filter);
  if (g.rt.exclude) for (const u of out) g.rt.exclude.add(u.uid);
  return out;
}

function selectTargets0(g: G, self: Unit, key: string, ev?: Ev, filter?: (u: Unit, b: BoardInfo) => boolean): Unit[] {
  // «Quante carte»: «own_random_any#3» sceglie 3 carte diverse.
  const cm = /#(\d+)/.exec(key);
  const k = cm ? Number(cm[1]) : 1;
  if (cm) key = key.replace(/#\d+/, '');
  let list = candidates(g, self, key, ev);
  if (list.length === 0) return [];
  const board = computeBoard(g);
  if (filter) list = list.filter((u) => filter(u, board));
  if (list.length === 0) return [];
  if (key.split('|')[0].endsWith('_each')) {
    // Una carta per rione: la più forte, la più debole o una a caso di ognuno.
    const mode = pickMode(key);
    const out: Unit[] = [];
    for (let zi = 0; zi < CONFIG.zones; zi++) {
      const inZ = list.filter((u) => u.zone === zi);
      if (inZ.length === 0) continue;
      out.push(mode === 'strong' ? pickExtreme(inZ, board, true)! : mode === 'weak' ? pickExtreme(inZ, board, false)! : atRandom(g, inZ)!);
    }
    return out;
  }
  if (k > 1) {
    // Le prime k nell'ordine scelto; a parità vince la prima rivelata.
    const ranked = (score: (u: Unit) => number) =>
      list
        .map((u, i) => ({ u, i, s: score(u) }))
        .sort((a, b) => b.s - a.s || a.i - b.i)
        .slice(0, k)
        .map((x) => x.u);
    const pres = (u: Unit) => board.pres.get(u.uid) ?? 0;
    switch (pickMode(key)) {
      case 'strong':
        return ranked(pres);
      case 'weak':
        return ranked((u) => -pres(u));
      case 'cheap':
        return ranked((u) => -costOfUnit(g, u));
      case 'costly':
        return ranked((u) => costOfUnit(g, u));
      case 'random': {
        const pool = list.slice();
        const out: Unit[] = [];
        while (pool.length && out.length < k) out.push(pool.splice(randInt(g, pool.length), 1)[0]);
        return out;
      }
    }
  }
  switch (pickMode(key)) {
    case 'first':
      return [list.reduce((a, b) => (b.order < a.order ? b : a))];
    case 'played':
      return [list.reduce((a, b) => (b.uid > a.uid ? b : a))];
    case 'moved':
      return [list.reduce((a, b) => ((b.data.movedAt ?? 0) > (a.data.movedAt ?? 0) ? b : a))];
    case 'strong':
      return [pickExtreme(list, board, true)!];
    case 'weak':
      return [pickExtreme(list, board, false)!];
    case 'cheap':
    case 'costly': {
      // A parità vince la prima rivelata.
      const hi = pickMode(key) === 'costly';
      return [list.reduce((a, b) => ((hi ? costOfUnit(g, b) > costOfUnit(g, a) : costOfUnit(g, b) < costOfUnit(g, a)) ? b : a))];
    }
    case 'random':
      return [atRandom(g, list)!];
    case 'last':
      return [list.reduce((a, b) => (b.order > a.order ? b : a))];
  }
  return list;
}

/**
 * Applica fn a ogni bersaglio. Per i bersagli «a tua scelta» chiede al decisore del lato:
 * il bot prova ogni opzione su una copia della partita, la persona risponde dall'interfaccia.
 */
export function forTargets(
  g: G,
  self: Unit,
  key: string,
  ev: Ev | undefined,
  fn: (g: G, self: Unit, t: Unit) => void,
  title: string,
  filter?: (u: Unit, b: BoardInfo) => boolean,
) {
  if (!isChoose(key)) {
    for (const t of selectTargets(g, self, key, ev, filter)) fn(g, self, t);
    return;
  }
  let list = candidates(g, self, key, ev);
  if (filter) {
    const b = computeBoard(g);
    list = list.filter((u) => filter(u, b));
  }
  if (list.length === 0) return;
  const board = computeBoard(g);
  const options = list.map((u) => ({ uid: u.uid, label: `${u.name} (${board.pres.get(u.uid) ?? 0}) — ${W.zone} ${u.zone + 1}` }));
  const apply = (g2: G, i: number) => {
    const s2 = findUnit(g2, self.uid) ?? { ...self };
    const t2 = findUnit(g2, options[i].uid);
    if (t2) fn(g2, s2, t2);
  };
  const who = chooserOf(key, self);
  const idx = list.length === 1 ? 0 : g.decide[who](g, who, { title: `${self.name}: ${title}${who === self.side ? '' : ' (scegli tu)'}`, options, optional: false }, apply);
  if (idx >= 0 && idx < list.length) {
    g.rt.exclude?.add(list[idx].uid);
    fn(g, self, list[idx]);
  }
}

// ---------- Filtri sui bersagli e sulle carte degli inneschi ----------

const RARITIES: Rarity[] = [1, 2, 3, 4, 5];
export const TARGET_FILTERS: Opt[] = [
  { v: 'none', label: 'nessun filtro' },
  { v: 'cost_le', label: 'con Costo N o meno' },
  { v: 'cost_ge', label: 'con Costo N o più' },
  { v: 'cost_eq', label: 'con Costo esattamente N' },
  { v: 'cost_even', label: 'con Costo pari' },
  { v: 'cost_odd', label: 'con Costo dispari' },
  { v: 'cost_pair', label: 'con Costo N o N+1' },
  { v: 'pres_le', label: `con N ${W.pres} o meno` },
  { v: 'pres_ge', label: `con N ${W.pres} o più` },
  { v: 'boosted', label: `con più ${W.pres} di quella scritta` },
  { v: 'weakened', label: `con meno ${W.pres} di quella scritta` },
  { v: 'ongoing', label: 'con un effetto «Sempre»' },
  { v: 'arrive', label: "con un «All'arrivo»" },
  { v: 'endturn', label: 'con un effetto «A fine turno»' },
  { v: 'discard_fx', label: 'con un effetto «Allo scarto»' },
  { v: 'activate', label: 'con un effetto «Attiva»' },
  { v: 'quick', label: 'con un effetto «appena pescata»' },
  { v: 'has_fx', label: 'con un effetto (di qualsiasi tipo)' },
  { v: 'no_fx', label: 'senza effetto (pedine comprese)' },
  { v: 'created', label: 'create (pedine comprese)' },
  { v: 'token', label: 'solo pedine' },
  { v: 'card', label: 'niente pedine' },
  { v: 'front', label: 'in prima linea' },
  { v: 'back', label: 'in seconda linea' },
  { v: 'new', label: 'arrivate in questo turno' },
  { v: 'movable', label: 'Spostabili' },
  { v: 'moved_turn', label: 'spostate in questo turno' },
  { v: 'play_nth', label: 'giocata per N-esima in questo turno (N = 1 è la prima)' },
  { v: 'discounted', label: 'giocate pagando meno del loro Costo scritto' },
  { v: 'marked', label: 'contrassegnate' },
  { v: 'affine', label: `con affinità (con l'${W.threat} del loro rione)` },
  { v: 'plain', label: `senza affinità (con l'${W.threat} del loro rione)` },
  { v: 'named', label: 'con il nome di una carta precisa (scegli sotto)' },
  { v: 'not_named', label: 'con un nome diverso da una carta precisa (scegli sotto)' },
  { v: 'team_of', label: 'della squadra di una carta precisa (scegli sotto)' },
  { v: 'shielded', label: 'con uno Scudo' },
  // Quello che la carta è: banda, famiglia, rarità, talenti (le pedine non ne hanno).
  ...(Object.keys(FACTION_NAMES) as Faction[]).map((f) => ({ v: `band_${f}`, label: `della banda dei ${FACTION_NAMES[f]}` })),
  ...FAMILIES.map((f) => ({ v: `fam_${f}`, label: `della famiglia ${FAMILY_NAMES[f]}` })),
  ...RARITIES.map((r) => ({ v: `rar_${r}`, label: `di rarità ${RARITY_NAMES[r]}` })),
  ...ABILITIES.map((a) => ({ v: `tal_${a}`, label: `con il talento ${ABILITY_NAMES[a]}` })),
];
/** «prima», «seconda»…: l'ordinale femminile di N. */
export const ordinalF = (n: number): string => ['prima', 'seconda', 'terza', 'quarta', 'quinta', 'sesta', 'settima', 'ottava'][n - 1] ?? `${n}ª`;
/** «Protegge una carta»: da che cosa (nell'elenco), e come si dice di una carta o di più carte («non può essere eliminata»). */
export const SAFE_WHAT: Record<string, { pick: string; one: string; many: string }> = {
  loss: { pick: `perdite di ${W.pres}`, one: `perdere ${W.pres}`, many: `perdere ${W.pres}` },
  eliminate: { pick: 'eliminazione ed esilio', one: 'essere eliminata né esiliata', many: 'essere eliminate né esiliate' },
  destroy: { pick: "solo l'eliminazione (non l'esilio)", one: 'essere eliminata', many: 'essere eliminate' },
  move: { pick: 'spostamenti e cambi di lato', one: 'essere spostata né cambiare lato', many: 'essere spostate né cambiare lato' },
  all: { pick: 'tutto questo', one: `perdere ${W.pres}, essere eliminata, esiliata o spostata`, many: `perdere ${W.pres}, essere eliminate, esiliate o spostate` },
  silence: { pick: "perdita dell'effetto (il testo non si può togliere)", one: "perdere l'effetto", many: "perdere l'effetto" },
};

/** I filtri che usano il numero N. */
export const FILTER_N = ['cost_le', 'cost_ge', 'cost_eq', 'cost_pair', 'pres_le', 'pres_ge', 'play_nth'];
/**
 * Due filtri insieme: nel motore diventano uno solo, «cost_le+arrive=0» (il secondo con il suo N dopo «=»; quello del
 * primo resta a parte). Chi controlla un filtro li prova uno per uno.
 */
export function joinFilters(a: string, b: string | undefined, n2: number): string {
  if (!b || b === 'none') return a;
  return !a || a === 'none' ? a : `${a}+${b}=${n2}`;
}
/** I filtri che compongono la chiave, ognuno con il suo N. */
export function filterParts(kind: string, n: number): [string, number][] {
  if (!kind.includes('+')) return [[kind, n]];
  const i = kind.indexOf('+');
  const [b, m] = kind.slice(i + 1).split('=');
  return [
    [kind.slice(0, i), n],
    [b, Number(m) || 0],
  ];
}
/** La carta passa tutti i filtri della chiave? */
export const allFilters = (kind: string, n: number, test: (k: string, n: number) => boolean): boolean =>
  kind.includes('+') ? filterParts(kind, n).every(([k, m]) => test(k, m)) : test(kind, n);
/** La chiave contiene uno di questi filtri? */
export const hasFilter = (kind: string, list: readonly string[]): boolean => filterParts(kind, 0).some(([k]) => list.includes(k));
/** «della stessa banda di questa carta» → «dei Custodi»: per le carte fuori dal tabellone, che non hanno «questa carta» accanto. */
export function bindSelf(g: G, kind: string, code: string | null | undefined): string {
  if (!kind.includes('_self')) return kind;
  const c = code ? g.db.cards[code] : undefined;
  return kind.replace('same_band_self', c ? `band_${c.faction}` : 'never').replace('same_fam_self', c ? `fam_${c.family}` : 'never');
}
/** Banda, famiglia, rarità e talento di una carta: undefined se il filtro è un altro. */
function byIdentity(g: G, code: string | undefined, kind: string, u?: Unit): boolean | undefined {
  const m = /^(band|fam|rar|tal)_(\w+)$/.exec(kind);
  if (!m) return undefined;
  const c = code ? g.db.cards[code] : undefined;
  if (!c) return false;
  switch (m[1]) {
    case 'band':
      return c.faction === m[2];
    case 'fam':
      return c.family === m[2];
    case 'rar':
      return c.rarity === Number(m[2]);
  }
  // In gioco contano anche i talenti dati o tolti dagli effetti.
  return u ? hasTalent(g, u, m[2] as Ability) : c.talents.includes(m[2] as Ability);
}
/** I filtri che indicano una carta precisa: nel motore diventano «named@C01», «not_named@C01», «team_of@C01». */
export const CARD_FILTERS = ['named', 'not_named', 'team_of'];
/** Il nome di una carta nei testi («Roccia»): lo imposta templates.ts, che conosce anche le carte create. */
export const NAMES = { of: (code: string) => `«${code}»` };
/** La squadra di una carta, scritta sempre allo stesso modo; '' se non ne ha. */
export function teamOf(g: G, code: string | undefined): string {
  const t = code ? g.db.cards[code]?.team : undefined;
  return t ? t.trim().replace(/\s+/g, ' ').toLocaleLowerCase('it') : '';
}
/** Un filtro con una carta («named@C01»): la carta passa? undefined se il filtro è un altro. */
function byCard(g: G, code: string | undefined, kind: string): boolean | undefined {
  const at = kind.indexOf('@');
  if (at < 0) return undefined;
  const ref = kind.slice(at + 1);
  switch (kind.slice(0, at)) {
    case 'named':
      return !!code && code === ref;
    case 'not_named':
      return code !== ref;
    case 'team_of': {
      const t = teamOf(g, ref);
      return !!t && teamOf(g, code) === t;
    }
  }
  return false;
}
/** Le condizioni «se l'hai appena pescata»: una carta che ne usa una passa il filtro «quick». */
const FRESH_CONDS = ['drawn_now', 'drawn_fresh', 'was_fresh'];
const isQuick = (g: G, code: string | null | undefined): boolean =>
  !!code && !!g.db.cards[code]?.effects.some((e) => ['cond', 'cond2', 'xc'].some((k) => FRESH_CONDS.includes(String(e.params[k] ?? ''))));

/** Filtri che confrontano con questa carta (solo per i bersagli e le carte degli inneschi). */
export const SELF_FILTERS: Opt[] = [
  { v: 'weaker_self', label: `con meno ${W.pres} di questa carta` },
  { v: 'stronger_self', label: `con più ${W.pres} di questa carta` },
  { v: 'same_band_self', label: 'della stessa banda di questa carta' },
  { v: 'same_fam_self', label: 'della stessa famiglia di questa carta' },
];
/** I filtri dei bersagli: anche «con l'Influenza più alta» del gruppo (a pari merito tutte). */
export const TARGET_FILTERS_REL: Opt[] = [...TARGET_FILTERS, ...SELF_FILTERS, { v: 'top_pres', label: `con l'${W.pres} più alta (anche a pari merito)` }, { v: 'low_pres', label: `con l'${W.pres} più bassa (anche a pari merito)` }];
/** I filtri sulla carta di un innesco («Solo se quella carta è…»). */
export const EVENT_FILTERS: Opt[] = [...TARGET_FILTERS, ...SELF_FILTERS];

/** Il filtro come complemento del bersaglio: «con Costo 3 o meno», «create da un effetto». */
export function filterPhrase(kind: string, n: number, plural: boolean): string {
  if (kind.includes('+')) {
    const [a, b] = filterParts(kind, n).map(([k, m]) => filterPhrase(k, m, plural));
    return `${a} e ${b}`;
  }
  switch (kind) {
    case 'cost_le':
      return `con Costo ${n} o meno`;
    case 'cost_ge':
      return `con Costo ${n} o più`;
    case 'cost_eq':
      return `con Costo ${n}`;
    case 'cost_even':
      return 'con Costo pari';
    case 'cost_odd':
      return 'con Costo dispari';
    case 'cost_pair':
      return `con Costo ${n} o ${n + 1}`;
    case 'pres_le':
      return `con ${n} ${W.pres} o meno`;
    case 'pres_ge':
      return `con ${n} ${W.pres} o più`;
    case 'boosted':
      return `con più ${W.pres} di quella scritta`;
    case 'weakened':
      return `con meno ${W.pres} di quella scritta`;
    case 'ongoing':
      return 'con un effetto «Sempre»';
    case 'arrive':
      return "con un «All'arrivo»";
    case 'endturn':
      return 'con un effetto «A fine turno»';
    case 'discard_fx':
      return 'con un effetto «Allo scarto»';
    case 'activate':
      return 'con un effetto «Attiva»';
    case 'quick':
      return 'con un effetto «appena pescata»';
    case 'has_fx':
      return 'con un effetto';
    case 'movable':
      return plural ? 'Spostabili' : 'Spostabile';
    case 'moved_turn':
      return plural ? 'spostate in questo turno' : 'spostata in questo turno';
    case 'play_nth':
      return plural ? `giocate per ${ordinalF(n)} in questo turno` : `che è la ${ordinalF(n)} giocata in questo turno`;
    case 'discounted':
      return plural ? 'pagate meno del loro Costo scritto' : 'pagata meno del suo Costo scritto';
    case 'marked':
      return plural ? 'contrassegnate' : 'contrassegnata';
    case 'shielded':
      return 'con uno Scudo';
    case 'affine':
      return 'con affinità';
    case 'plain':
      return 'senza affinità';
    case 'no_fx':
      return 'senza effetto';
    case 'event':
      return plural ? 'che sono Eventi' : 'che è un Evento';
    case 'character':
      return plural ? 'che non sono Eventi' : 'che non è un Evento';
    case 'created':
      return plural ? 'create da un effetto' : 'creata da un effetto';
    case 'token':
      return plural ? 'che sono pedine' : 'che è una pedina';
    case 'card':
      return plural ? 'che non sono pedine' : 'che non è una pedina';
    case 'front':
      return 'in prima linea';
    case 'back':
      return 'in seconda linea';
    case 'new':
      return plural ? 'arrivate in questo turno' : 'arrivata in questo turno';
    case 'weaker_self':
      return `con meno ${W.pres} di questa carta`;
    case 'stronger_self':
      return `con più ${W.pres} di questa carta`;
    case 'top_pres':
      return `con l'${W.pres} più alta`;
    case 'low_pres':
      return `con l'${W.pres} più bassa`;
    case 'named':
      return 'con il nome di una carta precisa';
    case 'not_named':
      return 'con un nome diverso da una carta precisa';
    case 'team_of':
      return 'della squadra di una carta precisa';
    case 'same_band_self':
      return 'della stessa banda di questa carta';
    case 'same_fam_self':
      return 'della stessa famiglia di questa carta';
  }
  if (/^(band|fam|rar|tal)_/.test(kind)) return TARGET_FILTERS.find((f) => f.v === kind)?.label ?? '';
  const at = kind.indexOf('@');
  if (at > 0) {
    const ref = NAMES.of(kind.slice(at + 1));
    if (kind.startsWith('named@')) return plural ? `che si chiamano ${ref}` : `che si chiama ${ref}`;
    if (kind.startsWith('not_named@')) return plural ? `che non si chiamano ${ref}` : `che non si chiama ${ref}`;
    if (kind.startsWith('team_of@')) return `della stessa squadra di ${ref}`;
  }
  return '';
}

function fxHas(fx: ReturnType<typeof fxOf>, kind: string): boolean {
  if (!fx) return false;
  if (kind === 'arrive') return !!fx.arrive;
  if (kind === 'endturn') return !!fx.endTurn;
  if (kind === 'discard_fx') return !!fx.discarded;
  if (kind === 'activate') return !!fx.activate;
  return !!(
    fx.ongoing ||
    fx.zoneBonus ||
    fx.zoneScale ||
    fx.guard ||
    fx.guardLoss ||
    fx.playRule ||
    fx.blocksEnter ||
    fx.pins ||
    fx.hides ||
    fx.tieBreak ||
    fx.nullifies ||
    fx.capOpponents !== undefined ||
    fx.doublesOngoing ||
    fx.doublesArrive ||
    fx.movable ||
    fx.grantsMove ||
    fx.stopsArrive ||
    fx.firstHere ||
    fx.playLimit ||
    fx.freePlay ||
    fx.anchors ||
    fx.affinity ||
    fx.fixed ||
    fx.survive ||
    fx.standIn ||
    fx.large ||
    fx.untouchable
  );
}

/** Una carta in gioco passa il filtro? presOf dà la sua Influenza (con o senza i «Sempre», secondo chi chiede). */
export function unitPasses(g: G, u: Unit, kind: string, n: number, presOf: (u: Unit) => number, self?: Unit): boolean {
  if (kind.includes('+')) return filterParts(kind, n).every(([k, m]) => unitPasses(g, u, k, m, presOf, self));
  const cost = costOfUnit(g, u);
  switch (kind) {
    case 'none':
    case '':
      return true;
    case 'cost_le':
      return cost <= n;
    case 'cost_ge':
      return cost >= n;
    case 'cost_eq':
      return cost === n;
    case 'cost_even':
      return cost % 2 === 0;
    case 'cost_odd':
      return cost % 2 === 1;
    case 'cost_pair':
      return cost === n || cost === n + 1;
    case 'pres_le':
      return presOf(u) <= n;
    case 'pres_ge':
      return presOf(u) >= n;
    case 'boosted':
      return presOf(u) > u.base;
    case 'weakened':
      return presOf(u) < u.base;
    case 'ongoing':
    case 'arrive':
    case 'endturn':
    case 'discard_fx':
    case 'activate':
      return fxHas(fxOf(g, u), kind);
    case 'quick':
      return !isMuted(g, u) && isQuick(g, u.code);
    case 'has_fx':
      return !!u.code && !isMuted(g, u) && card(g, u.code).effects.some((e) => e.template !== 'none');
    case 'movable':
      return !!fxOf(g, u)?.movable;
    case 'moved_turn':
      return u.data.movedTurn === g.s.turn;
    case 'play_nth':
      return u.data.played === g.s.turn && u.data.playN === n;
    case 'discounted':
      // Pagata meno del Costo scritto (anche gli Eventi ricordano quanto sono costati).
      return !!u.code && u.data.cost !== undefined && u.data.cost < card(g, u.code).cost;
    case 'marked':
      return !!u.data.tagged;
    case 'affine':
      return affinityOf(g, u) > 0;
    case 'plain':
      return !!u.code && affinityOf(g, u) === 0;
    case 'no_fx':
      return !u.code || isMuted(g, u) || !card(g, u.code).effects.some((e) => e.template !== 'none');
    case 'created':
      return !u.code || !!u.data.created;
    case 'token':
      return !u.code;
    case 'card':
      return !!u.code;
    case 'front':
      return isFrontLine(g, u);
    case 'back':
      return g.s.units.includes(u) && !isFrontLine(g, u);
    case 'new':
      return u.arrivedTurn === g.s.turn;
    case 'weaker_self':
      return !!self && u !== self && presOf(u) < presOf(self);
    case 'stronger_self':
      return !!self && u !== self && presOf(u) > presOf(self);
    case 'shielded':
      return !!u.data.shield;
    case 'same_band_self':
    case 'same_fam_self':
      return u !== self && byIdentity(g, u.code ?? undefined, bindSelf(g, kind, self?.code)) === true;
    case 'top_pres':
    case 'low_pres':
      // Si decide sul gruppo intero (topOnly).
      return true;
  }
  return byIdentity(g, u.code ?? undefined, kind, u) ?? byCard(g, u.code ?? undefined, kind) ?? false;
}

/** Una carta fuori dal tabellone (pescata, scartata) passa il filtro? Conta quello che c'è scritto. */
export function codePasses(g: G, code: string, kind: string, n: number): boolean {
  if (kind.includes('+')) return filterParts(kind, n).every(([k, m]) => codePasses(g, code, k, m));
  const c = g.db.cards[code];
  if (!c) return false;
  switch (kind) {
    case 'none':
    case '':
      return true;
    case 'cost_le':
      return c.cost <= n;
    case 'cost_ge':
      return c.cost >= n;
    case 'cost_eq':
      return c.cost === n;
    case 'cost_even':
      return c.cost % 2 === 0;
    case 'cost_odd':
      return c.cost % 2 === 1;
    case 'cost_pair':
      return c.cost === n || c.cost === n + 1;
    case 'pres_le':
      return c.presence <= n;
    case 'pres_ge':
      return c.presence >= n;
    case 'ongoing':
    case 'arrive':
    case 'endturn':
    case 'discard_fx':
    case 'activate':
      return fxHas(g.db.fx[code] ?? null, kind);
    case 'quick':
      return isQuick(g, code);
    case 'has_fx':
      return c.effects.some((e) => e.template !== 'none');
    case 'movable':
      return !!g.db.fx[code]?.movable;
    case 'no_fx':
      return !c.effects.some((e) => e.template !== 'none');
    case 'event':
      return c.kind === 'event';
    case 'character':
      return c.kind !== 'event';
    case 'card':
      return true;
  }
  return byIdentity(g, code, kind) ?? byCard(g, code, kind) ?? false;
}

/** La carta di un evento (giocata, eliminata, pescata…) passa il filtro? */
export function evPasses(g: G, ev: Ev, kind: string, n: number, self?: Unit): boolean {
  if (!kind || kind === 'none') return true;
  if (ev.unit) {
    const board = computeBoard(g);
    return unitPasses(g, ev.unit, kind, n, (x) => board.pres.get(x.uid) ?? baseOf(g, x), self);
  }
  if (hasFilter(kind, ['weaker_self', 'stronger_self'])) return false;
  return ev.code ? codePasses(g, ev.code, bindSelf(g, kind, self?.code), n) : false;
}

/** Prova un'opzione su una copia (usato dal bot per scegliere un rione, ecc.). */
export function bestOption<T>(g: G, side: Side, items: T[], apply: (g: G, item: T) => void, score: (g: G) => number): T | undefined {
  let best: T | undefined;
  let bestScore = -Infinity;
  for (const it of items) {
    const g2 = cloneG(g, { quiet: true });
    apply(g2, it);
    const sc = score(g2);
    if (sc > bestScore) {
      bestScore = sc;
      best = it;
    }
  }
  void side;
  return best;
}

// ---------- Condizioni ----------

export const CONDITIONS: Opt[] = [
  { v: 'always', label: 'sempre' },
  { v: 'count_cmp', label: 'se conti certe carte (o altro) e arrivi a un numero, o superi un altro conteggio (scegli sotto)' },
  { v: 'winning_here', label: 'se stai vincendo questo rione' },
  { v: 'losing_here', label: 'se stai perdendo questo rione' },
  { v: 'only_card', label: 'se è la tua unica carta qui' },
  { v: 'full_here', label: 'se hai tutti i posti pieni qui' },
  { v: 'foe_here', label: "se qui c'è almeno una carta avversaria" },
  { v: 'no_foe_here', label: 'se qui non ci sono carte avversarie' },
  { v: 'foe_single', label: "se qui l'avversario ha una sola carta" },
  { v: 'foe_full', label: "se qui l'avversario ha tutti i posti pieni" },
  { v: 'foe_played_here', label: "se l'avversario ha giocato qui in questo turno" },
  { v: 'foe_not_played_here', label: "se l'avversario non ha giocato qui in questo turno" },
  { v: 'own_played_here', label: "se hai giocato un'altra carta qui in questo turno" },
  { v: 'own_not_played_here', label: 'se non hai giocato altre carte qui in questo turno' },
  { v: 'center', label: 'se è nel rione centrale' },
  { v: 'edge', label: 'se è in un rione di lato' },
  { v: 'leftover', label: `se ti sono avanzati ${W.dice}` },
  { v: 'foe_leftover', label: `se all'avversario sono avanzati ${W.dice}` },
  { v: 'drawn_now', label: "se l'hai pescata in questo turno" },
  { v: 'drawn_fresh', label: "se l'hai giocata appena pescata (nel turno in cui l'hai pescata, o in quello dopo se l'hai pescata mentre il turno si risolveva)" },
  { v: 'was_fresh', label: "se l'avevi giocata appena pescata (vale anche nei turni dopo)" },
  { v: 'arrived_last', label: 'se è arrivata nel turno prima' },
  { v: 'other_family', label: "se qui hai una carta di un'altra famiglia" },
  { v: 'leading_more', label: "se conduci più rioni dell'avversario" },
  { v: 'trailing', label: "se conduci meno rioni dell'avversario" },
  { v: 'turn4', label: 'dal turno 4 in poi' },
  { v: 'last_turn', label: "nell'ultimo turno" },
  { v: 'objective', label: "se hai completato l'obiettivo di questa carta" },
  { v: 'front_line', label: 'se è in prima linea' },
  { v: 'self_moved_turn', label: 'se questa carta si è spostata in questo turno' },
  { v: 'back_line', label: 'se è in seconda linea' },
  { v: 'is_created', label: 'se è una carta creata' },
  { v: 'self_boosted', label: `se ha più ${W.pres} di quella scritta` },
  { v: 'self_affine', label: 'se questa carta ha affinità qui' },
  { v: 'self_plain', label: 'se questa carta non ha affinità qui' },
  { v: 'hand_full', label: 'se hai la mano piena' },
  { v: 'hand_empty', label: 'se non hai carte in mano' },
  { v: 'hand_max1', label: 'se hai al massimo una carta in mano' },
  { v: 'foe_hand_more', label: "se l'avversario ha più carte in mano di te" },
  { v: 'spent_all', label: `se in questo turno hai speso tutti i ${W.dice}` },
  { v: 'played_alone', label: 'se in questo turno hai giocato una sola carta' },
  { v: 'played_3', label: 'se in questo turno hai giocato almeno 3 carte' },
  { v: 'event_turn', label: 'se in questo turno hai giocato un Evento' },
  { v: 'created_turn', label: 'se in questo turno hai giocato una carta creata' },
  { v: 'empty_zone', label: 'se hai un rione senza carte tue' },
  { v: 'both_full', label: 'se questo rione è pieno da entrambe le parti' },
  { v: 'herald_win', label: 'se stai vincendo il rione del tuo araldo (scelto con «Araldo»)' },
  { v: 'foe_more_here', label: "se qui l'avversario ha più carte di te" },
  { v: 'created_here', label: 'se qui hai una carta creata' },
  { v: 'discarded_any', label: 'se hai scartato almeno una carta in questa partita' },
  { v: 'own_elim_any', label: 'se una tua carta è stata eliminata in questa partita' },
  { v: 'prev_foe', label: 'se la carta colpita è avversaria' },
  { v: 'prev_own', label: 'se la carta colpita è tua' },
  { v: 'prev_costly', label: 'se la carta colpita costa 4 o più' },
  { v: 'prev_cheap', label: 'se la carta colpita costa 2 o meno' },
  { v: 'prev_strong', label: `se la carta colpita ha ${W.pres} scritta 4 o più` },
  { v: 'prev_weaker', label: `se questa carta ha più ${W.pres} della carta colpita` },
  { v: 'roll_in', label: 'se il dado lanciato dà certi numeri (scegli sotto)' },
  { v: 'roll_even', label: 'se esce un numero pari' },
  { v: 'roll_odd', label: 'se esce un numero dispari' },
  { v: 'turn_even', label: 'nei turni pari' },
  { v: 'turn_odd', label: 'nei turni dispari' },
  { v: 'not_new', label: 'se non è arrivata in questo turno' },
  { v: 'played_2', label: 'se in questo turno hai giocato esattamente 2 carte' },
  { v: 'played_arrive_now', label: "se in questo turno hai giocato una carta con un «All'arrivo»" },
  { v: 'played_cheap_now', label: 'se in questo turno hai giocato una carta di Costo 1 o meno' },
  { v: 'played_costly_now', label: 'se in questo turno hai giocato una carta di Costo 4 o più' },
  { v: 'foe_played_stronger', label: `se in questo turno l'avversario ha giocato una carta con più ${W.pres} di questa` },
  { v: 'own_strongest', label: `se la carta con più ${W.pres} in gioco è tua` },
  { v: 'self_strongest', label: `se è la carta con più ${W.pres} in gioco` },
  { v: 'moved_now', label: 'se in questo turno è stata spostata una carta' },
  { v: 'moved_last', label: 'se nel turno prima è stata spostata una carta' },
  { v: 'own_moved_any', label: 'se una tua carta è stata spostata in questa partita' },
  { v: 'own_move_now', label: 'se in questo turno hai spostato una tua carta' },
  { v: 'costs_diff_here', label: 'se qui hai almeno 2 carte, tutte di Costo diverso' },
  { v: 'foe_discarded_any', label: "se l'avversario ha scartato almeno una carta in questa partita" },
  { v: 'stole_any', label: `se una tua carta ha rubato ${W.pres} in questa partita` },
  { v: 'discarded_now', label: 'se in questo turno hai scartato una carta' },
  { v: 'played_last_none', label: 'se nel turno prima non hai giocato carte' },
  { v: 'played_last_any', label: 'se nel turno prima hai giocato almeno una carta' },
  { v: 'spent_all_last', label: `se nel turno prima hai speso tutti i ${W.dice}` },
  { v: 'spent_all_every', label: `se in ogni turno prima di questo hai speso tutti i ${W.dice}` },
  { v: 'deck3_more', label: `se le prime 3 carte del tuo mazzo hanno più ${W.pres} scritta di quelle del mazzo avversario` },
  { v: 'both_played_same', label: "se in questo turno tu e l'avversario avete giocato nello stesso rione" },
  { v: 'fused_now', label: "se in questo turno una tua carta si è unita con un'altra" },
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ v: `only_turn_${n}`, label: `nel turno ${n}` })),
  ...[2, 3, 4, 5].map((n) => ({ v: `upto_turn_${n}`, label: `fino al turno ${n}` })),
  ...[2, 3, 5, 6].map((n) => ({ v: `from_turn_${n}`, label: `dal turno ${n} in poi` })),
  ...ABILITIES.map((a) => ({ v: `threat_${a}`, label: `se l'${W.threat} di questo rione chiede ${ABILITY_NAMES[a]}` })),
];

/** Le condizioni al contrario che non si scrivono solo aggiungendo «non». */
const NOT_LABEL: Record<string, string> = {
  foe_here: 'se qui non ci sono carte avversarie',
  no_foe_here: "se qui c'è almeno una carta avversaria",
  foe_single: 'se le carte avversarie qui non sono esattamente una',
  foe_not_played_here: "se l'avversario ha giocato qui in questo turno",
  own_played_here: 'se non hai giocato altre carte qui in questo turno',
  own_not_played_here: "se hai giocato un'altra carta qui in questo turno",
  other_family: "se qui non hai carte di un'altra famiglia",
  leading_more: "se conduci al massimo tanti rioni quanti l'avversario",
  trailing: "se conduci almeno tanti rioni quanti l'avversario",
  turn4: 'fino al turno 3',
  last_turn: "prima dell'ultimo turno",
  objective: "se non hai ancora completato l'obiettivo di questa carta",
  self_plain: 'se questa carta ha affinità qui',
  hand_empty: 'se hai carte in mano',
  hand_max1: 'se hai almeno 2 carte in mano',
  foe_hand_more: "se l'avversario ha al massimo tante carte in mano quante te",
  played_alone: 'se in questo turno non hai giocato esattamente una carta',
  played_3: 'se in questo turno hai giocato meno di 3 carte',
  event_turn: 'se in questo turno non hai giocato Eventi',
  created_turn: 'se in questo turno non hai giocato carte create',
  empty_zone: 'se hai carte tue in tutti i rioni',
  foe_more_here: "se qui l'avversario ha al massimo tante carte quante te",
  created_here: 'se qui non hai carte create',
  discarded_any: 'se non hai ancora scartato carte in questa partita',
  own_elim_any: 'se nessuna tua carta è stata eliminata in questa partita',
  prev_costly: 'se la carta colpita costa 3 o meno',
  prev_cheap: 'se la carta colpita costa 3 o più',
  prev_strong: `se la carta colpita ha ${W.pres} scritta 3 o meno`,
  roll_even: 'se esce un numero dispari',
  roll_odd: 'se esce un numero pari',
  turn_even: 'nei turni dispari',
  turn_odd: 'nei turni pari',
  not_new: 'se è arrivata in questo turno',
  played_arrive_now: "se in questo turno non hai giocato carte con un «All'arrivo»",
  played_cheap_now: 'se in questo turno non hai giocato carte di Costo 1 o meno',
  played_costly_now: 'se in questo turno non hai giocato carte di Costo 4 o più',
  foe_played_stronger: `se in questo turno l'avversario non ha giocato carte con più ${W.pres} di questa`,
  moved_now: 'se in questo turno non è stata spostata nessuna carta',
  moved_last: 'se nel turno prima non è stata spostata nessuna carta',
  own_moved_any: 'se nessuna tua carta è stata spostata in questa partita',
  own_move_now: 'se in questo turno non hai spostato tue carte',
  foe_discarded_any: "se l'avversario non ha ancora scartato carte in questa partita",
  stole_any: `se nessuna tua carta ha rubato ${W.pres} in questa partita`,
  discarded_now: 'se in questo turno non hai scartato carte',
  played_last_none: 'se nel turno prima hai giocato almeno una carta',
  played_last_any: 'se nel turno prima non hai giocato carte',
  spent_all_every: `se in almeno un turno prima di questo non hai speso tutti i ${W.dice}`,
  fused_now: "se in questo turno nessuna tua carta si è unita con un'altra",
};
/** Il verbo davanti a cui va il «non». */
const VERB = /(^| )(l'hai|l'avevi|ti sono|si è|c'è|è|sei|stai|hai|ha|hanno|sono|avete|conduci|costa|chiede|esce)(?= )/;
/** La condizione al contrario: «se non stai vincendo questo rione», «prima dell'ultimo turno». */
function notLabel(key: string): string {
  if (NOT_LABEL[key]) return NOT_LABEL[key];
  const m = /^(only|upto|from)_turn_(\d)$/.exec(key);
  if (m) return m[1] === 'only' ? `non nel turno ${m[2]}` : m[1] === 'upto' ? `dal turno ${Number(m[2]) + 1} in poi` : m[2] === '2' ? 'nel turno 1' : `fino al turno ${Number(m[2]) - 1}`;
  return oneLabel(key).replace(VERB, '$1non $2');
}
/** Una condizione al contrario si scrive «not~winning_here». */
export const NOT = 'not~';
export const bareCond = (key: string) => (key.startsWith(NOT) ? key.slice(NOT.length) : key);

const oneLabel = (key: string): string =>
  key.startsWith(NOT) ? notLabel(bareCond(key)) : key.startsWith('cnt~') ? cmpLabel(key) : key.startsWith('roll~') ? rollLabel(key) : (CONDITIONS.find((c) => c.v === key)?.label ?? key);

/** «roll~5~6» → «se esce 5 o 6»; «roll~1~4» → «se esce da 1 a 4»; «roll~6~6» → «se esce 6». */
function rollLabel(key: string): string {
  const [, a, b] = key.split('~').map(Number);
  return a === b ? `se esce ${a}` : b === a + 1 ? `se esce ${a} o ${b}` : `se esce da ${a} a ${b}`;
}
/** Condizioni sul dado lanciato: valgono dopo «Lancia un dado», o reagendo a un lancio. */
export const isRollKey = (k: string) => /^(not~)?roll|^cnt~roll~|~@roll$/.test(k);

/** I conteggi che una condizione può confrontare con un numero, con il nome al plurale («le tue altre carte qui»). */
export const CMP_COUNTS: (Opt & { one?: boolean })[] = [
  { v: 'own_here', label: 'le tue altre carte qui' },
  { v: 'foe_here', label: 'le carte avversarie qui' },
  { v: 'own_any', label: 'le tue altre carte in gioco' },
  { v: 'foe_any', label: 'le carte avversarie in gioco' },
  { v: 'hand', label: 'le carte nella tua mano' },
  { v: 'foe_hand', label: "le carte nella mano dell'avversario" },
  { v: 'deck', label: 'le carte nel tuo mazzo' },
  { v: 'discard', label: 'le carte nei tuoi scarti' },
  { v: 'own_elim', label: 'le tue carte eliminate' },
  { v: 'own_boosted', label: `le tue altre carte con più ${W.pres} di quella scritta` },
  { v: 'created_any', label: 'le tue altre carte create in gioco (pedine comprese)' },
  { v: 'own_front', label: 'le tue carte in prima linea' },
  { v: 'zones_led', label: 'i rioni che conduci' },
  { v: 'led_starts', label: "i turni iniziati conducendo più rioni dell'avversario" },
  { v: 'empty_zones', label: 'i rioni senza carte tue' },
  { v: 'diff_costs', label: 'i Costi diversi fra le tue carte in gioco' },
  { v: 'played_turn', label: 'le altre carte che hai giocato in questo turno' },
  { v: 'played_last', label: 'le carte che hai giocato nel turno prima' },
  { v: 'discarded', label: 'le carte che hai scartato in questa partita' },
  { v: 'own_moves', label: 'le volte che una tua carta è stata spostata' },
  { v: 'leftover', label: `i ${W.dice} che ti sono avanzati` },
  { v: 'dice', label: `i ${W.dice} che hai in questo turno` },
  { v: 'affinity_self', label: 'i punti di affinità di questa carta' },
  { v: 'cost_here', label: 'il Costo totale delle tue altre carte qui', one: true },
  { v: 'cost_any', label: 'il Costo totale delle tue altre carte in gioco', one: true },
  { v: 'prev_cost', label: "il Costo della carta colpita dall'effetto prima", one: true },
  { v: 'prev_pres', label: `l'${W.pres} scritta della carta colpita dall'effetto prima`, one: true },
  { v: 'roll', label: 'il risultato del dado lanciato', one: true },
  { v: 'foe_elim', label: 'le carte avversarie eliminate' },
  { v: 'foe_deck', label: "le carte nel mazzo dell'avversario" },
  { v: 'foe_discarded', label: "le carte che l'avversario ha scartato in questa partita" },
  { v: 'foe_led', label: "i rioni che conduce l'avversario" },
  { v: 'foe_played', label: "le carte che l'avversario ha giocato in questo turno" },
  { v: 'foe_leftover_n', label: `i ${W.dice} avanzati all'avversario` },
  { v: 'self_pres', label: `l'${W.pres} di questa carta`, one: true },
  { v: 'total_here', label: `la tua ${W.pres} in questo rione`, one: true },
  { v: 'foe_total_here', label: `l'${W.pres} avversaria in questo rione`, one: true },
  { v: 'all_here', label: 'le altre carte qui, tue e avversarie' },
  { v: 'costlier_here', label: 'le carte qui con un Costo più alto di questa' },
  { v: 'foe_neighbors', label: 'le carte avversarie nei rioni vicini' },
  { v: 'families_here', label: 'le famiglie diverse fra le tue carte qui' },
  { v: 'diff_pres_here', label: `i valori diversi di ${W.pres} fra le altre carte qui` },
  { v: 'unique_cost', label: "le tue carte in gioco con un Costo che nessun'altra tua carta ha" },
  { v: 'own_ongoing', label: 'le tue altre carte con un effetto «Sempre»' },
  { v: 'own_arrive', label: "le tue altre carte con un «All'arrivo»" },
  { v: 'arrive_any', label: "le altre carte in gioco con un «All'arrivo», tue e avversarie" },
  { v: 'tokens', label: 'le pedine in gioco' },
  { v: 'own_tokens', label: 'le tue pedine in gioco' },
  { v: 'zero_pres', label: `le carte in gioco con 0 ${W.pres}` },
  { v: 'hit_any', label: `le carte in gioco a cui è stata tolta ${W.pres}` },
  { v: 'text_changed', label: 'le carte in gioco con il testo cambiato' },
  { v: 'stealers', label: `le tue carte che hanno rubato ${W.pres}` },
  { v: 'zones_costliest', label: 'i rioni dove la carta più costosa è tua' },
  { v: 'zones_full', label: 'i rioni pieni da entrambe le parti' },
  { v: 'own_full_zones', label: 'i rioni dove hai tutti i posti pieni' },
  { v: 'elim_zones', label: 'i rioni dove una tua carta è stata eliminata' },
  { v: 'created_hand', label: 'le carte create nella tua mano' },
  { v: 'created_played', label: 'le carte create che hai giocato in questa partita' },
  { v: 'movable_played', label: 'le carte Spostabili che hai giocato in questa partita' },
  { v: 'drawn_since', label: 'le carte che hai pescato da quando questa carta è in gioco' },
  { v: 'moved_since', label: 'le carte spostate da quando questa carta è in gioco' },
  { v: 'charges', label: 'i colpi caricati da questa carta' },
  { v: 'acts_own', label: 'gli effetti «Attiva» che hai usato in questa partita' },
  { v: 'acts_all', label: "gli effetti «Attiva» usati in questa partita, da te o dall'avversario" },
  { v: 'charge_perm', label: `i ${W.dice} in più per sempre che hai` },
  { v: 'leftover_last', label: `i ${W.dice} che ti sono avanzati nel turno prima` },
  { v: 'leftover_turns', label: `i turni chiusi con ${W.dice} avanzati` },
  { v: 'spent_all_turns', label: `i turni in cui hai speso tutti i ${W.dice}` },
  { v: 'turns_2plays', label: 'i turni in cui hai giocato almeno 2 carte' },
  { v: 'discard_turns', label: 'i turni in cui hai scartato almeno una carta' },
  { v: 'elim_pres', label: `l'${W.pres} scritta delle carte eliminate, tue e avversarie`, one: true },
  { v: 'discard_pres', label: `l'${W.pres} scritta delle carte nei tuoi scarti`, one: true },
  { v: 'deck_top_cost', label: 'il Costo della carta in cima al tuo mazzo', one: true },
  { v: 'prev_hits', label: "le carte colpite dall'effetto prima" },
  { v: 'pick', label: 'le carte scelte da te (di chi, dove e con quale filtro: scegli sotto)' },
];
/** Con che cosa si confronta: un numero, o un altro conteggio. */
export const CMP_WITH: Opt[] = [{ v: 'n', label: 'un numero' }, ...CMP_COUNTS.filter((x) => x.v !== 'pick')];
/** Condizioni sulla carta colpita dall'effetto prima: valgono solo in un effetto legato con «Se lo fai». */
export const isPrevKey = (k: string) => /^(not~)?prev_|^cnt~prev_|~@prev_/.test(k);
/** Come si confronta il conteggio con N. */
export const CMP_OPS: Opt[] = [
  { v: 'ge', label: 'almeno' },
  { v: 'le', label: 'al massimo' },
  { v: 'eq', label: 'esattamente' },
  { v: 'gt', label: 'più di' },
  { v: 'lt', label: 'meno di' },
];
/** «di» e «a» davanti all'articolo: «delle carte», «ai rioni», «dell'Influenza». */
const joinArt = (prep: 'di' | 'a', s: string) => {
  const m = /^(il|lo|la|i|gli|le) |^(l')/.exec(s);
  if (!m) return `${prep} ${s}`;
  const art = m[1] ?? m[2];
  const [de, al] = { il: ['del', 'al'], lo: ['dello', 'allo'], la: ['della', 'alla'], i: ['dei', 'ai'], gli: ['degli', 'agli'], le: ['delle', 'alle'], "l'": ["dell'", "all'"] }[art as 'il'];
  return `${prep === 'di' ? de : al}${art === "l'" ? '' : ' '}${s.slice(m[0].length)}`;
};
/** «cnt~own_here~ge~2» → «se le tue altre carte qui sono almeno 2»; «cnt~own_elim~gt~@foe_elim» → «se le tue carte eliminate sono più delle carte avversarie eliminate». */
export function cmpLabel(key: string): string {
  const [, k, c, n] = key.split('~');
  if (k.startsWith('pick:') && !n?.startsWith('@')) return pickCondLabel(k, c, Number(n) || 0);
  const def = k.startsWith('pick:') ? { v: k, label: pickPlural(k), one: false } : CMP_COUNTS.find((x) => x.v === k);
  if (n?.startsWith('@')) {
    const b = CMP_COUNTS.find((x) => x.v === n.slice(1))?.label ?? n;
    const how = def?.one
      ? { ge: `almeno pari ${joinArt('a', b)}`, le: `al massimo pari ${joinArt('a', b)}`, eq: `pari ${joinArt('a', b)}`, gt: `più di ${b}`, lt: `meno di ${b}` }
      : { ge: `almeno quanto ${b}`, le: `al massimo quanto ${b}`, eq: `pari ${joinArt('a', b)}`, gt: `più ${joinArt('di', b)}`, lt: `meno ${joinArt('di', b)}` };
    if (def?.one) {
      how.gt = `maggiore ${joinArt('di', b)}`;
      how.lt = `minore ${joinArt('di', b)}`;
    }
    return `se ${def?.label ?? k} ${def?.one ? 'è' : 'sono'} ${how[c as 'ge'] ?? how.ge}`;
  }
  const op = def?.one && (c === 'gt' || c === 'lt') ? { gt: 'maggiore di', lt: 'minore di' }[c] : (CMP_OPS.find((x) => x.v === c)?.label ?? 'almeno');
  return `se ${def?.label ?? k} ${def?.one ? 'è' : 'sono'} ${op} ${Number(n) || 0}`;
}

/**
 * Due condizioni insieme si scrivono «a&b» (devono essere vere tutte e due).
 * Testo: prima quelle di tempo («nel turno 3»), poi quelle con «se» (prima «se la carta colpita…»):
 * «nel turno 3, se stai vincendo questo rione», «se è nel rione centrale e se hai la mano piena».
 */
export function condLabel(key: string): string {
  // «Oppure»: basta che una sia vera.
  if (key.includes('/')) return key.split('/').map(oneLabel).join(' oppure ');
  if (!key.includes('&')) return oneLabel(key);
  const labels = key.split('&').map((k) => ({ k, l: oneLabel(k) }));
  const time = labels.filter((x) => !x.l.startsWith('se ')).map((x) => x.l);
  // Prima «se la carta colpita…» e «se esce 6», che continuano l'effetto prima.
  const first = (k: string) => Number(isPrevKey(k) || isRollKey(k));
  const ifs = labels
    .filter((x) => x.l.startsWith('se '))
    .sort((a, b) => first(b.k) - first(a.k))
    .map((x) => x.l);
  return [time.join(' e '), ifs.join(' e ')].filter(Boolean).join(', ');
}

/** Le due condizioni di un effetto in una chiave sola; la seconda conta solo se c'è la prima. */
export function joinCond(first: string, second: string | undefined, or = false): string {
  if (!second || second === 'always' || !first || first === 'always' || second === first) return first || 'always';
  return `${first}${or ? '/' : '&'}${second}`;
}

const turnOf = (k: string) => (k.startsWith('only_turn_') ? Number(k.slice(10)) : 0);
const OPPOSITE: [string, string][] = [
  ['winning_here', 'losing_here'],
  ['foe_here', 'no_foe_here'],
  ['foe_single', 'no_foe_here'],
  ['foe_full', 'no_foe_here'],
  ['foe_played_here', 'foe_not_played_here'],
  ['own_played_here', 'own_not_played_here'],
  ['center', 'edge'],
  ['leading_more', 'trailing'],
  ['front_line', 'back_line'],
  ['self_affine', 'self_plain'],
  ['hand_full', 'hand_empty'],
  ['hand_full', 'hand_max1'],
  ['leftover', 'spent_all'],
  ['played_alone', 'played_3'],
  ['played_alone', 'played_2'],
  ['played_2', 'played_3'],
  ['turn_even', 'turn_odd'],
  ['roll_even', 'roll_odd'],
  ['prev_foe', 'prev_own'],
  ['prev_costly', 'prev_cheap'],
  ['played_last_none', 'played_last_any'],
];
/** Le coppie in cui è sempre vera una delle due: «se qui c'è una carta avversaria» è il contrario di «se qui non ci sono». */
const EITHER = [
  ['foe_here', 'no_foe_here'],
  ['foe_played_here', 'foe_not_played_here'],
  ['own_played_here', 'own_not_played_here'],
  ['center', 'edge'],
  ['turn_even', 'turn_odd'],
  ['roll_even', 'roll_odd'],
  ['played_last_none', 'played_last_any'],
];
/** La stessa condizione scritta in un modo solo: «non: turni pari» è «turni dispari». */
function plainCond(key: string): string {
  if (!key.startsWith(NOT)) return key;
  const k = bareCond(key);
  const pair = EITHER.find((p) => p.includes(k));
  return pair ? pair.find((x) => x !== k)! : key;
}

/** Due condizioni che non possono mai essere vere insieme (o uguali): il messaggio, altrimenti null. */
export function condConflict(first: string, second: string): string | null {
  if (!second || second === 'always' || !first || first === 'always') return null;
  first = plainCond(first);
  second = plainCond(second);
  if (first === second) return 'Le due condizioni sono uguali: scegline due diverse.';
  if (bareCond(first) === bareCond(second)) return `«${oneLabel(first)}» e «${oneLabel(second)}» non possono essere vere insieme.`;
  const pair = (a: string, b: string) => OPPOSITE.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  const t1 = turnOf(first);
  const t2 = turnOf(second);
  const parity = (t: number, k: string) => t > 0 && ((k === 'turn_even' && t % 2 === 1) || (k === 'turn_odd' && t % 2 === 0) || (k === 'turn4' && t < 4));
  if (pair(first, second) || (t1 > 0 && t2 > 0) || parity(t1, second) || parity(t2, first))
    return `«${oneLabel(first)}» e «${oneLabel(second)}» non possono essere vere insieme.`;
  return null;
}

/** Testo da anteporre all'effetto: «Se stai vincendo questo rione, » oppure «». */
export function condPrefix(key: string): string {
  if (!key || key === 'always') return '';
  const l = condLabel(key);
  return l.charAt(0).toUpperCase() + l.slice(1) + ', ';
}

/**
 * «Finché questa carta è in gioco e stai vincendo questo rione»: la condizione dell'Influenza che vale solo mentre è vera.
 * who: come si chiama la carta che la dà (nel suo testo «questa carta»). I turni vanno davanti, come nelle altre condizioni.
 */
export function whileText(key: string, who = 'questa carta'): string {
  const base = `finché ${who} è in gioco`;
  if (!key || key === 'always') return base;
  if (key.includes('/')) return `${base}, ${key.split('/').map((k) => oneLabel(k).replace(/^se /, 'quando ')).join(' oppure ')}`;
  const labels = key.split('&').map(oneLabel);
  const time = labels.filter((l) => !l.startsWith('se '));
  const ifs = labels.filter((l) => l.startsWith('se ')).map((l) => l.slice(3).replace(/^questa carta /, ''));
  const all = [base, ...ifs];
  const last = all.length > 1 ? all.pop()! : '';
  return [...time, all.join(', ') + (last ? ` ${/^[èe]/.test(last) ? 'ed' : 'e'} ${last}` : '')].join(', ');
}

export function cond(g: G, self: Unit, key: string): boolean {
  if (!key || key === 'always') return true;
  if (key.includes('/')) return key.split('/').some((k) => cond(g, self, k));
  if (key.includes('&')) return key.split('&').every((k) => cond(g, self, k));
  if (key.startsWith(NOT)) {
    const k = bareCond(key);
    // Al contrario vale solo se c'è di che parlare: un dado lanciato, una carta colpita.
    if ((isRollKey(k) && g.rt.roll === undefined) || (isPrevKey(k) && !g.rt.prev.length)) return false;
    return !cond(g, self, k);
  }
  if (key.startsWith('cnt~')) {
    const [, k, c, nn] = key.split('~');
    const with2 = nn?.startsWith('@') ? nn.slice(1) : '';
    // Senza una carta colpita prima, le condizioni su di lei non valgono.
    if ((k.startsWith('prev_') || with2.startsWith('prev_')) && !g.rt.prev.some((h) => h.code && g.db.cards[h.code])) return false;
    // Senza un dado lanciato, le condizioni sul suo risultato non valgono.
    if ((k === 'roll' || with2 === 'roll') && g.rt.roll === undefined) return false;
    const v = count(g, self, k.startsWith('pick:') ? k.replaceAll(':', '~') : k);
    const n = with2 ? count(g, self, with2) : Number(nn) || 0;
    return c === 'le' ? v <= n : c === 'eq' ? v === n : c === 'gt' ? v > n : c === 'lt' ? v < n : v >= n;
  }
  if (isRollKey(key)) {
    const v = g.rt.roll;
    if (v === undefined) return false;
    if (key === 'roll_even') return v % 2 === 0;
    if (key === 'roll_odd') return v % 2 === 1;
    const [, a, b] = key.split('~').map(Number);
    return v >= a && v <= b;
  }
  // Le carte intoccabili non si contano; i totali e i posti dei rioni restano quelli veri.
  const see = seenBy(g, self);
  const s = see.s;
  const mine = self.side;
  const foe = other(mine);
  const z = self.zone;
  const inZone = z >= 0 && z < CONFIG.zones;
  switch (key) {
    case 'winning_here': {
      if (!inZone) return false;
      return marginIn(zoneRules(g), z, mine, baseTotals(g)[z]) > 0;
    }
    case 'losing_here': {
      if (!inZone) return false;
      return marginIn(zoneRules(g), z, mine, baseTotals(g)[z]) < 0;
    }
    case 'only_card':
      return inZone && unitsIn(see, z, mine).filter((u) => u !== self).length === 0;
    case 'full_here':
      return inZone && freeSlots(g, mine, z) <= 0;
    case 'foe_here':
      return inZone && unitsIn(see, z, foe).length > 0;
    case 'no_foe_here':
      return inZone && unitsIn(see, z, foe).length === 0;
    case 'foe_single':
      return inZone && unitsIn(see, z, foe).length === 1;
    case 'foe_full':
      return inZone && freeSlots(g, foe, z) <= 0;
    case 'foe_played_here':
      return s.sides[foe].playedZones.includes(z);
    case 'foe_not_played_here':
      return !s.sides[foe].playedZones.includes(z);
    case 'own_played_here':
    case 'own_not_played_here': {
      // Le carte giocate qui in questo turno, senza contare questa se è appena arrivata.
      const n = s.sides[mine].playedZones.filter((x) => x === z).length - (self.arrivedTurn === s.turn && self.zone === z ? 1 : 0);
      return key === 'own_played_here' ? n > 0 : n <= 0;
    }
    case 'center':
      return z === 1;
    case 'edge':
      return z === 0 || z === CONFIG.zones - 1;
    case 'leftover':
      return s.sides[mine].leftover > 0;
    case 'foe_leftover':
      return s.sides[foe].leftover > 0;
    case 'drawn_now':
      return self.data.drawnTurn === s.turn;
    case 'drawn_fresh':
      // Il primo turno in cui la si poteva giocare: quello della pesca, o il dopo se è arrivata in mano durante la risoluzione.
      return self.data.drawnTurn === s.turn || (!!self.data.lateDraw && self.data.drawnTurn === s.turn - 1);
    case 'was_fresh': {
      // Come sopra, ma guardando il turno in cui è stata giocata: resta vero finché la carta è in gioco.
      const { played, drawnTurn, lateDraw } = self.data;
      return played !== undefined && drawnTurn !== undefined && (drawnTurn === played || (!!lateDraw && drawnTurn === played - 1));
    }
    case 'arrived_last':
      return s.units.includes(self) && self.arrivedTurn === s.turn - 1;
    case 'other_family': {
      const f = unitFamily(g, self);
      return inZone && unitsIn(see, z, mine).some((u) => u !== self && u.code && unitFamily(g, u) !== f);
    }
    case 'leading_more':
    case 'trailing': {
      const l = baseLeaders(g);
      const w = zoneRules(g)?.worth;
      const a = l.reduce<number>((n, x, i) => n + (x === mine ? (w?.[i] ?? 1) : 0), 0);
      const b = l.reduce<number>((n, x, i) => n + (x === foe ? (w?.[i] ?? 1) : 0), 0);
      return key === 'leading_more' ? a > b : a < b;
    }
    case 'turn4':
      return s.turn >= 4;
    case 'last_turn':
      return s.turn >= s.lastTurn;
    case 'objective':
      return objDone(g, mine, self.code);
    case 'front_line':
      return isFrontLine(g, self);
    case 'self_moved_turn':
      return s.units.includes(self) && self.data.movedTurn === s.turn;
    case 'back_line':
      return inZone && !isFrontLine(g, self) && s.units.includes(self);
    case 'is_created':
      return !!self.data.created;
    case 'self_boosted':
      return s.units.includes(self) && baseOf(g, self) > self.base;
    case 'self_affine':
      return s.units.includes(self) && affinityOf(g, self) > 0;
    case 'self_plain':
      return s.units.includes(self) && affinityOf(g, self) === 0;
    case 'hand_full':
      return s.sides[mine].hand.length >= CONFIG.handLimit;
    case 'hand_empty':
      return s.sides[mine].hand.length === 0;
    case 'hand_max1':
      return s.sides[mine].hand.length <= 1;
    case 'foe_hand_more':
      return s.sides[foe].hand.length > s.sides[mine].hand.length;
    case 'spent_all':
      return s.sides[mine].spent > 0 && s.sides[mine].leftover === 0;
    case 'both_played_same':
      return s.sides[mine].playedZones.some((x) => s.sides[foe].playedZones.includes(x));
    case 'fused_now':
      return s.sides[mine].fusedTurn === s.turn;
    case 'spent_all_last':
      return s.sides[mine].spentAllLast === s.turn - 1;
    case 'spent_all_every':
      return s.turn > 1 && (s.sides[mine].spentAllTurns ?? 0) >= s.turn - 1;
    case 'deck3_more': {
      const top3 = (sd: Side) => s.sides[sd].deck.slice(0, 3).reduce((a, c) => a + (g.db.cards[c]?.presence ?? 0), 0);
      return top3(mine) > top3(foe);
    }
    case 'played_alone':
      return s.sides[mine].playedZones.length === 1;
    case 'played_3':
      return s.sides[mine].playedZones.length >= 3;
    case 'event_turn':
      return s.sides[mine].playedCodes.some((c) => g.db.cards[c]?.kind === 'event');
    case 'created_turn':
      return s.sides[mine].createdTurn === s.turn;
    case 'empty_zone':
      return Array.from({ length: CONFIG.zones }, (_, i) => i).some((i) => unitsIn(see, i, mine).length === 0);
    case 'both_full':
      return inZone && freeSlots(g, mine, z) <= 0 && freeSlots(g, foe, z) <= 0;
    case 'herald_win': {
      const id = self.code ? s.sides[mine].heraldFor?.[self.code] : undefined;
      const h = id !== undefined && id >= 0 ? s.units.find((u) => u.uid === id) : undefined;
      if (!h) return false;
      return marginIn(zoneRules(g), h.zone, mine, baseTotals(g)[h.zone]) > 0;
    }
    case 'foe_more_here':
      return inZone && unitsIn(see, z, foe).length > unitsIn(see, z, mine).length;
    case 'created_here':
      return inZone && unitsIn(see, z, mine).some((u) => u !== self && (!u.code || !!u.data.created));
    case 'discarded_any':
      return s.sides[mine].discarded > 0;
    case 'own_elim_any':
      return s.sides[mine].eliminated.length > 0;
    case 'prev_foe':
      return g.rt.prev.some((p) => p.side === foe);
    case 'prev_own':
      return g.rt.prev.some((p) => p.side === mine);
    case 'prev_costly':
    case 'prev_cheap':
    case 'prev_strong':
      return g.rt.prev.some((p) => {
        const c = p.code ? g.db.cards[p.code] : undefined;
        if (!c) return false;
        return key === 'prev_costly' ? c.cost >= 4 : key === 'prev_cheap' ? c.cost <= 2 : c.presence >= 4;
      });
    case 'prev_weaker': {
      // In gioco conta l'Influenza di adesso; nel mazzo o in mano quella scritta (con le modifiche fatte lì).
      const board = computeBoard(g);
      const mineNow = board.pres.get(self.uid) ?? baseOf(g, self);
      const vals = g.rt.prev.flatMap((h) => {
        const u = h.uid !== undefined ? findUnit(g, h.uid) : undefined;
        if (u && s.units.includes(u)) return [board.pres.get(u.uid) ?? baseOf(g, u)];
        const c = h.code ? g.db.cards[h.code] : undefined;
        return c ? [h.pres ?? c.presence] : [];
      });
      return vals.length > 0 && mineNow > Math.max(...vals);
    }
    case 'turn_even':
      return s.turn % 2 === 0;
    case 'turn_odd':
      return s.turn % 2 === 1;
    case 'not_new':
      return s.units.includes(self) && self.arrivedTurn < s.turn;
    case 'played_2':
      return s.sides[mine].playedZones.length === 2;
    case 'played_arrive_now':
    case 'played_cheap_now':
    case 'played_costly_now': {
      const [kind, n] = key === 'played_arrive_now' ? ['arrive', 0] : key === 'played_cheap_now' ? ['cost_le', 1] : ['cost_ge', 4];
      return s.sides[mine].playedCodes.some((c) => codePasses(g, c, kind as string, n as number));
    }
    case 'foe_played_stronger': {
      if (!s.units.includes(self)) return false;
      const me = self.data.snapB ?? baseOf(g, self);
      return s.units.some((u) => u.side === foe && u.data.played === s.turn && baseOf(g, u) > me);
    }
    case 'own_strongest': {
      const best = (side: Side) => Math.max(-Infinity, ...s.units.filter((u) => u.side === side).map((u) => baseOf(g, u)));
      return s.units.some((u) => u.side === mine) && best(mine) > best(foe);
    }
    case 'self_strongest': {
      if (!s.units.includes(self)) return false;
      const me = baseOf(g, self);
      return s.units.every((u) => u === self || baseOf(g, u) < me);
    }
    case 'moved_now':
      return (s.movedTurns ?? []).includes(s.turn);
    case 'moved_last':
      return (s.movedTurns ?? []).includes(s.turn - 1);
    case 'own_moved_any':
      return (s.sides[mine].movedCount ?? 0) > 0;
    case 'own_move_now':
      return s.sides[mine].movedByMeTurn === s.turn;
    case 'costs_diff_here': {
      if (!inZone) return false;
      const costs = unitsIn(see, z, mine).filter((u) => u.code).map((u) => card(g, u.code!).cost);
      return costs.length >= 2 && new Set(costs).size === costs.length;
    }
    case 'foe_discarded_any':
      return s.sides[foe].discarded > 0;
    case 'discarded_now':
      return s.sides[mine].discardTurn === s.turn;
    case 'played_last_none':
      return (s.sides[mine].playedLast ?? 0) === 0;
    case 'played_last_any':
      return (s.sides[mine].playedLast ?? 0) > 0;
    case 'stole_any':
      return (s.sides[mine].stealers ?? []).length > 0;
  }
  if (key.startsWith('only_turn_')) return s.turn === Number(key.slice(10));
  if (key.startsWith('upto_turn_')) return s.turn <= Number(key.slice(10));
  if (key.startsWith('from_turn_')) return s.turn >= Number(key.slice(10));
  if (key.startsWith('threat_')) {
    const a = key.slice(7) as Ability;
    return inZone && s.revealed[z] && s.threats[z].abilities.includes(a);
  }
  return false;
}

// ---------- Conteggi «per ogni…» ----------

export const COUNTS: Opt[] = [
  { v: 'own_here', label: 'altra tua carta qui' },
  { v: 'text_changed', label: 'carta in gioco con il testo cambiato (sostituito, tolto o con un testo in più)' },
  { v: 'foe_here', label: 'carta avversaria qui' },
  { v: 'own_any', label: 'altra tua carta in gioco' },
  { v: 'foe_any', label: 'carta avversaria in gioco' },
  { v: 'own_elim', label: 'tua carta eliminata' },
  { v: 'foe_elim', label: 'carta avversaria che hai eliminato' },
  { v: 'discard', label: 'carta nei tuoi scarti' },
  { v: 'zones_led', label: 'rione che conduci' },
  { v: 'zones_costliest', label: 'rione dove la carta più costosa è tua' },
  { v: 'led_starts', label: "turno iniziato conducendo più rioni dell'avversario" },
  { v: 'zones_full', label: 'rione pieno da entrambe le parti' },
  { v: 'tokens', label: 'pedina in gioco' },
  { v: 'own_tokens', label: 'tua pedina in gioco' },
  { v: 'zero_pres', label: `carta in gioco con 0 ${W.pres}` },
  { v: 'hand', label: 'carta nella tua mano' },
  { v: 'cost_here', label: 'punto di Costo delle altre tue carte qui' },
  { v: 'foe_neighbors', label: 'carta avversaria nei rioni vicini' },
  { v: 'drawn_since', label: 'carta che hai pescato da quando è in gioco' },
  { v: 'moved_since', label: 'carta spostata da quando è in gioco' },
  { v: 'leftover', label: `${W.die} che ti è avanzato` },
  { v: 'turn', label: 'turno giocato' },
  { v: 'unique_cost', label: "tua carta in gioco con un Costo che nessun'altra tua carta ha" },
  { v: 'families_here', label: 'famiglia diversa fra le tue carte qui' },
  { v: 'created_any', label: 'tua carta creata in gioco, pedine comprese' },
  { v: 'created_played', label: 'carta creata che hai giocato in questa partita' },
  { v: 'created_hand', label: 'carta creata nella tua mano' },
  { v: 'played_turn', label: 'altra carta che hai giocato in questo turno' },
  { v: 'foe_hand', label: "carta nella mano dell'avversario" },
  { v: 'deck', label: 'carta nel tuo mazzo' },
  { v: 'own_front', label: 'tua carta in prima linea' },
  { v: 'own_full_zones', label: 'rione dove hai tutti i posti pieni' },
  { v: 'empty_zones', label: 'rione senza carte tue' },
  { v: 'own_ongoing', label: 'altra tua carta con un effetto «Sempre»' },
  { v: 'own_boosted', label: `altra tua carta con più ${W.pres} di quella scritta` },
  { v: 'all_here', label: 'altra carta qui, tua o avversaria' },
  { v: 'costlier_here', label: 'carta qui con un Costo più alto di questa' },
  { v: 'charge_perm', label: `${W.die} in più per sempre che hai` },
  { v: 'discarded', label: 'carta che hai scartato in questa partita' },
  { v: 'spent_all_turns', label: `turno in cui hai speso tutti i ${W.dice}` },
  { v: 'leftover_turns', label: `turno chiuso con ${W.dice} avanzati` },
  { v: 'turns_2plays', label: 'turno in cui hai giocato almeno 2 carte' },
  { v: 'played_last', label: 'carta che hai giocato nel turno prima' },
  { v: 'leftover_last', label: `${W.die} che ti è avanzato nel turno prima` },
  { v: 'own_moves', label: 'volta che una tua carta è stata spostata' },
  { v: 'elim_zones', label: 'rione dove una tua carta è stata eliminata' },
  { v: 'diff_pres_here', label: `valore diverso di ${W.pres} fra le altre carte qui` },
  { v: 'diff_costs', label: 'Costo diverso fra le tue carte in gioco' },
  { v: 'own_arrive', label: "altra tua carta con un «All'arrivo»" },
  { v: 'arrive_any', label: "altra carta in gioco con un «All'arrivo», tua o avversaria" },
  { v: 'hit_any', label: `carta in gioco a cui è stata tolta ${W.pres}` },
  { v: 'foe_deck', label: "carta nel mazzo dell'avversario" },
  { v: 'stealers', label: `tua carta che ha rubato ${W.pres}` },
  { v: 'discard_turns', label: 'turno in cui hai scartato almeno una carta' },
  { v: 'charges', label: 'colpo caricato da questa carta' },
  { v: 'foe_discarded', label: "carta che l'avversario ha scartato in questa partita" },
  { v: 'elim_pres', label: `punto di ${W.pres} scritta delle carte eliminate, tue e avversarie` },
  { v: 'discard_pres', label: `punto di ${W.pres} scritta delle carte nei tuoi scarti` },
  { v: 'deck_top_cost', label: 'punto di Costo della carta in cima al tuo mazzo' },
  { v: 'movable_played', label: 'carta Spostabile che hai giocato in questa partita' },
  { v: 'acts_all', label: "effetto «Attiva» usato in questa partita, da te o dall'avversario" },
  { v: 'acts_own', label: 'effetto «Attiva» che hai usato in questa partita' },
  { v: 'cost_any', label: 'punto di Costo delle altre tue carte in gioco' },
  { v: 'affinity_self', label: 'punto di affinità di questa carta' },
  { v: 'pick', label: 'carta scelta da te (di chi, dove e con quale filtro: scegli sotto)' },
];

/** «Per ogni carta scelta da te»: di chi sono. */
export const PICK_WHO: Opt[] = [
  { v: 'own', label: 'tue (non questa)' },
  { v: 'foe', label: "dell'avversario" },
  { v: 'any', label: 'di chiunque' },
];
/** … e dove sono. */
export const PICK_WHERE: Opt[] = [
  { v: 'here', label: 'qui' },
  { v: 'else', label: 'negli altri rioni' },
  { v: 'any', label: 'in gioco, ovunque' },
  { v: 'left', label: 'nel rione a sinistra' },
  { v: 'right', label: 'nel rione a destra' },
  { v: 'near', label: 'nei rioni vicini' },
  { v: 'zone0', label: 'nel primo rione (quello a sinistra)' },
  { v: 'zone1', label: 'nel rione centrale' },
  { v: 'zone2', label: 'nel terzo rione (quello a destra)' },
  { v: 'hand', label: 'in mano' },
  { v: 'here_hand', label: 'qui e in mano' },
  { v: 'any_hand', label: 'in gioco e in mano' },
  { v: 'deck', label: 'nel mazzo' },
  { v: 'start_deck', label: "nel mazzo iniziale (com'era a inizio partita)" },
];
const PICK_PLACE: Record<string, string> = {
  here: 'qui',
  else: 'negli altri rioni',
  any: 'in gioco',
  left: 'nel rione a sinistra',
  right: 'nel rione a destra',
  near: 'nei rioni vicini',
  zone0: 'nel primo rione',
  zone1: 'nel rione centrale',
  zone2: 'nel terzo rione',
};
const PICK_HAND: Record<string, string> = { own: 'nella tua mano', foe: "nella mano dell'avversario", any: 'in mano (tua o avversaria)' };
const PICK_DECK: Record<string, string> = { own: 'nel tuo mazzo', foe: "nel mazzo dell'avversario", any: 'nei mazzi (tuo o avversario)' };
const PICK_START: Record<string, string> = { own: 'nel tuo mazzo iniziale', foe: "nel mazzo iniziale dell'avversario", any: 'nei mazzi iniziali (tuo o avversario)' };

/** «pick~own~here_hand~cost_ge~5» → «tua altra carta con Costo 5 o più qui o nella tua mano». */
function pickLabel(key: string): string {
  const [, who, where, f, n] = key.split('~');
  const ph = f && f !== 'none' ? ` ${filterPhrase(f, Number(n) || 0, false)}` : '';
  if (where === 'deck' || where === 'start_deck') return `carta${ph} ${(where === 'deck' ? PICK_DECK : PICK_START)[who] ?? PICK_DECK.own}`;
  const noun = where === 'hand' ? 'carta' : who === 'own' ? 'tua altra carta' : who === 'foe' ? 'carta avversaria' : 'carta';
  const hand = PICK_HAND[who] ?? PICK_HAND.own;
  const place =
    where === 'hand' ? hand : where === 'here_hand' ? `qui o ${hand}` : where === 'any_hand' ? `in gioco o ${hand}` : (PICK_PLACE[where] ?? 'qui');
  const tail = who === 'any' && !where.endsWith('hand') ? ', tua o avversaria' : '';
  return `${noun}${ph} ${place}${tail}`;
}

/** Le carte scelte dentro una condizione si scrivono con i due punti: «cnt~pick:own:any:band_villain:3~ge~2». */
const PICK_COND_PLACE: Record<string, string> = { ...PICK_PLACE, hand: 'in mano', here_hand: 'qui o in mano', any_hand: 'in gioco o in mano', deck: 'nel mazzo', start_deck: 'nel mazzo iniziale' };
const pickInPlay = (where: string) => !['hand', 'deck', 'start_deck'].includes(where);
/** «se hai almeno 2 altre carte dei Bari in gioco», «se l'avversario non ha carte con Costo 1 nel mazzo iniziale». */
function pickCondLabel(k: string, op: string, n: number): string {
  const [, who, where, f, fn] = k.split(':');
  const ph = (plural: boolean) => (f && f !== 'none' ? ` ${filterPhrase(f, Number(fn) || 0, plural)}` : '');
  const others = who === 'own' && pickInPlay(where);
  const place = PICK_COND_PLACE[where] ?? 'qui';
  const tail = (plural: boolean) => ` ${place}${who === 'any' ? (plural ? ', tue o avversarie' : ', tua o avversaria') : ''}`;
  if ((n === 0 && (op === 'le' || op === 'eq')) || (n === 1 && op === 'lt'))
    return `se ${who === 'foe' ? "l'avversario non ha" : who === 'any' ? 'non ci sono' : 'non hai'} ${others ? 'altre ' : ''}carte${ph(true)}${tail(true)}`;
  // «Più di 0» si legge «almeno una».
  const [how, m] = op === 'gt' && n === 0 ? ['almeno', 1] : [CMP_OPS.find((x) => x.v === op)?.label ?? 'almeno', n];
  const one = m === 1;
  const verb = who === 'foe' ? "l'avversario ha" : who === 'any' ? (one ? "c'è" : 'ci sono') : 'hai';
  return `se ${verb} ${how} ${one ? (others ? "un'altra carta" : 'una carta') : `${m} ${others ? 'altre ' : ''}carte`}${ph(!one)}${tail(!one)}`;
}
/** «le tue altre carte dei Bari in gioco»: per confrontarle con un altro conteggio. */
function pickPlural(k: string): string {
  const [, who, where, f, fn] = k.split(':');
  const ph = f && f !== 'none' ? ` ${filterPhrase(f, Number(fn) || 0, true)}` : '';
  if (where === 'deck' || where === 'start_deck') return `le carte${ph} ${(where === 'deck' ? PICK_DECK : PICK_START)[who] ?? PICK_DECK.own}`;
  if (where === 'hand') return `le carte${ph} ${PICK_HAND[who] ?? PICK_HAND.own}`;
  return `${who === 'own' ? 'le tue altre carte' : who === 'foe' ? 'le carte avversarie' : 'le carte'}${ph} ${PICK_COND_PLACE[where] ?? 'qui'}${who === 'any' ? ', tue e avversarie,' : ''}`;
}

/** Quante sono le carte scelte: in gioco (con l'Influenza senza gli effetti «Sempre») e/o in mano. */
function pickCount(g: G, self: Unit, key: string): number {
  const [, who, where, f, nn] = key.split('~');
  const n = Number(nn) || 0;
  const mine = self.side;
  const sides: Side[] = who === 'foe' ? [other(mine)] : who === 'any' ? [mine, other(mine)] : [mine];
  const z = self.zone;
  const inZone = z >= 0 && z < CONFIG.zones;
  const zoneOk = (zz: number) => {
    switch (where) {
      case 'here':
      case 'here_hand':
        return inZone && zz === z;
      case 'else':
        return zz !== z;
      case 'left':
        return inZone && zz === z - 1;
      case 'right':
        return inZone && zz === z + 1;
      case 'near':
        return inZone && neighbors(z).includes(zz);
      case 'zone0':
      case 'zone1':
      case 'zone2':
        return zz === Number(where.slice(4));
      case 'hand':
      case 'deck':
      case 'start_deck':
        return false;
    }
    return true;
  };
  const fc = bindSelf(g, f, self.code);
  // Le carte di un mazzo: quello di adesso, o quello di inizio partita.
  if (where === 'deck' || where === 'start_deck') {
    let d = 0;
    for (const sd of sides) {
      const list = where === 'deck' ? g.s.sides[sd].deck : (g.s.sides[sd].startDeck ?? []);
      d += list.filter((code) => allFilters(fc, n, (k, m) => (k === 'created' ? where === 'deck' && g.s.sides[sd].createdDeck.includes(code) : codePasses(g, code, k, m)))).length;
    }
    return d;
  }
  const pres = (x: Unit) => baseOf(g, x);
  let c = seenBy(g, self).s.units.filter((u) => sides.includes(u.side) && u !== self && zoneOk(u.zone) && unitPasses(g, u, f, n, pres, self)).length;
  if (where === 'hand' || where === 'here_hand' || where === 'any_hand')
    for (const sd of sides) c += g.s.sides[sd].hand.filter((h) => !handUntouchable(g, sd, h) && allFilters(fc, n, (k, m) => (k === 'created' ? !!h.created : codePasses(g, h.code, k, m)))).length;
  return c;
}

/** I conteggi delle azioni: quelli di sempre più le carte colpite dall'effetto prima («se lo fai») e il dado lanciato. */
export const ACT_COUNTS: Opt[] = [...COUNTS, { v: 'prev_hits', label: "carta colpita dall'effetto prima" }, { v: 'roll', label: 'punto uscito sul dado lanciato' }];

export function countLabel(key: string): string {
  if (key.startsWith('pick~')) return pickLabel(key);
  return ACT_COUNTS.find((c) => c.v === key)?.label ?? key;
}

export function count(g: G, self: Unit, key: string): number {
  const see = seenBy(g, self);
  const s = see.s;
  const mine = self.side;
  const foe = other(mine);
  const z = self.zone;
  const inZone = z >= 0 && z < CONFIG.zones;
  if (key.startsWith('pick~')) return pickCount(g, self, key);
  switch (key) {
    case 'own_here':
      return inZone ? unitsIn(see, z, mine).filter((u) => u !== self).length : 0;
    case 'text_changed':
      return s.units.filter((u) => !!u.code && (!!u.text || !!u.extra?.length || isMuted(g, u))).length;
    case 'acts_all':
      return (s.sides[mine].actsUsed ?? 0) + (s.sides[foe].actsUsed ?? 0);
    case 'acts_own':
      return s.sides[mine].actsUsed ?? 0;
    case 'cost_any':
      return s.units.filter((u) => u.side === mine && u !== self && u.code).reduce((a, u) => a + card(g, u.code!).cost, 0);
    case 'prev_cost':
    case 'prev_pres': {
      const cs = g.rt.prev.flatMap((h) => (h.code && g.db.cards[h.code] ? [g.db.cards[h.code]] : []));
      return cs.length ? Math.max(...cs.map((c) => (key === 'prev_cost' ? c.cost : c.presence))) : 0;
    }
    case 'foe_here':
      return inZone ? unitsIn(see, z, foe).length : 0;
    case 'own_any':
      return s.units.filter((u) => u.side === mine && u !== self).length;
    case 'foe_any':
      return s.units.filter((u) => u.side === foe).length;
    case 'own_elim':
      return s.sides[mine].eliminated.length;
    case 'elim_pres':
      return s.sides.reduce((a, sd) => a + sd.eliminated.reduce((b, c) => b + Math.max(0, g.db.cards[c]?.presence ?? 0), 0), 0);
    case 'discard_pres':
      return s.sides[mine].discard.reduce((b, c) => b + Math.max(0, g.db.cards[c]?.presence ?? 0), 0);
    case 'deck_top_cost': {
      const sd = s.sides[mine];
      const top = sd.deck[0];
      if (!top) return 0;
      return Math.max(0, (g.db.cards[top]?.cost ?? 0) + (sd.deckMods?.[top]?.[0]?.c ?? 0));
    }
    case 'movable_played':
      return s.sides[mine].movablePlayed ?? 0;
    case 'affinity_self':
      return s.units.includes(self) ? affinityOf(g, self) : 0;
    case 'foe_elim':
      return s.sides[mine].foesEliminated;
    case 'discard':
      return s.sides[mine].discard.length;
    case 'zones_led':
      return baseLeaders(g).filter((l) => l === mine).length;
    case 'zones_costliest': {
      // Rioni dove la tua carta più costosa costa più di ogni carta avversaria (a pari Costo non conta).
      let n = 0;
      for (let i = 0; i < CONFIG.zones; i++) {
        if (s.zones[i].destroyed) continue;
        const top = (sd: Side) => Math.max(-1, ...unitsIn(see, i, sd).map((u) => costOfUnit(g, u)));
        if (unitsIn(see, i, mine).length > 0 && top(mine) > top(foe)) n++;
      }
      return n;
    }
    case 'dice':
      return s.sides[mine].charge;
    case 'led_starts':
      return s.sides[mine].ledStarts ?? 0;
    case 'zones_full': {
      let n = 0;
      for (let i = 0; i < CONFIG.zones; i++) if (freeSlots(g, 0, i) <= 0 && freeSlots(g, 1, i) <= 0) n++;
      return n;
    }
    case 'tokens':
      return s.units.filter((u) => !u.code).length;
    case 'own_tokens':
      return s.units.filter((u) => !u.code && u.side === mine).length;
    case 'zero_pres':
      return s.units.filter((u) => baseOf(g, u) <= 0).length;
    case 'hand':
      return s.sides[mine].hand.length;
    case 'cost_here':
      return inZone
        ? unitsIn(see, z, mine)
            .filter((u) => u !== self && u.code)
            .reduce((a, u) => a + card(g, u.code!).cost, 0)
        : 0;
    case 'foe_neighbors':
      return inZone ? s.units.filter((u) => u.side === foe && neighbors(z).includes(u.zone)).length : 0;
    case 'drawn_since':
      return self.data.drawnSince ?? 0;
    case 'moved_since':
      return self.data.movedSince ?? 0;
    case 'leftover':
      return s.sides[mine].leftover;
    case 'turn':
      return s.turn;
    case 'unique_cost': {
      const costs = s.units.filter((u) => u.side === mine && u.code).map((u) => card(g, u.code!).cost);
      return costs.filter((c) => costs.indexOf(c) === costs.lastIndexOf(c)).length;
    }
    case 'families_here': {
      if (!inZone) return 0;
      const fams = new Set(unitsIn(see, z, mine).filter((u) => u.code).map((u) => unitFamily(g, u)));
      return fams.size;
    }
    case 'created_any':
      return s.units.filter((u) => u.side === mine && u !== self && (!u.code || u.data.created)).length;
    case 'created_played':
      return s.sides[mine].createdPlayed;
    case 'created_hand':
      return s.sides[mine].hand.filter((h) => h.created).length;
    case 'played_turn': {
      const played = s.sides[mine].playedZones.length;
      const selfNow = self.arrivedTurn === s.turn && !!self.code && s.sides[mine].playedCodes.includes(self.code) ? 1 : 0;
      return Math.max(0, played - selfNow);
    }
    case 'foe_hand':
      return s.sides[foe].hand.length;
    case 'deck':
      return s.sides[mine].deck.length;
    case 'own_front':
      return s.units.filter((u) => u.side === mine && isFrontLine(g, u)).length;
    case 'own_full_zones': {
      let n = 0;
      for (let i = 0; i < CONFIG.zones; i++) if (!g.s.zones[i]?.destroyed && freeSlots(g, mine, i) <= 0) n++;
      return n;
    }
    case 'empty_zones': {
      let n = 0;
      for (let i = 0; i < CONFIG.zones; i++) if (!g.s.zones[i]?.destroyed && unitsIn(see, i, mine).length === 0) n++;
      return n;
    }
    case 'own_ongoing':
      return s.units.filter((u) => u.side === mine && u !== self && unitPasses(g, u, 'ongoing', 0, (x) => baseOf(g, x))).length;
    case 'own_boosted':
      return s.units.filter((u) => u.side === mine && u !== self && baseOf(g, u) > u.base).length;
    case 'all_here':
      return inZone ? s.units.filter((u) => u.zone === z && u !== self).length : 0;
    case 'costlier_here': {
      if (!inZone) return 0;
      const mineCost = costOfUnit(g, self);
      return s.units.filter((u) => u.zone === z && u !== self && costOfUnit(g, u) > mineCost).length;
    }
    case 'charge_perm':
      return s.sides[mine].chargePerm;
    case 'discarded':
      return s.sides[mine].discarded;
    case 'prev_hits':
      return g.rt.hits;
    case 'roll':
      return g.rt.roll ?? 0;
    case 'spent_all_turns':
      return s.sides[mine].spentAllTurns ?? 0;
    case 'leftover_turns':
      return s.sides[mine].leftoverTurns ?? 0;
    case 'turns_2plays':
      return s.sides[mine].turns2 ?? 0;
    case 'played_last':
      return s.sides[mine].playedLast ?? 0;
    case 'leftover_last':
      return s.sides[mine].leftoverLast ?? 0;
    case 'own_moves':
      return s.sides[mine].movedCount ?? 0;
    case 'elim_zones':
      return (s.sides[mine].elimZones ?? []).length;
    case 'diff_pres_here':
      return inZone ? new Set(s.units.filter((u) => u.zone === z && u !== self).map((u) => baseOf(g, u))).size : 0;
    case 'diff_costs':
      return new Set(s.units.filter((u) => u.side === mine && u.code).map((u) => card(g, u.code!).cost)).size;
    case 'own_arrive':
      return s.units.filter((u) => u.side === mine && u !== self && unitPasses(g, u, 'arrive', 0, (x) => baseOf(g, x))).length;
    case 'arrive_any':
      return s.units.filter((u) => u !== self && unitPasses(g, u, 'arrive', 0, (x) => baseOf(g, x))).length;
    case 'hit_any':
      return s.units.filter((u) => !!u.data.hit).length;
    case 'foe_deck':
      return s.sides[foe].deck.length;
    case 'stealers':
      return (s.sides[mine].stealers ?? []).length;
    case 'discard_turns':
      return s.sides[mine].discardTurns ?? 0;
    case 'charges':
      return self.code ? (s.sides[mine].charges?.[self.code] ?? 0) : 0;
    case 'foe_discarded':
      return s.sides[foe].discarded;
    case 'foe_led':
      return baseLeaders(g).filter((l) => l === foe).length;
    case 'foe_played':
      return s.sides[foe].playedZones.length;
    case 'foe_leftover_n':
      return s.sides[foe].leftover;
    case 'self_pres':
      return s.units.includes(self) ? baseOf(g, self) : (g.db.cards[self.code ?? '']?.presence ?? 0);
    case 'total_here':
      return inZone ? baseTotals(g)[z][mine] : 0;
    case 'foe_total_here':
      return inZone ? baseTotals(g)[z][foe] : 0;
  }
  return 0;
}

/** Un'unità finta per gli effetti che agiscono da fuori dal tabellone (mano, mazzo). */
export function pseudoUnit(side: Side, code: string, name: string): Unit {
  return {
    uid: -1,
    code,
    name,
    owner: side,
    side,
    zone: -1,
    base: 0,
    bonus: 0,
    order: 0,
    arrivedTurn: 0,
    silenced: false,
    costMod: 0,
    data: {},
  };
}

export const ZONE_SCOPES: Opt[] = [
  { v: 'here', label: 'qui' },
  { v: 'neighbors', label: 'nei rioni vicini' },
  { v: 'all', label: 'ovunque' },
  { v: 'others', label: 'negli altri rioni' },
  { v: 'left', label: 'nel rione a sinistra' },
  { v: 'right', label: 'nel rione a destra' },
  { v: 'center', label: 'nel rione centrale' },
];

export function inScope(self: Unit, zone: number, scope: string): boolean {
  if (scope === 'here') return zone === self.zone;
  if (scope === 'neighbors') return neighbors(self.zone).includes(zone);
  if (scope === 'others') return zone !== self.zone;
  if (scope === 'left') return zone === self.zone - 1;
  if (scope === 'right') return zone === self.zone + 1;
  if (scope === 'center') return zone === 1;
  // Un rione già scelto: «z2».
  if (/^z\d$/.test(scope)) return zone === Number(scope[1]);
  return true;
}

/** Come si scrive un ambito di rioni: «qui», «nei rioni vicini», «nel rione a sinistra»… */
export const SCOPE_TEXT: Record<string, string> = {
  here: 'qui',
  neighbors: 'nei rioni vicini',
  others: 'negli altri rioni',
  left: 'nel rione a sinistra',
  right: 'nel rione a destra',
  center: 'nel rione centrale',
  all: 'ovunque',
};
