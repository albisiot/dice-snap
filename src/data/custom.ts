// Carte create con l'EDITOR (salvate nel browser): stesse regole e stessi controlli delle carte
// del catalogo, con codici propri (X00–X99, poi Y00…) che non si scontrano mai con quelli ufficiali.
import { validateCardNumbers, validateEffects } from '../engine/effects/compile';
import { TEMPLATES, isCardCode, setExtraCards } from '../engine/effects/templates';
import { ABILITIES, FAMILIES, type Ability, type CardDef, type EffectSpec, type Faction, type Family, type Rarity } from '../engine/types';
import { CARDS } from './cards';
import { upgradeCard } from './legacy';

const LETTERS = 'XYZWQKJ';
const CUSTOM_RE = /^[XYZWQKJ][0-9]{2}$/;
export const MAX_CUSTOM = LETTERS.length * 100;
export const CUSTOM_LIMITS = { name: 40, epithet: 40, lore: 300, team: 24 } as const;
const FACTIONS: readonly Faction[] = ['hero', 'villain', 'neutral'];
const OFFICIAL_NAMES = CARDS.map((c) => c.name);

export const isCustomCode = (code: unknown): code is string => typeof code === 'string' && CUSTOM_RE.test(code);

/** Il primo codice libero per una carta nuova (null se sono finiti). */
export function nextCustomCode(taken: Iterable<string>): string | null {
  const used = new Set(taken);
  for (const l of LETTERS) {
    for (let i = 0; i < 100; i++) {
      const code = l + String(i).padStart(2, '0');
      if (!used.has(code)) return code;
    }
  }
  return null;
}

export const normName = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('it');

/** Un nome che nessun'altra carta usa: «Nome», poi «Nome (2)», «Nome (3)»… */
export function uniqueName(name: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map(normName));
  const base = name.trim().replace(/\s+/g, ' ').slice(0, CUSTOM_LIMITS.name) || 'Nuova carta';
  if (!used.has(normName(base))) return base;
  for (let i = 2; ; i++) {
    const suffix = ` (${i})`;
    const cand = base.slice(0, CUSTOM_LIMITS.name - suffix.length).trimEnd() + suffix;
    if (!used.has(normName(cand))) return cand;
  }
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

function text(v: unknown, label: string, max: number, required: boolean): string | { error: string } {
  if (v === undefined && !required) return '';
  if (typeof v !== 'string') return { error: `${label}: deve essere un testo.` };
  const t = label === 'Storia' ? v.trim() : v.trim().replace(/\s+/g, ' ');
  if (required && !t) return { error: `${label}: non può essere vuoto.` };
  if (t.length > max) return { error: `${label}: al massimo ${max} caratteri.` };
  if (CONTROL.test(t.replace(/\n/g, ' '))) return { error: `${label}: contiene caratteri non ammessi.` };
  return t;
}

export type CustomCheck = { card: CardDef; error: null } | { card: null; error: string };

/**
 * Controlla una carta creata e la ripulisce (solo i campi noti, con il tipo giusto).
 * Quelle salvate quando c'erano le 12 abilità si convertono ai talenti.
 * known: i codici delle carte create che i suoi effetti possono indicare; names: i nomi già usati da altre carte.
 */
export function checkCustomCard(saved: unknown, opts: { known?: ReadonlySet<string>; names?: Iterable<string> } = {}): CustomCheck {
  const bad = (error: string): CustomCheck => ({ card: null, error });
  const raw = upgradeCard(saved);
  if (!isObj(raw)) return bad('Carta non valida.');
  if (!isCustomCode(raw.code)) return bad(`Codice non valido: ${String(raw.code).slice(0, 12)}.`);
  const name = text(raw.name, 'Nome', CUSTOM_LIMITS.name, true);
  if (typeof name !== 'string') return bad(name.error);
  const epithet = text(raw.epithet, 'Soprannome', CUSTOM_LIMITS.epithet, false);
  if (typeof epithet !== 'string') return bad(epithet.error);
  const lore = text(raw.lore, 'Storia', CUSTOM_LIMITS.lore, false);
  if (typeof lore !== 'string') return bad(lore.error);
  const team = text(raw.team, 'Squadra', CUSTOM_LIMITS.team, false);
  if (typeof team !== 'string') return bad(team.error);
  if (opts.names && [...opts.names].some((n) => normName(n) === normName(name))) return bad(`Esiste già una carta che si chiama «${name}».`);
  if (typeof raw.faction !== 'string' || !FACTIONS.includes(raw.faction as Faction)) return bad('Banda sconosciuta.');
  if (!Number.isInteger(raw.rarity) || (raw.rarity as number) < 1 || (raw.rarity as number) > 5) return bad('La rarità va da 1 (Legno) a 5 (Ossidiana).');
  if (typeof raw.family !== 'string' || !FAMILIES.includes(raw.family as Family)) return bad('Famiglia sconosciuta.');
  if (!Array.isArray(raw.talents)) return bad('Mancano i talenti.');
  if (!raw.talents.every((a) => ABILITIES.includes(a as Ability))) return bad('Talento sconosciuto.');
  if (new Set(raw.talents).size !== raw.talents.length) return bad('Ogni talento una volta sola.');
  if (raw.kind !== undefined && raw.kind !== 'event') return bad('Tipo di carta sconosciuto.');
  const kind = raw.kind === 'event' ? ('event' as const) : undefined;
  if (typeof raw.cost !== 'number' || typeof raw.presence !== 'number') return bad('Costo e Influenza devono essere numeri.');
  const numErr = validateCardNumbers(raw.cost, raw.presence, kind);
  if (numErr) return bad(numErr);
  if (!Array.isArray(raw.effects)) return bad('Gli effetti devono essere una lista.');
  let effects: EffectSpec[];
  try {
    effects = JSON.parse(JSON.stringify(raw.effects)) as EffectSpec[];
  } catch {
    return bad('Effetti non validi.');
  }
  const effErr = validateEffects(effects, kind, opts.known);
  if (effErr) return bad(effErr);
  const card: CardDef = {
    code: raw.code,
    name,
    epithet,
    faction: raw.faction as Faction,
    rarity: raw.rarity as Rarity,
    family: raw.family as Family,
    talents: raw.talents.slice() as Ability[],
    cost: raw.cost,
    presence: raw.presence,
    effects,
    lore,
  };
  if (team) card.team = team;
  if (kind) card.kind = kind;
  if (raw.only === 'effect' || raw.only === 'draft' || raw.only === 'new') card.only = raw.only;
  // La forma successiva: una carta che esiste (se non c'è più, la carta resta senza).
  if (typeof raw.next === 'string' && raw.next && raw.next !== raw.code && isCardCode(raw.next, opts.known)) card.next = raw.next;
  return { card, error: null };
}

const label = (raw: unknown) => (isObj(raw) && typeof raw.name === 'string' && raw.name.trim() ? `«${raw.name.trim().slice(0, 40)}»` : isObj(raw) ? String(raw.code ?? '?').slice(0, 12) : '?');

/**
 * Le carte create salvate nel browser, ricontrollate. Una carta con un effetto non più valido
 * (per esempio indica una carta che hai cancellato) resta, ma senza quell'effetto.
 * Registra i codici validi, così gli effetti delle altre carte possono indicarli.
 */
export function loadCustomCards(list: unknown): { cards: CardDef[]; errors: string[] } {
  const errors: string[] = [];
  const raws = Array.isArray(list) ? list.slice(0, MAX_CUSTOM).map(upgradeCard) : [];
  const known = new Set(raws.filter(isObj).map((r) => r.code).filter(isCustomCode));
  const cards: CardDef[] = [];
  const seen = new Set<string>();
  for (const raw of raws) {
    let r = checkCustomCard(raw, { known });
    if (!r.card && isObj(raw) && Array.isArray(raw.effects)) {
      const why = r.error;
      const keep = (raw.effects as unknown[]).filter((e) => validateEffects([e as EffectSpec], raw.kind === 'event' ? 'event' : undefined, known) === null && !(e as EffectSpec).link);
      r = checkCustomCard({ ...raw, effects: keep }, { known });
      if (!r.card) r = checkCustomCard({ ...raw, effects: [] }, { known });
      if (r.card) errors.push(`${r.card.name}: tolto un effetto non valido (${why})`);
    }
    if (!r.card) {
      errors.push(`${label(raw)}: carta scartata (${r.error})`);
      continue;
    }
    if (seen.has(r.card.code)) {
      errors.push(`${r.card.name}: codice ${r.card.code} ripetuto, carta scartata.`);
      continue;
    }
    seen.add(r.card.code);
    cards.push(r.card);
  }
  setExtraCards(cards);
  return { cards, errors };
}

/** Carte create ricevute (link o file): tiene solo quelle valide, i loro effetti possono indicarsi fra loro. extra: altri codici che possono indicare (gli Imprevisti creati arrivati con loro). */
export function cleanIncoming(list: unknown, max = 60, extra: Iterable<string> = []): { cards: CardDef[]; discarded: string[] } {
  const discarded: string[] = [];
  const raws = Array.isArray(list) ? list : [];
  if (raws.length > max) discarded.push(`Troppe carte create: tengo le prime ${max}.`);
  const kept = raws.slice(0, max);
  const known = new Set<string>([...kept.filter(isObj).map((r) => r.code).filter(isCustomCode), ...extra]);
  const cards: CardDef[] = [];
  const seen = new Set<string>();
  for (const raw of kept) {
    const r = checkCustomCard(raw, { known });
    if (!r.card) discarded.push(`${label(raw)}: ${r.error}`);
    else if (seen.has(r.card.code)) discarded.push(`${r.card.name}: codice ripetuto.`);
    else {
      seen.add(r.card.code);
      cards.push(r.card);
    }
  }
  return { cards, discarded };
}

/** Cambia i codici delle carte indicate negli effetti («una carta precisa»). */
export function remapCardRefs(effects: EffectSpec[], map: Record<string, string>): EffectSpec[] {
  return effects.map((e) => {
    const t = TEMPLATES[e.template];
    if (!t) return e;
    const params = { ...e.params };
    for (const d of t.params) if (d.type === 'card' && typeof params[d.key] === 'string' && Object.hasOwn(map, params[d.key] as string)) params[d.key] = map[params[d.key] as string];
    return { ...e, params };
  });
}

const sameCard = (a: CardDef, b: CardDef) => JSON.stringify({ ...a, code: '' }) === JSON.stringify({ ...b, code: '' });

export interface MergeResult {
  list: CardDef[];
  /** codice ricevuto → codice nelle tue carte */
  map: Record<string, string>;
  added: CardDef[];
  /** Carte che avevi già, uguali. */
  same: CardDef[];
  /** Ricevute con un nome già usato: «vecchio → nuovo». */
  renamed: string[];
  /** Non aggiunte perché i codici sono finiti. */
  full: string[];
}

/** Aggiunge alle tue carte create quelle ricevute: mai sostituite, al massimo con un codice o un nome nuovo. */
export function mergeCustom(mine: CardDef[], incoming: CardDef[]): MergeResult {
  const map: Record<string, string> = {};
  const taken = new Set([...CARDS.map((c) => c.code), ...mine.map((c) => c.code)]);
  const same: CardDef[] = [];
  const fresh: CardDef[] = [];
  const full: string[] = [];
  for (const inc of incoming) {
    const twin = mine.find((m) => sameCard(m, inc));
    if (twin) {
      map[inc.code] = twin.code;
      same.push(twin);
      continue;
    }
    const code = !taken.has(inc.code) ? inc.code : nextCustomCode(taken);
    if (!code) {
      full.push(inc.name);
      continue;
    }
    taken.add(code);
    map[inc.code] = code;
    fresh.push(inc);
  }
  const names = [...OFFICIAL_NAMES, ...mine.map((c) => c.name)];
  const renamed: string[] = [];
  const added = fresh.map((inc) => {
    const name = uniqueName(inc.name, names);
    names.push(name);
    if (name !== inc.name) renamed.push(`«${inc.name}» → «${name}»`);
    return { ...inc, code: map[inc.code], name, effects: remapCardRefs(inc.effects, map) };
  });
  return { list: [...mine, ...added], map, added, same, renamed, full };
}

/** Una carta nuova con valori di partenza (Legno, Vagabondi, nessun talento). Finché non la salvi non esce in partita. */
export function blankCard(code: string, name: string): CardDef {
  return { code, name, epithet: '', faction: 'neutral', rarity: 1, family: 'body', talents: [], cost: 1, presence: 2, effects: [], lore: '', only: 'new' };
}

/** Le carte create indicate da questi effetti («una carta precisa»). */
export function customRefs(effects: EffectSpec[] | undefined): string[] {
  const out: string[] = [];
  for (const e of effects ?? []) {
    const t = TEMPLATES[e.template];
    for (const d of t?.params ?? []) if (d.type === 'card' && isCustomCode(e.params?.[d.key])) out.push(e.params[d.key] as string);
    if (isCustomCode(e.ec)) out.push(e.ec);
    if (isCustomCode(e.ec2)) out.push(e.ec2);
  }
  return out;
}
const refsOf = (card: CardDef) => [...customRefs(card.effects), ...(isCustomCode(card.next) ? [card.next] : [])];

const pointsTo = (e: EffectSpec, code: string) => e.ec === code || e.ec2 === code || (TEMPLATES[e.template]?.params ?? []).some((d) => d.type === 'card' && e.params?.[d.key] === code);

/** Toglie gli effetti che indicano una carta (cancellata), con quelli legati a loro («Se lo fai», «Altrimenti»…). */
export function dropCardRefs(effects: EffectSpec[], code: string): EffectSpec[] {
  const out: EffectSpec[] = [];
  let dropping = false;
  for (const e of effects) {
    dropping = pointsTo(e, code) || (dropping && e.link !== undefined);
    if (!dropping) out.push(e);
  }
  return out;
}

/** I nomi delle carte i cui effetti indicano questa carta. */
export function usersOf(code: string, cards: CardDef[]): string[] {
  return cards.filter((c) => c.code !== code && (c.next === code || c.effects.some((e) => pointsTo(e, code)))).map((c) => c.name);
}

/** Le carte create da mandare insieme a queste carte (un mazzo, o una carta): anche quelle che i loro effetti indicano. */
export function customFor(codes: string[], custom: CardDef[]): CardDef[] {
  const byCode = new Map(custom.map((c) => [c.code, c]));
  const want = new Set<string>();
  const visit = (code: string) => {
    const c = byCode.get(code);
    if (!c || want.has(code)) return;
    want.add(code);
    refsOf(c).forEach(visit);
  };
  codes.forEach(visit);
  return custom.filter((c) => want.has(c.code));
}
