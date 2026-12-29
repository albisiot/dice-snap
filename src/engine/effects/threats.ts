// Effetti degli Imprevisti: regole del rione, uguali per tutti e due i giocatori.
// Valgono da quando l'Imprevisto si scopre (o, per «Quando si scopre», proprio in quel momento).
import { CONFIG } from '../config';
import {
  addChargeNext,
  addChargeNow,
  addShield,
  addToken,
  affinityOf,
  card,
  changePresence,
  computeBoard,
  drawCard,
  eliminate,
  isFrontLine,
  isUntouchable,
  log,
  sideName,
  unitFamily,
  unitsIn as allIn,
} from '../core';
import { FACTION_NAMES, FAMILY_NAMES, TOKEN_NAMES, W } from '../theme';
import { FAMILIES, type Faction, type G, type Side, type Threat, type ThreatEffectSpec, type ThreatFx, type Unit } from '../types';
import { num, str, type Opt, type P } from './helpers';
import type { ParamDef } from './templates';

export const MAX_THREAT_EFFECTS = 3;

/** Le carte di un rione che un Imprevisto vede: tutte tranne quelle intoccabili. */
const unitsIn = (g: G, zone: number, side?: Side): Unit[] => (g.db.untouchable?.size ? allIn(g, zone, side).filter((u) => !isUntouchable(g, u)) : allIn(g, zone, side));

export interface ThreatTemplate {
  id: string;
  label: string;
  /** Gruppo nell'EDITOR. */
  group: 'Sempre' | 'Giocare qui' | 'Quando si scopre' | 'A fine turno' | 'Quando arriva una carta';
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
const whoOf = (v: string) => WHO.find((w) => w.v === v) ?? WHO[0];
const WHO_OPTS: Opt[] = WHO.map((w) => ({ v: w.v, label: w.many }));

/** Quali carte si possono giocare a un costo diverso o non giocare. */
const PLAYS: { v: string; one: string; test: (g: G, code: string) => boolean }[] = [
  { v: 'all', one: 'una carta', test: () => true },
  { v: 'cheap', one: 'una carta con Costo 2 o meno', test: (g, c) => card(g, c).cost <= 2 },
  { v: 'costly', one: 'una carta con Costo 4 o più', test: (g, c) => card(g, c).cost >= 4 },
  { v: 'events', one: 'un Evento', test: (g, c) => card(g, c).kind === 'event' },
  { v: 'chars', one: 'un personaggio', test: (g, c) => card(g, c).kind !== 'event' },
];
const playOf = (v: string) => PLAYS.find((w) => w.v === v) ?? PLAYS[0];

/** La carta più forte o più debole di un giocatore qui (a pari Influenza, l'ultima arrivata). */
function pick(g: G, zone: number, side: Side, which: 'strongest' | 'weakest' | 'newest'): Unit | null {
  const list = unitsIn(g, zone, side);
  if (!list.length) return null;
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

// ---------- I modelli ----------

export const THREAT_TEMPLATES: ThreatTemplate[] = [
  {
    id: 't_pres',
    label: `${W.pres} in più o in meno a certe carte`,
    group: 'Sempre',
    params: [en('who', 'A quali carte', WHO_OPTS), int('amount', 'Quanto (−3…+3, non 0)', -3, 3, 1)],
    text: (p) => {
      const w = whoOf(str(p, 'who'));
      return `Qui ${w.v === 'all' ? `ogni carta ha` : `${w.many} hanno`} ${signed(num(p, 'amount'))} ${W.pres}.`;
    },
    build: (p) => {
      const w = whoOf(str(p, 'who'));
      const n = num(p, 'amount');
      return { pres: (g, _z, u) => (w.test(g, u) ? n : 0) };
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
        PLAYS.map((w) => ({ v: w.v, label: w.one })),
      ),
      int('amount', 'Quanto (−2…+2, non 0)', -2, 2, 1),
    ],
    text: (p) => {
      const n = num(p, 'amount');
      return `Giocare qui ${playOf(str(p, 'who')).one} costa ${Math.abs(n)} ${n > 0 ? 'in più' : 'in meno'}.`;
    },
    build: (p) => {
      const w = playOf(str(p, 'who'));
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
      ]),
      int('n', 'N', 1, 9, 5, (p) => str(p, 'kind') !== 'events'),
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
        default:
          return 'Qui non si possono giocare Eventi.';
      }
    },
    build: (p) => {
      const n = num(p, 'n');
      const kind = str(p, 'kind');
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
];

export const THREAT_TEMPLATE_MAP: Record<string, ThreatTemplate> = Object.fromEntries(THREAT_TEMPLATES.map((t) => [t.id, t]));
const NONZERO = new Set(['t_pres:amount', 't_cost:amount', 't_end_pres:amount', 't_arrive:amount']);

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
    if (seen.has(t.id)) return `«${t.label}» c'è due volte.`;
    seen.add(t.id);
    if (e.params !== undefined && (e.params === null || typeof e.params !== 'object' || Array.isArray(e.params))) return `Parametri non validi per «${t.label}».`;
    const params = e.params ?? {};
    for (const k of Object.keys(params)) if (!t.params.some((d) => d.key === k)) return `Parametro sconosciuto «${k}» per «${t.label}».`;
    for (const d of t.params) {
      const v = params[d.key];
      if (v === undefined) continue;
      if (d.type === 'int') {
        if (typeof v !== 'number' || !Number.isInteger(v)) return `«${d.label}» deve essere un numero intero.`;
        if (v < (d.min ?? -Infinity) || v > (d.max ?? Infinity)) return `«${d.label}» deve stare fra ${d.min} e ${d.max}.`;
        if (v === 0 && NONZERO.has(`${t.id}:${d.key}`)) return `«${d.label}»: 0 non fa niente.`;
      } else if (!d.options!.some((o) => o.v === v)) return `Valore non ammesso per «${d.label}»: ${String(v).slice(0, 20)}.`;
    }
  }
  return null;
}

export function threatEffectText(e: ThreatEffectSpec): string {
  const t = THREAT_TEMPLATE_MAP[e.template];
  return t ? t.text(threatWithDefaults(t, e.params)) : `Effetto sconosciuto: ${e.template}`;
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
  const all = <K extends 'revealed' | 'endTurn' | 'arrive'>(k: K) => {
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
  if (arrive) out.arrive = arrive;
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
