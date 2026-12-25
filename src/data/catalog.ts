// Catalogo effettivo = carte di base + modifiche ufficiali (overrides.json, nel repository)
// + modifiche locali dell'EDITOR (salvate nel browser) + carte create con l'EDITOR (vedi custom.ts). Le modifiche si ricontrollano sempre:
// un valore fuori limite viene scartato e la carta tiene il suo effetto.
import { validateCardNumbers, validateEffects } from '../engine/effects/compile';
import { isCardCode } from '../engine/effects/templates';
import type { CardDef, EffectSpec } from '../engine/types';
import { CARDS } from './cards';
import { loadCustomCards } from './custom';
import { upgradeEffects } from './legacy';
import official from './overrides.json';
import { THREATS } from './threats';

export interface CardOverride {
  cost?: number;
  presence?: number;
  effects?: EffectSpec[];
  /** «event» per farne un Evento, «character» per tornare personaggio. */
  kind?: 'event' | 'character';
  /** La squadra; '' la toglie. */
  team?: string;
  /** La forma successiva (il codice di un'altra carta); '' la toglie. */
  next?: string;
}

/** Una squadra scritta bene (spazi ripuliti, al massimo 24 caratteri, niente caratteri di controllo); null se non va. */
export function cleanTeam(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim().replace(/\s+/g, ' ');
  // eslint-disable-next-line no-control-regex
  return t.length <= 24 && !/[\u0000-\u001f\u007f]/.test(t) ? t : null;
}

export type Overrides = Record<string, CardOverride>;

export const OFFICIAL_OVERRIDES = official as Overrides;

/** Applica le modifiche valide; restituisce anche gli errori trovati. */
export function applyOverrides(base: CardDef[], ...layers: Overrides[]): { cards: CardDef[]; errors: string[] } {
  return applyOverridesWith(undefined, base, ...layers);
}

/** Come applyOverrides; known: le carte create che gli effetti possono indicare (senza: quelle registrate). */
export function applyOverridesWith(known: ReadonlySet<string> | undefined, base: CardDef[], ...layers: Overrides[]): { cards: CardDef[]; errors: string[] } {
  const errors: string[] = [];
  const cards = base.map((c) => {
    let out: CardDef = { ...c, effects: c.effects.map((e) => ({ ...e, params: { ...e.params } })) };
    for (const layer of layers) {
      const saved = layer && Object.hasOwn(layer, c.code) ? layer[c.code] : undefined;
      if (!saved) continue;
      if (typeof saved !== 'object' || Array.isArray(saved)) {
        errors.push(`${c.code}: modifica non valida.`);
        continue;
      }
      const o = Array.isArray(saved.effects) ? { ...saved, effects: upgradeEffects(saved.effects) } : saved;
      // Il tipo (personaggio o Evento) vale solo se anche gli effetti che avrà la carta vanno bene per quel tipo.
      if (o.kind !== undefined) {
        const kind = o.kind === 'event' ? ('event' as const) : o.kind === 'character' ? undefined : null;
        const effErr = kind === null ? `Tipo di carta sconosciuto: ${String(o.kind)}.` : validateEffects(o.effects ?? out.effects, kind, known);
        if (effErr) {
          errors.push(`${c.code}: ${effErr}`);
          continue;
        }
        const { kind: _old, ...rest } = out;
        out = kind ? { ...rest, kind, presence: 0 } : { ...rest, presence: out.kind === 'event' ? (o.presence ?? c.presence) : out.presence };
      }
      const cost = o.cost ?? out.cost;
      const presence = out.kind === 'event' ? 0 : (o.presence ?? out.presence);
      const numErr = validateCardNumbers(cost, presence, out.kind);
      if (numErr) errors.push(`${c.code}: ${numErr}`);
      else out = { ...out, cost, presence };
      if (o.effects) {
        const effErr = validateEffects(o.effects, out.kind, known);
        if (effErr) errors.push(`${c.code}: ${effErr}`);
        else out = { ...out, effects: structuredClone(o.effects) };
      }
      if (o.team !== undefined) {
        const team = cleanTeam(o.team);
        if (team === null) errors.push(`${c.code}: squadra non valida.`);
        else {
          const { team: _old, ...rest } = out;
          out = team ? { ...rest, team } : rest;
        }
      }
      if (o.next !== undefined) {
        if (typeof o.next !== 'string' || (o.next !== '' && (o.next === c.code || !isCardCode(o.next, known)))) errors.push(`${c.code}: forma successiva non valida.`);
        else {
          const { next: _old, ...rest } = out;
          out = o.next ? { ...rest, next: o.next } : rest;
        }
      }
    }
    return out;
  });
  return { cards, errors };
}

export function catalogWith(local: Overrides = {}): { cards: CardDef[]; errors: string[] } {
  return applyOverrides(CARDS, OFFICIAL_OVERRIDES, local);
}

/**
 * Il catalogo intero: carte ufficiali con le modifiche, più le carte create con l'EDITOR.
 * Le carte create si registrano prima, così le modifiche e gli effetti possono indicarle.
 */
export function fullCatalog(local: Overrides, customRaw: unknown): { cards: CardDef[]; custom: CardDef[]; errors: string[]; customErrors: string[] } {
  const custom = loadCustomCards(customRaw);
  const base = applyOverrides(CARDS, OFFICIAL_OVERRIDES, local);
  return { cards: [...base.cards, ...custom.cards], custom: custom.cards, errors: base.errors, customErrors: custom.errors };
}

export { CARDS, THREATS };

/** Il mazzo pronto per iniziare: 4 Legno, 3 Rame, 2 Argento, 2 Oro, 1 Ossidiana. */
export const STARTER_DECK = ['C01', 'B01', 'V02', 'C03', 'C08', 'B08', 'V05', 'C10', 'V11', 'B14', 'V14', 'C19'];
