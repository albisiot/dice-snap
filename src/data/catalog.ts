// Catalogo effettivo = carte di base + modifiche ufficiali (overrides.json, nel repository)
// + modifiche locali dell'EDITOR (salvate nel browser). Le modifiche si ricontrollano sempre:
// un valore fuori limite viene scartato e la carta tiene il suo effetto.
import { validateCardNumbers, validateEffects } from '../engine/effects/compile';
import type { CardDef, EffectSpec } from '../engine/types';
import { CARDS } from './cards';
import official from './overrides.json';
import { THREATS } from './threats';

export interface CardOverride {
  cost?: number;
  presence?: number;
  effects?: EffectSpec[];
  /** «event» per farne un Evento, «character» per tornare personaggio. */
  kind?: 'event' | 'character';
}

export type Overrides = Record<string, CardOverride>;

export const OFFICIAL_OVERRIDES = official as Overrides;

/** Applica le modifiche valide; restituisce anche gli errori trovati. */
export function applyOverrides(base: CardDef[], ...layers: Overrides[]): { cards: CardDef[]; errors: string[] } {
  const errors: string[] = [];
  const cards = base.map((c) => {
    let out: CardDef = { ...c, effects: c.effects.map((e) => ({ ...e, params: { ...e.params } })) };
    for (const layer of layers) {
      const o = layer && Object.hasOwn(layer, c.code) ? layer[c.code] : undefined;
      if (!o) continue;
      if (typeof o !== 'object' || Array.isArray(o)) {
        errors.push(`${c.code}: modifica non valida.`);
        continue;
      }
      // Il tipo (personaggio o Evento) vale solo se anche gli effetti che avrà la carta vanno bene per quel tipo.
      if (o.kind !== undefined) {
        const kind = o.kind === 'event' ? ('event' as const) : o.kind === 'character' ? undefined : null;
        const effErr = kind === null ? `Tipo di carta sconosciuto: ${String(o.kind)}.` : validateEffects(o.effects ?? out.effects, kind);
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
        const effErr = validateEffects(o.effects, out.kind);
        if (effErr) errors.push(`${c.code}: ${effErr}`);
        else out = { ...out, effects: structuredClone(o.effects) };
      }
    }
    return out;
  });
  return { cards, errors };
}

export function catalogWith(local: Overrides = {}): { cards: CardDef[]; errors: string[] } {
  return applyOverrides(CARDS, OFFICIAL_OVERRIDES, local);
}

export { CARDS, THREATS };

/** Il mazzo pronto per iniziare: 4 Legno, 3 Rame, 2 Argento, 2 Oro, 1 Ossidiana. */
export const STARTER_DECK = ['C01', 'B01', 'V02', 'C03', 'C08', 'B08', 'V05', 'C10', 'V11', 'B14', 'V14', 'C19'];
