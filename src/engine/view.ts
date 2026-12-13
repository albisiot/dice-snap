// La vista di un lato: ciò che quel giocatore può vedere, e niente di più.
// Il client mostra solo questa: mano e mazzo avversari, Imprevisti coperti e carte coperte restano nascosti.
import { CONFIG } from './config';
import { card, computeBoard, findUnit, fxOf, isFrontLine, other } from './core';
import { isHiddenFor } from './deciders';
import { canActivateNow, canMoveNow, activationCost, forcedModes, handCostAnywhere } from './game';
import type { ForceMode, G, LogLine, Result, Seen, Side, Threat } from './types';

export interface UnitView {
  uid: number;
  code: string | null;
  name: string;
  side: Side;
  zone: number;
  pres: number | null;
  base: number;
  bonus: number;
  hidden: boolean;
  silenced: boolean;
  token: boolean;
  canActivate: boolean;
  activateCost: number;
  /** Segno «doppio»: i suoi «Sempre» contano doppio. */
  doubled: boolean;
  /** Carta «Spostabile» che puoi spostare in questo turno. */
  canMove: boolean;
  /** In prima linea (i due posti verso il centro). */
  front: boolean;
  /** Nomi delle carte di cui ha anche il testo (copiato o preso con una fusione). */
  extra: string[];
  /** Carta creata durante la partita. */
  created: boolean;
}

export interface ZoneView {
  idx: number;
  threat: Threat | null;
  revealed: boolean;
  peeked: boolean;
  destroyed: boolean;
  silenced: boolean;
  totals: [number, number];
  /** Il totale avversario contiene carte coperte («10+?»). */
  hiddenFoe: boolean;
  leader: Side | null | '?';
  units: [UnitView[], UnitView[]];
  /** Durante lo svelamento: l'Evento appena giocato in questo rione. */
  event: { side: Side; code: string } | null;
}

export interface HandView {
  hid: number;
  code: string;
  cost: number;
  costMod: number;
  presMod: number;
  /** Veleno: Influenza persa a ogni fine turno. */
  poison: number;
  /** Condanna: turno entro cui va giocata. */
  doomTurn: number | null;
  /** Marchio: nomi delle carte avversarie in gioco che raddoppiano se la giochi. */
  brandedBy: string[];
  /** Doppio: giocata, i suoi «Sempre» contano doppio. */
  doubled: boolean;
  /** Carta creata durante la partita. */
  created: boolean;
  /** Bloccata: turno in cui non si può giocare (solo se non è passato). */
  lockedTurn: number | null;
}

export interface SideView {
  view: Side;
  turn: number;
  lastTurn: number;
  phase: 'plan' | 'over';
  zones: ZoneView[];
  hand: HandView[];
  charge: number;
  deckCount: number;
  foeHandCount: number;
  foeDeckCount: number;
  eliminated: string[];
  foeEliminatedCount: number;
  discard: string[];
  seen: Seen[];
  objDone: string[];
  result: Result | null;
  first: Side | null;
  /** Giocate obbligate di questo turno, per chi guarda e per l'avversario. */
  forced: ForceMode[];
  foeForced: ForceMode[];
}

/** Le carte avversarie ancora in gioco che hanno marchiato una carta della mano (coperte se l'avversario le copre). */
function brandNames(g: G, viewer: Side, uids: number[] | undefined): string[] {
  const out: string[] = [];
  for (const uid of new Set(uids ?? [])) {
    const u = findUnit(g, uid);
    if (!u || u.side === viewer || !g.s.units.includes(u)) continue;
    out.push(isHiddenFor(g, u, viewer) ? 'una carta coperta' : u.name);
  }
  return out;
}

export function buildView(g: G, viewer: Side): SideView {
  const s = g.s;
  const foe = other(viewer);
  const b = computeBoard(g);
  const zones: ZoneView[] = [];
  for (let z = 0; z < CONFIG.zones; z++) {
    const units: [UnitView[], UnitView[]] = [[], []];
    let hiddenFoe = false;
    const totals: [number, number] = [b.totals[z][0], b.totals[z][1]];
    // Nell'ordine dei posti: i primi due sono la prima linea.
    for (const u of s.units.slice().sort((a, b) => a.order - b.order)) {
      if (u.zone !== z) continue;
      const hidden = isHiddenFor(g, u, viewer);
      const pres = b.pres.get(u.uid) ?? 0;
      if (hidden) {
        hiddenFoe = true;
        totals[u.side] -= pres;
      }
      units[u.side].push({
        uid: u.uid,
        code: hidden ? null : u.code,
        name: hidden ? 'Carta coperta' : u.name,
        side: u.side,
        zone: u.zone,
        pres: hidden ? null : pres,
        base: hidden ? 0 : u.base,
        bonus: hidden ? 0 : u.bonus,
        hidden,
        silenced: !hidden && (u.silenced || s.zones[z].silenced),
        token: !hidden && !u.code,
        canActivate: u.side === viewer && s.phase === 'plan' && canActivateNow(g, u),
        activateCost: u.side === viewer && fxOf(g, u)?.activate ? activationCost(g, u) : 0,
        doubled: !hidden && !!u.data.doubled,
        canMove: u.side === viewer && s.phase === 'plan' && canMoveNow(g, u),
        front: isFrontLine(g, u),
        extra: hidden ? [] : (u.extra ?? []).map((c) => card(g, c).name),
        created: !hidden && !!u.data.created,
      });
    }
    const showThreat = s.revealed[z] || s.peeked[viewer][z] || s.phase === 'over';
    zones.push({
      idx: z,
      threat: showThreat ? s.threats[z] : null,
      revealed: s.revealed[z],
      peeked: !s.revealed[z] && s.peeked[viewer][z],
      destroyed: s.zones[z].destroyed,
      silenced: s.zones[z].silenced,
      event: s.showEvent && s.showEvent.zone === z ? { side: s.showEvent.side, code: s.showEvent.code } : null,
      totals,
      hiddenFoe,
      leader: hiddenFoe ? '?' : b.leader[z],
      units,
    });
  }
  const sd = s.sides[viewer];
  return {
    view: viewer,
    turn: s.turn,
    lastTurn: s.lastTurn,
    phase: s.phase,
    zones,
    hand: sd.hand.map((h) => ({
      hid: h.hid,
      code: h.code,
      cost: handCostAnywhere(g, viewer, h),
      costMod: h.costMod,
      presMod: h.presMod,
      poison: h.poison ?? 0,
      doomTurn: h.doomTurn ?? null,
      brandedBy: brandNames(g, viewer, h.brandBy),
      doubled: !!h.doubled,
      created: !!h.created,
      lockedTurn: h.lockedTurn !== undefined && h.lockedTurn >= s.turn ? h.lockedTurn : null,
    })),
    charge: sd.charge,
    deckCount: sd.deck.length,
    foeHandCount: s.sides[foe].hand.length,
    foeDeckCount: s.sides[foe].deck.length,
    eliminated: sd.eliminated.slice(),
    foeEliminatedCount: s.sides[foe].eliminated.length,
    discard: sd.discard.slice(),
    seen: sd.seen.slice(),
    objDone: sd.objDone.slice(),
    result: s.result,
    first: s.firstThisTurn,
    forced: s.phase === 'plan' ? forcedModes(g, viewer) : [],
    foeForced: s.phase === 'plan' ? forcedModes(g, foe) : [],
  };
}

/** Le righe del registro con i nomi; «carta coperta» per le carte che chi guarda non vede. */
export function renderLog(g: G, viewer: Side, lines: LogLine[] = g.s.log): string[] {
  return lines.map((l) => {
    let t = l.text;
    (l.refs ?? []).forEach((r, i) => {
      const u = findUnit(g, r.uid);
      const name = u && isHiddenFor(g, u, viewer) ? 'una carta coperta' : r.name;
      t = t.replace(`{${i}}`, name);
    });
    return t;
  });
}
