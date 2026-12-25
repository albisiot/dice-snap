// Le carte com'erano prima dei talenti: 12 abilità da 1 a 10. Contavano solo quelle da 8 in su (i talenti di oggi) e la
// famiglia con la somma più alta. Qui si convertono le carte create, i link e le partite salvate fatti allora.
import { ABILITIES, FAMILIES, FAMILY_ABILITIES, type Ability, type EffectSpec, type Family } from '../engine/types';

type Stats = Record<Ability, number>;

/** Da questo valore in su un'abilità dava l'affinità. */
const TALENT_FROM = 8;

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

const isStats = (x: unknown): x is Stats => isObj(x) && ABILITIES.every((a) => Number.isInteger(x[a]) && (x[a] as number) >= 1 && (x[a] as number) <= 10);

/** I talenti di 12 abilità, dalla più alta (a pari merito nell'ordine dell'elenco). */
export const talentsOf = (stats: Stats): Ability[] => ABILITIES.filter((a) => stats[a] >= TALENT_FROM).sort((a, b) => stats[b] - stats[a]);

/** La famiglia con la somma più alta (a pari merito la prima dell'elenco). */
export function familyOfStats(stats: Stats): Family {
  const sum = (f: Family) => FAMILY_ABILITIES[f].reduce((n, a) => n + stats[a], 0);
  return FAMILIES.reduce((best, f) => (sum(f) > sum(best) ? f : best), FAMILIES[0]);
}

/** «+3 Forza» oggi è «Dà il talento Forza»: non ha più una quantità, quindi non può nemmeno «migliorare ogni N volte». */
export function upgradeEffects(effects: EffectSpec[]): EffectSpec[] {
  return effects.map((e) => {
    if (!isObj(e) || e.template !== 'ability' || !isObj(e.params) || (!('amount' in e.params) && e.grow === undefined)) return e;
    const { grow: _g, ...rest } = e;
    const { amount: _a, ...params } = e.params;
    return { ...rest, params };
  });
}

/** Una carta salvata, con i talenti al posto delle 12 abilità. Le carte di oggi, e quelle che non si capiscono, restano come sono. */
export function upgradeCard<T>(raw: T): T {
  if (!isObj(raw)) return raw;
  const out: Record<string, unknown> = { ...raw };
  if (Array.isArray(raw.effects)) out.effects = upgradeEffects(raw.effects as EffectSpec[]);
  if (raw.talents === undefined && isStats(raw.stats)) {
    out.family = familyOfStats(raw.stats);
    out.talents = talentsOf(raw.stats);
    delete out.stats;
  }
  return out as T;
}
