import { buildDb } from '../src/engine/effects/compile';
import { createGame } from '../src/engine/game';
import { addToHand, putIntoPlay } from '../src/engine/core';
import { THREATS } from '../src/data/threats';
import type { CardDef, Db, EffectSpec, G, Side, Stats, Threat } from '../src/engine/types';

export const flat = (v = 5): Stats => ({ str: v, spd: v, res: v, int: v, wil: v, per: v, luk: v, mag: v, psy: v, cmb: v, tec: v, stl: v });

export function mk(code: string, cost: number, presence: number, effects: EffectSpec[] = [], stats: Partial<Stats> = {}): CardDef {
  return {
    code,
    name: code,
    epithet: '',
    faction: 'neutral',
    rarity: 1,
    stats: { ...flat(), ...stats },
    cost,
    presence,
    effects,
    lore: '',
  };
}

/** 30 carte «vaniglia» (Costo 1, Influenza 1, nessun effetto). */
export const VANILLA = Array.from({ length: 30 }, (_, i) => mk(`N${String(i + 1).padStart(2, '0')}`, 1, 1));
export const DECK_A = VANILLA.slice(0, 12).map((c) => c.code);
export const DECK_B = VANILLA.slice(12, 24).map((c) => c.code);

/** Imprevisti fissi: rione 1 Forza+Combattimento, rione 2 Intelletto+Magia, rione 3 Fortuna+Psiche. */
export const FIXED_THREATS = ['T02', 'T06', 'T07', 'T01', 'T03', 'T04'];

/** Gli Imprevisti senza le loro regole: i test delle carte non devono dipendere da loro (quelli degli Imprevisti stanno in threats.test.ts). */
export const PLAIN_THREATS: Threat[] = THREATS.map(({ effects: _e, ...t }) => t);

export function dbWith(extra: CardDef[] = [], threats: Threat[] = PLAIN_THREATS): Db {
  return buildDb([...VANILLA, ...extra], threats);
}

export function game(db: Db, opts: { decks?: [string[], string[]]; seed?: number; threatIds?: string[] } = {}): G {
  return createGame(db, { decks: opts.decks ?? [DECK_A, DECK_B], seed: opts.seed ?? 1, threatIds: opts.threatIds ?? FIXED_THREATS });
}

export function place(g: G, side: Side, zone: number, code: string) {
  const u = putIntoPlay(g, side, zone, code, false);
  if (!u) throw new Error('Nessun posto');
  return u;
}

export function hand(g: G, side: Side, code: string) {
  const h = addToHand(g, side, code);
  if (!h) throw new Error('Mano piena');
  return h;
}

/** Mette una carta in mano e la gioca nel rione indicato, con Dadi a volontà. */
export function playFromHand(g: G, side: Side, code: string, zone: number) {
  const h = hand(g, side, code);
  g.s.sides[side].charge = 99;
  return { hid: h.hid, zone };
}
