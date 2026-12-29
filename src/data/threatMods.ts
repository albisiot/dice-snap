// Imprevisti dell'EDITOR (salvati nel browser): le modifiche a quelli ufficiali (nome, luogo, talenti, regole) e quelli
// creati da te (codici U00–U99), tutti nello stesso elenco.
// Si ricontrollano sempre: una modifica non valida viene scartata e l'Imprevisto resta com'era.
import { MAX_THREAT_EFFECTS, validateThreatEffects } from '../engine/effects/threats';
import { setExtraThreats } from '../engine/effects/threatList';
import { ABILITIES, type Ability, type EffectSpec, type Threat, type ThreatEffectSpec } from '../engine/types';
import { THREATS } from './threats';

export interface ThreatOverride {
  /** Sempre presente per quelli creati da te. */
  name?: string;
  place?: string;
  /** Solo per quelli creati: non esce mai a caso, lo porta in gioco l'effetto di una carta. */
  special?: boolean;
  abilities?: Ability[];
  effects?: ThreatEffectSpec[];
}
export type ThreatOverrides = Record<string, ThreatOverride>;

export const MAX_THREAT_ABILITIES = 3;
export const THREAT_LIMITS = { name: 40, place: 24 } as const;
const IDS = new Set(THREATS.map((t) => t.id));
const CUSTOM_RE = /^U[0-9]{2}$/;
export const isCustomThreat = (id: unknown): boolean => typeof id === 'string' && CUSTOM_RE.test(id);
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const tidy = (s: string) => s.trim().replace(/\s+/g, ' ');
const norm = (s: string) => tidy(s).toLocaleLowerCase('it');
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

/** Il primo codice libero per un Imprevisto nuovo (null se sono finiti). */
export function nextThreatId(taken: Iterable<string>): string | null {
  const used = new Set(taken);
  for (let i = 0; i < 100; i++) {
    const id = `U${String(i).padStart(2, '0')}`;
    if (!used.has(id)) return id;
  }
  return null;
}

/** Quanti talenti chiede come minimo: nessuno, se è uno di quelli speciali o creato da te. */
export const minAbilities = (id: string): number => (isCustomThreat(id) || THREATS.find((t) => t.id === id)?.special ? 0 : 1);

export function validateAbilities(a: unknown, min = 1): string | null {
  if (!Array.isArray(a)) return 'I talenti devono essere una lista.';
  if (a.length < min || a.length > MAX_THREAT_ABILITIES) return `Un Imprevisto chiede da ${min} a ${MAX_THREAT_ABILITIES} talenti.`;
  if (!a.every((x) => typeof x === 'string' && (ABILITIES as readonly string[]).includes(x))) return 'Talento sconosciuto.';
  if (new Set(a).size !== a.length) return 'Ogni talento una volta sola.';
  return null;
}

/** Nome o luogo: un testo breve su una riga. */
export function validateThreatText(v: unknown, what: 'name' | 'place'): string | null {
  const label = what === 'name' ? 'Il nome' : 'Il luogo';
  if (typeof v !== 'string') return `${label} deve essere un testo.`;
  const t = tidy(v);
  if (!t) return `${label} non può essere vuoto.`;
  if (t.length > THREAT_LIMITS[what]) return `${label} può avere al massimo ${THREAT_LIMITS[what]} caratteri.`;
  if (CONTROL.test(t)) return `${label} contiene caratteri non ammessi.`;
  return null;
}

/** Il nome di un altro Imprevisto uguale a questo (per non averne due con lo stesso nome). */
export function sameThreatName(id: string, name: string, threats: readonly Threat[]): string | null {
  const twin = threats.find((t) => t.id !== id && norm(t.name) === norm(name));
  return twin ? `C'è già un Imprevisto che si chiama «${twin.name}».` : null;
}

/** Controlla un Imprevisto intero (quello che esce dall'EDITOR). */
export function validateThreat(t: Pick<Threat, 'id' | 'name' | 'place' | 'abilities' | 'effects'>): string | null {
  return validateThreatText(t.name, 'name') ?? validateThreatText(t.place, 'place') ?? validateAbilities(t.abilities, minAbilities(t.id)) ?? validateThreatEffects(t.effects ?? []);
}

/** Tiene solo i campi noti, col tipo giusto (le modifiche possono arrivare da un link). */
export function pickThreatOverride(o: unknown): ThreatOverride | null {
  if (!isObj(o)) return null;
  const out: ThreatOverride = {};
  for (const k of ['name', 'place'] as const) {
    if (o[k] === undefined) continue;
    if (typeof o[k] !== 'string') return null;
    out[k] = tidy(o[k]);
  }
  if (o.special === true) out.special = true;
  if (o.abilities !== undefined) {
    if (!Array.isArray(o.abilities)) return null;
    out.abilities = o.abilities.slice() as Ability[];
  }
  if (o.effects !== undefined) {
    if (!Array.isArray(o.effects)) return null;
    out.effects = JSON.parse(JSON.stringify(o.effects)) as ThreatEffectSpec[];
  }
  return Object.keys(out).length ? out : null;
}

/** Un Imprevisto creato da te, controllato e ripulito. */
function customThreat(id: string, raw: unknown): { threat: Threat; error: null } | { threat: null; error: string } {
  const o = pickThreatOverride(raw);
  if (!o) return { threat: null, error: 'non valido.' };
  const t: Threat = { id, name: o.name ?? '', place: o.place ?? '', abilities: o.abilities ?? [], ...(o.effects?.length ? { effects: o.effects } : {}), ...(o.special ? { special: true } : {}) };
  const error = validateThreat(t);
  return error ? { threat: null, error } : { threat: t, error: null };
}

/** Quello che si salva di un Imprevisto creato: tutto, tranne il codice. */
export function customOverride(t: Threat): ThreatOverride {
  return { name: tidy(t.name), place: tidy(t.place), abilities: t.abilities, effects: t.effects ?? [], ...(t.special ? { special: true } : {}) };
}

/** Gli Imprevisti ufficiali con le modifiche valide, poi quelli creati da te; restituisce anche gli errori trovati. */
export function threatsWith(local: unknown = {}): { threats: Threat[]; errors: string[] } {
  const errors: string[] = [];
  const mods = isObj(local) ? local : {};
  const threats = THREATS.map((t) => {
    const raw = Object.hasOwn(mods, t.id) ? mods[t.id] : undefined;
    if (raw === undefined) return structuredClone(t);
    const o = pickThreatOverride(raw);
    if (!o) {
      errors.push(`${t.name}: modifica non valida.`);
      return structuredClone(t);
    }
    const out: Threat = structuredClone(t);
    for (const k of ['name', 'place'] as const) {
      if (o[k] === undefined) continue;
      const err = validateThreatText(o[k], k);
      if (err) errors.push(`${t.name}: ${err}`);
      else out[k] = o[k];
    }
    if (o.abilities) {
      const err = validateAbilities(o.abilities, minAbilities(t.id));
      if (err) errors.push(`${t.name}: ${err}`);
      else out.abilities = o.abilities;
    }
    if (o.effects) {
      const err = validateThreatEffects(o.effects);
      if (err) errors.push(`${t.name}: ${err}`);
      else if (o.effects.length) out.effects = o.effects;
      else delete out.effects;
    }
    return out;
  });
  for (const k of Object.keys(mods).sort()) {
    if (IDS.has(k)) continue;
    if (!isCustomThreat(k)) {
      errors.push(`${k}: Imprevisto che non esiste in questa versione.`);
      continue;
    }
    const r = customThreat(k, mods[k]);
    if (r.threat) threats.push(r.threat);
    else errors.push(`${threatName(k, mods as ThreatOverrides)}: ${r.error}`);
  }
  // Una regola «Diventa un altro Imprevisto» che ne indica uno che non c'è (più) si toglie.
  const here = new Set(threats.map((t) => t.id));
  for (const t of threats) {
    const lost = ruleRefs(t.effects).filter((id) => !here.has(id));
    if (!lost.length) continue;
    errors.push(`${t.name}: una regola lo fa diventare un Imprevisto che non c'è (${lost.join(', ')}).`);
    const left = t.effects!.filter((e) => !becomes(e) || here.has(String(e.params.tid)));
    if (left.length) t.effects = left;
    else delete t.effects;
  }
  // Così gli effetti delle carte («Cambia un Imprevisto» → uno preciso) possono indicarli.
  setExtraThreats(threats);
  return { threats, errors };
}

/** Le modifiche e gli Imprevisti creati validi di un oggetto ricevuto (link o file); gli altri finiscono negli scartati. */
export function cleanThreatMods(raw: unknown): { mods: ThreatOverrides; discarded: string[] } {
  const mods: ThreatOverrides = {};
  const discarded: string[] = [];
  if (!isObj(raw)) return { mods, discarded: ['Gli Imprevisti nel codice non sono validi.'] };
  for (const [id, o] of Object.entries(raw)) {
    if (isCustomThreat(id)) {
      const r = customThreat(id, o);
      if (r.threat) mods[id] = customOverride(r.threat);
      else discarded.push(`${threatName(id, raw as ThreatOverrides)}: ${r.error}`);
      continue;
    }
    if (!IDS.has(id)) {
      discarded.push(`${id.slice(0, 8)}: Imprevisto che non esiste in questa versione.`);
      continue;
    }
    const ov = pickThreatOverride(o);
    if (ov) delete ov.special;
    const err = !ov
      ? 'modifica non valida.'
      : (ov.name !== undefined && validateThreatText(ov.name, 'name')) ||
        (ov.place !== undefined && validateThreatText(ov.place, 'place')) ||
        (ov.abilities && validateAbilities(ov.abilities, minAbilities(id))) ||
        (ov.effects && validateThreatEffects(ov.effects));
    if (err) discarded.push(`${THREATS.find((t) => t.id === id)!.name}: ${err}`);
    else mods[id] = ov!;
  }
  return { mods, discarded };
}

/** Il nome di un Imprevisto; mods: dove cercare quelli creati o rinominati. */
export const threatName = (id: string, mods: ThreatOverrides = {}): string => {
  const own = Object.hasOwn(mods, id) ? mods[id]?.name : undefined;
  return (typeof own === 'string' && own.trim().slice(0, THREAT_LIMITS.name)) || (THREATS.find((t) => t.id === id)?.name ?? id);
};
/** «1 modificato e 2 creati»: quanti Imprevisti ci sono in un elenco, per tipo. */
export function threatCounts(mods: ThreatOverrides): { changed: string[]; made: string[]; text: string } {
  const ids = Object.keys(mods);
  const made = ids.filter(isCustomThreat);
  const changed = ids.filter((id) => !isCustomThreat(id));
  const say = (n: number, one: string, many: string) => (n === 0 ? '' : `${n} ${n === 1 ? one : many}`);
  return { changed, made, text: [say(changed.length, 'modificato', 'modificati'), say(made.length, 'creato', 'creati')].filter(Boolean).join(' e ') };
}

/** Uguali in tutto; gli Imprevisti creati che indicano si confrontano per nome (i codici cambiano da un browser all'altro). */
const sameThreat = (a: ThreatOverride, b: ThreatOverride, inA: ThreatOverrides, inB: ThreatOverrides) => {
  const key = (t: ThreatOverride, all: ThreatOverrides) =>
    JSON.stringify([t.name, t.place, !!t.special, t.abilities, (t.effects ?? []).map((e) => (becomes(e) && isCustomThreat(e.params.tid) ? { ...e, params: { ...e.params, tid: `=${threatName(String(e.params.tid), all)}` } } : e))]);
  return key(a, inA) === key(b, inB);
};

const becomes = (e: ThreatEffectSpec) => e.template === 't_become' && e.params?.to !== 'reserve' && typeof e.params?.tid === 'string';
/** Gli Imprevisti creati che queste regole indicano («Diventa un altro Imprevisto»). */
export const ruleRefs = (effects: ThreatEffectSpec[] | undefined): string[] => (effects ?? []).filter((e) => becomes(e) && isCustomThreat(e.params.tid)).map((e) => String(e.params.tid));
/** Toglie le regole che portano a un Imprevisto creato (cancellato). */
export function dropThreatRules(mods: ThreatOverrides, id: string): ThreatOverrides {
  return Object.fromEntries(Object.entries(mods).map(([k, o]) => [k, ruleRefs(o.effects).includes(id) ? { ...o, effects: o.effects!.filter((e) => !becomes(e) || e.params.tid !== id) } : o]));
}
/** Questi Imprevisti con quelli creati che indicano, e quelli che indicano loro, e così via. */
export function withRuleRefs(ids: Iterable<string>, mods: ThreatOverrides): ThreatOverrides {
  const out: ThreatOverrides = {};
  const todo = [...ids];
  while (todo.length) {
    const id = todo.shift()!;
    if (Object.hasOwn(out, id) || !Object.hasOwn(mods, id)) continue;
    out[id] = mods[id];
    todo.push(...ruleRefs(mods[id].effects));
  }
  return out;
}

/** Un nome che nessun altro Imprevisto usa: «Nome», poi «Nome (2)»… */
export function uniqueThreatName(name: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map(norm));
  const base = tidy(name).slice(0, THREAT_LIMITS.name) || 'Nuovo Imprevisto';
  if (!used.has(norm(base))) return base;
  for (let i = 2; ; i++) {
    const suffix = ` (${i})`;
    const cand = base.slice(0, THREAT_LIMITS.name - suffix.length).trimEnd() + suffix;
    if (!used.has(norm(cand))) return cand;
  }
}

export interface ThreatMerge {
  mods: ThreatOverrides;
  /** codice ricevuto → codice fra i tuoi (solo quelli creati) */
  map: Record<string, string>;
  /** I nomi di quelli creati aggiunti, di quelli che avevi già e di quelli senza più posto. */
  added: string[];
  same: string[];
  full: string[];
  /** Quante modifiche a Imprevisti ufficiali. */
  changed: string[];
}

/** Unisce ai tuoi gli Imprevisti ricevuti: le modifiche a quelli ufficiali sostituiscono le tue, quelli creati si aggiungono sempre senza toccare i tuoi. */
export function mergeThreats(mine: ThreatOverrides, incoming: ThreatOverrides): ThreatMerge {
  const out: ThreatMerge = { mods: { ...mine }, map: {}, added: [], same: [], full: [], changed: [] };
  const names = THREATS.map((t) => threatName(t.id, { ...mine, ...Object.fromEntries(Object.entries(incoming).filter(([id]) => !isCustomThreat(id))) }));
  for (const [id, o] of Object.entries(mine)) if (isCustomThreat(id)) names.push(o.name ?? id);
  for (const [id, o] of Object.entries(incoming)) {
    if (!isCustomThreat(id)) {
      out.mods[id] = o;
      out.changed.push(threatName(id, incoming));
      continue;
    }
    const twin = Object.keys(mine).find((k) => isCustomThreat(k) && sameThreat(mine[k], o, mine, incoming));
    if (twin) {
      out.map[id] = twin;
      out.same.push(o.name ?? id);
      continue;
    }
    const free = nextThreatId(Object.keys(out.mods));
    if (!free) {
      out.full.push(o.name ?? id);
      continue;
    }
    const name = uniqueThreatName(o.name ?? '', names);
    names.push(name);
    out.map[id] = free;
    out.mods[free] = { ...o, name };
    out.added.push(name);
  }
  // Le regole «Diventa un altro Imprevisto» seguono i codici nuovi; quelle di un Imprevisto senza più posto si tolgono.
  for (const id of Object.keys(incoming)) {
    const at = isCustomThreat(id) ? out.map[id] : id;
    if (!at || (Object.hasOwn(mine, at) && isCustomThreat(id)) || !ruleRefs(out.mods[at]?.effects).length) continue;
    const o = out.mods[at];
    out.mods[at] = {
      ...o,
      effects: o.effects!.flatMap((e) => {
        if (!becomes(e) || !isCustomThreat(e.params.tid)) return [e];
        const to = out.map[String(e.params.tid)];
        return to ? [{ ...e, params: { ...e.params, tid: to } }] : [];
      }),
    };
  }
  return out;
}

const pointsToThreat = (e: EffectSpec, id: string) => e.template === 'threat_change' && e.params?.mode === 'pick' && e.params?.tid === id;

/** Gli Imprevisti creati che questi effetti portano in gioco. */
export function threatRefs(effects: EffectSpec[] | undefined): string[] {
  return (effects ?? []).filter((e) => e.template === 'threat_change' && e.params?.mode === 'pick' && isCustomThreat(e.params?.tid)).map((e) => e.params.tid as string);
}

/** Gli Imprevisti creati da mandare insieme a questi effetti (undefined: nessuno). */
export function threatsFor(lists: (EffectSpec[] | undefined)[], mods: ThreatOverrides): ThreatOverrides | undefined {
  const ids = [...new Set(lists.flatMap(threatRefs))].filter((id) => Object.hasOwn(mods, id));
  return ids.length ? withRuleRefs(ids, mods) : undefined;
}

/** Cambia i codici degli Imprevisti indicati negli effetti. */
export function remapThreatRefs(effects: EffectSpec[], map: Record<string, string>): EffectSpec[] {
  return effects.map((e) => (e.template === 'threat_change' && typeof e.params?.tid === 'string' && Object.hasOwn(map, e.params.tid) ? { ...e, params: { ...e.params, tid: map[e.params.tid] } } : e));
}

/** Toglie gli effetti che portano in gioco un Imprevisto (cancellato), con quelli legati a loro. */
export function dropThreatRefs(effects: EffectSpec[], id: string): EffectSpec[] {
  const out: EffectSpec[] = [];
  let dropping = false;
  for (const e of effects) {
    dropping = pointsToThreat(e, id) || (dropping && e.link !== undefined);
    if (!dropping) out.push(e);
  }
  return out;
}

export { MAX_THREAT_EFFECTS };
