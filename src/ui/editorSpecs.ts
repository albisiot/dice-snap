// Gli effetti come li mostra l'EDITOR (tutti i campi, anche quelli non usati) e come si salvano (EffectSpec).
import { CARDS } from '../data/catalog';
import { EVENT_MOMENTS, EVENT_NEVER, LIMIT_MOMENTS, LIMIT_TEXT, canDelay, fitParams, specDelay, specMoment, whyInvalid, withDefaults } from '../engine/effects/compile';
import { CARD_FILTERS, FILTER_N, type P } from '../engine/effects/helpers';
import { linkInfo } from '../engine/effects/links';
import { GS_ACTIONS, HIDDEN_CARD, OFF_MOMENTS, OFF_NEVER, OFF_ZONES, TEMPLATE_LIST, TEMPLATES, TRIGGERS, amountKey, type MomentKey, type TemplateDef } from '../engine/effects/templates';
import type { CardDef, EffectSpec } from '../engine/types';

export interface EditEffect {
  /** Per ritrovarlo quando si sposta o si annulla una modifica. */
  id: number;
  moment: MomentKey;
  template: string;
  params: P;
  trigger: string;
  onCost: number;
  onEach: boolean;
  after: boolean;
  /** I due filtri sulla carta dell'innesco (reazioni e «Dalla mano o dal mazzo»): quale, il suo numero, la sua carta. */
  ef: string;
  en: number;
  ec: string;
  ef2: string;
  en2: number;
  ec2: string;
  /** «Dalla mano o dal mazzo»: quando scatta e dove deve stare questa carta. */
  hw: string;
  hp: string;
  /** Reazioni a una carta: di chi ('any', 'own', 'foe') e dove ('any', 'here', 'else', 'near'). */
  es: string;
  ew: string;
  /** Legame con l'effetto prima: 'none', 'then', 'else', 'or'… */
  link: string;
  /** Fin dove arriva il legame: '' (quello di partenza), 'one', 'all' o 'in' (vedi effects/links.ts). */
  lk: string;
  /** 'none', 'turn' (una volta per turno), 'game' (una volta per partita). */
  limit: string;
  /** Per le reazioni: 0, oppure ogni quante volte il numero principale cresce di 1. */
  grow: number;
  /** «Ritardo (N)»: i turni interi da aspettare; 0 = subito (reazioni e «Attiva»). */
  delay: number;
}

export const MOMENT_ORDER: MomentKey[] = ['arrive', 'ongoing', 'endTurn', 'nextEnd', 'delay', 'startTurn', 'react', 'activate', 'objective', 'gameStart', 'hand', 'discard', 'draw', 'hidden', 'gameEnd'];
const ACTION_MOMENTS: MomentKey[] = ['arrive', 'endTurn', 'nextEnd', 'delay', 'startTurn', 'gameEnd', 'activate', 'react'];

let lastId = 0;
const newId = () => ++lastId;

/** I modelli che si possono scegliere in un momento. */
export function templatesFor(m: MomentKey, kind?: CardDef['kind']): TemplateDef[] {
  const ok = (t: TemplateDef) => {
    if (t.moment === m && !t.act) return true;
    if (!t.act) return false;
    // A inizio partita nessuna carta è in gioco: solo le azioni su mano, mazzi, Dadi e Imprevisti.
    if (m === 'gameStart') return GS_ACTIONS.includes(t.id);
    // Fuori dal tabellone: tutte, tranne quelle che hanno bisogno di questa carta in gioco.
    if (OFF_MOMENTS.includes(m)) return !OFF_NEVER.includes(t.id) || OFF_ZONES.includes(t.id);
    return ACTION_MOMENTS.includes(m) && !(kind === 'event' && EVENT_NEVER.includes(t.id));
  };
  return TEMPLATE_LIST.filter(ok);
}

/** Le azioni che in questo momento non ci sono, con il primo momento dove si trovano: scegliendole si cambia anche il momento. */
export function templatesElsewhere(m: MomentKey, kind?: CardDef['kind']): { t: TemplateDef; moment: MomentKey }[] {
  const seen = new Set(templatesFor(m, kind).map((t) => t.id));
  const out: { t: TemplateDef; moment: MomentKey }[] = [];
  for (const k of MOMENT_ORDER) {
    if (k === m || (kind === 'event' && !EVENT_MOMENTS.includes(k))) continue;
    for (const t of templatesFor(k, kind)) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      out.push({ t, moment: k });
    }
  }
  return out;
}

export function fromSpec(spec: EffectSpec): EditEffect {
  const t = TEMPLATES[spec.template];
  const moment = specMoment(spec);
  return {
    id: newId(),
    moment,
    template: spec.template,
    params: t ? withDefaults(t, spec.params) : {},
    trigger: moment === 'react' && spec.on ? spec.on : TRIGGERS[0].v,
    onCost: spec.onCost ?? 0,
    onEach: !!spec.onEach,
    after: spec.after === 'objective',
    ef: spec.ef ?? 'none',
    en: spec.en ?? 3,
    ec: spec.ec ?? CARDS[0].code,
    ef2: spec.ef2 ?? 'none',
    en2: spec.en2 ?? 3,
    ec2: spec.ec2 ?? CARDS[0].code,
    hw: spec.hw ?? 'own_play',
    hp: spec.hp ?? 'both',
    es: spec.es ?? 'any',
    ew: spec.ew ?? 'any',
    link: spec.link ?? 'none',
    lk: spec.lk ?? '',
    limit: spec.limit ?? 'none',
    grow: spec.grow ?? 0,
    delay: specDelay(spec),
  };
}

/** L'effetto ha una carta dell'innesco da filtrare? */
export const canFilter = (ed: Pick<EditEffect, 'moment' | 'trigger' | 'hw' | 'template'>): boolean =>
  !!TEMPLATES[ed.template]?.act && (ed.moment === 'react' ? !!TRIGGERS.find((tr) => tr.v === ed.trigger)?.filterable : ed.moment === 'hidden' && HIDDEN_CARD.includes(ed.hw));

function toSpec(ed: EditEffect): EffectSpec {
  const t = TEMPLATES[ed.template];
  const spec: EffectSpec = { template: ed.template, params: { ...ed.params } };
  // Senza la prima condizione la seconda non conta: non resta salvata nascosta.
  if (spec.params.cond === 'always' && spec.params.cond2 !== undefined) spec.params.cond2 = 'always';
  if (t?.act && ed.moment !== 'arrive') {
    spec.on = ed.moment === 'react' ? ed.trigger : ed.moment;
    if (ed.moment === 'hidden') {
      spec.hw = ed.hw;
      spec.hp = ed.hp;
    }
    if (canFilter(ed) && ed.ef !== 'none') {
      spec.ef = ed.ef;
      if (FILTER_N.includes(ed.ef)) spec.en = ed.en;
      if (CARD_FILTERS.includes(ed.ef)) spec.ec = ed.ec;
      if (ed.ef2 !== 'none') {
        spec.ef2 = ed.ef2;
        if (FILTER_N.includes(ed.ef2)) spec.en2 = ed.en2;
        if (CARD_FILTERS.includes(ed.ef2)) spec.ec2 = ed.ec2;
      }
    }
    if (ed.moment === 'react') {
      const trig = TRIGGERS.find((tr) => tr.v === ed.trigger);
      if (trig?.sides && ed.es !== 'any') spec.es = ed.es as EffectSpec['es'];
      if (trig?.at && ed.ew !== 'any') spec.ew = ed.ew as EffectSpec['ew'];
    }
    if (canLimit(ed.moment) && LIMIT_TEXT[ed.limit]) spec.limit = ed.limit as EffectSpec['limit'];
    if (ed.moment === 'delay') spec.delay = Math.max(1, ed.delay);
    else if (canDelay(spec.on) && ed.delay > 0) spec.delay = ed.delay;
    if (ed.moment === 'react' && ed.grow > 0 && !spec.delay && amountKey(t)) spec.grow = ed.grow;
    if (ed.moment === 'activate') {
      spec.onCost = ed.onCost;
      if (ed.onEach) spec.onEach = true;
    }
  }
  if (ed.after) spec.after = 'objective';
  return spec;
}

/** I momenti con «Quante volte» (una volta per turno o per partita). */
export const canLimit = (m: MomentKey): boolean => m === 'react' || m === 'hidden' || LIMIT_MOMENTS.includes(m);

/** I campi che dicono quando scatta un effetto: chi è legato li prende da quello prima. */
const MOMENT_KEYS = ['on', 'hw', 'hp', 'ef', 'en', 'ec', 'ef2', 'en2', 'ec2', 'es', 'ew', 'onCost', 'onEach', 'after', 'limit', 'delay'] as const;

/** Un effetto legato scatta con quello prima: ne copia momento, innesco, filtro e costo di attivazione. */
export function toSpecs(effects: EditEffect[]): EffectSpec[] {
  const out: EffectSpec[] = [];
  effects.forEach((ed, i) => {
    const spec = toSpec(ed);
    const prev = out[i - 1];
    if (i > 0 && ed.link !== 'none' && prev && TEMPLATES[ed.template]?.act) {
      for (const k of MOMENT_KEYS) delete spec[k];
      delete spec.grow;
      for (const k of MOMENT_KEYS) if (prev[k] !== undefined) (spec as unknown as Record<string, unknown>)[k] = prev[k];
      // A fine turno e a inizio turno ogni effetto legato ha il suo «Quante volte».
      if (LIMIT_MOMENTS.includes(prev.on ?? '')) {
        if (LIMIT_TEXT[ed.limit]) spec.limit = ed.limit as EffectSpec['limit'];
        else delete spec.limit;
      }
      spec.link = ed.link as EffectSpec['link'];
      // Il «fin dove» resta solo se qui si può scegliere (spostando gli effetti può non servire più).
      const { scope } = linkInfo([...out, spec], i);
      if (scope === 'alt' ? ed.lk === 'one' || ed.lk === 'all' : scope === 'step' && ed.lk === 'in') spec.lk = ed.lk as EffectSpec['lk'];
    }
    out.push(spec);
  });
  return out;
}

export const isLinked = (effects: EditEffect[], i: number) => i > 0 && effects[i].link !== 'none' && !!TEMPLATES[effects[i - 1].template]?.act;

/** Se le scelte dell'effetto i non valgono in quel momento o in un Evento («questa carta»…), prende le prime che valgono. */
export function fitEffect(effects: EditEffect[], i: number, kind?: CardDef['kind']): EditEffect[] {
  // Regole «Sempre» e azioni che un Evento non può avere: nessuna scelta le rende valide, inutile provarle tutte.
  if (!TEMPLATES[effects[i].template]?.act || (kind === 'event' && EVENT_NEVER.includes(effects[i].template))) return effects;
  const spec = toSpecs(effects)[i];
  const fit = fitParams(spec, kind);
  return fit === spec ? effects : effects.map((e, k) => (k === i ? { ...e, params: withDefaults(TEMPLATES[e.template], fit.params) } : e));
}

/** Perché con questa modifica l'effetto i non varrebbe (null: vale). Serve a spegnere le scelte che verrebbero rifiutate. */
export const whyNot = (effects: EditEffect[], i: number, patch: Partial<EditEffect>, kind?: CardDef['kind']): string | null =>
  whyInvalid(toSpecs(effects.map((e, k) => (k === i ? { ...e, ...patch } : e))), i, kind);

/** Gli effetti di una bozza salvata nel browser (può essere di una versione precedente): quelli che non si leggono si saltano. */
export function reviveEffects(list: unknown): EditEffect[] {
  if (!Array.isArray(list)) return [];
  return list.flatMap((x: unknown) => {
    const e = x as Partial<EditEffect> | null;
    const t = e && typeof e.template === 'string' && Object.hasOwn(TEMPLATES, e.template) ? TEMPLATES[e.template] : undefined;
    if (!e || !t || !MOMENT_ORDER.includes(e.moment as MomentKey)) return [];
    const base = fromSpec({ template: t.id, params: {} });
    const same = Object.fromEntries(Object.entries(base).filter(([k]) => typeof e[k as keyof EditEffect] === typeof base[k as keyof EditEffect]).map(([k]) => [k, e[k as keyof EditEffect]]));
    return [{ ...base, ...same, id: base.id, params: withDefaults(t, (e.params ?? {}) as P) }];
  });
}

/** Aggiunge in fondo un effetto nuovo, già valido. */
export function addEffect(effects: EditEffect[], kind?: CardDef['kind']): EditEffect[] {
  return fitEffect([...effects, fromSpec({ template: 'give', params: {} })], effects.length, kind);
}

/** Copia l'effetto i subito dopo di lui. */
export function duplicateEffect(effects: EditEffect[], i: number): EditEffect[] {
  const copy = { ...effects[i], params: { ...effects[i].params }, id: newId() };
  return [...effects.slice(0, i + 1), copy, ...effects.slice(i + 1)];
}

export function moveEffect(effects: EditEffect[], i: number, by: -1 | 1): EditEffect[] {
  const out = effects.slice();
  [out[i], out[i + by]] = [out[i + by], out[i]];
  return out;
}

/** Cambia il momento: tiene l'azione se lì si può fare, altrimenti prende la prima. */
export function setMoment(effects: EditEffect[], i: number, m: MomentKey, kind?: CardDef['kind']): EditEffect[] {
  const avail = templatesFor(m, kind);
  const cur = effects[i];
  if (!cur || avail.length === 0) return effects;
  const keep = avail.some((t) => t.id === cur.template);
  const tid = keep ? cur.template : avail[0].id;
  const next = { ...cur, moment: m, template: tid, params: keep ? cur.params : withDefaults(TEMPLATES[tid], {}), ...(m === 'delay' ? { delay: Math.max(1, cur.delay) } : {}) };
  return fitEffect(effects.map((e, k) => (k === i ? next : e)), i, kind);
}

export function setTemplate(effects: EditEffect[], i: number, tid: string, kind?: CardDef['kind']): EditEffect[] {
  if (!TEMPLATES[tid]) return effects;
  // Un'azione di un altro momento («Sempre», «In mano»…) porta con sé il suo momento.
  const cur = effects[i];
  // Un effetto legato segue il momento di quello prima: solo azioni.
  if (isLinked(effects, i) && !TEMPLATES[tid].act) return effects;
  if (cur && !isLinked(effects, i) && !templatesFor(cur.moment, kind).some((t) => t.id === tid)) {
    const there = templatesElsewhere(cur.moment, kind).find((x) => x.t.id === tid);
    if (!there) return effects;
    effects = setMoment(effects, i, there.moment, kind);
  }
  return fitEffect(effects.map((e, k) => (k === i ? { ...e, template: tid, params: withDefaults(TEMPLATES[tid], {}) } : e)), i, kind);
}

export function setLink(effects: EditEffect[], i: number, link: string, kind?: CardDef['kind']): EditEffect[] {
  const cur = effects[i];
  const swap = link !== 'none' && !TEMPLATES[cur.template]?.act;
  return fitEffect(effects.map((e, k) => (k === i ? { ...e, link, lk: '', ...(swap ? { template: 'give', params: withDefaults(TEMPLATES.give, {}) } : {}) } : e)), i, kind);
}

/** Da personaggio a Evento (o viceversa): i momenti che un Evento non ha diventano «Quando lo giochi», e le scelte si sistemano. */
export function setKind(effects: EditEffect[], kind?: CardDef['kind']): EditEffect[] {
  let out = effects;
  if (kind === 'event') out = out.map((e) => (EVENT_MOMENTS.includes(e.moment) || !TEMPLATES[e.template]?.act || EVENT_NEVER.includes(e.template) ? e : { ...e, moment: 'arrive' as MomentKey }));
  for (let i = 0; i < out.length; i++) out = fitEffect(out, i, kind);
  return out;
}
