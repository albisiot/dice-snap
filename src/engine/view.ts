// La vista di un lato: ciò che quel giocatore può vedere, e niente di più.
// Il client mostra solo questa: mano e mazzo avversari, Imprevisti coperti e carte coperte restano nascosti.
import { CONFIG } from './config';
import { baseOf, card, computeBoard, delaysOf, findUnit, fxOf, handBonus, heldMute, holds, FOREVER, isFrontLine, other, sizeOf, talentMod, threatFx } from './core';
import { isHiddenFor } from './deciders';
import { SAFE_WHAT, whileText } from './effects/helpers';
import { PART_NAMES } from './effects/templates';
import { canActivateNow, canMoveNow, activationCost, forcedModes, forcedZone, handCostAnywhere, seesFirst, zoneClosing } from './game';
import { ABILITY_NAMES, W } from './theme';
import { ABILITIES, type Ability, type ForceMode, type G, type HandCard, type Held, type LogLine, type Move, type Play, type Quest, type Result, type Seen, type Side, type Threat, type Unit } from './types';

/** Un testo che una carta ha in più, preso da un'altra: tutto, o solo la parte di un momento («All'arrivo», «Sempre»…). */
export interface ExtraView {
  code: string;
  /** La parte presa (vedi PART_OF), o null se è tutto il testo. */
  part: string | null;
  /** Il nome da mostrare: «Nome», «Nome (solo «Sempre»)», «Nome (×2)». */
  label: string;
}

/** Un effetto «finché…» su una carta: che cosa dà, se adesso conta, da chi e fino a quando. */
export interface HeldView {
  /** «+3 Influenza», «Senza effetto», «Non può essere eliminata»… */
  what: string;
  on: boolean;
  /** Il nome di chi lo dà ('' se vale fino a un turno preciso, qualunque cosa succeda). */
  from: string;
  mine: boolean;
  until: string;
}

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
  /** Senza effetto solo per un po': il turno alla cui fine lo riprende. */
  mutedUntil: number | null;
  /** Contrassegnata dall'effetto di una carta. */
  tagged: boolean;
  token: boolean;
  canActivate: boolean;
  activateCost: number;
  /** Segno «doppio»: i suoi «Sempre» contano doppio. */
  doubled: boolean;
  /** Carta «Spostabile» che puoi spostare in questo turno. */
  canMove: boolean;
  /** In prima linea (i due posti verso il centro). */
  front: boolean;
  /** I testi in più, presi da altre carte (copiati, ottenuti o presi con una fusione). */
  extra: ExtraView[];
  /** Effetto raddoppiato: lo fa due volte. */
  twice: boolean;
  /** GIGANTE: occupa due posti. */
  large: boolean;
  /** Il nome della carta di cui ha il testo al posto del suo. */
  textOf: string | null;
  /** Carta creata durante la partita. */
  created: boolean;
  /** Scudi: quante perdite di Influenza assorbe ancora. */
  shield: number;
  /** I «Ritardo (N)» che contano: turni interi che mancano, il turno alla cui fine scattano, che cosa faranno. */
  delays: { left: number; at: number; body: string }[];
  /** Influenza e altri effetti «finché…» ricevuti da carte in gioco. */
  held: HeldView[];
  /** È senza effetto solo «finché…»: può riaverlo. */
  heldMute: boolean;
  /** I talenti cambiati dagli effetti: 1 dato, −1 tolto. */
  talents: Partial<Record<Ability, 1 | -1>>;
}

export interface ZoneView {
  idx: number;
  threat: Threat | null;
  revealed: boolean;
  peeked: boolean;
  destroyed: boolean;
  silenced: boolean;
  totals: [number, number];
  /** Regole del rione: lo vince chi ha meno Influenza; quanto vale (1 o 2). */
  low: boolean;
  worth: number;
  /** Totali fermati da un effetto: non cambiano più, qualunque cosa succeda. */
  frozen: [boolean, boolean];
  /** Il totale avversario contiene carte coperte («10+?»). */
  hiddenFoe: boolean;
  leader: Side | null | '?';
  units: [UnitView[], UnitView[]];
  /** Durante lo svelamento: l'Evento appena giocato in questo rione. */
  event: { side: Side; code: string } | null;
  /** Chiusure lasciate dagli effetti, per chi guarda e per l'avversario (vedi zoneClosing). */
  closingMe: Closing;
  closingFoe: Closing;
  /** I rioni segnati dalle carte: il nome solo per le tue (quelle avversarie restano senza nome). */
  flags: { side: Side; name: string | null }[];
}

export type Closing = 'now' | 'next' | 'last' | null;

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
  /** Temporanea: turno entro cui va giocata, poi esce dal gioco. */
  tempTurn: number | null;
  /** Marchio: nomi delle carte avversarie in gioco che raddoppiano se la giochi. */
  brandedBy: string[];
  /** Doppio: giocata, i suoi «Sempre» contano doppio. */
  doubled: boolean;
  /** Carta creata durante la partita. */
  created: boolean;
  /** Bloccata: turno in cui non si può giocare (solo se non è passato). */
  lockedTurn: number | null;
  /** Senza effetto: l'ha perso mentre era in mano. */
  muted: boolean;
  /** Il nome della carta di cui ha il testo al posto del suo. */
  textOf: string | null;
  /** I testi in più, presi da altre carte: li ha anche quando la giochi. */
  extra: ExtraView[];
  /** Costo in più o in meno «finché…». */
  held: HeldView[];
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
  /** Il rione dove va la prima carta («va giocata qui»), tua e avversaria. */
  forcedZone?: number;
  foeForcedZone?: number;
  /** In questo turno chi guarda vede la giocata avversaria prima di scegliere la sua. */
  seeFirst: boolean;
  /** In questo turno l'avversario vede la giocata di chi guarda prima di scegliere la sua. */
  foeSeesFirst: boolean;
  /** L'Imprevisto che adesso vieta di abbandonare la partita. */
  noQuit: string | null;
  /** I compiti delle tue carte esiliate a inizio partita. */
  quests: Quest[];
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

/** I testi presi da altre carte, con i doppioni raggruppati («Nome (×2)»). */
function extraViews(g: G, texts: string[] | undefined): ExtraView[] {
  const count = new Map<string, number>();
  // «D:…» è il testo che la carta ha già, una seconda volta: si dice a parte (`twice`).
  for (const x of texts ?? []) if (!x.startsWith('D:')) count.set(x, (count.get(x) ?? 0) + 1);
  return [...count].flatMap(([x, n]) => {
    const [, part = null, code] = /^(?:([A-Z]):)?(.*)$/.exec(x)!;
    if (!g.db.cards[code]) return [];
    return [{ code, part, label: `${card(g, code).name}${part ? ` (solo ${PART_NAMES[part]})` : ''}${n > 1 ? ` (×${n})` : ''}` }];
  });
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
    const fr = s.zones[z].frozen;
    const frozen: [boolean, boolean] = s.zones[z].destroyed
      ? [false, false]
      : [fr?.[0] !== null && fr?.[0] !== undefined, fr?.[1] !== null && fr?.[1] !== undefined];
    // Nell'ordine dei posti: i primi due sono la prima linea.
    for (const u of s.units.slice().sort((a, b) => a.order - b.order)) {
      if (u.zone !== z) continue;
      const hidden = isHiddenFor(g, u, viewer);
      const pres = b.pres.get(u.uid) ?? 0;
      // Un totale fermo non dipende più dalle carte coperte: si vede intero.
      if (hidden && !frozen[u.side]) {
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
        silenced: !hidden && (u.silenced || s.zones[z].silenced || heldMute(g, u)),
        heldMute: !hidden && !u.silenced && heldMute(g, u),
        mutedUntil: !hidden && u.silenced && u.data.muteEnd !== undefined ? u.data.muteEnd : null,
        tagged: !!u.data.tagged,
        token: !hidden && !u.code,
        canActivate: u.side === viewer && s.phase === 'plan' && canActivateNow(g, u),
        activateCost: u.side === viewer && fxOf(g, u)?.activate ? activationCost(g, u) : 0,
        doubled: !hidden && !!u.data.doubled,
        canMove: u.side === viewer && s.phase === 'plan' && canMoveNow(g, u),
        front: isFrontLine(g, u),
        extra: hidden ? [] : extraViews(g, u.extra),
        twice: !hidden && !!u.extra?.some((x) => x.startsWith('D:')),
        large: sizeOf(u) > 1,
        textOf: hidden || !u.text ? null : card(g, u.text).name,
        created: !hidden && !!u.data.created,
        shield: hidden ? 0 : (u.data.shield ?? 0),
        delays: hidden ? [] : delaysOf(g, u),
        held: hidden ? [] : heldViews(g, u.held, viewer, u.uid),
        talents: hidden || !u.code ? {} : Object.fromEntries(ABILITIES.flatMap((a) => (talentMod(g, u, a) ? [[a, talentMod(g, u, a)]] : []))),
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
      low: !!b.rules?.low[z],
      worth: b.rules?.worth[z] ?? 1,
      frozen,
      hiddenFoe,
      leader: hiddenFoe ? '?' : b.leader[z],
      units,
      closingMe: s.phase === 'plan' && !s.zones[z].destroyed ? zoneClosing(g, viewer, z) : null,
      closingFoe: s.phase === 'plan' && !s.zones[z].destroyed ? zoneClosing(g, foe, z) : null,
      flags: ([0, 1] as Side[]).flatMap((sd) =>
        Object.entries(s.sides[sd].flags ?? {})
          .filter(([, fz]) => fz === z)
          .map(([code]) => ({ side: sd, name: sd === viewer ? card(g, code).name : null })),
      ),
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
      presMod: h.presMod + handBonus(g, viewer, h),
      poison: h.poison ?? 0,
      doomTurn: h.doomTurn ?? null,
      tempTurn: h.tempTurn ?? null,
      brandedBy: brandNames(g, viewer, h.brandBy),
      doubled: !!h.doubled,
      created: !!h.created,
      lockedTurn: h.lockedTurn !== undefined && h.lockedTurn >= s.turn ? h.lockedTurn : null,
      muted: !!h.muted,
      textOf: h.textOf ? card(g, h.textOf).name : null,
      extra: extraViews(g, h.extra),
      held: heldViews(g, h.held, viewer),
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
    forcedZone: s.phase === 'plan' ? forcedZone(g, viewer) : undefined,
    foeForcedZone: s.phase === 'plan' ? forcedZone(g, foe) : undefined,
    seeFirst: seesFirst(g, viewer),
    foeSeesFirst: seesFirst(g, foe),
    noQuit: s.phase === 'plan' ? (s.threats.find((_t, z) => s.turn > (threatFx(g, z)?.noQuit ?? Infinity))?.name ?? null) : null,
    quests: (sd.quests ?? []).map((q) => ({ ...q })),
  };
}

export interface PeekCard {
  hid: number;
  zone: number;
  /** null: la carta resterà coperta per chi guarda, quindi non si vede nemmeno prima. */
  code: string | null;
  event: boolean;
}

/** La giocata avversaria vista prima della propria (effetto «Vedi la giocata avversaria prima della tua»). */
export interface PeekView {
  cards: PeekCard[];
  /** Nomi delle carte che attiverà. */
  acts: string[];
  moves: { name: string; zone: number }[];
  /** Le sue carte le sceglie il caso allo svelamento: non si vedono prima. */
  random: boolean;
}

/** L'affinità che una carta della mano prenderebbe adesso in un rione, contando chi la raddoppia o la annulla (0 per gli Eventi). */
export function affinityIfPlayed(g: G, side: Side, hc: HandCard, zone: number): number {
  const c = card(g, hc.code);
  if (c.kind === 'event') return 0;
  const probe: Unit = { uid: -1, code: hc.code, name: c.name, owner: side, side, zone, base: c.presence, bonus: 0, order: Infinity, arrivedTurn: g.s.turn, silenced: !!hc.muted, costMod: 0, data: {} };
  if (hc.textOf) probe.text = hc.textOf;
  if (hc.extra?.length) probe.extra = [...hc.extra];
  // Si guarda la carta come se fosse già lì, senza toccare la partita: base senza bonus, quindi il resto è affinità.
  // Le carte ancora coperte per chi gioca non contano: il numero non deve svelare che cosa sono.
  const units = [...g.s.units.filter((u) => !isHiddenFor(g, u, side)), probe];
  return baseOf({ ...g, s: { ...g.s, units } }, probe) - probe.base;
}

/** Una carta avversaria giocata in quel rione resterebbe coperta per chi guarda? */
function wouldBeCovered(g: G, foe: Side, zone: number, code: string): boolean {
  const t = g.s.turn;
  const cover = g.s.marks.some(
    (m) => m.kind === 'next_card' && m.mode === 'cover' && (m.side === foe || m.side === null) && m.from <= t && t <= m.until && (m.zone === undefined || m.zone === zone),
  );
  if (cover) return true;
  const probe: Unit = { uid: -1, code, name: '', owner: foe, side: foe, zone, base: 0, bonus: 0, order: Infinity, arrivedTurn: t, silenced: false, costMod: 0, data: {} };
  try {
    return g.s.units.some((p) => !!fxOf(g, p)?.hides?.(g, p, probe));
  } catch {
    return false;
  }
}

export function peekPlan(g: G, viewer: Side, plan: { plays: Play[]; acts: number[]; moves?: Move[] }): PeekView {
  const foe = other(viewer);
  if (forcedModes(g, foe).includes('random')) return { cards: [], acts: [], moves: [], random: true };
  const hand = g.s.sides[foe].hand;
  const unitName = (uid: number) => {
    const u = findUnit(g, uid);
    return !u ? '' : isHiddenFor(g, u, viewer) ? 'una carta coperta' : u.name;
  };
  const cards: PeekCard[] = [];
  for (const p of plan.plays) {
    const hc = hand.find((h) => h.hid === p.hid);
    if (!hc) continue;
    const event = card(g, hc.code).kind === 'event';
    cards.push({ hid: p.hid, zone: p.zone, event, code: !event && wouldBeCovered(g, foe, p.zone, hc.code) ? null : hc.code });
  }
  return {
    cards,
    acts: plan.acts.map(unitName).filter(Boolean),
    moves: (plan.moves ?? []).map((m) => ({ name: unitName(m.uid), zone: m.zone })).filter((m) => m.name),
    random: false,
  };
}

/** Che cosa dà un effetto «finché…». */
function heldWhat(h: Held): string {
  if (!h.k) return `${h.n > 0 ? '+' : '−'}${Math.abs(h.n)} ${W.pres}`;
  if (h.k === 'mute') return 'Senza effetto';
  if (h.k === 'move') return 'Spostabile una volta per turno';
  if (h.k === 'cost') return `Costa ${Math.abs(h.n)} in ${h.n > 0 ? 'più' : 'meno'}`;
  const [k, x] = h.k.split(':');
  if (k === 'tal') return `${h.n > 0 ? 'Ha' : 'Non ha'} il talento ${ABILITY_NAMES[x as Ability] ?? x}`;
  return `Non può ${(SAFE_WHAT[x] ?? SAFE_WHAT.loss).one}${h.k.endsWith(':any') ? '' : " per effetti dell'altro giocatore"}`;
}

/** Gli effetti «finché…» di una carta, finché chi li dà è in gioco. Se chi li dà è coperta non si dice chi è né la condizione. */
function heldViews(g: G, list: Held[] | undefined, viewer: Side, self?: number): HeldView[] {
  return (list ?? []).flatMap((h) => {
    if (h.until !== undefined) return holds(g, h) ? [{ what: heldWhat(h), on: true, from: '', mine: true, until: h.until >= FOREVER ? 'per il resto della partita' : `fino alla fine del turno ${h.until}` }] : [];
    const src = findUnit(g, h.by);
    if (!src) return [];
    const secret = isHiddenFor(g, src, viewer);
    const from = src.uid === self ? 'questa carta' : secret ? 'una carta coperta' : src.name;
    return [{ what: heldWhat(h), on: holds(g, h), from, mine: src.side === viewer, until: secret ? '' : whileText(h.c, from) }];
  });
}

/** Il motore chiama i due lati «A» e «B»: per chi guarda diventano «tu» e «l'avversario». */
const WHO_VERBS: Record<string, string> = { sposta: 'Sposti', attiva: 'Attivi', completa: 'Completi', doveva: 'Dovevi', scarta: 'Scarti', rimescola: 'Rimescoli' };
const WHO_RULES: [RegExp, (me: boolean, w: string) => string][] = [
  [/^Si svela per primo (?<s>[AB])/, (me) => (me ? 'Ti sveli per primo' : "Si svela per primo l'avversario")],
  [/^Vince (?<s>[AB])!/, (me) => (me ? 'Vinci tu!' : "Vince l'avversario!")],
  [/^(?<s>[AB]) scambia una carta della sua mano con una della mano avversaria/, (me) => (me ? 'Scambi una carta della tua mano con una della mano avversaria' : "L'avversario scambia una carta della sua mano con una della tua")],
  [/^(?<s>[AB]) (?<w>sposta|attiva|completa|doveva|scarta|rimescola) /, (me, w) => (me ? `${WHO_VERBS[w]} ` : `L'avversario ${w} `)],
  [/^(?<s>[AB]): /, (me) => (me ? 'Tu: ' : 'Avversario: ')],
  [/\b(?<w>il|Il) totale di (?<s>[AB])\b/, (me, w) => (me ? `${w} tuo totale` : `${w} totale dell'avversario`)],
  [/\bnella mano di (?<s>[AB])\b/, (me) => (me ? 'nella tua mano' : "nella mano dell'avversario")],
  [/^Una carta condannata di (?<s>[AB])\b/, (me) => (me ? 'Una tua carta condannata' : "Una carta condannata dell'avversario")],
  [/^Le carte di (?<s>[AB])\b/, (me) => (me ? 'Le tue carte' : "Le carte dell'avversario")],
  [/^La prima carta di (?<s>[AB])\b/, (me) => (me ? 'La tua prima carta' : "La prima carta dell'avversario")],
  [/ a (?<s>[AB])\.$/, (me) => (me ? ' a te.' : " all'avversario.")],
];
export function forViewer(text: string, viewer: Side): string {
  for (const [re, to] of WHO_RULES) {
    const m = re.exec(text);
    if (!m?.groups) continue;
    const me = m.groups.s === (viewer === 0 ? 'A' : 'B');
    text = text.slice(0, m.index) + to(me, m.groups.w ?? '') + text.slice(m.index + m[0].length);
  }
  return text;
}

/** Le righe del registro con i nomi; «carta coperta» per le carte che chi guarda non vede. */
export function renderLog(g: G, viewer: Side, lines: LogLine[] = g.s.log): string[] {
  return lines.map((l) => {
    let t = forViewer(l.text, viewer);
    (l.refs ?? []).forEach((r, i) => {
      const u = findUnit(g, r.uid);
      const name = u && isHiddenFor(g, u, viewer) ? 'una carta coperta' : r.name;
      t = t.replace(`{${i}}`, name);
    });
    return t;
  });
}
