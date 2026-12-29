// Dalle specifiche salvate ({ template, params, on?, after? }) agli effetti del motore,
// più il testo per i giocatori e il controllo dei limiti (lo stesso usato dall'EDITOR).
import { CONFIG } from '../config';
import { asActor, baseOf, findUnit, mergeFlags, other, fxOf, fxStep, log, makeUnit, objDone, presenceOf, rand, startDelay } from '../core';
import { W } from '../theme';
import type { CardDef, Db, EffectSpec, Ev, G, HandCard, Limit, Link, PrevHit, Side, Threat, ThreatFx, Unit, ZoneEffect } from '../types';
import { AT_TEXT, CARD_FILTERS, EVENT_FILTERS, FILTER_N, NOT, bareCond, cond, condConflict, evPasses, isHere, isPrevKey, isRollKey, joinFilters, type P } from './helpers';
import { before, groupStart, headOf, isAlt, isChoice, linkTree, linkWalk, seesHit, type LinkNode } from './links';
import { compileThreat } from './threats';
import { amountKey, GOAL_TRIGGERS, trigFits, condKey, isCardCode, isWhile, rememberCardNames, GS_ACTIONS, GS_PLACE, DRAW_ACTIONS, HIDDEN_CARD, HIDDEN_WHEN, HIDDEN_WHERE, hiddenLabel, hiddenTest, MOMENTS, OFF_MOMENTS, OFF_NEVER, OFF_ZONES, ON_MOMENTS, PART_OF, ROLL_TRIGGERS, LEAD_TRIGGERS, ZONE_TRIGGERS, rollMax, specMoment, TEMPLATES, TRIGGERS, lowerFirst, triggerLabel, ZONE_KEY, type ActFn, type MomentKey, type TemplateDef } from './templates';
import { rememberThreatNames, THREAT_OPTS } from './threatList';

export { specMoment };

/** I legami fra un effetto e quello prima. */
/** L'effetto guarda la carta colpita da quello prima (bersaglio «la stessa carta» o condizione «se la carta colpita…»). */
export function usesPrev(spec: EffectSpec): boolean {
  const p = spec.params ?? {};
  return (
    spec.template === 'rerun_prev' ||
    Object.entries(p).some(([k, v]) => v === 'prev_zone' && (k !== 'tz' || isHere(String(withDefaults(TEMPLATES[spec.template], p).target)))) ||
    Object.values(p).some(
      (v) => typeof v === 'string' && (v === 'prev_unit' || v.startsWith('prev_unit|') || v === 'from_prev_cost' || v === 'from_prev_pres' || v === 'prev_zones' || v === 'prev_deck'),
    ) ||
    specConds(spec).some(isPrevKey)
  );
}

/** L'effetto usa il risultato di un dado: una condizione («se esce 6»), la quantità X o «una volta per ogni punto uscito». */
export function usesRoll(spec: EffectSpec): boolean {
  const p = spec.params ?? {};
  return p.amtOf === 'roll' || p.each === 'roll' || specConds(spec).some(isRollKey);
}

/** Il lancio di cui l'effetto i usa il risultato: l'ultimo «Lancia un dado» prima di lui nello stesso gruppo legato (non fra le sue alternative). */
const rollBefore = (effects: EffectSpec[], i: number): EffectSpec | undefined =>
  before(effects, i)
    .map((k) => effects[k])
    .filter((e) => e.template === 'roll')
    .pop();

/** Le condizioni di un effetto (una o due; la seconda conta solo con la prima). */
export function specConds(spec: EffectSpec): string[] {
  const p = spec.params ?? {};
  if (typeof p.cond !== 'string') return ['always'];
  return condKey(p).split(/[&/]/);
}

export const LIMIT_TEXT: Record<string, string> = {
  turn: 'una volta per turno',
  turn2: 'al massimo 2 volte per turno',
  turn3: 'al massimo 3 volte per turno',
  game: 'una volta per partita',
  game2: 'al massimo 2 volte per partita',
  game3: 'al massimo 3 volte per partita',
  game4: 'al massimo 4 volte per partita',
  game5: 'al massimo 5 volte per partita',
};
/** Quante volte al massimo: «turn» 1, «game3» 3. */
const limitN = (lim: Limit): number => Number(lim.slice(4)) || 1;
/** Un effetto con «Quante volte» può scattare ancora? v: quello che la carta ricorda (undefined = mai scattato). */
function limitFree(v: number | undefined, lim: Limit, turn: number): boolean {
  const n = limitN(lim);
  if (v === undefined) return true;
  if (lim.startsWith('turn')) return n === 1 ? v !== turn : Math.floor(v / 100) !== turn || v % 100 < n;
  return n > 1 && v < n;
}
/** Che cosa ricordare dopo che è scattato: il turno, o quante volte (nel turno: turno × 100 + volte). */
function limitMark(v: number | undefined, lim: Limit, turn: number): number {
  if (limitN(lim) === 1) return turn;
  if (lim.startsWith('turn')) return v !== undefined && Math.floor(v / 100) === turn ? v + 1 : turn * 100 + 1;
  return (v ?? 0) + 1;
}
/** I momenti (oltre alle reazioni) che possono avere «una volta per turno / per partita». */
export const LIMIT_MOMENTS = ['endTurn', 'startTurn'];

/** I turni di «Ritardo (N)» di un effetto: 0 se scatta subito. */
export const specDelay = (spec: EffectSpec): number => spec.delay ?? (spec.on === 'delay' ? 1 : 0);
export const MAX_DELAY = 5;
/** Chi può avere «Ritardo (N)»: l'effetto che conta dall'arrivo, le reazioni e «Attiva». */
export const canDelay = (on?: string): boolean => on === 'delay' || on === 'activate' || TRIGGERS.some((t) => t.v === on);
export const delayLabel = (n: number): string => `Ritardo (${n})`;

export const LINKS: { v: Link; label: string; prefix: string }[] = [
  { v: 'then', label: "Se lo fai: solo se l'effetto prima ha fatto qualcosa", prefix: 'Se lo fai, ' },
  { v: 'else', label: "Altrimenti: solo se l'effetto prima non ha fatto niente", prefix: 'Altrimenti, ' },
  { v: 'also', label: "E anche: insieme all'effetto prima (anche se quello non ha fatto niente)", prefix: 'E anche: ' },
  { v: 'or', label: 'Oppure: chi gioca la carta sceglie uno dei due', prefix: 'Oppure ' },
  { v: 'orf', label: "Oppure, sceglie l'avversario: uno dei due, quello che preferisce lui", prefix: 'Oppure ' },
  { v: 'rand', label: 'Oppure, a caso: se ne fa uno solo, scelto a caso', prefix: 'Oppure ' },
  { v: 'turn', label: 'A giro: ogni turno uno diverso, in ordine', prefix: 'Poi ' },
];
const ALT_HEAD: Record<string, string> = { or: 'Scegli: ', orf: "L'avversario sceglie: ", rand: 'A caso, uno fra: ', turn: 'Uno diverso per turno, in ordine (dal turno 1): ' };
const ALT_JOIN: Record<string, string> = { or: '; oppure ', orf: '; oppure ', rand: '; oppure ', turn: '; poi ' };

/** Il filtro sulla carta di un innesco, con la carta scelta se serve («named@C01»). */
export function efKey(spec: EffectSpec): string | undefined {
  const full = (f: string, c?: string) => (CARD_FILTERS.includes(f) ? `${f}@${c ?? ''}` : f);
  if (!spec.ef) return spec.ef;
  return joinFilters(full(spec.ef, spec.ec), spec.ef2 && full(spec.ef2, spec.ec2), spec.en2 ?? 0);
}

export function withDefaults(t: TemplateDef, params: Record<string, number | string> = {}): P {
  const p: P = {};
  for (const d of t.params) p[d.key] = params[d.key] ?? d.def;
  return p;
}

export function isActionTemplate(id: string): boolean {
  return !!TEMPLATES[id]?.act;
}

/** Dove deve essere la carta di un effetto «Dalla mano o dal mazzo»: appena tornata in mano, solo in mano. */
export const hiddenPlace = (spec: EffectSpec): string => (spec.hw === 'self_returned' ? 'hand' : (spec.hp ?? 'both'));

/**
 * Una carta in mano, nel mazzo o appena scartata non è in un rione: niente «qui», «davanti», «rioni vicini»… né effetti
 * sulla carta stessa. L'Influenza di questa carta (quella scritta, con i bonus) invece si può usare.
 */
function offBoardError(spec: EffectSpec, t: TemplateDef): string | null {
  if (spec.on === 'draw' && DRAW_ACTIONS.includes(spec.template)) return null;
  const where = { draw: 'alla pesca', discard: 'allo scarto', hidden: 'in mano o nel mazzo' }[spec.on as 'draw'];
  const p = withDefaults(t, spec.params);
  // Chiudere un rione, fermarne il totale…: da fuori vale solo se il rione non dipende da dove si trova la carta.
  const zone = ZONE_KEY[spec.template] ? String(p[ZONE_KEY[spec.template].key]) : isHere(String(p.target)) ? String(p.tz) : '';
  const anywhere = ['center', 'pickz', 'losing', 'winning'].includes(zone);
  if (OFF_ZONES.includes(spec.template) && anywhere) return null;
  if (OFF_NEVER.includes(spec.template)) return `${t.label}: ${where} questa carta non è in gioco, quindi questa azione non vale.`;
  if (isHere(String(p.target)) && ['left', 'right'].includes(String(p.tz))) return `${t.label}: ${where} questa carta non è in un rione, quindi «${AT_TEXT[String(p.tz)]}» non vale. Scegli un'opzione che valga per tutta la partita.`;
  const body = t
    .text(p)
    .replace(new RegExp(`${W.pres} (guadagnata )?d[ia] questa carta`, 'g'), '')
    .replace(/di questa carta|copi[ae] di questa carta/g, '');
  const bad = /\bqui\b|quest[oa] rione|altri rioni|altro rione|rion[ei] vicin[oi]|davanti|dietro|questa carta/i.exec(body);
  if (bad) return `${t.label}: ${where} questa carta non è in un rione, quindi «${bad[0].toLowerCase()}» non vale. Scegli un'opzione che valga per tutta la partita.`;
  if (spec.on !== 'hidden' && /quella carta/i.test(body)) return `${t.label}: ${where} non c'è un'altra carta che fa scattare l'effetto, quindi «quella carta» non vale.`;
  return null;
}

/** Il momento in cui scatta davvero un effetto (tiene conto di `on`). */
export function specLabel(spec: EffectSpec): string {
  const t = TEMPLATES[spec.template];
  if (!t) return '?';
  if (t.act && spec.on && spec.on !== 'arrive') {
    const wait = specDelay(spec);
    if (spec.on === 'delay') return delayLabel(wait);
    // «Quando perde Influenza · Ritardo (1)»: l'innesco, poi quanto si aspetta.
    const tail = wait ? ` · ${delayLabel(wait)}` : '';
    if (spec.on === 'activate') {
      const cost = spec.onCost ?? 0;
      const parts = [cost > 0 ? `${cost} ${cost === 1 ? W.die : W.dice}` : 'gratis', spec.onEach ? 'ogni turno' : 'una volta'];
      return `Attiva (${parts.join(', ')})${tail}`;
    }
    if (spec.on === 'hidden') return hiddenLabel(spec.hw ?? 'turn_end', hiddenPlace(spec), efKey(spec), spec.en) + (spec.limit ? ` (${LIMIT_TEXT[spec.limit]})` : '') + tail;
    if (TRIGGERS.some((t) => t.v === spec.on)) {
      const extra = [spec.limit ? LIMIT_TEXT[spec.limit] : '', spec.grow ? `migliora di 1 ogni ${spec.grow === 1 ? 'volta' : `${spec.grow} volte`}` : ''].filter(Boolean);
      return triggerLabel(spec.on, efKey(spec), spec.en, spec.es, spec.ew) + (extra.length ? ` (${extra.join('; ')})` : '') + tail;
    }
    const lim = spec.limit && LIMIT_MOMENTS.includes(spec.on) ? ` (${LIMIT_TEXT[spec.limit]})` : '';
    return (ON_MOMENTS.find((m) => m.v === spec.on)?.label ?? spec.on) + lim;
  }
  return MOMENTS[t.moment].label;
}

export interface SpecText {
  moment: MomentKey;
  label: string;
  color: string;
  body: string;
  after: boolean;
  /** Legato all'effetto prima («Se lo fai, …», «Altrimenti, …», «Oppure …»). */
  link?: Link;
}

export function specText(spec: EffectSpec): SpecText {
  const t = TEMPLATES[spec.template];
  const moment = specMoment(spec);
  if (!t) return { moment: 'none', label: '?', color: MOMENTS.none.color, body: `Modello sconosciuto: ${spec.template}`, after: false };
  let body = t.text(withDefaults(t, spec.params));
  // «Alla fine del prossimo turno: se hai giocato qui in quel turno…»
  if ((moment === 'nextEnd' || (t.act && specDelay(spec))) && !isWhile(spec.params)) body = body.replace(/in questo turno/g, 'in quel turno');
  // Una carta fuori dal tabellone non ha «altre» carte: sono tutte.
  if (t.act && OFF_MOMENTS.includes(spec.on ?? '')) body = eventWording(body);
  // «Quando passi in testa in un rione: +1 alle tue carte in quel rione».
  if (ZONE_TRIGGERS.includes(spec.on ?? ''))
    body = body.replace(/nel rione di quella carta/g, 'in quel rione').replace(/del rione di quella carta/g, 'di quel rione').replace(/il rione di quella carta/g, 'quel rione');
  const link = LINKS.find((l) => l.v === spec.link);
  return {
    moment,
    label: specLabel(spec),
    color: MOMENTS[moment].color,
    // «Se lo fai, se la carta colpita…»: la condizione dice già che l'effetto prima ha colpito qualcosa.
    // Lo stesso per il dado: «Lancia un dado. Se esce 5 o 6, pesca una carta.»
    body: link && !(link.v === 'then' && (usesRoll(spec) || specConds(spec).some(isPrevKey))) ? link.prefix + lowerFirst(body) : body,
    after: spec.after === 'objective',
    ...(link ? { link: link.v } : {}),
  };
}

/** Gli effetti legati si leggono attaccati a quello prima: «Elimina … Se lo fai, +3 …». */
export function cardTexts(c: CardDef): SpecText[] {
  const out: SpecText[] = [];
  const list = c.effects.filter((e) => e.template !== 'none');
  // Un gruppo legato con limiti diversi («raddoppia, una volta per partita; altrimenti +1»): il limite va nel testo di ogni effetto.
  const heads: number[] = [];
  list.forEach((e, i) => heads.push(e.link && i > 0 ? heads[i - 1] : i));
  const mixed = new Set(list.flatMap((e, i) => (LIMIT_MOMENTS.includes(e.on ?? '') && (e.limit ?? '') !== (list[heads[i]].limit ?? '') ? [heads[i]] : [])));
  const withLim = (b: string, lim?: string) => (lim && LIMIT_TEXT[lim] ? `${b.replace(/\.$/, '')} (${LIMIT_TEXT[lim]}).` : b);
  const texts = list.map((e, i) => {
    const mix = mixed.has(heads[i]);
    const shown = (spec: EffectSpec) => {
      const txt = specText(spec);
      if (mix) {
        txt.label = specLabel({ ...e, limit: undefined });
        txt.body = withLim(txt.body, e.limit);
      }
      // Negli Eventi l'«All'arrivo» si legge «Quando la giochi», e le «altre» carte sono semplicemente le tue carte.
      if (c.kind === 'event' && txt.moment === 'arrive') {
        if (txt.label === MOMENTS.arrive.label) txt.label = EVENT_ARRIVE;
        txt.body = eventWording(txt.body);
      }
      return txt;
    };
    return { linked: shown(e), alone: shown({ ...e, link: undefined }) };
  });
  for (let i = 0; i < list.length; ) {
    let j = i + 1;
    while (j < list.length && list[j].link) j++;
    const from = i;
    out.push({ ...texts[i].linked, link: undefined, body: j - i > 1 ? treeText(linkTree(list.slice(i, j)), (at, on) => texts[from + at][on ? 'linked' : 'alone'].body) : texts[i].alone.body });
    i = j;
  }
  return out;
}

const noDot = (s: string) => s.replace(/\.$/, '');
/** «Peschi 2 carte (e anche: ne scarti una)»: un ramo di una scelta. */
function branchText(nodes: LinkNode[], text: (at: number, linked: boolean) => string): string {
  const [first, ...rest] = nodes;
  const head = noDot(treeText([first], text));
  return rest.length ? `${head} (${rest.map((n) => noDot(lowerFirst(treeText([n], text)))).join('; ')})` : head;
}
/** Il testo di un gruppo legato; text: quello di un effetto, con o senza «Se lo fai, …» davanti. */
function treeText(nodes: LinkNode[], text: (at: number, linked: boolean) => string): string {
  let chosen = false;
  return nodes
    .map((n) => {
      const after = chosen;
      const at = headOf(n);
      if (!isChoice(n)) {
        // «In ogni caso»: qualunque alternativa si sia fatta.
        if (after && n.when === 'also') return `In ogni caso, ${lowerFirst(text(at, false))}`;
        if (after && n.when === 'then' && text(at, true).startsWith('Se lo fai, ')) return `In ogni caso, se lo fai, ${lowerFirst(text(at, false))}`;
        if (after && n.when === 'else') return `Se non è successo niente, ${lowerFirst(text(at, false))}`;
        return text(at, n.when !== 'always');
      }
      chosen = true;
      const s = `${ALT_HEAD[n.how]}${n.opts.map((o) => lowerFirst(branchText(o, text))).join(ALT_JOIN[n.how])}.`;
      if (n.when === 'always') return s;
      if (n.when === 'also') return `${after ? 'In ogni caso, ' : 'E anche '}${lowerFirst(s)}`;
      if (n.when === 'else') return `Altrimenti, ${lowerFirst(s)}`;
      // «Lancia un dado. Scegli: se esce 6, …»: come per un effetto solo, il dado e la carta colpita bastano.
      return text(at, true) === text(at, false) || !text(at, true).startsWith('Se lo fai, ') ? s : `Se lo fai, ${lowerFirst(s)}`;
    })
    .join(' ');
}

export function cardPlainText(c: CardDef): string {
  const parts = cardTexts(c).map((t) => `${t.after ? "Dopo l'obiettivo — " : ''}${t.label}: ${t.body}`);
  return parts.join(' ') || 'Nessun effetto.';
}

// ---------- Controllo dei limiti ----------

/** known: i codici delle carte (e degli Imprevisti) creati che si possono indicare (senza: quelli registrati con setExtraCards). */
export function validateSpec(spec: EffectSpec, known?: ReadonlySet<string>): string | null {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return 'Effetto non valido.';
  // Object.hasOwn: «constructor», «toString»… non sono modelli (le modifiche possono arrivare da un link).
  if (typeof spec.template !== 'string' || !Object.hasOwn(TEMPLATES, spec.template)) return `Modello sconosciuto: ${String(spec.template)}.`;
  const t = TEMPLATES[spec.template];
  if (spec.params !== undefined && (spec.params === null || typeof spec.params !== 'object' || Array.isArray(spec.params))) return `Parametri non validi per ${t.label}.`;
  const params = spec.params ?? {};
  for (const k of Object.keys(params)) {
    if (!t.params.some((d) => d.key === k)) return `Parametro sconosciuto «${k}» per ${t.label}.`;
  }
  for (const d of t.params) {
    const v = params[d.key];
    if (v === undefined) continue;
    if (d.type === 'int') {
      if (typeof v !== 'number' || !Number.isInteger(v)) return `«${d.label}» deve essere un numero intero.`;
      if (v < (d.min ?? -Infinity) || v > (d.max ?? Infinity)) return `«${d.label}» deve stare fra ${d.min} e ${d.max}.`;
    } else if (d.type === 'card') {
      if (typeof v !== 'string' || !isCardCode(v, known)) return `Carta sconosciuta per «${d.label}»: ${v}.`;
    } else if (d.options === THREAT_OPTS) {
      if (!d.options.some((o) => o.v === v) && !known?.has(String(v))) return `Imprevisto sconosciuto: ${String(v).slice(0, 12)}.`;
    } else if (!d.options!.some((o) => o.v === v)) return `Valore non ammesso per «${d.label}»: ${v}.`;
  }
  if (typeof params.cond === 'string' && typeof params.cond2 === 'string') {
    // Con «oppure» basta che non siano uguali.
    const not = (k: string, on: unknown) => (on === 'yes' && k !== 'always' && k !== 'count_cmp' ? `${NOT}${k}` : k);
    const [a, b] = [not(params.cond, params.cnot), not(params.cond2, params.cnot2)];
    const clash = params.cj === 'or' ? (a === b && a !== 'always' ? 'Le due condizioni sono uguali: scegline due diverse.' : null) : condConflict(a, b);
    if (clash) return clash;
  }
  const all = withDefaults(t, params);
  for (const d of t.params) {
    const two = `${d.key}2`;
    if (d.type !== 'enum' || all[two] === undefined || all[two] === 'none' || all[two] !== all[d.key] || !d.options!.some((x) => x.v === 'named') || (d.showIf && !d.showIf(all))) continue;
    const nKey = t.params[t.params.findIndex((x) => x.key === two) - 1];
    const sameN = !FILTER_N.includes(String(all[two])) || (nKey?.type === 'int' && all[nKey.key] === all[`${two}n`]);
    if (sameN && (!CARD_FILTERS.includes(String(all[two])) || all[`${d.key}c`] === all[`${two}c`])) return `«${d.label}»: i due filtri sono uguali, scegline due diversi.`;
  }
  if (all.cond === 'count_cmp' && all.qw === all.qk) return `${t.label}: confronta due conteggi diversi, o un conteggio con un numero.`;
  if (isWhile(all)) {
    // «Finché…» si controlla di continuo: la carta che la dà deve restare in gioco, e la condizione non può guardare un fatto già passato.
    if (['gameStart', ...OFF_MOMENTS, 'self_eliminated', 'self_exiled'].includes(spec.on ?? ''))
      return `${t.label}: «a condizione» vale solo mentre questa carta è in gioco, e in questo momento non lo è.`;
    if (specConds({ ...spec, params: all }).some((k) => isPrevKey(k) || isRollKey(k)))
      return `${t.label}: la carta colpita prima e il dado lanciato si guardano solo quando l'effetto scatta, quindi non valgono con «a condizione».`;
  }
  for (const k of specConds({ ...spec, params: all })) {
    const [, a, b] = bareCond(k).startsWith('roll~') ? bareCond(k).split('~').map(Number) : [0, 0, 0];
    if (a > b) return `${t.label}: «Il dado dà da ${a} a ${b}» non è possibile, il primo numero deve essere il più basso.`;
  }
  if (spec.link !== undefined && !LINKS.some((l) => l.v === spec.link)) return `Legame sconosciuto: ${spec.link}.`;
  if (spec.lk !== undefined && (!spec.link || !(isAlt(spec.link) ? ['one', 'all'] : ['in']).includes(spec.lk))) return `Legame non valido: ${String(spec.lk).slice(0, 12)}.`;
  if (spec.limit !== undefined) {
    if (typeof spec.limit !== 'string' || !Object.hasOwn(LIMIT_TEXT, spec.limit)) return `Limite sconosciuto: ${String(spec.limit)}.`;
    if (!TRIGGERS.some((tr) => tr.v === spec.on) && !LIMIT_MOMENTS.includes(spec.on ?? '') && spec.on !== 'hidden')
      return '«Quante volte» (per turno o per partita) vale solo per le reazioni («Quando…»), «A fine turno», «A inizio turno» e «Dalla mano o dal mazzo».';
  }
  if (spec.grow !== undefined) {
    if (typeof spec.grow !== 'number' || !Number.isInteger(spec.grow) || spec.grow < 1 || spec.grow > 5) return '«Migliora ogni N volte» va da 1 a 5.';
    if (!TRIGGERS.some((tr) => tr.v === spec.on)) return '«Migliora ogni N volte» vale solo per le reazioni («Quando…»).';
    if (!amountKey(t)) return `${t.label}: non ha un numero che possa migliorare.`;
  }
  if (spec.delay !== undefined) {
    if (typeof spec.delay !== 'number' || !Number.isInteger(spec.delay) || spec.delay < 1 || spec.delay > MAX_DELAY) return `«Ritardo (N)» va da 1 a ${MAX_DELAY}.`;
    if (!t.act || !canDelay(spec.on)) return '«Ritardo (N)» vale da solo (conta dall\'arrivo), per le reazioni («Quando…») e per «Attiva».';
    if (spec.grow !== undefined) return '«Migliora ogni N volte» non vale con «Ritardo (N)».';
  }
  if (spec.on !== undefined && spec.on !== 'arrive') {
    if (!t.act) return `${t.label}: solo i modelli «All'arrivo» possono scattare in altri momenti.`;
    if (!ON_MOMENTS.some((m) => m.v === spec.on)) return `Momento sconosciuto: ${spec.on}.`;
    if (spec.on === 'gameStart' && !GS_ACTIONS.includes(spec.template))
      return `${t.label}: a inizio partita si possono usare solo le azioni su mano, mazzi, ${W.dice} e ${W.threats}.`;
    if ((spec.on === 'gameStart' || spec.on === 'draw') && spec.template === 'summon' && !GS_PLACE.includes(String(withDefaults(t, spec.params).where)))
      return `${t.label}: ${spec.on === 'draw' ? 'alla pesca' : 'a inizio partita'} questa carta non è in un rione: scegli un rione a caso, il primo, il centrale o il terzo, quello dove hai meno ${W.pres} o tutti.`;
    if (OFF_MOMENTS.includes(spec.on)) {
      const off = offBoardError(spec, t);
      if (off) return off;
    }
    if (spec.on === 'hidden') {
      if (!spec.hw || !Object.hasOwn(HIDDEN_WHEN, spec.hw)) return 'Scegli quando agisce questa carta mentre è in mano o nel mazzo.';
      if (spec.hp !== undefined && !Object.hasOwn(HIDDEN_WHERE, spec.hp)) return 'Scegli se la carta agisce in mano, nel mazzo o in tutti e due.';
    }
  }
  if ((spec.hw !== undefined || spec.hp !== undefined) && spec.on !== 'hidden') return '«Quando» e «dove» della carta in mano o nel mazzo valgono solo con «Dalla mano o dal mazzo».';
  if (spec.onEach !== undefined && typeof spec.onEach !== 'boolean') return '«Per ogni…» deve essere vero o falso.';
  if (spec.onCost !== undefined && (!Number.isInteger(spec.onCost) || spec.onCost < 0 || spec.onCost > 6)) return 'Il costo di attivazione va da 0 a 6.';
  if (spec.es !== undefined && (!['own', 'foe'].includes(spec.es) || !TRIGGERS.find((x) => x.v === spec.on)?.sides)) return '«Di chi» vale solo per le reazioni a una carta di chiunque.';
  if (spec.ew !== undefined && (!['here', 'else', 'near'].includes(spec.ew) || !TRIGGERS.find((x) => x.v === spec.on)?.at)) return '«Dove» vale solo per le reazioni a una carta in un rione.';
  if (spec.ef !== undefined && spec.ef !== 'none') {
    const trig = TRIGGERS.find((x) => x.v === spec.on);
    if (!trig?.filterable && !(spec.on === 'hidden' && HIDDEN_CARD.includes(spec.hw ?? ''))) return 'Il filtro sulla carta vale solo per le reazioni a una carta (giocata, eliminata, pescata…).';
    if (!EVENT_FILTERS.some((f) => f.v === spec.ef)) return `Filtro sconosciuto: ${spec.ef}.`;
    if (FILTER_N.includes(spec.ef) && (!Number.isInteger(spec.en) || spec.en! < 0 || spec.en! > 12)) return 'Il numero del filtro va da 0 a 12.';
    if (CARD_FILTERS.includes(spec.ef) && spec.ec === undefined) return 'Scegli la carta del filtro.';
  }
  if (spec.ef2 !== undefined && spec.ef2 !== 'none') {
    if (!spec.ef || spec.ef === 'none') return 'Il secondo filtro sulla carta vale solo insieme al primo.';
    if (!EVENT_FILTERS.some((f) => f.v === spec.ef2)) return `Filtro sconosciuto: ${spec.ef2}.`;
    if (FILTER_N.includes(spec.ef2) && (!Number.isInteger(spec.en2) || spec.en2! < 0 || spec.en2! > 12)) return 'Il numero del secondo filtro va da 0 a 12.';
    if (CARD_FILTERS.includes(spec.ef2) && (typeof spec.ec2 !== 'string' || !isCardCode(spec.ec2, known))) return 'Scegli la carta del secondo filtro.';
    if (spec.ef2 === spec.ef && (!FILTER_N.includes(spec.ef) || spec.en === spec.en2) && spec.ec === spec.ec2) return 'I due filtri sulla carta sono uguali: scegline due diversi.';
  }
  if (spec.ec2 !== undefined && (!spec.ef2 || !CARD_FILTERS.includes(spec.ef2))) return 'La carta del secondo filtro vale solo con «con il nome di…» o «della squadra di…».';
  if (spec.ec !== undefined) {
    if (!spec.ef || !CARD_FILTERS.includes(spec.ef)) return 'La carta del filtro vale solo con «con il nome di…» o «della squadra di…».';
    if (typeof spec.ec !== 'string' || !isCardCode(spec.ec, known)) return `Carta sconosciuta per il filtro: ${String(spec.ec)}.`;
  }
  if (spec.after !== undefined && spec.after !== 'objective') return 'Valore di «after» non ammesso.';
  return null;
}

/** Le azioni che in un Evento, quando lo giochi, non valgono con nessuna scelta: riguardano questa carta in gioco. */
export const EVENT_NEVER = ['brand', 'tag_draws', 'xform_marked', 'rerun_prev'];

/** Che cosa non va in un effetto da solo (senza guardare gli altri della carta). */
export const specError = (spec: EffectSpec, kind?: CardDef['kind'], known?: ReadonlySet<string>): string | null =>
  validateSpec(spec, known) ?? (kind === 'event' ? eventSpecError(spec, 1) : null);

/** Lo stesso effetto con la prima scelta che vale, se quella di partenza non vale (es. «questa carta» in un Evento). */
export function fitParams(spec: EffectSpec, kind?: CardDef['kind'], known?: ReadonlySet<string>): EffectSpec {
  const t = TEMPLATES[spec.template];
  if (!t || (OFF_MOMENTS.includes(spec.on ?? '') && OFF_NEVER.includes(spec.template) && !OFF_ZONES.includes(spec.template)) || !specError(spec, kind, known)) return spec;
  const all = withDefaults(t, spec.params);
  // Prima i bersagli e i rioni, poi le altre scelte; se non basta una, due insieme.
  const first = ['target', 'where', 'zone', 'dest', 'scope'];
  const picks = t.params.filter((d) => d.type === 'enum' && (!d.showIf || d.showIf(all))).sort((a, b) => Number(first.includes(b.key)) - Number(first.includes(a.key)));
  const tries = (s: EffectSpec, list: typeof picks) => {
    for (const d of list) for (const x of [...d.options!].sort((a, b) => Number(b.v.endsWith('_random_any')) - Number(a.v.endsWith('_random_any')))) {
      const next = { ...s, params: { ...s.params, [d.key]: x.v } };
      if (!specError(next, kind, known)) return next;
    }
    return null;
  };
  const one = tries(spec, picks);
  if (one) return one;
  for (const d of picks.slice(0, 3)) for (const x of d.options!) {
    const two = tries({ ...spec, params: { ...spec.params, [d.key]: x.v } }, picks.filter((k) => k !== d).slice(0, 4));
    if (two) return two;
  }
  return spec;
}

export function validateEffects(effects: EffectSpec[], kind?: CardDef['kind'], known?: ReadonlySet<string>): string | null {
  if (!Array.isArray(effects)) return 'Gli effetti devono essere una lista.';
  if (kind !== undefined && kind !== 'event') return `Tipo di carta sconosciuto: ${kind}.`;
  if (effects.length > CONFIG.maxEffects) return `Al massimo ${CONFIG.maxEffects} effetti per carta.`;
  for (const e of effects) {
    const err = validateSpec(e, known);
    if (err) return err;
  }
  for (let i = 0; i < effects.length; i++) {
    const e = effects[i];
    if (e.link === undefined) continue;
    if (i === 0) return "Il primo effetto non può essere legato a quello prima.";
    const prev = effects[i - 1];
    if (!isActionTemplate(e.template) || !isActionTemplate(prev.template)) return "Si possono legare solo due azioni (i modelli «All'arrivo», anche spostati in altri momenti).";
    if (!sameMoment(prev, e)) return `L'effetto ${i + 1} è legato a quello prima: deve scattare nello stesso momento.`;
  }
  for (let i = 0; i < effects.length; i++) {
    if (!isAlt(effects[i].link)) continue;
    const from = groupStart(effects, i);
    const { open } = linkWalk(effects.slice(from, i + 1)).info[i - from];
    if (open && open !== effects[i].link) return `Effetto ${i + 1}: le alternative di uno stesso gruppo vanno legate tutte allo stesso modo («Oppure», «A caso» o «A giro»).`;
  }
  for (let i = 0; i < effects.length; i++) {
    if (effects[i].grow && (effects[i].link || effects[i + 1]?.link)) return `Effetto ${i + 1}: «migliora ogni N volte» non vale per gli effetti legati.`;
  }
  for (let i = 0; i < effects.length; i++) if (prevMissing(effects, i))
      return `Effetto ${i + 1}: «la stessa carta», «la carta colpita dall'effetto prima», «al posto di ogni carta colpita», «se la carta colpita…» e i valori presi dalla carta colpita prima valgono solo in un effetto legato con «Se lo fai» (o con «E anche» dopo quello).`;
  for (let i = 0; i < effects.length; i++) {
    const roll = rollProblem(effects, i);
    if (roll) return `Effetto ${i + 1}: ${roll}`;
  }
  const moments = effects.map(specMoment);
  if (moments.filter((m) => m === 'objective').length > 1) return 'Al massimo un Obiettivo per carta.';
  if (moments.filter((m, i) => m === 'activate' && !effects[i].link).length > 1) return 'Al massimo un «Attiva» per carta.';
  if (effects.some((e) => e.after === 'objective') && !moments.includes('objective')) return '«Solo dopo l\'obiettivo» richiede un Obiettivo fra gli effetti della carta.';
  if (effects.some((e) => e.after === 'objective' && specMoment(e) === 'objective')) return "L'Obiettivo non può dipendere da sé stesso.";
  if (effects.some((e) => e.after === 'objective' && e.template === 'large')) return "«GIGANTE» vale da quando la carta entra in gioco: non può dipendere dall'obiettivo.";
  if (kind === 'event') return validateEvent(effects);
  return null;
}

/** L'effetto usa la carta colpita da quello prima, ma non è legato a lui con «Se lo fai». */
const prevMissing = (effects: EffectSpec[], i: number): boolean => usesPrev(effects[i]) && !seesHit(effects, i);

/** L'effetto usa un dado che nessuno ha lanciato, o un numero che con quel lancio non può uscire. */
function rollProblem(effects: EffectSpec[], i: number): string | null {
  if (!usesRoll(effects[i])) return null;
  const roll = rollBefore(effects, i);
  if (!roll)
    return ROLL_TRIGGERS.includes(effects[i].on ?? '')
      ? null
      : "«se esce…» e «il risultato del dado» valgono solo dopo «Lancia un dado» (in un effetto legato a quello), oppure in una reazione «Quando lanci un dado» o «Quando l'avversario lancia un dado».";
  const max = rollMax(withDefaults(TEMPLATES.roll, roll.params));
  const min = Math.max(0, ...specConds({ ...effects[i], params: withDefaults(TEMPLATES[effects[i].template], effects[i].params) }).map((k) => (k.startsWith('roll~') ? Number(k.split('~')[1]) : 0)));
  return min > max ? `con quel lancio il risultato più alto è ${max}, quindi ${min} non può uscire.` : null;
}

/** Perché l'effetto i non vale, in poche parole (null: vale). Non guarda gli altri effetti, se non per i legami con quelli prima. */
export function whyInvalid(effects: EffectSpec[], i: number, kind?: CardDef['kind']): string | null {
  const err = specError(effects[i], kind);
  if (err) {
    const label = TEMPLATES[effects[i].template]?.label;
    const plain = err.replace(/^Effetto \d+: /, '');
    return (label && plain.startsWith(`${label}: `) ? plain.slice(label.length + 2) : plain).replace(/(non è in un rione), quindi «.*$/, '$1').replace(/\. Scegli.*$/, '.').replace(/\.$/, '');
  }
  if (prevMissing(effects, i)) return 'serve un effetto legato con «Se lo fai» a quello prima';
  const roll = rollProblem(effects, i);
  return roll && (roll.startsWith('«se esce') ? 'serve «Lancia un dado» in un effetto prima, legato a questo' : roll.replace(/\.$/, ''));
}

/** Due effetti scattano insieme: stesso momento, stesso innesco e filtro, stesso costo di attivazione. */
export function sameMoment(a: EffectSpec, b: EffectSpec): boolean {
  const en = (e: EffectSpec) => (e.ef && FILTER_N.includes(e.ef) ? (e.en ?? 0) : 0);
  const two = (e: EffectSpec) => (e.ef2 && e.ef2 !== 'none' ? `${e.ef2}=${FILTER_N.includes(e.ef2) ? (e.en2 ?? 0) : 0}=${e.ec2 ?? ''}` : '');
  return (
    (a.on ?? 'arrive') === (b.on ?? 'arrive') &&
    (a.hw ?? '') === (b.hw ?? '') &&
    (a.on !== 'hidden' || hiddenPlace(a) === hiddenPlace(b)) &&
    (a.ef ?? 'none') === (b.ef ?? 'none') &&
    en(a) === en(b) &&
    (a.ec ?? '') === (b.ec ?? '') &&
    two(a) === two(b) &&
    (a.es ?? '') === (b.es ?? '') &&
    (a.ew ?? '') === (b.ew ?? '') &&
    (a.onCost ?? 0) === (b.onCost ?? 0) &&
    !!a.onEach === !!b.onEach &&
    specDelay(a) === specDelay(b) &&
    // A fine turno e a inizio turno ogni effetto legato può avere il suo «una volta per partita».
    ((a.limit ?? '') === (b.limit ?? '') || LIMIT_MOMENTS.includes(a.on ?? '')) &&
    a.after === b.after
  );
}

export function validateCardNumbers(cost: number, presence: number, kind?: CardDef['kind']): string | null {
  if (!Number.isInteger(cost) || cost < 0 || cost > 9) return 'Il Costo va da 0 a 9.';
  if (!Number.isInteger(presence) || presence < -10 || presence > 30) return `L'${W.pres} va da −10 a 30.`;
  if (kind === 'event' && presence !== 0) return `Un Evento non ha ${W.pres}: deve essere 0.`;
  return null;
}

/** Un Evento non è in gioco: «le tue altre carte» sono tutte le tue carte. */
export function eventWording(t: string): string {
  return t
    .replace(/\b(tue|sue) altre carte\b/g, '$1 carte')
    .replace(/\b(tua|sua) altra carta\b/g, '$1 carta')
    .replace(/\b(\d+) altre tue carte\b/g, '$1 tue carte')
    .replace(/\b([Ll]a tua prima|[Ll]'ultima) altra (tua )?carta\b/g, '$1 $2carta')
    .replace(/\bun'altra tua carta\b/g, 'una tua carta')
    .replace(/\bUn'altra tua carta\b/g, 'Una tua carta')
    // «se hai almeno 2 altre carte dei Bari in gioco»
    .replace(/\b(almeno|al massimo|esattamente|più di|meno di) un'altra carta\b/g, '$1 una carta')
    .replace(/\b((?:almeno|al massimo|esattamente|più di|meno di) \d+) altre carte\b/g, '$1 carte')
    .replace(/\bse non hai altre carte\b/gi, (m) => m.replace('altre ', ''));
}

/** «Quando la giochi»: l'etichetta dell'«All'arrivo» negli Eventi. */
export const EVENT_ARRIVE = 'Quando la giochi';
/** I momenti che un Evento può avere: agisce quando lo giochi, oppure mentre è in mano o nel mazzo. */
export const EVENT_MOMENTS: MomentKey[] = ['arrive', 'hand', 'draw', 'discard', 'hidden', 'gameStart'];
/** Gli effetti «su questa carta» che hanno senso anche in un Evento (le copie). */
const EVENT_SELF_OK = ['copy_self', 'deck_add'];

function eventSpecError(e: EffectSpec, n: number): string | null {
  const m = specMoment(e);
  if (isWhile(e.params)) return `Effetto ${n}: un Evento non resta in gioco, quindi non può avere effetti «a condizione».`;
  if (!EVENT_MOMENTS.includes(m)) return `Effetto ${n}: un Evento non resta in gioco, quindi non può avere «${MOMENTS[m].label}».`;
  if (m === 'arrive' && !EVENT_SELF_OK.includes(e.template) && specText(e).body.includes('questa carta'))
    return `Effetto ${n}: un Evento va negli scarti subito dopo il suo effetto, quindi non può agire su «questa carta».`;
  return null;
}

/** I limiti in più per un Evento: non resta in gioco, quindi niente «Sempre», reazioni, Obiettivi… */
function validateEvent(effects: EffectSpec[]): string | null {
  for (let i = 0; i < effects.length; i++) {
    const err = eventSpecError(effects[i], i + 1);
    if (err) return err;
  }
  if (!effects.some((e) => specMoment(e) === 'arrive')) return `Un Evento ha bisogno di almeno un effetto «${EVENT_ARRIVE}».`;
  return null;
}

// ---------- Compilazione ----------

/** Il testo di un effetto (o di un gruppo legato) per i passi dello svelamento: si calcola solo quando serve. */
type StepText = { label: string; moment: string; body: string };
function stepText(group: EffectSpec[]): () => StepText {
  let t: StepText | null = null;
  return () => {
    if (!t) {
      const x = cardTexts({ effects: group } as CardDef)[0];
      t = { label: x?.label ?? '', moment: x?.moment ?? 'none', body: x?.body ?? '' };
    }
    return t;
  };
}

/** La carta in mano, nel mazzo o appena scartata che agisce: una carta «fantasma» senza rione, con la sua Influenza. */
function offUnit(g: G, side: Side, code: string, hc?: HandCard): Unit {
  const c = g.db.cards[code];
  const u = makeUnit(g, side, -1, code, c?.name ?? code, c?.presence ?? 0);
  if (hc) {
    u.bonus = hc.presMod;
    u.data.hid = hc.hid;
  }
  return u;
}

/** dk: il nome dell'effetto per i conteggi «Ritardo (N)», uguale anche quando il testo si unisce a quello di altre carte. */
function partOf(spec: EffectSpec, groupAct?: ActFn, key = '', txt?: () => StepText, dk = key, group: EffectSpec[] = [spec]): ZoneEffect {
  const t = TEMPLATES[spec.template];
  const secret = group.every((e) => DRAW_ACTIONS.includes(e.template));
  const p = withDefaults(t, spec.params);
  if (t.act) {
    // Mentre si registra lo svelamento ogni effetto diventa un passo: chi lo fa, che cosa dice e se ha fatto qualcosa.
    const shown = (always: boolean, f: ActFn): ActFn =>
      txt ? (g, u, ev) => (g.rt.frames ? fxStep(g, u, { ...txt(), always }, () => f(g, u, ev)) : f(g, u, ev)) : f;
    const plain = groupAct ?? limitWrap(spec, t.act(p), key);
    const on = spec.on ?? 'arrive';
    const wait = specDelay(spec);
    // «Ritardo (N)»: quando il conteggio finisce l'effetto si mostra sempre, anche se non trova niente da fare.
    const due = shown(true, plain);
    const delayed = wait
      ? [
          {
            k: dk,
            n: wait,
            auto: on === 'delay',
            body: () => txt?.().body ?? '',
            // Chi aspetta un lancio di dado usa quel risultato, anche turni dopo.
            run: (g: G, u: Unit, ev?: Ev) => (ROLL_TRIGGERS.includes(on) ? withRoll(g, ev?.amount, () => due(g, u, ev)) : due(g, u, ev)),
          },
        ]
      : undefined;
    if (delayed && on === 'delay') return { delayed };
    /** Una reazione o un'«Attiva» con Ritardo: adesso parte solo il conteggio. */
    const start: ActFn = (g, u, ev) => {
      const at = g.s.turn + wait;
      const run = () => {
        startDelay(g, u, dk, wait, ev);
        log(g, `{0}: parte ${delayLabel(wait)}, scatterà alla fine del turno ${at}.`, [u]);
      };
      if (txt && g.rt.frames) fxStep(g, u, { label: txt().label, moment: 'delay', body: `Parte il conteggio: l'effetto scatterà alla fine del turno ${at}.`, always: false }, run);
      else run();
    };
    const act = wait ? start : shown(on === 'arrive' || on === 'activate', plain);
    switch (on) {
      case 'arrive':
        return { arrive: (g, u) => act(g, u) };
      case 'endTurn':
        return { endTurn: (g, u) => act(g, u) };
      case 'nextEnd':
        // Una volta sola: alla fine del turno dopo quello in cui è arrivata.
        return { endTurn: (g, u) => (g.s.turn === u.arrivedTurn + 1 ? act(g, u) : undefined) };
      case 'startTurn':
        return { startTurn: (g, u) => act(g, u) };
      case 'gameEnd':
        return { gameEnd: (g, u) => act(g, u) };
      case 'gameStart':
        // La carta è ancora nel mazzo: agisce come una carta «fantasma» senza rione, senza scrivere nel
        // registro (l'avversario non deve sapere che carte hai nel mazzo).
        return {
          gameStart: (g, side, code) => {
            const ghost = makeUnit(g, side, -1, code, g.db.cards[code]?.name ?? code, 0);
            ghost.data.gs = 1;
            const quiet = g.rt.quiet;
            g.rt.quiet = true;
            try {
              act(g, ghost);
            } finally {
              g.rt.quiet = quiet;
            }
          },
        };
      case 'draw':
        // La carta è appena arrivata in mano: agisce come una carta «fantasma» senza rione, senza scrivere
        // nel registro (l'avversario non deve sapere che carta hai pescato).
        return {
          drawn: (g, side, hc) => {
            if ((g.rt.drawDepth ?? 0) >= 3) return;
            const ghost = offUnit(g, side, hc.code, hc);
            const quiet = g.rt.quiet;
            // Chi cambia il tabellone si mostra a tutti; chi tocca solo mani, mazzi e Dadi resta segreto.
            if (secret) g.rt.quiet = true;
            g.rt.drawDepth = (g.rt.drawDepth ?? 0) + 1;
            try {
              act(g, ghost);
            } finally {
              g.rt.quiet = quiet;
              g.rt.drawDepth = (g.rt.drawDepth ?? 1) - 1;
            }
          },
        };
      case 'discard':
        // La carta è negli scarti (già a faccia in su): agisce come una carta «fantasma» senza rione.
        return {
          discarded: (g, side, code) => {
            if ((g.rt.discardDepth ?? 0) >= 3) return;
            const ghost = offUnit(g, side, code);
            g.rt.discardDepth = (g.rt.discardDepth ?? 0) + 1;
            try {
              act(g, ghost);
            } finally {
              g.rt.discardDepth = (g.rt.discardDepth ?? 1) - 1;
            }
          },
        };
      case 'hidden': {
        const when = spec.hw ?? 'turn_end';
        const place = hiddenPlace(spec);
        const ef = HIDDEN_CARD.includes(when) && spec.ef && spec.ef !== 'none' ? efKey(spec) : '';
        return {
          hidden: (g, side, code, where, ev, ref) => {
            if ((place !== 'both' && place !== where) || (g.rt.hiddenDepth ?? 0) >= 2) return;
            if (!hiddenTest(when, g, side, code, where, ev, ref.hc, ref.index)) return;
            const ghost = offUnit(g, side, code, ref.hc);
            if (where === 'deck') ghost.data.gs = 1;
            if (ef && !evPasses(g, ev, ef, spec.en ?? 0, ghost)) return;
            const sd = g.s.sides[side];
            if (spec.limit) {
              const last = sd.offLim?.[`${code}:${key}`];
              if (!limitFree(last, spec.limit, g.s.turn)) return;
              (sd.offLim ??= {})[`${code}:${key}`] = limitMark(last, spec.limit, g.s.turn);
            }
            const quiet = g.rt.quiet;
            if (secret) g.rt.quiet = true;
            g.rt.hiddenDepth = (g.rt.hiddenDepth ?? 0) + 1;
            try {
              act(g, ghost, ev);
            } finally {
              g.rt.quiet = quiet;
              g.rt.hiddenDepth = (g.rt.hiddenDepth ?? 1) - 1;
            }
          },
        };
      }
      case 'activate': {
        // Con una condizione si può attivare solo quando è vera (niente Dadi spesi a vuoto).
        // Con Ritardo la condizione si guarda quando l'effetto scatta.
        // Un effetto «finché…» si può dare anche prima che la condizione sia vera.
        const k = !wait && !isWhile(p) && t.params.some((d) => d.key === 'cond') ? condKey(p) : '';
        return {
          ...(delayed ? { delayed } : {}),
          activate: (g, u) => act(g, u),
          activateCost: spec.onCost ?? 0,
          activateEachTurn: !!spec.onEach,
          ...(k && k !== 'always' ? { canActivate: (g: G, u: Unit) => cond(g, u, k) } : {}),
        };
      }
      default: {
        const trig = TRIGGERS.find((x) => x.v === on)!;
        const ef = trig.filterable && spec.ef && spec.ef !== 'none' ? efKey(spec) : '';
        const en = spec.en ?? 0;
        const lim = spec.limit;
        const k = `lim${key}`;
        // «Migliora ogni N volte»: la carta conta quante volte è scattata e il numero principale cresce.
        const grow = !groupAct && spec.grow ? spec.grow : 0;
        const ak = grow ? amountKey(t) : undefined;
        const gk = `grow${key}`;
        const react = (g: G, u: Unit, ev: Ev) => {
          if (!trig.test(g, u, ev) || !trigFits(trig, u, ev, spec.es, spec.ew) || (ef && !evPasses(g, ev, ef, en, u))) return;
          // «Una volta per turno / per partita»: la carta ricorda quando è scattata.
          if (lim) {
            const last = u.data[k];
            if (!limitFree(last, lim, g.s.turn)) return;
            u.data[k] = limitMark(last, lim, g.s.turn);
          }
          if (ak) {
            const fired = u.data[gk] ?? 0;
            u.data[gk] = fired + 1;
            const bonus = Math.floor(fired / grow);
            if (bonus > 0) return shown(false, t.act!({ ...p, [ak]: Number(p[ak] ?? 0) + bonus }))(g, u, ev);
          }
          act(g, u, ev);
        };
        // Chi reagisce a un lancio usa quel risultato, anche se nel frattempo un'altra carta ha lanciato un dado.
        return { ...(delayed ? { delayed } : {}), react: ROLL_TRIGGERS.includes(on) ? (g, u, ev) => withRoll(g, ev.amount, () => react(g, u, ev)) : react };
      }
    }
  }
  return t.build!(p);
}

/** Fa qualcosa con un risultato del dado (o nessuno), poi rimette quello di prima. */
function withRoll(g: G, roll: number | undefined, run: () => void) {
  const saved = g.rt.roll;
  g.rt.roll = roll;
  try {
    run();
  } finally {
    g.rt.roll = saved;
  }
}

type UnitHook = (g: G, u: Unit, ...rest: never[]) => unknown;

/** Mentre un effetto si svolge, «chi agisce» è la sua carta: così si sa chi ha eliminato, creato o toccato le altre. */
function withActor(part: ZoneEffect): ZoneEffect {
  const out: ZoneEffect = { ...part };
  const set = out as Record<string, unknown>;
  for (const k of ['arrive', 'endTurn', 'startTurn', 'activate', 'react', 'gameEnd', 'onObjective'] as const) {
    const f = part[k] as ((...a: unknown[]) => unknown) | undefined;
    if (f) set[k] = (g: G, u: Unit, ...rest: unknown[]) => asActor(g, u, () => f(g, u, ...rest));
  }
  // Gli effetti di una carta che non è in gioco (in mano, nel mazzo, appena scartata).
  const away = (code: string) => ({ uid: -2, code });
  const { gameStart, drawn, hidden, discarded, objective } = part;
  if (gameStart) out.gameStart = (g, side, code) => asActor(g, away(code), () => gameStart(g, side, code));
  if (drawn) out.drawn = (g, side, hc) => asActor(g, away(hc.code), () => drawn(g, side, hc));
  if (hidden) out.hidden = (g, side, code, where, ev, ref) => asActor(g, away(code), () => hidden(g, side, code, where, ev, ref));
  if (discarded) out.discarded = (g, side, code, from) => asActor(g, away(code), () => discarded(g, side, code, from));
  if (objective) out.objective = { ...objective, reward: (g, side, code, unit) => asActor(g, unit ?? away(code), () => objective.reward(g, side, code, unit)) };
  if (part.delayed) out.delayed = part.delayed.map((d) => ({ ...d, run: (g, u, ev) => asActor(g, u, () => d.run(g, u, ev)) }));
  return out;
}

/** «Solo dopo l'obiettivo»: ogni parte dell'effetto agisce solo se l'obiettivo della carta è compiuto. */
function gate(part: ZoneEffect): ZoneEffect {
  const ok = (g: G, u: Unit) => objDone(g, u.side, u.code);
  const okSide = (g: G, side: Side, code: string) => objDone(g, side, code);
  const out: ZoneEffect & { flagsAfter?: boolean } = { ...part };
  const unitHooks = ['arrive', 'ongoing', 'endTurn', 'startTurn', 'activate', 'react', 'gameEnd', 'zoneBonus', 'zoneScale', 'zoneRule', 'hides', 'tieBreak', 'guardLoss', 'guard', 'playRule', 'blocksEnter', 'pins', 'grantsMove', 'stopsArrive', 'firstHere', 'playLimit', 'freePlay', 'anchors', 'forces', 'affinity'] as const;
  for (const k of unitHooks) {
    const f = part[k] as UnitHook | undefined;
    if (!f) continue;
    const fallback = k === 'guardLoss' ? (_g: G, _u: Unit, _t: Unit, d: number) => d : undefined;
    (out as Record<string, unknown>)[k] = (g: G, u: Unit, ...rest: unknown[]) => {
      if (ok(g, u)) return (f as (...a: unknown[]) => unknown)(g, u, ...rest);
      return fallback ? (fallback as (...a: unknown[]) => unknown)(g, u, ...rest) : k === 'tieBreak' ? null : ['guard', 'hides', 'blocksEnter', 'pins', 'grantsMove', 'stopsArrive', 'firstHere', 'freePlay', 'anchors'].includes(k) ? false : undefined;
    };
  }
  if (part.canActivate) {
    const f = part.canActivate;
    out.canActivate = (g, u) => ok(g, u) && f(g, u);
  } else if (part.activate) out.canActivate = (g, u) => ok(g, u);
  // «Ritardo (N)» dopo l'obiettivo: si comincia a contare da quando è compiuto.
  if (part.delayed) out.delayed = part.delayed.map((d) => ({ ...d, ready: ok }));
  if (part.arrive) {
    const f = part.arrive;
    out.onObjective = (g, u) => f(g, u);
  }
  if (part.handCost) {
    const f = part.handCost;
    out.handCost = (g, side, hc) => (okSide(g, side, hc.code) ? f(g, side, hc) : 0);
  }
  if (part.playSelf) {
    const f = part.playSelf;
    out.playSelf = (g, side, zone, code) => (okSide(g, side, code) ? f(g, side, zone, code) : true);
  }
  if (part.hidden) {
    const f = part.hidden;
    out.hidden = (g, side, code, where, ev, ref) => (okSide(g, side, code) ? f(g, side, code, where, ev, ref) : undefined);
  }
  if (part.drawn) {
    const f = part.drawn;
    out.drawn = (g, side, hc) => (okSide(g, side, hc.code) ? f(g, side, hc) : undefined);
  }
  if (part.discarded) {
    const f = part.discarded;
    out.discarded = (g, side, code, from) => (okSide(g, side, code) ? f(g, side, code, from) : undefined);
  }
  if (part.gameStart) {
    const f = part.gameStart;
    out.gameStart = (g, side, code) => (okSide(g, side, code) ? f(g, side, code) : undefined);
  }
  if (part.hidden) {
    const f = part.hidden;
    out.hidden = (g, side, code, where, ev, ref) => (okSide(g, side, code) ? f(g, side, code, where, ev, ref) : undefined);
  }
  if (part.nullifies || part.capOpponents !== undefined || part.doublesOngoing || part.doublesArrive || part.movable || part.fixed || part.splitTotal || part.amplify || part.handLock || part.survive || part.standIn || part.untouchable) out.flagsAfter = true;
  return out;
}

/** Una parte con il testo da cui viene (serve a unire un effetto raddoppiato con il suo originale). */
type Part = ZoneEffect & { from?: string };

function merge(parts: Part[]): ZoneEffect {
  const fx: ZoneEffect & { flagsAfter?: boolean } = {};
  const all = <K extends keyof ZoneEffect>(k: K) => parts.map((p) => p[k]).filter((f) => f !== undefined) as NonNullable<ZoneEffect[K]>[];

  const seq = <K extends 'arrive' | 'ongoing' | 'endTurn' | 'startTurn' | 'react' | 'gameStart' | 'drawn' | 'hidden' | 'gameEnd' | 'discarded' | 'onObjective' | 'zoneBonus' | 'zoneScale' | 'zoneRule'>(k: K) => {
    const fns = all(k) as ((...a: unknown[]) => void)[];
    if (fns.length === 1) (fx as Record<string, unknown>)[k] = fns[0];
    else if (fns.length > 1)
      (fx as Record<string, unknown>)[k] = (...a: unknown[]) => {
        for (const f of fns) f(...a);
      };
  };
  (['arrive', 'ongoing', 'endTurn', 'startTurn', 'react', 'gameStart', 'drawn', 'hidden', 'gameEnd', 'discarded', 'onObjective', 'zoneBonus', 'zoneScale', 'zoneRule'] as const).forEach(seq);

  const act = parts.find((p) => p.activate);
  if (act) {
    // Un effetto raddoppiato: l'«Attiva» e la sua copia scattano insieme.
    const twin = parts.find((p) => p !== act && p.dup && p.activate && p.from === act.from);
    fx.activate = twin
      ? (g, u) => {
          act.activate!(g, u);
          if (g.s.units.includes(u)) twin.activate!(g, u);
        }
      : act.activate;
    fx.activateCost = act.activateCost;
    fx.activateEachTurn = act.activateEachTurn;
    fx.canActivate = act.canActivate;
  }
  const delayed = all('delayed');
  if (delayed.length) fx.delayed = delayed.flat();
  // Il primo Obiettivo è quello della carta; gli altri (dai testi di altre carte) si completano uno per uno.
  const goals: { from?: string; ob: NonNullable<ZoneEffect['objective']> }[] = [];
  for (const p of parts) {
    if (!p.objective) continue;
    const twin = p.dup ? goals.find((x) => x.from === p.from) : undefined;
    if (!twin) {
      goals.push({ from: p.from, ob: p.objective });
      continue;
    }
    // Un effetto raddoppiato: la ricompensa arriva due volte.
    const [a, b] = [twin.ob, p.objective];
    twin.ob = {
      ...a,
      reward: (g, side, code, unit) => {
        a.reward(g, side, code, unit);
        b.reward(g, side, code, unit);
      },
    };
  }
  if (goals.length) fx.objective = goals[0].ob;
  if (goals.length > 1) fx.moreObjectives = goals.slice(1).map((x) => x.ob);
  const borrows = all('borrows');
  if (borrows.length) fx.borrows = borrows.length === 1 ? borrows[0] : (g, self) => borrows.flatMap((f) => f(g, self));
  const ap = all('autoplay');
  if (ap.length)
    fx.autoplay = (g, side, hc) => {
      for (const f of ap) {
        const m = f(g, side, hc);
        if (m) return m;
      }
      return null;
    };
  const hb = all('handBonus');
  if (hb.length) fx.handBonus = hb.length === 1 ? hb[0] : (g, self, side, hc) => hb.reduce((n, f) => n + f(g, self, side, hc), 0);
  // «Più forte di questa»: l'Influenza all'inizio del momento della carta, per tutti i suoi effetti di quel momento.
  if (parts.some((p) => p.snap)) {
    fx.snap = true;
    for (const k of ['arrive', 'endTurn', 'startTurn'] as const) {
      const f = fx[k];
      if (!f) continue;
      fx[k] = (g: G, u: Unit) => {
        const had = u.data.snapB !== undefined;
        if (!had) {
          u.data.snapB = baseOf(g, u);
          u.data.snapP = presenceOf(g, u);
        }
        try {
          f(g, u);
        } finally {
          if (!had) {
            delete u.data.snapB;
            delete u.data.snapP;
          }
        }
      };
    }
  }

  const playSelf = all('playSelf');
  if (playSelf.length) fx.playSelf = (g, side, zone, code) => playSelf.every((f) => f(g, side, zone, code));
  const handCost = all('handCost');
  if (handCost.length) fx.handCost = (g, side, hc) => handCost.reduce((a, f) => a + f(g, side, hc), 0);
  const guardLoss = all('guardLoss');
  if (guardLoss.length) fx.guardLoss = (g, self, t, d, by) => guardLoss.reduce((acc, f) => (acc < 0 ? f(g, self, t, acc, by) : acc), d);
  const guard = all('guard');
  if (guard.length) fx.guard = (g, self, a, t, by) => guard.some((f) => f(g, self, a, t, by));
  const playRule = all('playRule');
  if (playRule.length)
    fx.playRule = (g, self, side, zone, code, before, hc) => {
      let blocked = false;
      let blocksMoves = false;
      let costDelta = 0;
      let costFloor = false;
      let costCeil = false;
      let any = false;
      for (const f of playRule) {
        const r = f(g, self, side, zone, code, before, hc);
        if (!r) continue;
        any = true;
        if (r.blocked) blocked = true;
        if ((r as { blocksMoves?: boolean }).blocksMoves) blocksMoves = true;
        costDelta += r.costDelta ?? 0;
        if (r.costFloor) costFloor = true;
        if (r.costCeil) costCeil = true;
      }
      return any ? ({ blocked, costDelta, blocksMoves, costFloor, costCeil } as { blocked: boolean; costDelta: number }) : null;
    };
  const blocksEnter = all('blocksEnter');
  if (blocksEnter.length) fx.blocksEnter = (g, self, side, zone) => blocksEnter.some((f) => f(g, self, side, zone));
  const pins = all('pins');
  if (pins.length) fx.pins = (g, self, u) => pins.some((f) => f(g, self, u));
  const grantsMove = all('grantsMove');
  if (grantsMove.length) fx.grantsMove = (g, self, u) => grantsMove.some((f) => f(g, self, u));
  for (const k of ['stopsArrive', 'firstHere', 'freePlay', 'anchors'] as const) {
    const fns = all(k) as ((...a: unknown[]) => boolean)[];
    if (fns.length) (fx as Record<string, unknown>)[k] = (...a: unknown[]) => fns.some((f) => f(...a));
  }
  const playLimit = all('playLimit');
  if (playLimit.length)
    fx.playLimit = (g, self, side) => {
      let m: number | null = null;
      for (const f of playLimit) {
        const r = f(g, self, side);
        if (typeof r === 'number') m = m === null ? r : Math.min(m, r);
      }
      return m;
    };
  const affinity = all('affinity');
  if (affinity.length)
    fx.affinity = (g, self, u) => {
      const r = affinity.map((f) => f(g, self, u));
      return r.includes(0) ? 0 : r.includes(2) ? 2 : undefined;
    };
  const forces = all('forces');
  if (forces.length) fx.forces = (g, self, side) => forces.flatMap((f) => f(g, self, side) ?? []);
  const tieBreak = all('tieBreak');
  if (tieBreak.length)
    fx.tieBreak = (g, self, z) => {
      for (const f of tieBreak) {
        const r = f(g, self, z);
        if (r !== null && r !== undefined) return r;
      }
      return null;
    };
  const hides = all('hides');
  if (hides.length) fx.hides = (g, self, u) => hides.some((f) => f(g, self, u));

  // «Spostabile (se …)»: con una condizione solo se ce l'hanno tutte le sue parti «Spostabile» (basta una vera).
  const movParts = parts.filter((p) => p.movable);
  if (movParts.length && movParts.every((p) => p.movableIf)) {
    const ifs = movParts.map((p) => p.movableIf!);
    fx.movableIf = (g, u) => ifs.some((f) => f(g, u));
  }
  for (const p of parts) {
    if (p.movable) {
      const rank = { once: 1, twice: 2, each: 3 } as const;
      if (!fx.movable || rank[p.movable] > rank[fx.movable]) fx.movable = p.movable;
      else if (p.dup && fx.movable === 'once') fx.movable = 'twice';
    }
    if (p.fixed) fx.fixed = true;
    if (p.freeSelf) fx.freeSelf = true;
    if (p.splitTotal) fx.splitTotal = true;
    if (p.handLock) fx.handLock = true;
    if (p.amplify) fx.amplify = p.amplify;
    if (p.large) fx.large = true;
    if ((p as { flagsAfter?: boolean }).flagsAfter) fx.flagsAfter = true;
  }
  // Le regole fisse: tutte insieme; se una vale solo a una condizione, si tiene anche l'elenco (vedi flagsNow).
  Object.assign(fx, mergeFlags(parts));
  if (parts.some((p) => p.flagIf)) fx.flagParts = parts.map((p) => ({ ok: p.flagIf, is: mergeFlags([p]) })).filter((x) => Object.keys(x.is).length > 0);
  return fx;
}

// ---------- Effetti legati («se lo fai», «altrimenti», «oppure») ----------

/** Lo stato che conta per capire se un effetto «ha fatto qualcosa» (senza registro e sorte). */
function signature(g: G): string {
  const s = g.s;
  return JSON.stringify([s.units, s.sides, s.marks, s.zones, s.threats, s.lastTurn, s.revealed, s.peeked, s.delays]);
}

/** Esegue un'azione e dice se ha cambiato qualcosa e quali carte ha colpito (questa esclusa). */
function traced(g: G, self: Unit, run: () => void): { did: boolean; hits: number; prev: PrevHit[] } {
  const rt = g.rt;
  const before = signature(g);
  const oldTrace = rt.trace;
  const oldDepth = rt.traceDepth;
  const oldSpared = rt.spared;
  const trace: Ev[] = [];
  rt.trace = trace;
  rt.traceDepth = rt.depth;
  rt.spared = false;
  let spared = false;
  try {
    run();
  } finally {
    rt.trace = oldTrace;
    rt.traceDepth = oldDepth;
    spared = rt.spared;
    rt.spared = spared || oldSpared;
  }
  if (oldTrace && oldDepth === rt.depth) oldTrace.push(...trace);
  const units = new Map<number, PrevHit>();
  const prev: PrevHit[] = [];
  for (const e of trace) {
    // Un dado lanciato non colpisce nessuna carta.
    if (e.type === 'rolled') continue;
    if (e.unit) {
      if (e.unit.uid === self.uid) continue;
      const old = units.get(e.unit.uid);
      // Una carta colpita più volte conta una volta; se alla fine è stata eliminata, conta come eliminata.
      if (old) {
        if (e.type === 'eliminated') Object.assign(old, { how: 'eliminated', pres: e.pres });
        continue;
      }
      const h: PrevHit = { uid: e.unit.uid, code: e.unit.code ?? '', side: e.unit.side, how: e.type, pres: e.pres, zone: e.unit.zone };
      units.set(e.unit.uid, h);
      prev.push(h);
    } else if (e.code) prev.push({ code: e.code, side: e.side, how: e.type, pres: e.pres });
  }
  // Una carta che si è salvata dall'eliminazione cambia, ma per chi la voleva eliminare non è successo niente.
  return { did: trace.length > 0 || (!spared && signature(g) !== before), hits: prev.length, prev };
}

/** L'evento rifatto sulla copia della partita (per le simulazioni del bot): niente oggetti dell'originale. */
function evOn(g2: G, ev?: Ev): Ev | undefined {
  if (!ev?.unit) return ev;
  return { ...ev, unit: findUnit(g2, ev.unit.uid) ?? structuredClone(ev.unit) };
}

/** Un gruppo di effetti legati diventa una sola azione: «A. Se lo fai, B. Altrimenti, C.» o «Scegli: A; oppure B». */
/**
 * «Una volta per turno / per partita» per un effetto che non è una reazione («A fine turno», «A inizio turno»):
 * conta come usato solo se ha fatto qualcosa (così una condizione falsa non lo consuma).
 */
function limitWrap(spec: EffectSpec, act: ActFn, key: string): ActFn {
  const lim = spec.limit;
  if (!lim || !LIMIT_MOMENTS.includes(spec.on ?? '')) return act;
  const k = `lim${key}`;
  return (g, u, ev) => {
    const last = u.data[k];
    if (!limitFree(last, lim, g.s.turn)) return;
    if (traced(g, u, () => act(g, u, ev)).did) u.data[k] = limitMark(last, lim, g.s.turn);
  };
}

/** Le azioni che chiedono una scelta o un lancio: il bot, per decidere, prova anche gli effetti legati dopo. */
const LOOK_AHEAD = ['roll', 'pick_card'];

/** Che cosa sa un pezzo del gruppo di quelli prima. */
interface Chain {
  /** Quello prima ha fatto qualcosa. */
  did: boolean;
  /** Era un «se esce…». */
  band: boolean;
  /** L'ultimo effetto che non è un «E anche» è scattato: gli «E anche» dopo di lui scattano con lui… */
  runs: boolean;
  /** …e vedono le stesse carte colpite. */
  prev: PrevHit[];
  hits: number;
}
/** Quello che viene dopo un pezzo del gruppo (per il bot, che prova anche gli effetti legati dopo). */
type After = (g: G, self: Unit, ev?: Ev) => void;

function groupAct(group: EffectSpec[], key = ''): ActFn {
  const acts = group.map((e, i) => {
    const t = TEMPLATES[e.template];
    return limitWrap(e, t.act!(withDefaults(t, e.params)), `${key}m${i}`);
  });
  const labels = group.map((e) => {
    const t = TEMPLATES[e.template];
    return t.text(withDefaults(t, e.params));
  });
  const tree = linkTree(group);
  const alone = group.map((e) => specText({ ...e, link: undefined }).body);
  /** Come si legge un ramo quando chi gioca deve scegliere. */
  const branchLabel = (o: LinkNode[]) => {
    if (o.length === 1 && !isChoice(o[0])) return labels[o[0].at];
    const s = branchText(o, (at, linked) => (linked ? specText(group[at]).body : alone[at]));
    return `${s[0].toUpperCase()}${s.slice(1)}.`;
  };
  const onDie = group.map(usesRoll);
  // Un lancio vale solo per il suo gruppo, tranne quando il gruppo reagisce proprio a un lancio.
  const reactsToRoll = ROLL_TRIGGERS.includes(group[0].on ?? '');

  /** I pezzi di un ramo (o del gruppo) da `from` in poi; after: quello che viene dopo il ramo. */
  const go = (g: G, self: Unit, ev: Ev | undefined, segs: LinkNode[], from: number, at: Chain, after?: After): { did: boolean; hit: boolean } => {
    const c = { ...at };
    const all = { did: false, hit: false };
    for (let n = from; n < segs.length; n++) {
      const seg = segs[n];
      // «Se esce 5 o 6, … Se esce 1, …»: ognuno guarda il dado, non se quello prima ha fatto qualcosa.
      const die = onDie[headOf(seg)] && g.rt.roll !== undefined;
      const also = seg.when === 'also';
      if (!also) {
        c.runs = !(seg.when === 'then' && !c.did && !die) && !(seg.when === 'else' && c.did);
        c.prev = g.rt.prev;
        c.hits = g.rt.hits;
      }
      if (!c.runs) continue;
      // «E anche»: guarda le stesse carte dell'effetto a cui si aggiunge.
      const done = { prev: g.rt.prev, hits: g.rt.hits };
      if (also) {
        g.rt.prev = c.prev;
        g.rt.hits = c.hits;
      }
      const next: After = (g2, u2, e2) => {
        go(g2, u2, e2, segs, n + 1, { ...c, did: true, band: false }, after);
        after?.(g2, u2, e2);
      };
      const fresh = (g2: G): Chain => ({ did: false, band: false, runs: false, prev: g2.rt.prev, hits: g2.rt.hits });
      let leaf = isChoice(seg) ? -1 : seg.at;
      if (isChoice(seg)) {
        const { opts, how } = seg;
        // A caso, oppure a giro: al turno 1 il primo, al turno 2 il secondo… e poi da capo.
        let k = 0;
        if (how === 'rand') k = Math.floor(rand(g) * opts.length);
        else if (how === 'turn') k = (((g.s.turn - 1) % opts.length) + opts.length) % opts.length;
        else {
          // «L'avversario sceglie»: decide lui, e il testo parla ancora a chi ha giocato la carta.
          const who = how === 'orf' ? other(self.side) : self.side;
          const title = how === 'orf' ? `${self.name}: scegli tu che cosa fa (è una carta dell'avversario: «tu» è lui)` : `${self.name}: quale effetto?`;
          const idx = g.decide[who](g, who, { title, options: opts.map((o) => ({ label: branchLabel(o) })), optional: false }, (g2, i) => {
            const u2 = findUnit(g2, self.uid) ?? structuredClone(self);
            const only = opts[i].length === 1 ? opts[i][0] : null;
            if (only && !isChoice(only)) acts[only.at](g2, u2, evOn(g2, ev));
            else go(g2, u2, evOn(g2, ev), opts[i], 0, fresh(g2));
          });
          k = Math.max(0, Math.min(opts.length - 1, idx));
        }
        const way = opts[k];
        if (way.length === 1 && !isChoice(way[0])) leaf = way[0].at;
        else {
          // Un ramo con più passi: «peschi 2 carte (e anche: ne scarti una)».
          const r = go(g, self, ev, way, 0, fresh(g), next);
          c.did = r.did || ((also || (die && c.band)) && c.did);
          c.band = die;
          if (!r.hit && also) {
            g.rt.hits = done.hits;
            g.rt.prev = done.prev;
          }
          all.did ||= r.did;
          all.hit ||= r.hit;
          continue;
        }
      }
      const rest = g.rt.rest;
      if (LOOK_AHEAD.includes(group[leaf].template))
        g.rt.rest = (g2, prev) => {
          g2.rt.prev = prev ?? g.rt.prev;
          g2.rt.hits = prev ? prev.length : g.rt.hits;
          next(g2, findUnit(g2, self.uid) ?? structuredClone(self), evOn(g2, ev));
        };
      let r: ReturnType<typeof traced>;
      try {
        r = traced(g, self, () => acts[leaf](g, self, ev));
      } finally {
        g.rt.rest = rest;
      }
      all.did ||= r.did;
      all.hit ||= r.prev.length > 0;
      // Un «Altrimenti» dopo più «se esce…» vale solo se non ne è scattato nessuno.
      c.did = r.did || ((also || (die && c.band)) && c.did);
      c.band = die;
      // Un effetto che non colpisce altre carte (per esempio dà Influenza a questa) lascia «la carta colpita» di prima.
      if (r.prev.length) {
        g.rt.hits = r.hits;
        g.rt.prev = r.prev;
      } else if (also) {
        g.rt.hits = done.hits;
        g.rt.prev = done.prev;
      }
    }
    return all;
  };
  return (g, self, ev) => {
    const saved = g.rt.hits;
    const savedPrev = g.rt.prev;
    try {
      withRoll(g, reactsToRoll ? g.rt.roll : undefined, () => go(g, self, ev, tree, 0, { did: false, band: false, runs: false, prev: savedPrev, hits: saved }));
    } finally {
      g.rt.hits = saved;
      g.rt.prev = savedPrev;
    }
  };
}

/** Le parti di una carta: gli effetti legati si compilano insieme a quello prima. */
function compileParts(effects: EffectSpec[], prefix = '', code = prefix): ZoneEffect[] {
  const list = effects.filter((e) => TEMPLATES[e.template]);
  const parts: ZoneEffect[] = [];
  let i = 0;
  while (i < list.length) {
    let j = i + 1;
    const linkable = (k: number) => !!list[k].link && isActionTemplate(list[k].template) && isActionTemplate(list[k - 1].template) && sameMoment(list[k - 1], list[k]);
    while (j < list.length && isActionTemplate(list[i].template) && linkable(j)) j++;
    const group = list.slice(i, j);
    const txt = stepText(group);
    const part = partOf(group[0], group.length > 1 ? groupAct(group, `${prefix}${i}`) : undefined, `${prefix}${i}`, txt, `${code}:${i}`, group);
    // «Più forte di questa»: con l'Influenza che aveva all'inizio del suo momento.
    if (group.some((e) => Object.values(e.params ?? {}).some((v) => v === 'foe_played_stronger' || v === 'foe_new_stronger'))) part.snap = true;
    if (part.canActivate) {
      // «Attiva: nei turni dispari… Altrimenti, nei turni pari…»: si può usare anche quando vale solo il secondo pezzo.
      // «Scegli: A; oppure B»: basta che ne valga una.
      const heads = (n: LinkNode): number[] => (isChoice(n) ? n.opts.flatMap((o) => heads(o[0])) : [n.at]);
      const tree = linkTree(group);
      const keys = tree
        .slice(0, 1 + [...tree.slice(1), { when: 'then' }].findIndex((n) => n.when !== 'else' && n.when !== 'also'))
        .flatMap(heads)
        .map((k) => condKey(withDefaults(TEMPLATES[group[k].template], group[k].params)));
      if (keys.length > 1) part.canActivate = (g, u) => keys.some((k) => !k || k === 'always' || cond(g, u, k));
    }
    parts.push(withActor(group[0].after === 'objective' ? gate(part) : part));
    i = j;
  }
  return parts;
}

export function compileEffects(effects: EffectSpec[], code = ''): ZoneEffect {
  return merge(compileParts(effects, '', code));
}

/** Il database di una partita: catalogo (copiato) + effetti compilati. */
export function buildDb(cards: CardDef[] | Record<string, CardDef>, threats: Threat[]): Db {
  const list = Array.isArray(cards) ? cards : Object.values(cards);
  rememberCardNames(list);
  rememberThreatNames(threats);
  const threatFx: Record<string, ThreatFx> = {};
  for (const t of threats) {
    const tf = compileThreat(t);
    if (tf) threatFx[t.id] = tf;
  }
  const map: Record<string, CardDef> = {};
  const fx: Record<string, ZoneEffect> = {};
  for (const c of list) {
    map[c.code] = c;
    fx[c.code] = compileEffects(c.effects, c.code);
  }
  // Carte con un testo copiato: il loro testo più quello delle altre (gli «Attiva» e gli Obiettivi restano quelli della prima).
  // Ogni carta tiene i suoi legami: l'effetto copiato non si lega all'ultimo effetto della carta che copia.
  // Con un prefisso solo una parte del testo (PART_OF); «D:…» è un testo che la carta ha già, una seconda volta.
  const partsOf = (key: string): Part[] => {
    const dup = key.startsWith('D:');
    const from = dup ? key.slice(2) : key;
    const m = /^([A-Z]):(.*)$/.exec(from);
    const list = map[m ? m[2] : from]?.effects ?? [];
    return compileParts(m && PART_OF[m[1]] ? list.filter(PART_OF[m[1]]) : list, key).map((p) => ({ ...p, from, ...(dup ? { dup } : {}) }));
  };
  const combo = (codes: string[]) => merge(codes.flatMap(partsOf));
  const hidden = new Set(Object.keys(fx).filter((code) => fx[code].hidden));
  const untouchable = new Set(Object.keys(fx).filter((code) => fx[code].untouchable));
  const run = (g: G, self: Unit, c: { tid: string; p: Record<string, unknown> }) => {
    // «Quando giochi la carta colpita, questa carta rifà il suo «All'arrivo»»: la fa la carta di prima, se è ancora in gioco.
    if (c.tid === '@arrive') {
      const src = findUnit(g, Number(c.p.src));
      const fx = src && g.s.units.includes(src) ? fxOf(g, src) : null;
      if (!src || !fx?.arrive) return;
      log(g, "{0} rifà il suo «All'arrivo».", [src]);
      fx.arrive(g, src);
      return;
    }
    asActor(g, self, () => TEMPLATES[c.tid]?.act?.(c.p as P)(g, self));
  };
  const zoneRules = Object.values(fx).some((f) => f.zoneRule) || Object.values(threatFx).some((f) => f?.rules);
  const leadWatch = Object.values(map).some((c) => c.effects.some((e) => LEAD_TRIGGERS.includes(e.on ?? '')));
  const goalWatch = Object.values(map).some((c) => c.effects.some((e) => GOAL_TRIGGERS.includes(e.on ?? '')));
  const handSwap = Object.values(map).some((c) => c.effects.some((e) => e.template === 'swap_hands'));
  return { cards: map, fx, threats, threatFx, combo, hidden, untouchable, cond, run, ...(zoneRules ? { zoneRules } : {}), ...(handSwap ? { handSwap } : {}), ...(leadWatch ? { leadWatch } : {}), ...(goalWatch ? { goalWatch } : {}) };
}
