// Modifiche agli Imprevisti fatte con l'EDITOR (salvate nel browser): abilità richieste ed effetti.
// Si ricontrollano sempre: una modifica non valida viene scartata e l'Imprevisto resta com'era.
import { validateThreatEffects } from '../engine/effects/threats';
import { ABILITIES, type Ability, type Threat, type ThreatEffectSpec } from '../engine/types';
import { THREATS } from './threats';

export interface ThreatOverride {
  abilities?: Ability[];
  effects?: ThreatEffectSpec[];
}
export type ThreatOverrides = Record<string, ThreatOverride>;

export const MAX_THREAT_ABILITIES = 3;
const IDS = new Set(THREATS.map((t) => t.id));
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

/** Quante abilità chiede come minimo: nessuna, se è uno di quelli speciali. */
export const minAbilities = (id: string): number => (THREATS.find((t) => t.id === id)?.special ? 0 : 1);

export function validateAbilities(a: unknown, min = 1): string | null {
  if (!Array.isArray(a)) return 'Le abilità devono essere una lista.';
  if (a.length < min || a.length > MAX_THREAT_ABILITIES) return `Un Imprevisto chiede da ${min} a ${MAX_THREAT_ABILITIES} abilità.`;
  if (!a.every((x) => typeof x === 'string' && (ABILITIES as readonly string[]).includes(x))) return 'Abilità sconosciuta.';
  if (new Set(a).size !== a.length) return 'Ogni abilità una volta sola.';
  return null;
}

/** Tiene solo i campi noti, col tipo giusto (le modifiche possono arrivare da un link). */
export function pickThreatOverride(o: unknown): ThreatOverride | null {
  if (!isObj(o)) return null;
  const out: ThreatOverride = {};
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

/** Gli Imprevisti con le modifiche valide; restituisce anche gli errori trovati. */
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
  for (const k of Object.keys(mods)) if (!IDS.has(k)) errors.push(`${k}: Imprevisto che non esiste in questa versione.`);
  return { threats, errors };
}

/** Le modifiche valide di un oggetto ricevuto (link o file); le altre finiscono negli scartati. */
export function cleanThreatMods(raw: unknown): { mods: ThreatOverrides; discarded: string[] } {
  const mods: ThreatOverrides = {};
  const discarded: string[] = [];
  if (!isObj(raw)) return { mods, discarded: ['Gli Imprevisti nel codice non sono validi.'] };
  for (const [id, o] of Object.entries(raw)) {
    if (!IDS.has(id)) {
      discarded.push(`${id.slice(0, 8)}: Imprevisto che non esiste in questa versione.`);
      continue;
    }
    const ov = pickThreatOverride(o);
    const err = !ov ? 'modifica non valida.' : (ov.abilities && validateAbilities(ov.abilities, minAbilities(id))) || (ov.effects && validateThreatEffects(ov.effects));
    if (err) discarded.push(`${THREATS.find((t) => t.id === id)!.name}: ${err}`);
    else mods[id] = ov!;
  }
  return { mods, discarded };
}

export const threatName = (id: string) => THREATS.find((t) => t.id === id)?.name ?? id;
