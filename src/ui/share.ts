// Condividere mazzi, carte modificate e carte create con un link (o il solo codice), senza
// server: tutto il contenuto sta nel link, dopo «#alea=». Il codice è il JSON
// compresso (deflate) e scritto in base64 adatto agli URL.
import { applyOverridesWith, CARDS, OFFICIAL_OVERRIDES, type CardOverride, type Overrides } from '../data/catalog';
import { cleanIncoming, remapCardRefs } from '../data/custom';
import { upgradeEffects } from '../data/legacy';
import { cleanThreatMods, isCustomThreat, remapThreatRefs, type ThreatOverrides } from '../data/threatMods';
import type { CardDef } from '../engine/types';

export interface SharePayload {
  v: 1;
  deck?: { name: string; cards: string[] };
  cards?: Overrides;
  /** Carte create con l'EDITOR (intere: chi le riceve non le ha). */
  custom?: CardDef[];
  /** Imprevisti modificati o creati con l'EDITOR. */
  threats?: ThreatOverrides;
}

const MAX_CODE = 200_000; // caratteri: ben oltre qualsiasi set di carte reale
const MAX_JSON = 1_000_000;
const CODES = new Set(CARDS.map((c) => c.code));

// ---------- base64url ----------

function toB64url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function through(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const res = new Response(new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

const canCompress = () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

// ---------- codifica ----------

const CODE_RE = /^[A-Z][0-9]{2}$/;

/** Codice: «m» + codici delle carte + «.» + nome, per un mazzo da solo (corto
 *  e leggibile); altrimenti «z» + deflate in base64url, oppure «j» + JSON in
 *  base64url se il browser non sa comprimere. */
export async function encodeShare(p: SharePayload): Promise<string> {
  if (p.deck && !p.cards && !p.custom?.length && !p.threats && p.deck.cards.every((c) => CODE_RE.test(c))) {
    return 'm' + p.deck.cards.join('') + '.' + toB64url(new TextEncoder().encode(p.deck.name));
  }
  const json = new TextEncoder().encode(JSON.stringify(p));
  if (canCompress()) {
    try {
      return 'z' + toB64url(await through(json, new CompressionStream('deflate-raw')));
    } catch {
      /* si ripiega sul JSON semplice */
    }
  }
  return 'j' + toB64url(json);
}

export function shareLink(code: string, base = location.href): string {
  return `${base.split('#')[0]}#alea=${code}`;
}

/** Il codice dentro un testo incollato: un link intero, «alea=…» o il solo codice. */
export function codeFromText(text: string): string | null {
  const t = text.trim();
  const m = /(?:^|[#?&\s])alea=([A-Za-z0-9_.-]+)/.exec(t);
  if (m) return m[1];
  return /^[zjm][A-Za-z0-9_.-]{4,}$/.test(t) ? t : null;
}

// ---------- decodifica e controlli ----------

const fail = (msg: string): never => {
  throw new Error(msg);
};

/** Legge un codice e lo ripulisce: tiene solo carte note e modifiche valide.
 *  discarded: le carte modificate scartate, con il motivo. */
export async function decodeShare(code: string): Promise<{ payload: SharePayload; discarded: string[] }> {
  if (code.length > MAX_CODE) fail('Il codice è troppo lungo.');
  if (code[0] === 'm') return decodeDeckCode(code);
  let bytes: Uint8Array;
  try {
    bytes = fromB64url(code.slice(1));
  } catch {
    return fail('Il codice non è valido.');
  }
  let json: Uint8Array;
  if (code[0] === 'z') {
    if (!canCompress()) fail('Questo browser non sa leggere il codice: aggiornalo e riprova.');
    try {
      json = await through(bytes, new DecompressionStream('deflate-raw'));
    } catch {
      return fail('Il codice è incompleto o rovinato.');
    }
  } else if (code[0] === 'j') json = bytes;
  else return fail('Il codice non è valido.');
  if (json.length > MAX_JSON) fail('Il codice è troppo lungo.');

  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(json));
  } catch {
    return fail('Il codice è incompleto o rovinato.');
  }
  return cleanPayload(raw);
}

function decodeDeckCode(code: string): { payload: SharePayload; discarded: string[] } {
  const [cards, name = '', ...rest] = code.slice(1).split('.');
  if (rest.length || cards.length % 3 !== 0) fail('Il codice del mazzo non è valido.');
  let deckName = '';
  try {
    deckName = new TextDecoder('utf-8', { fatal: true }).decode(fromB64url(name));
  } catch {
    fail('Il codice del mazzo non è valido.');
  }
  const codes = cards.match(/.{3}/g) ?? [];
  if (!codes.every((c) => CODE_RE.test(c))) fail('Il codice del mazzo non è valido.');
  return cleanPayload({ v: 1, deck: { name: deckName, cards: codes } });
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

export function cleanPayload(raw: unknown): { payload: SharePayload; discarded: string[] } {
  if (!isObj(raw) || raw.v !== 1) fail('Il codice non viene da ALEA o è di una versione più nuova.');
  const r = raw as Record<string, unknown>;
  const payload: SharePayload = { v: 1 };
  const discarded: string[] = [];

  if (r.deck !== undefined) {
    const d = r.deck;
    if (!isObj(d) || !Array.isArray(d.cards) || d.cards.length > 60 || !d.cards.every((c) => typeof c === 'string' && c.length <= 8))
      fail('Il mazzo nel codice non è valido.');
    const deck = d as { name?: unknown; cards: string[] };
    const name = typeof deck.name === 'string' ? deck.name.trim().slice(0, 40) : '';
    payload.deck = { name: name || 'Mazzo ricevuto', cards: deck.cards.slice() };
  }

  // Prima gli Imprevisti: le carte create possono portarne in gioco uno creato.
  if (r.threats !== undefined) {
    const { mods, discarded: bad } = cleanThreatMods(r.threats);
    discarded.push(...bad);
    if (Object.keys(mods).length) payload.threats = mods;
  }
  const madeThreats = Object.keys(payload.threats ?? {}).filter(isCustomThreat);

  // Poi le carte create: le modifiche alle carte del catalogo possono indicarle.
  if (r.custom !== undefined) {
    if (!Array.isArray(r.custom)) fail('Le carte create nel codice non sono valide.');
    const { cards, discarded: bad } = cleanIncoming(r.custom, 60, madeThreats);
    discarded.push(...bad);
    if (cards.length) payload.custom = cards;
  }
  const known = new Set([...(payload.custom ?? []).map((c) => c.code), ...madeThreats]);

  if (r.cards !== undefined) {
    if (!isObj(r.cards)) fail('Le carte nel codice non sono valide.');
    const cards: Overrides = {};
    for (const [code, o] of Object.entries(r.cards as Record<string, unknown>)) {
      if (!CODES.has(code)) {
        discarded.push(`${code}: carta che non esiste in questa versione.`);
        continue;
      }
      const ov = pickOverride(o);
      if (!ov) {
        discarded.push(`${code}: modifica non valida.`);
        continue;
      }
      let errors: string[];
      try {
        errors = applyOverridesWith(known, CARDS, OFFICIAL_OVERRIDES, { [code]: ov }).errors;
      } catch {
        errors = [`${code}: modifica non valida.`];
      }
      if (errors.length) discarded.push(...errors);
      else cards[code] = ov;
    }
    payload.cards = cards;
  }

  if (!payload.deck && !payload.cards && !payload.custom && !payload.threats) fail('Il codice è vuoto.');
  return { payload, discarded };
}

/** Solo i campi che una modifica può avere, con il tipo giusto. */
function pickOverride(o: unknown): CardOverride | null {
  if (!isObj(o)) return null;
  const out: CardOverride = {};
  if (o.cost !== undefined) {
    if (typeof o.cost !== 'number') return null;
    out.cost = o.cost;
  }
  if (o.presence !== undefined) {
    if (typeof o.presence !== 'number') return null;
    out.presence = o.presence;
  }
  if (o.kind !== undefined) {
    if (o.kind !== 'event' && o.kind !== 'character') return null;
    out.kind = o.kind;
  }
  if (o.effects !== undefined) {
    if (!Array.isArray(o.effects)) return null;
    out.effects = upgradeEffects(JSON.parse(JSON.stringify(o.effects)));
  }
  if (o.team !== undefined) {
    if (typeof o.team !== 'string') return null;
    out.team = o.team;
  }
  if (o.next !== undefined) {
    if (typeof o.next !== 'string') return null;
    out.next = o.next;
  }
  return Object.keys(out).length ? out : null;
}

/** Le modifiche locali che riguardano le carte di un mazzo. */
export function overridesFor(cards: string[], overrides: Overrides): Overrides {
  const out: Overrides = {};
  for (const c of cards) if (Object.hasOwn(overrides, c)) out[c] = overrides[c];
  return out;
}

/** Le modifiche ricevute, con i codici delle carte e degli Imprevisti creati cambiati come nei tuoi (vedi mergeCustom e mergeThreats). */
export function remapOverrides(cards: Overrides, map: Record<string, string>, threats: Record<string, string> = {}): Overrides {
  const out: Overrides = {};
  for (const [code, o] of Object.entries(cards)) out[code] = o.effects ? { ...o, effects: remapThreatRefs(remapCardRefs(o.effects, map), threats) } : o;
  return out;
}
