// Finestre per condividere (link o codice) e per importare ciò che si riceve.
import { useEffect, useMemo, useState } from 'react';
import { CARDS, OFFICIAL_OVERRIDES, THREATS, applyOverridesWith, type Overrides } from '../data/catalog';
import { mergeCustom } from '../data/custom';
import { mergeThreats, threatCounts, threatName, type ThreatOverrides } from '../data/threatMods';
import { buildDb } from '../engine/effects/compile';
import { validateDeck } from '../engine/game';
import { W } from '../engine/theme';
import type { CardDef } from '../engine/types';
import { Modal } from './common';
import { codeFromText, decodeShare, encodeShare, remapOverrides, shareLink, type SharePayload } from './share';
import type { Deck } from './store';

export interface ShareRequest {
  title: string;
  deck?: Deck;
  /** Carte modificate da condividere (EDITOR). */
  cards?: Overrides;
  /** Con un mazzo: le modifiche locali alle sue carte, da allegare se si vuole. */
  deckMods?: Overrides;
  /** Carte create con l'EDITOR (con un mazzo: quelle che contiene, vanno sempre insieme). */
  custom?: CardDef[];
  /** Imprevisti modificati o creati con l'EDITOR (con un mazzo o una carta: quelli creati che i loro effetti portano in gioco). */
  threats?: ThreatOverrides;
}

export type Decoded = Awaited<ReturnType<typeof decodeShare>>;

const NAMES = new Map(CARDS.map((c) => [c.code, c.name]));
/** Nomi delle carte: prima quelle create indicate (es. quelle ricevute), poi il catalogo. */
const namer = (extra: CardDef[] = []) => {
  const local = new Map(extra.map((c) => [c.code, c.name]));
  const nameOf = (code: string) => local.get(code) ?? NAMES.get(code) ?? `${code} (sconosciuta)`;
  return (codes: string[]) => codes.map(nameOf).join(', ');
};

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* alcuni browser non lo permettono: si prova alla vecchia maniera */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export function ShareDialog({ req, onClose }: { req: ShareRequest; onClose: () => void }) {
  const modCodes = Object.keys(req.deckMods ?? {});
  const namesOfMods = namer(req.custom);
  const [withMods, setWithMods] = useState(true);
  const [code, setCode] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const p: SharePayload = { v: 1 };
    if (req.deck) p.deck = { name: req.deck.name, cards: req.deck.cards };
    const cards = req.cards ?? (withMods && modCodes.length ? req.deckMods : undefined);
    if (cards) p.cards = cards;
    if (req.custom?.length) p.custom = req.custom;
    if (req.threats && Object.keys(req.threats).length) p.threats = req.threats;
    setCode(null);
    void encodeShare(p).then((c) => live && setCode(c));
    return () => {
      live = false;
    };
  }, [req, withMods]);

  const link = code ? shareLink(code) : '';
  const copy = async (text: string, what: string) => setStatus((await copyText(text)) ? `${what} copiato.` : 'Non riesco a copiare: seleziona il testo e copialo a mano.');
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const cardCodes = Object.keys(req.cards ?? {});
  const customs = req.custom ?? [];
  const namesOf = namer(customs);

  return (
    <Modal onClose={onClose} title={`Condividi ${req.title}`}>
      <div className="share-box">
        {req.deck && (
          <p className="small" style={{ margin: 0 }}>
            Il mazzo <b>«{req.deck.name}»</b>, {req.deck.cards.length} carte.
          </p>
        )}
        {req.cards && cardCodes.length > 0 && (
          <p className="small" style={{ margin: 0 }}>
            {cardCodes.length === 1 ? 'La carta modificata' : `${cardCodes.length} carte modificate`}: {namesOf(cardCodes)}.
          </p>
        )}
        {customs.length > 0 && (
          <p className="small" style={{ margin: 0 }}>
            {customs.length === 1 ? 'La carta creata da te' : `${customs.length} carte create da te`}: {customs.map((c) => c.name).join(', ')}
            {req.deck ? ' (vanno insieme al mazzo, chi lo riceve non le ha).' : '.'}
          </p>
        )}
        {req.threats && Object.keys(req.threats).length > 0 && (
          <p className="small" style={{ margin: 0 }}>
            {W.threats} ({threatCounts(req.threats).text}): {Object.keys(req.threats).map((id) => threatName(id, req.threats)).join(', ')}.
          </p>
        )}
        {modCodes.length > 0 && (
          <label className="check">
            <input type="checkbox" checked={withMods} onChange={(e) => setWithMods(e.target.checked)} />
            <span>
              Allega le mie modifiche alle sue carte ({namesOfMods(modCodes)})
            </span>
          </label>
        )}
        <textarea className="share-link" readOnly rows={3} value={link || 'Preparo il link…'} onFocus={(e) => e.currentTarget.select()} aria-label="Link da condividere" />
        <div className="row wrap">
          {canShare && (
            <button
              className="btn primary small"
              disabled={!code}
              onClick={() => navigator.share({ title: `ALEA: ${req.title}`, text: `${req.title} per ALEA`, url: link }).catch(() => undefined)}
            >
              Condividi…
            </button>
          )}
          <button className={`btn small ${canShare ? '' : 'primary'}`} disabled={!code} onClick={() => void copy(link, 'Link')}>
            Copia il link
          </button>
          <button className="btn small" disabled={!code} onClick={() => void copy(code!, 'Codice')}>
            Copia solo il codice
          </button>
        </div>
        {status && <div className="small">{status}</div>}
        <p className="small muted" style={{ margin: 0 }}>
          Chi apre il link vede cosa riceve e sceglie se aggiungerlo. Il link o il codice si possono anche incollare in «Importa» (Mazzi o EDITOR).
        </p>
      </div>
    </Modal>
  );
}

export function PasteDialog({ onClose, onDecoded }: { onClose: () => void; onDecoded: (d: Decoded) => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const code = codeFromText(text);
    if (!code) {
      setError('Non trovo un link o un codice di ALEA nel testo.');
      return;
    }
    setBusy(true);
    try {
      onDecoded(await decodeShare(code));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal onClose={onClose} title="Importa da link o codice">
      <div className="share-box">
        <textarea
          className="share-link"
          rows={4}
          autoFocus
          placeholder="Incolla qui il link (…#alea=…) o il codice"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
        />
        {error && <div className="error">{error}</div>}
        <div className="row">
          <span className="grow" />
          <button className="btn small" onClick={onClose}>
            Annulla
          </button>
          <button className="btn primary small" disabled={!text.trim() || busy} onClick={() => void submit()}>
            Continua
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function ImportDialog({
  data,
  overrides,
  custom,
  threatMods,
  onCancel,
  onAccept,
}: {
  data: Decoded;
  overrides: Overrides;
  /** Le tue carte create (per i nomi e per controllare il mazzo). */
  custom: CardDef[];
  /** I tuoi Imprevisti modificati e creati (per dire quali si sostituiscono e quali hai già). */
  threatMods: ThreatOverrides;
  onCancel: () => void;
  onAccept: (applyCards: boolean) => void;
}) {
  const { payload, discarded } = data;
  const cardCodes = Object.keys(payload.cards ?? {});
  const incoming = useMemo(() => payload.custom ?? [], [payload]);
  const namesOf = namer([...custom, ...incoming]);
  const [applyCards, setApplyCards] = useState(true);
  const replaced = cardCodes.filter((c) => Object.hasOwn(overrides, c) && JSON.stringify(overrides[c]) !== JSON.stringify(payload.cards![c]));
  const merged = useMemo(() => mergeCustom(custom, incoming), [custom, incoming]);
  const threatMerge = useMemo(() => mergeThreats(threatMods, payload.threats ?? {}), [threatMods, payload]);
  const deckError = useMemo(() => {
    if (!payload.deck) return null;
    const local = applyCards ? { ...overrides, ...remapOverrides(payload.cards ?? {}, merged.map, threatMerge.map) } : overrides;
    const cards = payload.deck.cards.map((c) => merged.map[c] ?? c);
    const known = new Set(merged.list.map((c) => c.code));
    return validateDeck(buildDb([...applyOverridesWith(known, CARDS, OFFICIAL_OVERRIDES, local).cards, ...merged.list], THREATS), cards);
  }, [payload, overrides, applyCards, merged, threatMerge]);
  const threatIds = Object.keys(payload.threats ?? {});
  const threatKinds = threatCounts(payload.threats ?? {});
  const threatsReplaced = threatKinds.changed.filter((id) => Object.hasOwn(threatMods, id) && JSON.stringify(threatMods[id]) !== JSON.stringify(payload.threats![id]));
  const nothing = !payload.deck && cardCodes.length === 0 && incoming.length === 0 && threatIds.length === 0;

  return (
    <Modal onClose={onCancel} title="Hai ricevuto…">
      <div className="share-box">
        {payload.deck && (
          <div>
            <b>Mazzo «{payload.deck.name}»</b> <span className="muted small">{payload.deck.cards.length} carte</span>
            <div className="small muted">{namesOf(payload.deck.cards)}</div>
            {deckError && <div className="error">Così com'è non si può giocare: {deckError}</div>}
          </div>
        )}
        {cardCodes.length > 0 && (
          <div>
            <b>{cardCodes.length === 1 ? '1 carta modificata' : `${cardCodes.length} carte modificate`}</b>
            <div className="small muted">{namesOf(cardCodes)}</div>
            {replaced.length > 0 && <div className="small">Sostituiscono le tue modifiche a: {namesOf(replaced)}.</div>}
            {payload.deck && (
              <label className="check">
                <input type="checkbox" checked={applyCards} onChange={(e) => setApplyCards(e.target.checked)} />
                <span>Applica anche le carte modificate (valgono per tutte le tue partite nuove)</span>
              </label>
            )}
          </div>
        )}
        {incoming.length > 0 && (
          <div>
            <b>{incoming.length === 1 ? '1 carta creata' : `${incoming.length} carte create`}</b>
            <div className="small muted">{incoming.map((c) => c.name).join(', ')}</div>
            <div className="small">
              Si aggiungono alle tue carte create, senza sostituire niente.
              {merged.same.length > 0 && ` Hai già: ${merged.same.map((c) => c.name).join(', ')}.`}
              {merged.renamed.length > 0 && ` Nome già usato, cambia in: ${merged.renamed.join(', ')}.`}
            </div>
            {merged.full.length > 0 && <div className="error">Non c'è più posto per altre carte create: {merged.full.join(', ')}.</div>}
          </div>
        )}
        {threatIds.length > 0 && (
          <div>
            <b>
              {W.threats}: {threatKinds.text}
            </b>
            <div className="small muted">{threatIds.map((id) => threatName(id, payload.threats)).join(', ')}</div>
            <div className="small">
              Valgono per tutte le tue partite nuove.
              {threatKinds.made.length > 0 && ' Quelli creati si aggiungono ai tuoi, senza sostituire niente.'}
              {threatMerge.same.length > 0 && ` Hai già: ${threatMerge.same.join(', ')}.`}
              {threatsReplaced.length > 0 && ` Sostituiscono le tue modifiche a: ${threatsReplaced.map((id) => threatName(id, threatMods)).join(', ')}.`}
            </div>
          </div>
        )}
        {discarded.length > 0 && <div className="error">Scartate perché non valide: {discarded.join(' ')}</div>}
        {nothing && <div className="small muted">Non c'è niente da importare.</div>}
        <div className="row">
          <span className="grow" />
          <button className="btn small" onClick={onCancel}>
            Annulla
          </button>
          <button className="btn primary small" disabled={nothing} onClick={() => onAccept(applyCards)}>
            {payload.deck ? 'Aggiungi ai miei mazzi' : cardCodes.length || threatKinds.changed.length ? 'Applica le modifiche' : incoming.length ? 'Aggiungi alle mie carte' : `Aggiungi ai miei ${W.threats}`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
