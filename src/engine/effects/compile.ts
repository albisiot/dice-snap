// Dalle specifiche salvate ({ template, params, on?, after? }) agli effetti del motore,
// più il testo per i giocatori e il controllo dei limiti (lo stesso usato dall'EDITOR).
import { CONFIG } from '../config';
import { objDone } from '../core';
import { W } from '../theme';
import type { CardDef, Db, EffectSpec, G, Side, Threat, Unit, ZoneEffect } from '../types';
import type { P } from './helpers';
import { MOMENTS, ON_MOMENTS, TEMPLATES, TRIGGERS, type MomentKey, type TemplateDef } from './templates';

export function withDefaults(t: TemplateDef, params: Record<string, number | string> = {}): P {
  const p: P = {};
  for (const d of t.params) p[d.key] = params[d.key] ?? d.def;
  return p;
}

export function isActionTemplate(id: string): boolean {
  return !!TEMPLATES[id]?.act;
}

/** Il momento in cui scatta davvero un effetto (tiene conto di `on`). */
export function specMoment(spec: EffectSpec): MomentKey {
  const t = TEMPLATES[spec.template];
  if (!t) return 'none';
  if (t.act && spec.on && spec.on !== 'arrive') return ON_MOMENTS.find((m) => m.v === spec.on)?.moment ?? t.moment;
  return t.moment;
}

export function specLabel(spec: EffectSpec): string {
  const t = TEMPLATES[spec.template];
  if (!t) return '?';
  if (t.act && spec.on && spec.on !== 'arrive') {
    if (spec.on === 'activate') {
      const cost = spec.onCost ?? 0;
      const parts = [cost > 0 ? `${cost} ${cost === 1 ? W.die : W.dice}` : 'gratis', spec.onEach ? 'ogni turno' : 'una volta'];
      return `Attiva (${parts.join(', ')})`;
    }
    return ON_MOMENTS.find((m) => m.v === spec.on)?.label ?? spec.on;
  }
  return MOMENTS[t.moment].label;
}

export interface SpecText {
  moment: MomentKey;
  label: string;
  color: string;
  body: string;
  after: boolean;
}

export function specText(spec: EffectSpec): SpecText {
  const t = TEMPLATES[spec.template];
  const moment = specMoment(spec);
  if (!t) return { moment: 'none', label: '?', color: MOMENTS.none.color, body: `Modello sconosciuto: ${spec.template}`, after: false };
  return {
    moment,
    label: specLabel(spec),
    color: MOMENTS[moment].color,
    body: t.text(withDefaults(t, spec.params)),
    after: spec.after === 'objective',
  };
}

export function cardTexts(c: CardDef): SpecText[] {
  return c.effects.filter((e) => e.template !== 'none').map(specText);
}

export function cardPlainText(c: CardDef): string {
  const parts = cardTexts(c).map((t) => `${t.after ? "Dopo l'obiettivo — " : ''}${t.label}: ${t.body}`);
  return parts.join(' ') || 'Nessun effetto.';
}

// ---------- Controllo dei limiti ----------

export function validateSpec(spec: EffectSpec): string | null {
  if (!spec || typeof spec !== 'object') return 'Effetto non valido.';
  const t = TEMPLATES[spec.template];
  if (!t) return `Modello sconosciuto: ${spec.template}.`;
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
    } else if (!d.options!.some((o) => o.v === v)) return `Valore non ammesso per «${d.label}»: ${v}.`;
  }
  if (spec.on !== undefined && spec.on !== 'arrive') {
    if (!t.act) return `${t.label}: solo i modelli «All'arrivo» possono scattare in altri momenti.`;
    if (!ON_MOMENTS.some((m) => m.v === spec.on)) return `Momento sconosciuto: ${spec.on}.`;
  }
  if (spec.onCost !== undefined && (!Number.isInteger(spec.onCost) || spec.onCost < 0 || spec.onCost > 6)) return 'Il costo di attivazione va da 0 a 6.';
  if (spec.after !== undefined && spec.after !== 'objective') return 'Valore di «after» non ammesso.';
  return null;
}

export function validateEffects(effects: EffectSpec[]): string | null {
  if (!Array.isArray(effects)) return 'Gli effetti devono essere una lista.';
  if (effects.length > CONFIG.maxEffects) return `Al massimo ${CONFIG.maxEffects} effetti per carta.`;
  for (const e of effects) {
    const err = validateSpec(e);
    if (err) return err;
  }
  const moments = effects.map(specMoment);
  if (moments.filter((m) => m === 'objective').length > 1) return 'Al massimo un Obiettivo per carta.';
  if (moments.filter((m) => m === 'activate').length > 1) return 'Al massimo un «Attiva» per carta.';
  if (effects.some((e) => e.after === 'objective') && !moments.includes('objective')) return '«Solo dopo l\'obiettivo» richiede un Obiettivo fra gli effetti della carta.';
  if (effects.some((e) => e.after === 'objective' && specMoment(e) === 'objective')) return "L'Obiettivo non può dipendere da sé stesso.";
  return null;
}

export function validateCardNumbers(cost: number, presence: number): string | null {
  if (!Number.isInteger(cost) || cost < 0 || cost > 9) return 'Il Costo va da 0 a 9.';
  if (!Number.isInteger(presence) || presence < 0 || presence > 30) return `L'${W.pres} va da 0 a 30.`;
  return null;
}

// ---------- Compilazione ----------

function partOf(spec: EffectSpec): ZoneEffect {
  const t = TEMPLATES[spec.template];
  const p = withDefaults(t, spec.params);
  if (t.act) {
    const act = t.act(p);
    const on = spec.on ?? 'arrive';
    switch (on) {
      case 'arrive':
        return { arrive: (g, u) => act(g, u) };
      case 'endTurn':
        return { endTurn: (g, u) => act(g, u) };
      case 'startTurn':
        return { startTurn: (g, u) => act(g, u) };
      case 'gameEnd':
        return { gameEnd: (g, u) => act(g, u) };
      case 'activate':
        return { activate: (g, u) => act(g, u), activateCost: spec.onCost ?? 0, activateEachTurn: !!spec.onEach };
      default: {
        const trig = TRIGGERS.find((x) => x.v === on)!;
        return { react: (g, u, ev) => (trig.test(g, u, ev) ? act(g, u, ev) : undefined) };
      }
    }
  }
  return t.build!(p);
}

type UnitHook = (g: G, u: Unit, ...rest: never[]) => unknown;

/** «Solo dopo l'obiettivo»: ogni parte dell'effetto agisce solo se l'obiettivo della carta è compiuto. */
function gate(part: ZoneEffect): ZoneEffect {
  const ok = (g: G, u: Unit) => objDone(g, u.side, u.code);
  const okSide = (g: G, side: Side, code: string) => objDone(g, side, code);
  const out: ZoneEffect & { flagsAfter?: boolean } = { ...part };
  const unitHooks = ['arrive', 'ongoing', 'endTurn', 'startTurn', 'activate', 'react', 'gameEnd', 'zoneBonus', 'zoneScale', 'hides', 'tieBreak', 'guardLoss', 'guard', 'playRule'] as const;
  for (const k of unitHooks) {
    const f = part[k] as UnitHook | undefined;
    if (!f) continue;
    const fallback = k === 'guardLoss' ? (_g: G, _u: Unit, _t: Unit, d: number) => d : undefined;
    (out as Record<string, unknown>)[k] = (g: G, u: Unit, ...rest: unknown[]) => {
      if (ok(g, u)) return (f as (...a: unknown[]) => unknown)(g, u, ...rest);
      return fallback ? (fallback as (...a: unknown[]) => unknown)(g, u, ...rest) : k === 'tieBreak' ? null : k === 'guard' || k === 'hides' ? false : undefined;
    };
  }
  if (part.canActivate) {
    const f = part.canActivate;
    out.canActivate = (g, u) => ok(g, u) && f(g, u);
  } else if (part.activate) out.canActivate = (g, u) => ok(g, u);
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
  if (part.nullifies || part.capOpponents !== undefined || part.doublesOngoing || part.doublesArrive || part.movable || part.fixed) out.flagsAfter = true;
  return out;
}

function merge(parts: ZoneEffect[]): ZoneEffect {
  const fx: ZoneEffect & { flagsAfter?: boolean } = {};
  const all = <K extends keyof ZoneEffect>(k: K) => parts.map((p) => p[k]).filter((f) => f !== undefined) as NonNullable<ZoneEffect[K]>[];

  const seq = <K extends 'arrive' | 'ongoing' | 'endTurn' | 'startTurn' | 'react' | 'gameStart' | 'drawn' | 'gameEnd' | 'discarded' | 'onObjective' | 'zoneBonus' | 'zoneScale'>(k: K) => {
    const fns = all(k) as ((...a: unknown[]) => void)[];
    if (fns.length === 1) (fx as Record<string, unknown>)[k] = fns[0];
    else if (fns.length > 1)
      (fx as Record<string, unknown>)[k] = (...a: unknown[]) => {
        for (const f of fns) f(...a);
      };
  };
  (['arrive', 'ongoing', 'endTurn', 'startTurn', 'react', 'gameStart', 'drawn', 'gameEnd', 'discarded', 'onObjective', 'zoneBonus', 'zoneScale'] as const).forEach(seq);

  const act = parts.find((p) => p.activate);
  if (act) {
    fx.activate = act.activate;
    fx.activateCost = act.activateCost;
    fx.activateEachTurn = act.activateEachTurn;
    fx.canActivate = act.canActivate;
  }
  const obj = parts.find((p) => p.objective);
  if (obj) fx.objective = obj.objective;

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
    fx.playRule = (g, self, side, zone, code) => {
      let blocked = false;
      let blocksMoves = false;
      let costDelta = 0;
      let any = false;
      for (const f of playRule) {
        const r = f(g, self, side, zone, code);
        if (!r) continue;
        any = true;
        if (r.blocked) blocked = true;
        if ((r as { blocksMoves?: boolean }).blocksMoves) blocksMoves = true;
        costDelta += r.costDelta ?? 0;
      }
      return any ? ({ blocked, costDelta, blocksMoves } as { blocked: boolean; costDelta: number }) : null;
    };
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

  for (const p of parts) {
    if (p.nullifies) fx.nullifies = p.nullifies === 'all' || fx.nullifies === 'all' ? 'all' : 'foes';
    if (p.capOpponents !== undefined) fx.capOpponents = Math.min(fx.capOpponents ?? Infinity, p.capOpponents);
    if (p.doublesOngoing) fx.doublesOngoing = true;
    if (p.doublesArrive) fx.doublesArrive = true;
    if (p.movable) fx.movable = p.movable === 'each' || fx.movable === 'each' ? 'each' : 'once';
    if (p.fixed) fx.fixed = true;
    if ((p as { flagsAfter?: boolean }).flagsAfter) fx.flagsAfter = true;
  }
  return fx;
}

export function compileEffects(effects: EffectSpec[]): ZoneEffect {
  const parts = effects
    .filter((e) => TEMPLATES[e.template])
    .map((e) => {
      const part = partOf(e);
      return e.after === 'objective' ? gate(part) : part;
    });
  return merge(parts);
}

/** Il database di una partita: catalogo (copiato) + effetti compilati. */
export function buildDb(cards: CardDef[] | Record<string, CardDef>, threats: Threat[]): Db {
  const list = Array.isArray(cards) ? cards : Object.values(cards);
  const map: Record<string, CardDef> = {};
  const fx: Record<string, ZoneEffect> = {};
  for (const c of list) {
    map[c.code] = c;
    fx[c.code] = compileEffects(c.effects);
  }
  // Carte con un testo copiato: il loro testo più quello delle altre (gli «Attiva» e gli Obiettivi restano quelli della prima).
  const combo = (codes: string[]) => compileEffects(codes.flatMap((code) => map[code]?.effects ?? []));
  return { cards: map, fx, threats, combo };
}
