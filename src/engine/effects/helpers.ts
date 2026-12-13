// Mattoni comuni ai modelli di effetto: bersagli, condizioni, conteggi e scelte.
import { CONFIG } from '../config';
import {
  baseLeaders,
  baseOf,
  baseTotals,
  card,
  cloneG,
  computeBoard,
  findUnit,
  freeSlots,
  isFrontLine,
  lineNeighbor,
  neighbors,
  objDone,
  other,
  atRandom,
  unitFamily,
  unitsIn,
  type BoardInfo,
} from '../core';
import { ABILITIES, type Ability, type Ev, type G, type Side, type Unit } from '../types';
import { ABILITY_NAMES, W } from '../theme';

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
  foe_all_here: 'tutte le carte avversarie qui',
  foe_all: 'tutte le carte avversarie',
  foe_neighbors: 'le carte avversarie nei rioni vicini',
  all_here: 'tutte le altre carte qui',
  any_strongest_here: 'la carta più forte qui (di chiunque)',
  own_front: 'la tua carta davanti a questa',
  own_behind: 'la tua carta dietro a questa',
  event_unit: 'quella carta',
};

const opts = (keys: string[]): Opt[] => keys.map((v) => ({ v, label: TARGET_LABELS[v] }));

export const T_OWN_ONE = ['self', 'own_random_here', 'own_weakest_here', 'own_strongest_here', 'own_random_any', 'own_choose_any', 'own_front', 'own_behind'];
export const T_OWN_GROUP = ['own_all_here', 'own_all', 'own_neighbors'];
export const T_FOE_ONE = [
  'foe_strongest_here',
  'foe_weakest_here',
  'foe_random_here',
  'foe_strongest_any',
  'foe_weakest_any',
  'foe_random_any',
  'foe_choose_here',
  'foe_choose_any',
];
export const T_FOE_GROUP = ['foe_all_here', 'foe_all', 'foe_neighbors'];

export const TARGETS_OWN = opts([...T_OWN_ONE, ...T_OWN_GROUP, 'event_unit']);
export const TARGETS_FOE = opts([...T_FOE_ONE, ...T_FOE_GROUP, 'event_unit']);
export const TARGETS_FOE_ONE = opts([...T_FOE_ONE, 'event_unit']);
export const TARGETS_ANY_ONE = opts([...T_FOE_ONE, 'own_weakest_here', 'own_random_any', 'own_choose_any', 'event_unit']);
export const TARGETS_SILENCE = opts([...T_FOE_ONE, 'foe_all_here', 'all_here', 'event_unit']);
export const TARGETS_DOUBLE = opts(['self', 'own_strongest_here', 'own_weakest_here', 'own_choose_any', 'own_front', 'own_behind', ...T_FOE_ONE, 'event_unit']);
/** Un elenco di bersagli a scelta, per i modelli che ne usano solo alcuni. */
export const targetOpts = opts;

export function isChoose(key: string) {
  return key.includes('choose');
}

/** Le carte candidate per un bersaglio (prima del filtro e prima di scegliere la più forte/debole). */
function candidates(g: G, self: Unit, key: string, ev?: Ev): Unit[] {
  const s = g.s;
  const mine = self.side;
  const foe = other(mine);
  const z = self.zone;
  switch (key) {
    case 'self':
      return s.units.includes(self) ? [self] : [];
    case 'event_unit':
      return ev?.unit && s.units.includes(ev.unit) ? [ev.unit] : [];
    case 'own_random_here':
    case 'own_weakest_here':
    case 'own_strongest_here':
    case 'own_all_here':
      return unitsIn(g, z, mine).filter((u) => u !== self);
    case 'own_random_any':
    case 'own_choose_any':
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
  }
  return [];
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
  let list = candidates(g, self, key, ev);
  if (list.length === 0) return [];
  const board = computeBoard(g);
  if (filter) list = list.filter((u) => filter(u, board));
  if (list.length === 0) return [];
  if (key.endsWith('_strongest_here') || key.endsWith('_strongest_any')) return [pickExtreme(list, board, true)!];
  if (key.endsWith('_weakest_here') || key.endsWith('_weakest_any')) return [pickExtreme(list, board, false)!];
  if (key.includes('_random_')) return [atRandom(g, list)!];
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
  const idx = list.length === 1 ? 0 : g.decide[self.side](g, self.side, { title: `${self.name}: ${title}`, options, optional: false }, apply);
  if (idx >= 0 && idx < list.length) fn(g, self, list[idx]);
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
  { v: 'center', label: 'se è nel rione centrale' },
  { v: 'edge', label: 'se è in un rione di lato' },
  { v: 'leftover', label: `se ti sono avanzati ${W.dice}` },
  { v: 'foe_leftover', label: `se all'avversario sono avanzati ${W.dice}` },
  { v: 'drawn_now', label: "se l'hai pescata in questo turno" },
  { v: 'other_family', label: "se qui hai una carta di un'altra famiglia" },
  { v: 'leading_more', label: "se conduci più rioni dell'avversario" },
  { v: 'trailing', label: "se conduci meno rioni dell'avversario" },
  { v: 'turn4', label: 'dal turno 4 in poi' },
  { v: 'last_turn', label: "nell'ultimo turno" },
  { v: 'objective', label: "se hai completato l'obiettivo di questa carta" },
  { v: 'front_line', label: 'se è in prima linea' },
  { v: 'back_line', label: 'se è in seconda linea' },
  { v: 'is_created', label: 'se è una carta creata' },
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ v: `only_turn_${n}`, label: `nel turno ${n}` })),
  ...ABILITIES.map((a) => ({ v: `threat_${a}`, label: `se l'${W.threat} di questo rione chiede ${ABILITY_NAMES[a]}` })),
];

export function condLabel(key: string): string {
  return CONDITIONS.find((c) => c.v === key)?.label ?? key;
}

/** Testo da anteporre all'effetto: «Se stai vincendo questo rione, » oppure «». */
export function condPrefix(key: string): string {
  if (!key || key === 'always') return '';
  const l = condLabel(key);
  return l.charAt(0).toUpperCase() + l.slice(1) + ', ';
}

export function cond(g: G, self: Unit, key: string): boolean {
  if (!key || key === 'always') return true;
  const s = g.s;
  const mine = self.side;
  const foe = other(mine);
  const z = self.zone;
  const inZone = z >= 0 && z < CONFIG.zones;
  switch (key) {
    case 'winning_here': {
      if (!inZone) return false;
      const t = baseTotals(g)[z];
      return t[mine] > t[foe];
    }
    case 'losing_here': {
      if (!inZone) return false;
      const t = baseTotals(g)[z];
      return t[mine] < t[foe];
    }
    case 'only_card':
      return inZone && unitsIn(g, z, mine).filter((u) => u !== self).length === 0;
    case 'full_here':
      return inZone && freeSlots(g, mine, z) <= 0;
    case 'foe_here':
      return inZone && unitsIn(g, z, foe).length > 0;
    case 'no_foe_here':
      return inZone && unitsIn(g, z, foe).length === 0;
    case 'foe_single':
      return inZone && unitsIn(g, z, foe).length === 1;
    case 'foe_full':
      return inZone && freeSlots(g, foe, z) <= 0;
    case 'foe_played_here':
      return s.sides[foe].playedZones.includes(z);
    case 'foe_not_played_here':
      return !s.sides[foe].playedZones.includes(z);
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
    case 'other_family': {
      const f = unitFamily(g, self);
      return inZone && unitsIn(g, z, mine).some((u) => u !== self && u.code && unitFamily(g, u) !== f);
    }
    case 'leading_more':
    case 'trailing': {
      const l = baseLeaders(g);
      const a = l.filter((x) => x === mine).length;
      const b = l.filter((x) => x === foe).length;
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
    case 'back_line':
      return inZone && !isFrontLine(g, self) && s.units.includes(self);
    case 'is_created':
      return !!self.data.created;
  }
  if (key.startsWith('only_turn_')) return s.turn === Number(key.slice(10));
  if (key.startsWith('threat_')) {
    const a = key.slice(7) as Ability;
    return inZone && s.revealed[z] && s.threats[z].abilities.includes(a);
  }
  return false;
}

// ---------- Conteggi «per ogni…» ----------

export const COUNTS: Opt[] = [
  { v: 'own_here', label: 'altra tua carta qui' },
  { v: 'foe_here', label: 'carta avversaria qui' },
  { v: 'own_any', label: 'altra tua carta in gioco' },
  { v: 'foe_any', label: 'carta avversaria in gioco' },
  { v: 'own_elim', label: 'tua carta eliminata' },
  { v: 'foe_elim', label: 'carta avversaria che hai eliminato' },
  { v: 'discard', label: 'carta nei tuoi scarti' },
  { v: 'zones_led', label: 'rione che conduci' },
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
];

export function countLabel(key: string): string {
  return COUNTS.find((c) => c.v === key)?.label ?? key;
}

export function count(g: G, self: Unit, key: string): number {
  const s = g.s;
  const mine = self.side;
  const foe = other(mine);
  const z = self.zone;
  const inZone = z >= 0 && z < CONFIG.zones;
  switch (key) {
    case 'own_here':
      return inZone ? unitsIn(g, z, mine).filter((u) => u !== self).length : 0;
    case 'foe_here':
      return inZone ? unitsIn(g, z, foe).length : 0;
    case 'own_any':
      return s.units.filter((u) => u.side === mine && u !== self).length;
    case 'foe_any':
      return s.units.filter((u) => u.side === foe).length;
    case 'own_elim':
      return s.sides[mine].eliminated.length;
    case 'foe_elim':
      return s.sides[mine].foesEliminated;
    case 'discard':
      return s.sides[mine].discard.length;
    case 'zones_led':
      return baseLeaders(g).filter((l) => l === mine).length;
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
        ? unitsIn(g, z, mine)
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
      const fams = new Set(unitsIn(g, z, mine).filter((u) => u.code).map((u) => unitFamily(g, u)));
      return fams.size;
    }
    case 'created_any':
      return s.units.filter((u) => u.side === mine && u !== self && (!u.code || u.data.created)).length;
    case 'created_played':
      return s.sides[mine].createdPlayed;
    case 'created_hand':
      return s.sides[mine].hand.filter((h) => h.created).length;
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
];

export function inScope(self: Unit, zone: number, scope: string): boolean {
  if (scope === 'here') return zone === self.zone;
  if (scope === 'neighbors') return neighbors(self.zone).includes(zone);
  if (scope === 'others') return zone !== self.zone;
  return true;
}
