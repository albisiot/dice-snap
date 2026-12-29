// Effetti degli Imprevisti: regole del rione, uguali per tutti e due i giocatori.
// Valgono da quando l'Imprevisto si scopre (o, per «Quando si scopre», proprio in quel momento).
import { CONFIG } from '../config';
import {
  addChargeNext,
  addChargeNow,
  addShield,
  addToken,
  affinityOf,
  atRandom,
  boostHand,
  card,
  changePresence,
  changeSide,
  canMoveInto,
  computeBoard,
  discardFromDeck,
  discardFromHand,
  drawCard,
  eliminate,
  exile,
  freeSlots,
  fxOf,
  handUntouchable,
  inPlay,
  isFrontLine,
  isUntouchable,
  log,
  moveUnit,
  presenceOf,
  returnToHand,
  sideName,
  silence,
  unitFamily,
  unitsIn as allIn,
} from '../core';
import { FACTION_NAMES, FAMILY_NAMES, TOKEN_NAMES, W } from '../theme';
import { FAMILIES, type Faction, type G, type Side, type Threat, type ThreatEffectSpec, type ThreatFx, type Unit } from '../types';
import { CARD_FILTERS, FILTER_N, TARGET_FILTERS, codePasses, filterPhrase, num, str, unitPasses, type Opt, type P } from './helpers';
import type { ParamDef } from './templates';
import { THREAT_OPTS, threatNameOf } from './threatList';

export const MAX_THREAT_EFFECTS = 3;

/** Le carte di un rione che un Imprevisto vede: tutte tranne quelle intoccabili. */
const unitsIn = (g: G, zone: number, side?: Side): Unit[] => (g.db.untouchable?.size ? allIn(g, zone, side).filter((u) => !isUntouchable(g, u)) : allIn(g, zone, side));

export interface ThreatTemplate {
  id: string;
  label: string;
  /** Gruppo nell'EDITOR. */
  group: 'Sempre' | 'Giocare qui' | 'Quando si scopre' | 'A fine turno' | 'Quando arriva una carta' | 'Azioni (scegli quando)';
  params: ParamDef[];
  text(p: P): string;
  build(p: P): ThreatFx;
}

const en = (key: string, label: string, options: Opt[], def?: string, showIf?: (p: P) => boolean): ParamDef => ({
  key,
  label,
  type: 'enum',
  options,
  def: def ?? options[0].v,
  ...(showIf ? { showIf } : {}),
});
const int = (key: string, label: string, min: number, max: number, def: number, showIf?: (p: P) => boolean): ParamDef => ({
  key,
  label,
  type: 'int',
  min,
  max,
  def,
  ...(showIf ? { showIf } : {}),
});

const signed = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`);
const carte = (n: number) => (n === 1 ? 'una carta' : `${n} carte`);
const dadi = (n: number) => (n === 1 ? `1 ${W.die}` : `${n} ${W.dice}`);
const SIDES: Side[] = [0, 1];
const tname = (g: G, z: number) => `${W.threat} «${g.s.threats[z]?.name ?? '?'}»`;

// ---------- Quali carte ----------

const WHO: { v: string; one: string; many: string; test: (g: G, u: Unit) => boolean }[] = [
  { v: 'all', one: 'ogni carta', many: 'tutte le carte', test: () => true },
  { v: 'cheap', one: 'ogni carta con Costo 2 o meno', many: 'le carte con Costo 2 o meno', test: (g, u) => !!u.code && card(g, u.code).cost <= 2 },
  { v: 'costly', one: 'ogni carta con Costo 4 o più', many: 'le carte con Costo 4 o più', test: (g, u) => !!u.code && card(g, u.code).cost >= 4 },
  { v: 'front', one: 'ogni carta in prima linea', many: 'le carte in prima linea', test: (g, u) => isFrontLine(g, u) },
  { v: 'back', one: 'ogni carta in seconda linea', many: 'le carte in seconda linea', test: (g, u) => !isFrontLine(g, u) },
  { v: 'affine', one: 'ogni carta con affinità', many: 'le carte con affinità', test: (g, u) => affinityOf(g, u) > 0 },
  { v: 'plain', one: 'ogni carta senza affinità', many: 'le carte senza affinità', test: (g, u) => !!u.code && affinityOf(g, u) === 0 },
  { v: 'tokens', one: `ogni ${W.token}`, many: `le ${W.tokens}`, test: (_g, u) => !u.code },
  ...FAMILIES.map((f) => ({
    v: `fam_${f}`,
    one: `ogni carta di ${FAMILY_NAMES[f]}`,
    many: `le carte di ${FAMILY_NAMES[f]}`,
    test: (g: G, u: Unit) => unitFamily(g, u) === f,
  })),
  ...(['hero', 'villain', 'neutral'] as Faction[]).map((f) => ({
    v: `fac_${f}`,
    one: `ogni carta dei ${FACTION_NAMES[f]}`,
    many: `le carte dei ${FACTION_NAMES[f]}`,
    test: (g: G, u: Unit) => !!u.code && card(g, u.code).faction === f,
  })),
];
/** Gli altri filtri delle carte, uguali a quelli dell'EDITOR delle carte (senza quelli che guardano l'Influenza del momento: qui si calcola proprio quella). */
const MORE_FILTERS = TARGET_FILTERS.map((f) => f.v).filter(
  (v) => !['none', 'card', 'token', 'pres_le', 'pres_ge', 'boosted', 'weakened', 'play_nth', 'discounted', 'marked', ...CARD_FILTERS].includes(v) && !/^(band|fam)_/.test(v) && !WHO.some((w) => w.v === v),
);
const filterLabel = (v: string) => TARGET_FILTERS.find((f) => f.v === v)!.label;
/** Le carte che una regola «Sempre» riguarda: «ogni carta con Costo 3 o meno» (n: il numero del filtro). */
const whoOf = (v: string, n = 0): (typeof WHO)[number] =>
  WHO.find((w) => w.v === v) ??
  (MORE_FILTERS.includes(v)
    ? { v, one: `ogni carta ${filterPhrase(v, n, false)}`, many: `le carte ${filterPhrase(v, n, true)}`, test: (g, u) => unitPasses(g, u, v, n, (x) => x.base + x.bonus) }
    : WHO[0]);
const WHO_OPTS: Opt[] = [...WHO.map((w) => ({ v: w.v, label: w.many })), ...MORE_FILTERS.map((v) => ({ v, label: `le carte ${filterLabel(v)}` }))];
/** Il numero dei filtri «con Costo N o meno». */
const whoN = (key: string, show: (p: P) => boolean = () => true): ParamDef => int('wn', 'N del filtro', 0, 12, 3, (p) => show(p) && FILTER_N.includes(str(p, key)));

/** Quali carte si possono giocare a un costo diverso o non giocare. */
const PLAYS: { v: string; one: string; test: (g: G, code: string) => boolean }[] = [
  { v: 'all', one: 'una carta', test: () => true },
  { v: 'cheap', one: 'una carta con Costo 2 o meno', test: (g, c) => card(g, c).cost <= 2 },
  { v: 'costly', one: 'una carta con Costo 4 o più', test: (g, c) => card(g, c).cost >= 4 },
  { v: 'events', one: 'un Evento', test: (g, c) => card(g, c).kind === 'event' },
  { v: 'chars', one: 'un personaggio', test: (g, c) => card(g, c).kind !== 'event' },
];
/** I filtri che valgono anche per una carta ancora in mano: Costo, tipo di effetto, banda, famiglia, rarità, talento. */
const PLAY_FILTERS = TARGET_FILTERS.map((f) => f.v).filter((v) => /^(cost_|pres_|band_|fam_|rar_|tal_)|^(ongoing|arrive|endturn|discard_fx|activate|has_fx|no_fx|movable)$/.test(v));
const playOf = (v: string, n = 0): (typeof PLAYS)[number] =>
  PLAYS.find((w) => w.v === v) ?? (PLAY_FILTERS.includes(v) ? { v, one: `una carta ${filterPhrase(v, n, false)}`, test: (g, c) => codePasses(g, c, v, n) } : PLAYS[0]);
const PLAY_OPTS: Opt[] = [...PLAYS.map((w) => ({ v: w.v, label: w.one })), ...PLAY_FILTERS.map((v) => ({ v, label: `una carta ${filterLabel(v)}` }))];

/** La carta più forte o più debole di un giocatore qui (a pari Influenza, l'ultima arrivata). */
const pick = (g: G, zone: number, side: Side, which: 'strongest' | 'weakest' | 'newest'): Unit | null => pickOf(g, unitsIn(g, zone, side), which);
function pickOf(g: G, list: Unit[], which: 'strongest' | 'weakest' | 'newest' | 'oldest'): Unit | null {
  if (!list.length) return null;
  if (which === 'oldest') return list.reduce((a, b) => (b.order < a.order ? b : a));
  if (which === 'newest') return list.reduce((a, b) => (b.order > a.order ? b : a));
  const pres = computeBoard(g).pres;
  const p = (u: Unit) => pres.get(u.uid) ?? 0;
  return list.reduce((a, b) => {
    if (p(b) === p(a)) return b.order > a.order ? b : a;
    return which === 'strongest' ? (p(b) > p(a) ? b : a) : p(b) < p(a) ? b : a;
  });
}

/** «Una volta per turno» per giocatore: segna sul rione. */
function onceThisTurn(g: G, zone: number, side: Side, key: string): boolean {
  const zs = g.s.zones[zone];
  const tag = `${g.s.turn}:${side}:${key}`;
  if (zs.used?.includes(tag)) return false;
  zs.used = [...(zs.used ?? []).filter((t) => Number(t.split(':')[0]) >= g.s.turn), tag];
  return true;
}

const count = (g: G, zone: number, side: Side) => unitsIn(g, zone, side).length;

// ---------- Azioni: quando, su quali carte, che cosa ----------

const WHENS: Opt[] = [
  { v: 'end', label: 'a fine turno' },
  { v: 'start', label: 'a inizio turno' },
  { v: 'reveal', label: 'quando si scopre' },
  { v: 'arrive', label: 'quando arriva una carta qui' },
  { v: 'move', label: 'quando una carta si sposta qui' },
  { v: 'elim', label: 'quando una carta qui viene eliminata' },
];
const WHEN_TEXT: Record<string, string> = {
  end: 'A fine turno',
  start: 'A inizio turno',
  reveal: 'Quando si scopre',
  arrive: 'Quando arriva una carta qui',
  move: 'Quando una carta si sposta qui',
  elim: 'Quando una carta qui viene eliminata',
};
/** L'azione nel suo momento. */
const at = (when: string, run: (g: G, z: number, come?: Unit) => void): ThreatFx =>
  when === 'start'
    ? { startTurn: run }
    : when === 'reveal'
      ? { revealed: run }
      : when === 'arrive'
        ? { arrive: (g, z, u) => run(g, z, u) }
        : when === 'move'
          ? { moved: run }
          : when === 'elim'
            ? { eliminated: run }
            : { endTurn: run };
/** «Quella carta» o «quel giocatore»: con quali momenti hanno senso (una carta eliminata non c'è più, ma chi l'aveva sì). */
export const threatItFits = (template: string, when: unknown): boolean => when === 'arrive' || when === 'move' || (when === 'elim' && template === 't_players');

const CARD_ACTS: Opt[] = [
  { v: 'elim', label: 'la elimina' },
  { v: 'pres', label: `le dà o le toglie ${W.pres} (per sempre)` },
  { v: 'double', label: `ne raddoppia l'${W.pres}` },
  { v: 'shield', label: 'le dà uno Scudo (assorbe la prossima perdita)' },
  { v: 'move', label: 'la sposta in un altro rione a caso' },
  { v: 'hand', label: 'la rimanda in mano' },
  { v: 'side', label: "la fa passare all'altro giocatore (se ha posto)" },
  { v: 'silence', label: "le toglie l'effetto" },
  { v: 'again', label: "le fa rifare il suo «All'arrivo»" },
  { v: 'exile', label: 'la esilia (fuori dalla partita)' },
];
const CARD_OF: Opt[] = [
  { v: 'each', label: 'una per giocatore' },
  { v: 'any', label: 'una sola, di chiunque' },
  { v: 'lead', label: 'di chi conduce qui' },
  { v: 'trail', label: 'di chi è indietro qui' },
];
/** «alla carta più debole», «dell'ultima carta arrivata», «a ogni carta». */
const prep = (a: 'a' | 'di', t: string) =>
  t.startsWith('la ') ? `${a === 'a' ? 'alla' : 'della'} ${t.slice(3)}` : t.startsWith("l'") ? `${a === 'a' ? "all'" : "dell'"}${t.slice(2)}` : `${a} ${t}`;
function cardActText(act: string, n: number, what: string): string {
  // «…la più debole qui, fra quelle con Costo 2 o meno, perde l'effetto»: la virgola si chiude se la frase continua.
  const t = what.includes(',') && ['move', 'side', 'silence', 'again'].includes(act) ? `${what},` : what;
  switch (act) {
    case 'pres':
      return `${signed(n)} ${W.pres} ${prep('a', t)}`;
    case 'double':
      return `raddoppia l'${W.pres} ${prep('di', t)}`;
    case 'shield':
      return `uno Scudo ${prep('a', t)} (assorbe la prossima perdita)`;
    case 'move':
      return `sposta ${t} in un altro ${W.zone} a caso`;
    case 'hand':
      return `rimanda in mano ${t}`;
    case 'side':
      return `${t} passa all'altro giocatore (se ha posto)`;
    case 'silence':
      return `${t} perde l'effetto`;
    case 'again':
      return `${t} rifà il suo «All'arrivo»`;
    case 'exile':
      return `esilia ${t} (lascia la partita per sempre)`;
  }
  return `elimina ${t}`;
}
function cardAct(g: G, u: Unit, act: string, n: number) {
  switch (act) {
    case 'pres':
      return void changePresence(g, u, n, null);
    case 'double':
      return void changePresence(g, u, Math.max(0, presenceOf(g, u)), null);
    case 'shield':
      return void addShield(g, u, 1);
    case 'move': {
      const to = atRandom(g, [0, 1, 2].filter((z) => canMoveInto(g, u, z, null)));
      if (to !== undefined) moveUnit(g, u, to, null);
      return;
    }
    case 'hand':
      return void returnToHand(g, u, null);
    case 'side':
      return void changeSide(g, u, null);
    case 'silence':
      return silence(g, u, null);
    case 'exile':
      return void exile(g, u, null);
    case 'again': {
      const arrive = fxOf(g, u)?.arrive;
      // Niente ripetizioni dentro le ripetizioni (una carta che ne mette in gioco un'altra qui, e così via).
      if (!arrive || g.rt.repeating > 0) return;
      g.rt.repeating++;
      try {
        arrive(g, u);
      } finally {
        g.rt.repeating--;
      }
      return;
    }
  }
  eliminate(g, u, null);
}
/** Le carte su cui agisce: una per giocatore, una sola di chiunque, o quelle di chi conduce (o è indietro). */
function cardsFor(g: G, z: number, which: string, of: string, pass: (u: Unit) => boolean, come?: Unit): Unit[] {
  if (which === 'it') return come && inPlay(g, come) && come.zone === z && !isUntouchable(g, come) && pass(come) ? [come] : [];
  const lead = of === 'lead' || of === 'trail' ? computeBoard(g).leader[z] : null;
  if ((of === 'lead' || of === 'trail') && lead === null) return [];
  const pools = of === 'each' ? SIDES.map((s) => unitsIn(g, z, s)) : [of === 'any' ? unitsIn(g, z) : unitsIn(g, z, of === 'lead' ? lead! : lead === 0 ? 1 : 0)];
  return pools.flatMap((all) => {
    const list = all.filter(pass);
    if (which === 'all') return list;
    const u = which === 'random' ? atRandom(g, list) : which === 'oldest' ? pickOf(g, list, 'oldest') : pickOf(g, list, which as 'weakest');
    return u ? [u] : [];
  });
}

const PLAYER_ACTS: Opt[] = [
  { v: 'draw', label: 'pesca N carte' },
  { v: 'discard', label: 'scarta N carte a caso' },
  { v: 'dice', label: `+N ${W.dice} nel prossimo turno` },
  { v: 'drain', label: `−N ${W.dice} nel prossimo turno` },
  { v: 'token', label: `mette qui una ${W.token} da N` },
  { v: 'hand', label: `+N ${W.pres} alle carte che ha in mano` },
  { v: 'mill', label: 'scarta le prime N carte del suo mazzo' },
];
function playerAct(g: G, z: number, side: Side, act: string, n: number, name: string) {
  const hand = () => g.s.sides[side].hand.filter((h) => !handUntouchable(g, side, h));
  switch (act) {
    case 'discard':
      for (let i = 0; i < n; i++) {
        const h = atRandom(g, hand());
        if (h) discardFromHand(g, side, h.hid, null);
      }
      return;
    case 'dice':
      return addChargeNext(g, side, n);
    case 'drain':
      return addChargeNext(g, side, -n);
    case 'token':
      return void addToken(g, side, z, name, n);
    case 'hand':
      for (const h of hand()) boostHand(g, side, h, n);
      return;
    case 'mill':
      return discardFromDeck(g, side, n, null);
  }
  for (let i = 0; i < n; i++) drawCard(g, side);
}
/** I giocatori su cui agisce. */
function sidesFor(g: G, z: number, of: string, come?: Unit): Side[] {
  if (of === 'it') return come ? [come.side] : [];
  if (of === 'lead' || of === 'trail') {
    const lead = computeBoard(g).leader[z];
    return lead === null ? [] : [of === 'lead' ? lead : lead === 0 ? 1 : 0];
  }
  const [a, b] = SIDES.map((s) => count(g, z, s));
  if (of === 'more') return a === b ? [] : [a > b ? 0 : 1];
  if (of === 'fewer') return a === b ? [] : [a < b ? 0 : 1];
  if (of === 'empty') return SIDES.filter((s) => count(g, z, s) === 0);
  return SIDES;
}

// ---------- «…per ogni…»: quante volte ----------

const PER_OPTS: Opt[] = [
  { v: 'none', label: 'una volta sola' },
  { v: 'mates', label: 'per ogni altra carta dello stesso giocatore qui' },
  { v: 'rivals', label: "per ogni carta dell'altro giocatore qui" },
  { v: 'cards', label: 'per ogni altra carta qui (di tutti e due)' },
  { v: 'gone', label: 'per ogni carta eliminata nella partita' },
  { v: 'turns', label: 'per ogni turno cominciato' },
];
const perParams = (show: (p: P) => boolean = () => true): ParamDef[] => [
  en('per', 'Quante volte', PER_OPTS, 'none', show),
  en('pf', 'Contando solo…', WHO_OPTS, 'all', (p) => show(p) && ['mates', 'rivals', 'cards'].includes(str(p, 'per'))),
  int('pn', 'N di «contando solo…»', 0, 12, 3, (p) => show(p) && ['mates', 'rivals', 'cards'].includes(str(p, 'per')) && FILTER_N.includes(str(p, 'pf'))),
  int('px', 'Al massimo quante volte (1–10)', 1, 10, 5, (p) => show(p) && !!str(p, 'per') && str(p, 'per') !== 'none'),
];
/** «carte con Costo 2 o meno»: quali carte si contano. */
const counted = (v: string, n: number, one: boolean) => (one ? whoOf(v, n).one.replace(/^ogni /, '') : whoOf(v, n).many.replace(/^(tutte )?le /, ''));
function perText(p: P): string {
  const k = str(p, 'per');
  if (!k || k === 'none') return '';
  const what = counted(str(p, 'pf') || 'all', num(p, 'pn'), true);
  const each = {
    mates: `altra ${what} dello stesso giocatore qui`,
    rivals: `${what} dell'altro giocatore qui`,
    cards: `altra ${what} qui`,
    gone: 'carta eliminata nella partita',
    turns: 'turno cominciato',
  }[k];
  return ` per ogni ${each} (al massimo ${num(p, 'px') || 5} volte)`;
}
/** Quante volte, per questa carta. */
function perCount(g: G, z: number, u: Unit, p: P): number {
  const k = str(p, 'per');
  if (!k || k === 'none') return 1;
  const w = whoOf(str(p, 'pf') || 'all', num(p, 'pn'));
  const n =
    k === 'gone'
      ? goneCount(g)
      : k === 'turns'
        ? g.s.turn
        : unitsIn(g, z, k === 'mates' ? u.side : k === 'rivals' ? (u.side === 0 ? 1 : 0) : undefined).filter((x) => x.uid !== u.uid && w.test(g, x)).length;
  return Math.min(n, num(p, 'px') || 5);
}
const goneCount = (g: G) => g.s.sides[0].eliminated.length + g.s.sides[1].eliminated.length;

// ---------- I modelli ----------

export const THREAT_TEMPLATES: ThreatTemplate[] = [
  {
    id: 't_pres',
    label: `${W.pres} in più o in meno a certe carte`,
    group: 'Sempre',
    params: [en('who', 'A quali carte', WHO_OPTS), whoN('who'), int('amount', 'Quanto (−3…+3, non 0)', -3, 3, 1), ...perParams()],
    text: (p) => {
      const w = whoOf(str(p, 'who'), num(p, 'wn'));
      return `Qui ${w.v === 'all' ? `ogni carta ha` : `${w.many} hanno`} ${signed(num(p, 'amount'))} ${W.pres}${perText(p)}.`;
    },
    build: (p) => {
      const w = whoOf(str(p, 'who'), num(p, 'wn'));
      const n = num(p, 'amount');
      return { pres: (g, z, u) => (w.test(g, u) ? n * perCount(g, z, u, p) : 0) };
    },
  },
  {
    id: 't_total',
    label: 'Punti in più sul totale del rione',
    group: 'Sempre',
    params: [
      en('kind', 'Chi li prende', [
        { v: 'more_cards', label: 'chi ha più carte qui' },
        { v: 'fewer_cards', label: 'chi ha meno carte qui (almeno una)' },
        { v: 'per_affine', label: 'ognuno, per ogni sua carta con affinità qui' },
        { v: 'per_token', label: `ognuno, per ogni sua ${W.token} qui` },
      ]),
      int('amount', 'Quanto (1–5)', 1, 5, 2),
    ],
    text: (p) => {
      const n = num(p, 'amount');
      switch (str(p, 'kind')) {
        case 'fewer_cards':
          return `Chi ha meno carte qui (almeno una) prende +${n} sul totale del ${W.zone}.`;
        case 'per_affine':
          return `Ogni giocatore prende +${n} sul totale del ${W.zone} per ogni sua carta con affinità qui.`;
        case 'per_token':
          return `Ogni giocatore prende +${n} sul totale del ${W.zone} per ogni sua ${W.token} qui.`;
        default:
          return `Chi ha più carte qui prende +${n} sul totale del ${W.zone}.`;
      }
    },
    build: (p) => {
      const n = num(p, 'amount');
      const kind = str(p, 'kind');
      return {
        total: (g, z, side) => {
          const mine = count(g, z, side);
          const theirs = count(g, z, side === 0 ? 1 : 0);
          if (kind === 'more_cards') return mine > theirs ? n : 0;
          if (kind === 'fewer_cards') return mine > 0 && mine < theirs ? n : 0;
          if (kind === 'per_token') return n * unitsIn(g, z, side).filter((u) => !u.code).length;
          return n * unitsIn(g, z, side).filter((u) => affinityOf(g, u) > 0).length;
        },
      };
    },
  },
  {
    id: 't_tie',
    label: 'Chi vince in parità',
    group: 'Sempre',
    params: [
      en('kind', 'In parità vince', [
        { v: 'more_cards', label: 'chi ha più carte qui' },
        { v: 'fewer_cards', label: 'chi ha meno carte qui' },
      ]),
    ],
    text: (p) => `In parità qui vince chi ha ${str(p, 'kind') === 'fewer_cards' ? 'meno' : 'più'} carte.`,
    build: (p) => {
      const fewer = str(p, 'kind') === 'fewer_cards';
      return {
        tie: (g, z) => {
          const a = count(g, z, 0);
          const b = count(g, z, 1);
          if (a === b) return null;
          return (a > b) !== fewer ? 0 : 1;
        },
      };
    },
  },
  {
    id: 't_low',
    label: `Qui vince chi ha meno ${W.pres}`,
    group: 'Sempre',
    params: [],
    text: () => `Qui vince chi ha meno ${W.pres}.`,
    build: () => ({ rules: ['low'] }),
  },
  {
    id: 't_double',
    label: `Questo ${W.zone} vale doppio`,
    group: 'Sempre',
    params: [],
    text: () => `Questo ${W.zone} vale doppio: chi lo vince ne conquista 2.`,
    build: () => ({ rules: ['double'] }),
  },
  {
    id: 't_affinity',
    label: "L'affinità vale doppio o non conta",
    group: 'Sempre',
    params: [
      en('mode', "L'affinità", [
        { v: 'double', label: `vale doppio (fino a +${CONFIG.affinity.max * 2})` },
        { v: 'none', label: 'non conta' },
      ]),
    ],
    text: (p) => (str(p, 'mode') === 'none' ? "Qui l'affinità non conta." : `Qui l'affinità vale doppio (fino a +${CONFIG.affinity.max * 2}).`),
    build: (p) => ({ affinityMult: str(p, 'mode') === 'none' ? 0 : 2 }),
  },
  {
    id: 't_pin',
    label: 'Le carte qui non si spostano',
    group: 'Sempre',
    params: [],
    text: () => 'Le carte qui non possono essere spostate, e nessuna carta può essere spostata qui.',
    build: () => ({ pins: true }),
  },
  {
    id: 't_no_quit',
    label: 'Non si può abbandonare la partita',
    group: 'Sempre',
    params: [int('turn', 'Dopo il turno (1–5)', 1, 5, 5)],
    text: (p) => `Dopo il turno ${num(p, 'turn')} nessuno può abbandonare la partita.`,
    build: (p) => ({ noQuit: num(p, 'turn') }),
  },
  {
    id: 't_cost',
    label: 'Giocare qui costa di più o di meno',
    group: 'Giocare qui',
    params: [
      en(
        'who',
        'Quali carte',
        PLAY_OPTS,
      ),
      whoN('who'),
      int('amount', 'Quanto (−2…+2, non 0)', -2, 2, 1),
    ],
    text: (p) => {
      const n = num(p, 'amount');
      return `Giocare qui ${playOf(str(p, 'who'), num(p, 'wn')).one} costa ${Math.abs(n)} ${n > 0 ? 'in più' : 'in meno'}.`;
    },
    build: (p) => {
      const w = playOf(str(p, 'who'), num(p, 'wn'));
      const n = num(p, 'amount');
      return { cost: (g, _z, _side, code) => (w.test(g, code) ? n : 0) };
    },
  },
  {
    id: 't_block',
    label: 'Qui non si possono giocare certe carte',
    group: 'Giocare qui',
    params: [
      en('kind', 'Cosa non si gioca', [
        { v: 'events', label: 'gli Eventi' },
        { v: 'cheap_n', label: 'le carte con Costo N o meno' },
        { v: 'costly_n', label: 'le carte con Costo N o più' },
        { v: 'from_turn', label: 'niente, dal turno N in poi' },
        { v: 'some', label: 'altre carte (scegli quali)' },
      ]),
      int('n', 'N', 1, 9, 5, (p) => !['events', 'some'].includes(str(p, 'kind'))),
      en('who', 'Quali carte', PLAY_OPTS.filter((x) => PLAY_FILTERS.includes(x.v)), 'ongoing', (p) => str(p, 'kind') === 'some'),
      whoN('who', (p) => str(p, 'kind') === 'some'),
    ],
    text: (p) => {
      const n = num(p, 'n');
      switch (str(p, 'kind')) {
        case 'cheap_n':
          return `Qui non si possono giocare carte con Costo ${n} o meno.`;
        case 'costly_n':
          return `Qui non si possono giocare carte con Costo ${n} o più.`;
        case 'from_turn':
          return `Dal turno ${n} in poi qui non si può più giocare.`;
        case 'some':
          return `Qui non si possono giocare carte ${filterPhrase(str(p, 'who'), num(p, 'wn'), true)}.`;
        default:
          return 'Qui non si possono giocare Eventi.';
      }
    },
    build: (p) => {
      const n = num(p, 'n');
      const kind = str(p, 'kind');
      if (kind === 'some') {
        const w = playOf(str(p, 'who'), num(p, 'wn'));
        return { blocked: (g, _z, _side, code) => w.test(g, code) };
      }
      return {
        blocked: (g, _z, _side, code) => {
          const c = card(g, code);
          if (kind === 'cheap_n') return c.cost <= n;
          if (kind === 'costly_n') return c.cost >= n;
          if (kind === 'from_turn') return g.s.turn >= n;
          return c.kind === 'event';
        },
      };
    },
  },
  {
    id: 't_reveal_draw',
    label: 'Quando si scopre: tutti pescano',
    group: 'Quando si scopre',
    params: [int('n', 'Quante (1–2)', 1, 2, 1)],
    text: (p) => `Quando si scopre, ogni giocatore pesca ${carte(num(p, 'n'))}.`,
    build: (p) => ({
      revealed: (g, z) => {
        log(g, `${tname(g, z)}: ogni giocatore pesca.`);
        for (const side of SIDES) for (let i = 0; i < num(p, 'n'); i++) drawCard(g, side);
      },
    }),
  },
  {
    id: 't_reveal_dice',
    label: `Quando si scopre: ${W.dice} in più a tutti`,
    group: 'Quando si scopre',
    params: [int('n', 'Quanti (1–2)', 1, 2, 1)],
    text: (p) => `Quando si scopre, ogni giocatore ha +${dadi(num(p, 'n'))} in questo turno.`,
    build: (p) => ({
      revealed: (g, z) => {
        log(g, `${tname(g, z)}: +${dadi(num(p, 'n'))} a ogni giocatore in questo turno.`);
        for (const side of SIDES) addChargeNow(g, side, num(p, 'n'));
      },
    }),
  },
  {
    id: 't_reveal_token',
    label: `Quando si scopre: una ${W.token} a testa`,
    group: 'Quando si scopre',
    params: [
      en(
        'name',
        `Quale ${W.token}`,
        Object.entries(TOKEN_NAMES).map(([v, label]) => ({ v, label })),
      ),
      int('pres', `${W.pres} (1–4)`, 1, 4, 2),
    ],
    text: (p) => `Quando si scopre, mette qui ${/^[aeiouAEIOU]/.test(TOKEN_NAMES[str(p, 'name')] ?? '') ? "un'" : 'una '}${W.token} «${TOKEN_NAMES[str(p, 'name')] ?? str(p, 'name')}» da ${num(p, 'pres')} per ogni giocatore (se c'è posto).`,
    build: (p) => ({
      revealed: (g, z) => {
        for (const side of SIDES) addToken(g, side, z, TOKEN_NAMES[str(p, 'name')] ?? str(p, 'name'), num(p, 'pres'));
      },
    }),
  },
  {
    id: 't_reveal_elim',
    label: 'Quando si scopre: elimina carte qui',
    group: 'Quando si scopre',
    params: [
      en('which', 'Quali', [
        { v: 'weakest', label: 'la più debole di ogni giocatore' },
        { v: 'upto', label: `tutte quelle con N ${W.pres} o meno` },
      ]),
      int('n', `N (1–6)`, 1, 6, 2, (p) => str(p, 'which') === 'upto'),
    ],
    text: (p) =>
      str(p, 'which') === 'upto'
        ? `Quando si scopre, elimina tutte le carte qui con ${num(p, 'n')} ${W.pres} o meno.`
        : 'Quando si scopre, elimina la carta più debole qui di ogni giocatore.',
    build: (p) => ({
      revealed: (g, z) => {
        if (str(p, 'which') === 'upto') {
          const pres = computeBoard(g).pres;
          for (const u of unitsIn(g, z).filter((x) => (pres.get(x.uid) ?? 0) <= num(p, 'n'))) eliminate(g, u, null);
          return;
        }
        for (const side of SIDES) {
          const u = pick(g, z, side, 'weakest');
          if (u) eliminate(g, u, null);
        }
      },
    }),
  },
  {
    id: 't_end_pres',
    label: `A fine turno: ${W.pres} in più o in meno (per sempre)`,
    group: 'A fine turno',
    params: [
      en('which', 'A quale carta', [
        { v: 'strongest', label: 'la più forte qui di ogni giocatore' },
        { v: 'weakest', label: 'la più debole qui di ogni giocatore' },
        { v: 'newest', label: "l'ultima arrivata qui di ogni giocatore" },
        { v: 'all', label: 'ogni carta qui' },
      ]),
      int('amount', 'Quanto (−2…+2, non 0)', -2, 2, -1),
    ],
    text: (p) => {
      const what = { strongest: 'alla carta più forte qui di ogni giocatore', weakest: 'alla carta più debole qui di ogni giocatore', newest: "all'ultima carta arrivata qui di ogni giocatore", all: 'a ogni carta qui' }[str(p, 'which')];
      return `A fine turno, ${signed(num(p, 'amount'))} ${W.pres} ${what}.`;
    },
    build: (p) => ({
      endTurn: (g, z) => {
        const which = str(p, 'which');
        const list = which === 'all' ? unitsIn(g, z) : SIDES.map((side) => pick(g, z, side, which as 'strongest' | 'weakest' | 'newest')).filter((u): u is Unit => !!u);
        if (list.length) log(g, `${tname(g, z)}: ${signed(num(p, 'amount'))} ${W.pres} a ${list.length === 1 ? '{0}' : list.map((_, i) => `{${i}}`).join(', ')}.`, list);
        for (const u of list) changePresence(g, u, num(p, 'amount'), null);
      },
    }),
  },
  {
    id: 't_end_lead',
    label: 'A fine turno: aiuto a chi conduce o a chi è indietro',
    group: 'A fine turno',
    params: [
      en('who', 'A chi', [
        { v: 'trailing', label: 'a chi è indietro qui' },
        { v: 'leading', label: 'a chi conduce qui' },
      ]),
      en('what', 'Cosa', [
        { v: 'draw', label: 'pesca una carta' },
        { v: 'dice', label: `+1 ${W.die} nel prossimo turno` },
      ]),
    ],
    text: (p) =>
      `A fine turno, ${str(p, 'who') === 'leading' ? 'chi conduce qui' : 'chi è indietro qui'} ${str(p, 'what') === 'dice' ? `ha +1 ${W.die} nel prossimo turno` : 'pesca una carta'}.`,
    build: (p) => ({
      endTurn: (g, z) => {
        if (g.s.turn >= g.s.lastTurn) return;
        const lead = computeBoard(g).leader[z];
        if (lead === null) return;
        const side: Side = str(p, 'who') === 'leading' ? lead : lead === 0 ? 1 : 0;
        log(g, `${tname(g, z)}: ${str(p, 'what') === 'dice' ? `+1 ${W.die} nel prossimo turno` : 'una carta'} a ${sideName(side)}.`, [], side);
        if (str(p, 'what') === 'dice') addChargeNext(g, side, 1);
        else drawCard(g, side);
      },
    }),
  },
  {
    id: 't_arrive',
    label: 'Quando arriva una carta qui',
    group: 'Quando arriva una carta',
    params: [
      en('what', 'Cosa succede', [
        { v: 'draw', label: 'chi la gioca pesca una carta (una volta per turno)' },
        { v: 'dice', label: `chi la gioca ha +1 ${W.die} nel prossimo turno (una volta per turno)` },
        { v: 'pres', label: `la carta prende ${W.pres} in più o in meno (per sempre)` },
        { v: 'shield', label: 'la carta prende uno Scudo (assorbe la prossima perdita)' },
      ]),
      int('amount', 'Quanto (−2…+2, non 0)', -2, 2, 1, (p) => str(p, 'what') === 'pres'),
    ],
    text: (p) => {
      switch (str(p, 'what')) {
        case 'pres':
          return `Ogni carta che arriva qui prende ${signed(num(p, 'amount'))} ${W.pres}.`;
        case 'shield':
          return `Ogni carta che arriva qui prende uno Scudo: la prossima volta che perde ${W.pres}, non la perde.`;
        case 'dice':
          return `Quando giochi una carta qui, hai +1 ${W.die} nel prossimo turno (una volta per turno).`;
        default:
          return 'Quando giochi una carta qui, peschi una carta (una volta per turno).';
      }
    },
    build: (p) => ({
      arrive: (g, z, u, played) => {
        const what = str(p, 'what');
        if (what === 'pres') {
          changePresence(g, u, num(p, 'amount'), null);
          return;
        }
        if (what === 'shield') {
          addShield(g, u, 1);
          return;
        }
        if (!played || !onceThisTurn(g, z, u.side, 't_arrive')) return;
        if (what === 'dice') addChargeNext(g, u.side, 1);
        else drawCard(g, u.side);
      },
    }),
  },
  {
    id: 't_cards',
    label: 'Fa qualcosa alle carte qui',
    group: 'Azioni (scegli quando)',
    params: [
      en('when', 'Quando', WHENS),
      en('act', 'Che cosa fa', CARD_ACTS),
      int('amount', 'Quanto (−4…+4, non 0)', -4, 4, -1, (p) => str(p, 'act') === 'pres'),
      en('which', 'A quale carta', [
        { v: 'weakest', label: 'la più debole' },
        { v: 'strongest', label: 'la più forte' },
        { v: 'random', label: 'una a caso' },
        { v: 'newest', label: "l'ultima arrivata" },
        { v: 'oldest', label: 'la prima arrivata' },
        { v: 'all', label: 'tutte' },
        { v: 'it', label: 'quella che arriva o si sposta qui (solo con quei momenti)' },
      ]),
      en('of', 'Di chi', CARD_OF, 'each', (p) => str(p, 'which') !== 'it'),
      en('f', 'Solo carte…', TARGET_FILTERS.filter((f) => !['play_nth', ...CARD_FILTERS].includes(f.v)), 'none'),
      whoN('f'),
      ...perParams((p) => str(p, 'act') === 'pres'),
    ],
    text: (p) => {
      const f = str(p, 'f');
      const has = !!f && f !== 'none';
      const said = (many: boolean) => (has ? filterPhrase(f, num(p, 'wn'), many) : '');
      const which = str(p, 'which');
      const it = which === 'it';
      const of = { each: ' di ogni giocatore', any: '', lead: ' di chi conduce', trail: ' di chi è indietro' }[str(p, 'of')] ?? '';
      const what = it
        ? 'quella carta'
        : which === 'all'
          ? `ogni carta qui${str(p, 'of') === 'each' || !of ? '' : `${of}${has ? ',' : ''}`}${has ? ` ${said(false)}` : ''}`
          : `${{ weakest: 'la carta più debole', strongest: 'la carta più forte', random: 'una carta a caso', newest: "l'ultima carta arrivata", oldest: 'la prima carta arrivata' }[which]} qui${of}${has ? `, fra quelle ${said(true)}` : ''}`;
      const head = !it ? WHEN_TEXT[str(p, 'when')] : str(p, 'when') === 'move' ? `Quando si sposta qui una carta${has ? ` ${said(false)}` : ''}` : `Quando arriva qui una carta${has ? ` ${said(false)}` : ''}`;
      return `${head}, ${cardActText(str(p, 'act'), num(p, 'amount'), what)}${str(p, 'act') === 'pres' ? perText(p) : ''}.`;
    },
    build: (p) => {
      const act = str(p, 'act');
      const which = str(p, 'which');
      const f = str(p, 'f') || 'none';
      const run = (g: G, z: number, come?: Unit) => {
        const pres = computeBoard(g).pres;
        const pass = (u: Unit) => unitPasses(g, u, f, num(p, 'wn'), (x) => pres.get(x.uid) ?? 0);
        const list = cardsFor(g, z, which, str(p, 'of'), pass, come);
        if (list.length) log(g, `${tname(g, z)}: agisce su ${list.map((_, i) => `{${i}}`).join(', ')}.`, list);
        for (const u of list) if (inPlay(g, u)) cardAct(g, u, act, num(p, 'amount') * (act === 'pres' ? perCount(g, z, u, p) : 1));
      };
      return at(str(p, 'when'), run);
    },
  },
  {
    id: 't_players',
    label: 'Fa qualcosa ai giocatori',
    group: 'Azioni (scegli quando)',
    params: [
      en('when', 'Quando', WHENS.map((w) => (w.v === 'arrive' ? { ...w, label: 'quando un giocatore gioca una carta qui (una volta per turno)' } : w))),
      en('act', 'Che cosa fa', PLAYER_ACTS),
      int('n', 'Quanto (1–3)', 1, 3, 1),
      en('of', 'A chi', [
        { v: 'each', label: 'a ogni giocatore' },
        { v: 'lead', label: 'a chi conduce qui' },
        { v: 'trail', label: 'a chi è indietro qui' },
        { v: 'more', label: 'a chi ha più carte qui' },
        { v: 'fewer', label: 'a chi ha meno carte qui' },
        { v: 'empty', label: 'a chi non ha carte qui' },
        { v: 'it', label: 'a chi gioca, sposta o perde quella carta (solo con quei momenti)' },
      ]),
      en(
        'name',
        `Quale ${W.token}`,
        Object.entries(TOKEN_NAMES).map(([v, label]) => ({ v, label })),
        undefined,
        (p) => str(p, 'act') === 'token',
      ),
    ],
    text: (p) => {
      const who = { each: 'ogni giocatore', lead: 'chi conduce qui', trail: 'chi è indietro qui', more: 'chi ha più carte qui', fewer: 'chi ha meno carte qui', empty: 'chi non ha carte qui', it: 'quel giocatore' }[str(p, 'of')] ?? 'ogni giocatore';
      const n = num(p, 'n');
      const name = TOKEN_NAMES[str(p, 'name')] ?? str(p, 'name');
      const what = {
        draw: `pesca ${carte(n)}`,
        discard: `scarta ${n === 1 ? 'una carta' : `${n} carte`} a caso`,
        dice: `ha +${dadi(n)} nel prossimo turno`,
        drain: `ha −${dadi(n)} nel prossimo turno`,
        token: `mette qui una ${W.token} «${name}» da ${n} (se ha posto)`,
        hand: `dà +${n} ${W.pres} alle carte che ha in mano`,
        mill: n === 1 ? 'scarta la prima carta del suo mazzo' : `scarta le prime ${n} carte del suo mazzo`,
      }[str(p, 'act')];
      return `${str(p, 'when') === 'arrive' ? 'Quando un giocatore gioca una carta qui (una volta per turno)' : WHEN_TEXT[str(p, 'when')]}, ${who} ${what}.`;
    },
    build: (p) => {
      const act = str(p, 'act');
      const n = num(p, 'n');
      const run = (g: G, z: number, come?: Unit) => {
        const sides = sidesFor(g, z, str(p, 'of'), come);
        // Nell'ultimo turno non c'è un turno dopo.
        if (['dice', 'drain'].includes(act) && g.s.turn >= g.s.lastTurn) return;
        if (sides.length) log(g, `${tname(g, z)}: tocca a ${sides.length > 1 ? 'tutti e due i giocatori' : sideName(sides[0])}.`, [], sides.length > 1 ? undefined : sides[0]);
        for (const side of sides) playerAct(g, z, side, act, n, TOKEN_NAMES[str(p, 'name')] ?? str(p, 'name'));
      };
      if (str(p, 'when') !== 'arrive') return at(str(p, 'when'), run);
      return {
        arrive: (g, z, u, played) => {
          if (played && onceThisTurn(g, z, u.side, `t_players:${act}:${str(p, 'of')}:${n}`)) run(g, z, u);
        },
      };
    },
  },
  {
    id: 't_become',
    label: `Diventa un altro ${W.threat}`,
    group: 'Azioni (scegli quando)',
    params: [
      en('when', 'Quando', WHENS),
      en('to', 'Quale', [
        { v: 'pick', label: `un ${W.threat} preciso` },
        { v: 'reserve', label: 'uno di riserva (a sorpresa)' },
      ]),
      en('tid', `Quale ${W.threat}`, THREAT_OPTS, THREAT_OPTS[0]?.v, (p) => str(p, 'to') !== 'reserve'),
    ],
    text: (p) => `${WHEN_TEXT[str(p, 'when')]}, questo ${W.threat} diventa ${str(p, 'to') === 'reserve' ? 'uno di riserva' : `«${threatNameOf(str(p, 'tid'))}»`} (con le sue regole e i suoi talenti).`,
    build: (p) =>
      at(str(p, 'when'), (g, z) => {
        const s = g.s;
        const now = s.threats[z];
        const next = str(p, 'to') === 'reserve' ? s.reserve[0] : g.db.threats.find((t) => t.id === str(p, 'tid'));
        if (!next || !now || next.id === now.id || s.zones[z].destroyed) return;
        const ri = s.reserve.findIndex((t) => t.id === next.id);
        if (ri >= 0) s.reserve.splice(ri, 1);
        // Uno speciale non resta fra quelli di riserva.
        if (!now.special) s.reserve.push(now);
        s.threats[z] = next;
        log(g, `${W.threat} «${now.name}»: diventa «${next.name}».`);
      }),
  },
];

// ---------- «Solo se…»: una condizione per le regole ----------

interface ThreatCond {
  v: string;
  label: string;
  text: (n: number, f: string, fn: number) => string;
  test: (g: G, z: number, n: number, f: string, fn: number) => boolean;
  /** Il numero N: di un turno o di carte (count: di carte qui, e si può dire quali). */
  n?: 'turn' | 'cards' | 'count';
  /** Guarda chi conduce: non vale per le regole «Sempre», che servono proprio a decidere chi conduce. */
  lead?: boolean;
}
const THREAT_CONDS: ThreatCond[] = [
  { v: 'from_turn', label: 'dal turno N in poi', text: (n) => `Dal turno ${n} in poi`, test: (g, _z, n) => g.s.turn >= n, n: 'turn' },
  { v: 'upto_turn', label: 'fino al turno N', text: (n) => `Fino al turno ${n}`, test: (g, _z, n) => g.s.turn <= n, n: 'turn' },
  { v: 'only_turn', label: 'solo nel turno N', text: (n) => `Solo nel turno ${n}`, test: (g, _z, n) => g.s.turn === n, n: 'turn' },
  { v: 'last_turn', label: "solo nell'ultimo turno", text: () => "Solo nell'ultimo turno", test: (g) => g.s.turn >= g.s.lastTurn },
  { v: 'turn_even', label: 'nei turni pari', text: () => 'Nei turni pari', test: (g) => g.s.turn % 2 === 0 },
  { v: 'turn_odd', label: 'nei turni dispari', text: () => 'Nei turni dispari', test: (g) => g.s.turn % 2 === 1 },
  { v: 'cards_ge', label: 'se qui ci sono almeno N carte', text: (n, f, fn) => (n === 1 ? `Se qui c'è almeno una ${counted(f, fn, true)}` : `Se qui ci sono almeno ${n} ${counted(f, fn, false)}`), test: (g, z, n, f, fn) => cardsHere(g, z, f, fn).length >= n, n: 'count' },
  { v: 'cards_le', label: 'se qui ci sono al massimo N carte', text: (n, f, fn) => (n === 1 ? `Se qui c'è al massimo una ${counted(f, fn, true)}` : `Se qui ci sono al massimo ${n} ${counted(f, fn, false)}`), test: (g, z, n, f, fn) => cardsHere(g, z, f, fn).length <= n, n: 'count' },
  {
    v: 'any_ge',
    label: 'se qui un giocatore ha almeno N carte',
    text: (n, f, fn) => `Se qui un giocatore ha almeno ${n === 1 ? `una ${counted(f, fn, true)}` : `${n} ${counted(f, fn, false)}`}`,
    test: (g, z, n, f, fn) => SIDES.some((s) => cardsHere(g, z, f, fn, s).length >= n),
    n: 'count',
  },
  {
    v: 'gone_ge',
    label: 'se nella partita sono state eliminate almeno N carte',
    text: (n) => (n === 1 ? 'Se nella partita è stata eliminata almeno una carta' : `Se nella partita sono state eliminate almeno ${n} carte`),
    test: (g, _z, n) => goneCount(g) >= n,
    n: 'cards',
  },
  { v: 'both', label: 'se qui ci sono carte di tutti e due', text: () => 'Se qui ci sono carte di tutti e due i giocatori', test: (g, z) => count(g, z, 0) > 0 && count(g, z, 1) > 0 },
  { v: 'full', label: 'se qui un giocatore ha tutti i posti pieni', text: () => 'Se qui un giocatore ha tutti i posti pieni', test: (g, z) => SIDES.some((s) => freeSlots(g, s, z) <= 0) },
  { v: 'led', label: 'se qui qualcuno conduce', text: () => 'Se qui qualcuno conduce', test: (g, z) => computeBoard(g).leader[z] !== null, lead: true },
  { v: 'tied', label: 'se qui i giocatori sono pari', text: () => 'Se qui i giocatori sono pari', test: (g, z) => computeBoard(g).leader[z] === null, lead: true },
];
/** Le carte che una condizione conta. */
const cardsHere = (g: G, z: number, f: string, fn: number, side?: Side) => {
  const list = unitsIn(g, z, side);
  if (!f || f === 'all') return list;
  const w = whoOf(f, fn);
  return list.filter((u) => w.test(g, u));
};
const condOf = (v: string) => THREAT_CONDS.find((c) => c.v === v);
/** Le regole fisse, che non si possono accendere e spegnere: valgono sempre. */
const NO_COND = ['t_low', 't_double', 't_affinity', 't_pin', 't_no_quit'];
/** I numeri di una condizione: pre «t» per la prima, «u» per la seconda. */
const condParams = (pre: 't' | 'u', show: (p: P) => boolean): ParamDef[] => {
  const kind = (p: P) => (show(p) ? condOf(str(p, `${pre}c`))?.n : undefined);
  return [
    int(`${pre}t`, 'N (il turno)', 1, CONFIG.turns, 4, (p) => kind(p) === 'turn'),
    int(`${pre}k`, 'N (le carte)', 0, 8, 3, (p) => kind(p) === 'cards' || kind(p) === 'count'),
    en(`${pre}f`, 'Contando solo…', WHO_OPTS, 'all', (p) => kind(p) === 'count'),
    int(`${pre}n`, 'N di «contando solo…»', 0, 12, 3, (p) => kind(p) === 'count' && FILTER_N.includes(str(p, `${pre}f`))),
  ];
};
/** Una condizione con i suoi numeri. */
const condArgs = (p: P, pre: 't' | 'u', c: ThreatCond) => [num(p, c.n === 'turn' ? `${pre}t` : `${pre}k`), str(p, `${pre}f`) || 'all', num(p, `${pre}n`)] as const;
const secondCond = (p: P) => (['and', 'or'].includes(str(p, 'tj')) ? condOf(str(p, 'uc')) : undefined);
/** «Dal turno 4 in poi e se qui i giocatori sono pari» (vuoto: vale sempre). */
function condText(p: P): string {
  const a = condOf(str(p, 'tc'));
  if (!a) return '';
  const b = secondCond(p);
  const one = a.text(...condArgs(p, 't', a));
  return b ? `${one} ${str(p, 'tj') === 'or' ? 'oppure' : 'e'} ${lower(b.text(...condArgs(p, 'u', b)))}` : one;
}
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
function condHolds(g: G, z: number, p: P): boolean {
  const a = condOf(str(p, 'tc'));
  if (!a) return true;
  const b = secondCond(p);
  const first = a.test(g, z, ...condArgs(p, 't', a));
  if (!b) return first;
  return str(p, 'tj') === 'or' ? first || b.test(g, z, ...condArgs(p, 'u', b)) : first && b.test(g, z, ...condArgs(p, 'u', b));
}
function withCond(t: ThreatTemplate) {
  if (NO_COND.includes(t.id)) return;
  const list = THREAT_CONDS.filter((c) => !c.lead || (t.group !== 'Sempre' && t.group !== 'Giocare qui'));
  const opts = list.map((c) => ({ v: c.v, label: c.label }));
  const two = (p: P) => !!condOf(str(p, 'tc')) && ['and', 'or'].includes(str(p, 'tj'));
  t.params.push(
    en('tc', 'Solo se…', [{ v: 'always', label: 'sempre' }, ...opts], 'always'),
    ...condParams('t', () => true),
    en('tj', 'E poi…', [{ v: 'none', label: 'basta così' }, { v: 'and', label: 'e anche…' }, { v: 'or', label: 'oppure…' }], 'none', (p) => !!condOf(str(p, 'tc'))),
    en('uc', "Un'altra condizione", opts, 'upto_turn', two),
    ...condParams('u', two),
  );
  const { text, build } = t;
  t.text = (p) => {
    const c = condText(p);
    if (!c) return text(p);
    const s = text(p);
    return `${c}: ${s.charAt(0).toLowerCase()}${s.slice(1)}`;
  };
  t.build = (p) => {
    const fx = build(p);
    if (!condOf(str(p, 'tc'))) return fx;
    const out: Record<string, unknown> = {};
    for (const [k, f] of Object.entries(fx)) {
      const none = k === 'pres' || k === 'total' || k === 'cost' ? 0 : k === 'tie' ? null : k === 'blocked' ? false : undefined;
      out[k] = typeof f === 'function' ? (g: G, z: number, ...a: unknown[]) => (condHolds(g, z, p) ? (f as (...x: unknown[]) => unknown)(g, z, ...a) : none) : f;
    }
    return out as ThreatFx;
  };
}
THREAT_TEMPLATES.forEach(withCond);
/** Le azioni si possono usare più volte nello stesso Imprevisto, con scelte diverse. */
export const REPEATABLE = ['t_cards', 't_players', 't_become'];

export const THREAT_TEMPLATE_MAP: Record<string, ThreatTemplate> = Object.fromEntries(THREAT_TEMPLATES.map((t) => [t.id, t]));
const NONZERO = new Set(['t_pres:amount', 't_cost:amount', 't_end_pres:amount', 't_arrive:amount', 't_cards:amount']);

export function threatWithDefaults(t: ThreatTemplate, params: P = {}): P {
  const out: P = {};
  for (const d of t.params) out[d.key] = params[d.key] ?? d.def;
  return out;
}

/** Controlla gli effetti di un Imprevisto: null se vanno bene, altrimenti il motivo. */
export function validateThreatEffects(effects: unknown): string | null {
  if (!Array.isArray(effects)) return 'Gli effetti devono essere una lista.';
  if (effects.length > MAX_THREAT_EFFECTS) return `Al massimo ${MAX_THREAT_EFFECTS} effetti per ${W.threat}.`;
  const seen = new Set<string>();
  for (const e of effects as ThreatEffectSpec[]) {
    if (!e || typeof e !== 'object' || Array.isArray(e)) return 'Effetto non valido.';
    if (typeof e.template !== 'string' || !Object.hasOwn(THREAT_TEMPLATE_MAP, e.template)) return `Effetto sconosciuto: ${String(e.template).slice(0, 20)}.`;
    const t = THREAT_TEMPLATE_MAP[e.template];
    if (e.params !== undefined && (e.params === null || typeof e.params !== 'object' || Array.isArray(e.params))) return `Parametri non validi per «${t.label}».`;
    const params = e.params ?? {};
    if (!REPEATABLE.includes(t.id) && seen.has(t.id)) return `«${t.label}» c'è due volte.`;
    seen.add(t.id);
    for (const k of Object.keys(params)) if (!t.params.some((d) => d.key === k)) return `Parametro sconosciuto «${k}» per «${t.label}».`;
    for (const d of t.params) {
      const v = params[d.key];
      if (v === undefined) continue;
      if (d.type === 'int') {
        if (typeof v !== 'number' || !Number.isInteger(v)) return `«${d.label}» deve essere un numero intero.`;
        if (v < (d.min ?? -Infinity) || v > (d.max ?? Infinity)) return `«${d.label}» deve stare fra ${d.min} e ${d.max}.`;
        if (v === 0 && NONZERO.has(`${t.id}:${d.key}`)) return `«${d.label}»: 0 non fa niente.`;
      } else if (d.options === THREAT_OPTS) {
        // Uno creato può non esserci ancora in elenco (o non esserci più: allora la regola si toglie, vedi threatMods).
        if (!d.options.some((o) => o.v === v) && !/^U[0-9]{2}$/.test(String(v))) return `${W.threat} sconosciuto: ${String(v).slice(0, 12)}.`;
      } else if (!d.options!.some((o) => o.v === v)) return `Valore non ammesso per «${d.label}»: ${String(v).slice(0, 20)}.`;
    }
    if (REPEATABLE.includes(t.id) && [params.which, params.of].includes('it') && !threatItFits(t.id, params.when))
      return `«${t.label}»: ${t.id === 't_cards' ? '«quella che arriva o si sposta qui» vale solo con quei momenti' : '«a chi gioca, sposta o perde quella carta» vale solo con quei momenti'}.`;
    // Le azioni si possono ripetere, ma non due volte uguali.
    if (REPEATABLE.includes(t.id)) {
      const text = t.text(threatWithDefaults(t, params));
      if (seen.has(text)) return `«${t.label}» c'è due volte, con le stesse scelte.`;
      seen.add(text);
    }
  }
  return null;
}

export function threatEffectText(e: ThreatEffectSpec): string {
  const t = THREAT_TEMPLATE_MAP[e.template];
  return t ? t.text(threatWithDefaults(t, e.params)) : `Effetto sconosciuto: ${e.template}`;
}

/** I campi nuovi, che si salvano solo se servono: un Imprevisto non toccato resta uguale a quello ufficiale. */
const OPTIONAL = ['wn', 'tc', 'tt', 'tk', 'tf', 'tn', 'tj', 'uc', 'ut', 'uk', 'uf', 'un', 'per', 'pf', 'pn', 'px'];
/** Le regole come si salvano: senza i campi nascosti o rimasti com'erano. */
export function tidyThreatEffects(effects: ThreatEffectSpec[]): ThreatEffectSpec[] {
  return effects.map((e) => {
    const t = THREAT_TEMPLATE_MAP[e.template];
    if (!t) return e;
    const all = threatWithDefaults(t, e.params);
    const off = (d: ParamDef) => (OPTIONAL.includes(d.key) && all[d.key] === d.def) || ((OPTIONAL.includes(d.key) || (t.id === 't_block' && d.key === 'who')) && !!d.showIf && !d.showIf(all));
    return { template: e.template, params: Object.fromEntries(Object.entries(e.params).filter(([k]) => !t.params.some((d) => d.key === k && off(d)))) };
  });
}

/** Una regola che non può fare niente (o una condizione che non cambia niente): il motivo, per l'EDITOR. */
export function threatIdle(e: ThreatEffectSpec, id = ''): string | null {
  const t = THREAT_TEMPLATE_MAP[e.template];
  if (!t) return null;
  const p = threatWithDefaults(t, e.params);
  if (t.id === 't_become' && str(p, 'to') !== 'reserve' && id && str(p, 'tid') === id) return `È lo stesso ${W.threat}: non cambia niente.`;
  if (!condOf(str(p, 'tc')) || !secondCond(p)) return idleWith(t, p);
  // Due condizioni: ognuna per conto suo, poi insieme.
  const as = (pre: 't' | 'u') => ({ ...p, tc: str(p, `${pre}c`), tt: num(p, `${pre}t`), tk: num(p, `${pre}k`), tf: str(p, `${pre}f`), tn: num(p, `${pre}n`) });
  const [a, b] = [as('t'), as('u')];
  if (condText({ ...a, tj: 'none' }) === condText({ ...b, tj: 'none' })) return 'Le due condizioni sono uguali: ne basta una.';
  const [wa, wb] = [idleWith(t, a), idleWith(t, b)];
  if (str(p, 'tj') === 'or') {
    const free = [wa, wb].find((w) => w === ALWAYS_TRUE);
    return free ?? (wa && wb ? wa : null);
  }
  return wa ?? wb ?? (condsClash(a, b) ? 'Le due condizioni non possono essere vere insieme: non succede mai niente.' : null);
}
const ALWAYS_TRUE = 'Questa condizione è sempre vera: puoi toglierla.';
/** Due condizioni che non sono mai vere insieme (per i turni si provano tutti). */
function condsClash(a: P, b: P): boolean {
  const [x, y] = [str(a, 'tc'), str(b, 'tc')];
  const onTurn = (p: P, turn: number) => {
    const n = num(p, 'tt');
    const k = str(p, 'tc');
    return k === 'from_turn' ? turn >= n : k === 'upto_turn' ? turn <= n : k === 'only_turn' ? turn === n : k === 'last_turn' ? turn >= CONFIG.turns : k === 'turn_even' ? turn % 2 === 0 : k === 'turn_odd' ? turn % 2 === 1 : true;
  };
  if (!Array.from({ length: CONFIG.turns }, (_, i) => i + 1).some((turn) => onTurn(a, turn) && onTurn(b, turn))) return true;
  if ((x === 'led' && y === 'tied') || (x === 'tied' && y === 'led')) return true;
  const [ge, le] = x === 'cards_le' ? [b, a] : [a, b];
  if (str(le, 'tc') !== 'cards_le') return false;
  const same = str(ge, 'tf') === str(le, 'tf') && num(ge, 'tn') === num(le, 'tn');
  // «al massimo N carte» di ogni tipo batte anche «almeno M» di un tipo solo.
  if (['cards_ge', 'any_ge'].includes(str(ge, 'tc'))) return (same || (str(le, 'tf') || 'all') === 'all') && num(ge, 'tk') > num(le, 'tk');
  if (str(ge, 'tc') === 'both') return (str(le, 'tf') || 'all') === 'all' && num(le, 'tk') < 2;
  return false;
}
function idleWith(t: ThreatTemplate, p: P): string | null {
  const c = str(p, 'tc');
  const [turn, cards] = [num(p, 'tt'), num(p, 'tk')];
  const when = t.group === 'Quando si scopre' ? 'reveal' : t.group === 'A fine turno' ? 'end' : str(p, 'when');
  // Un Imprevisto si scopre nei primi tre turni.
  if (when === 'reveal' && (c === 'last_turn' || ((c === 'from_turn' || c === 'only_turn') && turn > CONFIG.zones))) return `Gli ${W.threats} si scoprono nei turni 1, 2 e 3: con questa condizione non succede mai niente.`;
  if (when === 'start' && (c === 'only_turn' || c === 'upto_turn') && turn === 1) return "«A inizio turno» comincia dal turno dopo quello in cui si scopre: nel turno 1 non può fare niente.";
  if (when === 'reveal' && t.id === 't_cards') return `Quando si scopre, il ${W.zone} può essere ancora vuoto: nel primo ${W.zone} succede prima di ogni carta.`;
  if ((when === 'start' || when === 'reveal') && ['new', 'moved_turn'].includes(str(p, 'f'))) return `A inizio turno nessuno ha ancora giocato: quasi mai ci sono carte ${filterPhrase(str(p, 'f'), 0, true)}.`;
  // Il totale e i pareggi contano davvero solo alla fine.
  if (['t_total', 't_tie'].includes(t.id) && ((c === 'upto_turn' && turn < CONFIG.turns) || (c === 'only_turn' && turn !== CONFIG.turns) || (c === 'turn_odd' && CONFIG.turns % 2 === 0) || (c === 'turn_even' && CONFIG.turns % 2 === 1)))
    return 'A fine partita questa condizione non vale più, quindi per il risultato non conta: serve solo per gli effetti che guardano chi conduce.';
  const last = c === 'last_turn' || (c === 'only_turn' && turn >= CONFIG.turns);
  if (last && ((t.id === 't_players' && ['dice', 'drain'].includes(str(p, 'act'))) || (t.id === 't_arrive' && str(p, 'what') === 'dice'))) return `Nell'ultimo turno non c'è un turno dopo: i ${W.dice} non cambiano niente.`;
  if (last && t.id === 't_end_lead') return "Nell'ultimo turno questa regola non fa niente.";
  if (c === 'tied' && (t.id === 't_end_lead' || ['lead', 'trail'].includes(str(p, 'of')))) return 'Se i giocatori sono pari nessuno conduce e nessuno è indietro: non succede mai niente.';
  if (c === 'cards_le' && cards === 0 && (str(p, 'tf') || 'all') === 'all' && (t.id === 't_cards' || t.id === 't_pres' || t.id === 't_arrive' || t.id === 't_end_pres' || when === 'arrive')) return 'Con nessuna carta qui non può fare niente.';
  if ((c === 'from_turn' && turn === 1) || (['cards_ge', 'any_ge', 'gone_ge'].includes(c) && cards === 0) || (c === 'upto_turn' && turn >= CONFIG.turns)) return ALWAYS_TRUE;
  return null;
}

export const threatTexts = (t: Pick<Threat, 'effects'>): string[] => (t.effects ?? []).map(threatEffectText);

/** Unisce gli effetti di un Imprevisto in uno solo (le funzioni si sommano, le regole si combinano). */
export function compileThreat(t: Pick<Threat, 'effects'>): ThreatFx | null {
  const parts = (t.effects ?? []).filter((e) => THREAT_TEMPLATE_MAP[e.template]).map((e) => {
    const tt = THREAT_TEMPLATE_MAP[e.template];
    return tt.build(threatWithDefaults(tt, e.params));
  });
  if (!parts.length) return null;
  const sum = <K extends 'pres' | 'total' | 'cost'>(k: K) => {
    const fs = parts.map((x) => x[k]).filter(Boolean) as ((...a: never[]) => number)[];
    return fs.length ? (((...a: never[]) => fs.reduce((acc, f) => acc + f(...a), 0)) as ThreatFx[K]) : undefined;
  };
  const all = <K extends 'revealed' | 'startTurn' | 'endTurn' | 'arrive' | 'moved' | 'eliminated'>(k: K) => {
    const fs = parts.map((x) => x[k]).filter(Boolean) as ((...a: never[]) => void)[];
    return fs.length ? (((...a: never[]) => fs.forEach((f) => f(...a))) as ThreatFx[K]) : undefined;
  };
  const blocks = parts.map((x) => x.blocked).filter(Boolean) as NonNullable<ThreatFx['blocked']>[];
  const ties = parts.map((x) => x.tie).filter(Boolean) as NonNullable<ThreatFx['tie']>[];
  const out: ThreatFx = {};
  const pres = sum('pres');
  const total = sum('total');
  const cost = sum('cost');
  const revealed = all('revealed');
  const endTurn = all('endTurn');
  const arrive = all('arrive');
  if (pres) out.pres = pres;
  if (total) out.total = total;
  if (cost) out.cost = cost;
  if (revealed) out.revealed = revealed;
  if (endTurn) out.endTurn = endTurn;
  const startTurn = all('startTurn');
  if (startTurn) out.startTurn = startTurn;
  if (arrive) out.arrive = arrive;
  const moved = all('moved');
  if (moved) out.moved = moved;
  const eliminated = all('eliminated');
  if (eliminated) out.eliminated = eliminated;
  const rules = parts.flatMap((x) => x.rules ?? []);
  if (rules.length) out.rules = rules;
  if (blocks.length) out.blocked = (g, z, side, code) => blocks.some((f) => f(g, z, side, code));
  if (ties.length)
    out.tie = (g, z) => {
      for (const f of ties) {
        const r = f(g, z);
        if (r !== null) return r;
      }
      return null;
    };
  const mult = parts.find((x) => x.affinityMult !== undefined)?.affinityMult;
  if (mult !== undefined) out.affinityMult = mult;
  if (parts.some((x) => x.pins)) out.pins = true;
  const quit = parts.flatMap((x) => (x.noQuit === undefined ? [] : [x.noQuit]));
  if (quit.length) out.noQuit = Math.min(...quit);
  return out;
}
