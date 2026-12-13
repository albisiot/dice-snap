// Finestre per condividere (link o codice) e per importare ciò che si riceve.
import { useEffect, useMemo, useState } from 'react';
import { CARDS, THREATS, catalogWith, type Overrides } from '../data/catalog';
import { buildDb } from '../engine/effects/compile';
import { validateDeck } from '../engine/game';
import { Modal } from './common';
import { codeFromText, decodeShare, encodeShare, shareLink, type SharePayload } from './share';
import type { Deck } from './store';

export interface ShareRequest {
  title: string;
  deck?: Deck;
  /** Carte modificate da condividere (EDITOR). */
  cards?: Overrides;
  /** Con un mazzo: le modifiche locali alle sue carte, da allegare se si vuole. */
  deckMods?: Overrides;
}

export type Decoded = Awaited<ReturnType<typeof decodeShare>>;

const NAMES = new Map(CARDS.map((c) => [c.code, c.name]));
const nameOf = (code: string) => NAMES.get(code) ?? `${code} (sconosciuta)`;
const namesOf = (codes: string[]) => codes.map(nameOf).join(', ');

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
  const [withMods, setWithMods] = useState(true);
  const [code, setCode] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const p: SharePayload = { v: 1 };
    if (req.deck) p.deck = { name: req.deck.name, cards: req.deck.cards };
    const cards = req.cards ?? (withMods && modCodes.length ? req.deckMods : undefined);
    if (cards) p.cards = cards;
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

  return (
    <Modal onClose={onClose} title={`Condividi ${req.title}`}>
      <div className="share-box">
        {req.deck && (
          <p className="small" style={{ margin: 0 }}>
            Il mazzo <b>«{req.deck.name}»</b>, {req.deck.cards.length} carte.
          </p>
        )}
        {req.cards && (
          <p className="small" style={{ margin: 0 }}>
            {cardCodes.length === 1 ? 'La carta modificata' : `${cardCodes.length} carte modificate`}: {namesOf(cardCodes)}.
          </p>
        )}
        {modCodes.length > 0 && (
          <label className="check">
            <input type="checkbox" checked={withMods} onChange={(e) => setWithMods(e.target.checked)} />
            <span>
              Allega le mie modifiche alle sue carte ({namesOf(modCodes)})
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
  onCancel,
  onAccept,
}: {
  data: Decoded;
  overrides: Overrides;
  onCancel: () => void;
  onAccept: (applyCards: boolean) => void;
}) {
  const { payload, discarded } = data;
  const cardCodes = Object.keys(payload.cards ?? {});
  const [applyCards, setApplyCards] = useState(true);
  const replaced = cardCodes.filter((c) => Object.hasOwn(overrides, c) && JSON.stringify(overrides[c]) !== JSON.stringify(payload.cards![c]));
  const deckError = useMemo(() => {
    if (!payload.deck) return null;
    const local = applyCards ? { ...overrides, ...payload.cards } : overrides;
    return validateDeck(buildDb(catalogWith(local).cards, THREATS), payload.deck.cards);
  }, [payload, overrides, applyCards]);
  const nothing = !payload.deck && cardCodes.length === 0;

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
        {discarded.length > 0 && <div className="error">Scartate perché non valide: {discarded.join(' ')}</div>}
        {nothing && <div className="small muted">Non c'è niente da importare.</div>}
        <div className="row">
          <span className="grow" />
          <button className="btn small" onClick={onCancel}>
            Annulla
          </button>
          <button className="btn primary small" disabled={nothing} onClick={() => onAccept(applyCards)}>
            {payload.deck ? 'Aggiungi ai miei mazzi' : 'Applica le modifiche'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
