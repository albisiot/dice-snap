// Mazzi (catalogo libero) e consultazione delle carte.
import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react';
import { CONFIG } from '../engine/config';
import { cardPlainText } from '../engine/effects/compile';
import { ABILITY_NAMES, FACTION_NAMES, FAMILY_NAMES, RARITY_NAMES } from '../engine/theme';
import { FAMILIES, FAMILY_ABILITIES, type Ability, type CardDef, type Faction, type Family, type Rarity } from '../engine/types';
import { useBack } from './back';
import { BigCard, Die, HandCard, Modal, RARITY_COLOR } from './common';
import { newId, type Deck } from './store';

/** Nessuna carta creata: sempre lo stesso elenco, così la griglia non si ridisegna per niente. */
const NONE: CardDef[] = [];

export function CardBrowser({ cards, picked, onPick, mine = NONE }: { cards: CardDef[]; picked?: Set<string>; onPick?: (c: CardDef) => void; mine?: CardDef[] }) {
  const mineSet = useMemo(() => new Set(mine.map((c) => c.code)), [mine]);
  const [onlyMine, setOnlyMine] = useState(false);
  const [rar, setRar] = useState<Rarity | 0>(0);
  const [fac, setFac] = useState<Faction | ''>('');
  const [fam, setFam] = useState<Family | ''>('');
  const [cost, setCost] = useState<number>(-1);
  const [tal, setTal] = useState<Ability | ''>('');
  const [q, setQ] = useState('');
  const [info, setInfo] = useState<CardDef | null>(null);
  // Mentre scrivi, la casella si aggiorna subito; l'elenco (centinaia di carte) si ridisegna appena c'è tempo,
  // e se scrivi un'altra lettera prima che abbia finito ricomincia da quella.
  const query = useDeferredValue(q);
  // Nome, talenti ed effetti di ogni carta in minuscolo, preparati alla prima ricerca e poi riusati (prima si rifacevano a ogni lettera).
  const searchText = useMemo(() => new Map<string, string>(), [cards]);
  const list = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const textOf = (c: CardDef) => {
      let t = searchText.get(c.code);
      if (t === undefined) {
        t = `${c.name}\n${c.talents.map((a) => ABILITY_NAMES[a]).join(', ')}\n${cardPlainText(c)}`.toLowerCase();
        searchText.set(c.code, t);
      }
      return t;
    };
    return cards
      .filter((c) => (!onlyMine || mineSet.has(c.code)) && (!rar || c.rarity === rar) && (!fac || c.faction === fac) && (!fam || c.family === fam) && (!tal || c.talents.includes(tal)) && (cost < 0 || (cost === 6 ? c.cost >= 6 : c.cost === cost)))
      .filter((c) => !needle || textOf(c).includes(needle))
      .sort((a, b) => a.rarity - b.rarity || a.cost - b.cost || a.name.localeCompare(b.name));
  }, [cards, rar, fac, fam, cost, tal, query, onlyMine, mineSet, searchText]);

  return (
    <div className="page" style={{ padding: 0 }}>
      <div className="filters">
        <input placeholder="Cerca nome, talento o effetto…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, minWidth: 140 }} />
        <select value={cost} onChange={(e) => setCost(Number(e.target.value))} aria-label="Costo">
          <option value={-1}>Ogni Costo</option>
          {[0, 1, 2, 3, 4, 5, 6].map((c) => (
            <option key={c} value={c}>
              Costo {c === 6 ? '6 o più' : c}
            </option>
          ))}
        </select>
        <select value={tal} onChange={(e) => setTal(e.target.value as Ability | '')} aria-label="Talento">
          <option value="">Ogni talento</option>
          {FAMILIES.map((f) => (
            <optgroup key={f} label={FAMILY_NAMES[f]}>
              {FAMILY_ABILITIES[f].map((a) => (
                <option key={a} value={a}>
                  {ABILITY_NAMES[a]}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      <div className="filters">
        {([1, 2, 3, 4, 5] as Rarity[]).map((r) => (
          <button key={r} className={`chip ${rar === r ? 'on' : ''}`} style={{ borderColor: RARITY_COLOR[r] }} onClick={() => setRar(rar === r ? 0 : r)}>
            {RARITY_NAMES[r]}
          </button>
        ))}
      </div>
      <div className="filters">
        {(['hero', 'villain', 'neutral'] as Faction[]).map((f) => (
          <button key={f} className={`chip ${fac === f ? 'on' : ''}`} onClick={() => setFac(fac === f ? '' : f)}>
            {FACTION_NAMES[f]}
          </button>
        ))}
        {FAMILIES.map((f) => (
          <button key={f} className={`chip ${fam === f ? 'on' : ''}`} onClick={() => setFam(fam === f ? '' : f)}>
            {FAMILY_NAMES[f]}
          </button>
        ))}
        {mineSet.size > 0 && (
          <button className={`chip ${onlyMine ? 'on' : ''}`} onClick={() => setOnlyMine(!onlyMine)} title="Solo le carte che hai creato con l'EDITOR">
            ✎ Create da te ({mineSet.size})
          </button>
        )}
      </div>
      <div className="muted small">
        {list.length} carte{onPick ? ' · tocca per aggiungere o togliere, tieni premuto o usa ⓘ per i dettagli' : ' · tocca per i dettagli'}
      </div>
      <CardGrid list={list} picked={picked} mineSet={mineSet} onPick={onPick} onInfo={setInfo} />
      {info && (
        <Modal onClose={() => setInfo(null)} title={mineSet.has(info.code) ? `${info.code} · creata da te` : info.code}>
          <BigCard card={info} />
          {onPick && (
            <div className="page" style={{ paddingTop: 0 }}>
              <button
                className="btn primary"
                onClick={() => {
                  onPick(info);
                  setInfo(null);
                }}
              >
                {picked?.has(info.code) ? 'Togli dal mazzo' : 'Aggiungi al mazzo'}
              </button>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

type CardGridProps = {
  list: CardDef[];
  picked?: Set<string>;
  mineSet: Set<string>;
  onPick?: (c: CardDef) => void;
  onInfo: (c: CardDef) => void;
};

/** La griglia delle carte: si ridisegna solo se cambia quello che mostra, non a ogni lettera scritta nella ricerca. */
const CardGrid = memo(function CardGrid({ list, picked, mineSet, onPick, onInfo }: CardGridProps) {
  return (
    <div className="grid-cards">
      {list.map((c) => (
        <div key={c.code} style={{ position: 'relative' }}>
          <HandCard card={c} inDeck={picked?.has(c.code)} mine={mineSet.has(c.code)} onClick={() => (onPick ? onPick(c) : onInfo(c))} />
          {onPick && (
            <button
              className="icon-btn"
              style={{ position: 'absolute', bottom: -6, right: -6, width: 24, height: 24, fontSize: 12 }}
              onClick={() => onInfo(c)}
              aria-label="Dettagli"
            >
              i
            </button>
          )}
        </div>
      ))}
    </div>
  );
});

function Curve({ cards }: { cards: CardDef[] }) {
  const counts = [0, 1, 2, 3, 4, 5, 6].map((c) => cards.filter((x) => (c === 6 ? x.cost >= 6 : x.cost === c)).length);
  const max = Math.max(1, ...counts);
  return (
    <div className="curve" title="Curva dei Costi">
      {counts.map((n, i) => (
        <div key={i} style={{ height: `${(n / max) * 100}%`, minHeight: 3, background: n ? 'var(--gold)' : undefined }}>
          <span>{i === 6 ? '6+' : i}</span>
        </div>
      ))}
    </div>
  );
}

export function DeckEditor({ deck, cards, mine, onSave, onCancel }: { deck: Deck; cards: CardDef[]; mine?: CardDef[]; onSave: (d: Deck) => void; onCancel: () => void }) {
  const [name, setName] = useState(deck.name);
  // Le carte speciali e quelle da finire non stanno nei mazzi.
  const free = useMemo(() => cards.filter((c) => !c.only), [cards]);
  const [list, setList] = useState<string[]>(deck.cards.filter((c) => free.some((x) => x.code === c)));
  const [start] = useState(list);
  /** La freccia in alto e il tasto Indietro: le modifiche non salvate non si perdono senza dirlo. */
  const leave = () => {
    const dirty = name !== deck.name || list.length !== start.length || list.some((c) => !start.includes(c));
    if (!dirty || confirm('Il mazzo ha modifiche non salvate. Uscire senza salvare?')) onCancel();
  };
  useBack(leave, 1);
  const byCode = new Map(cards.map((c) => [c.code, c]));
  // Stabili fra un disegno e l'altro: scrivendo il nome del mazzo la griglia delle carte non si ridisegna.
  const picked = useMemo(() => new Set(list), [list]);
  const toggle = useCallback(
    (c: CardDef) =>
      setList((l) => (l.includes(c.code) ? l.filter((x) => x !== c.code) : l.length < CONFIG.deckSize ? [...l, c.code] : l)),
    [],
  );
  const deckCards = list.map((c) => byCode.get(c)!).filter(Boolean);
  const ok = list.length === CONFIG.deckSize;
  return (
    <div className="app">
      <div className="topbar">
        <button className="icon-btn" onClick={leave} aria-label="Indietro">
          ←
        </button>
        <h2>Mazzo</h2>
        <button className="btn primary small" disabled={!ok} onClick={() => onSave({ ...deck, name: name.trim() || 'Mazzo', cards: list })}>
          Salva
        </button>
      </div>
      <div className="page">
        <div className="panel">
          <div className="row">
            <input value={name} onChange={(e) => setName(e.target.value)} className="grow" aria-label="Nome del mazzo" />
            <b style={{ color: ok ? 'var(--ok)' : 'var(--warn)' }}>
              {list.length}/{CONFIG.deckSize}
            </b>
          </div>
          <div className="row" style={{ marginTop: 10, alignItems: 'flex-end' }}>
            <Curve cards={deckCards} />
            <div className="grow small muted" style={{ paddingLeft: 8 }}>
              {([1, 2, 3, 4, 5] as Rarity[]).map((r) => {
                const n = deckCards.filter((c) => c.rarity === r).length;
                return n ? (
                  <span key={r} className="chip" style={{ borderColor: RARITY_COLOR[r], margin: 2 }}>
                    {RARITY_NAMES[r]} {n}
                  </span>
                ) : null;
              })}
            </div>
          </div>
          <div className="row wrap" style={{ marginTop: 16, gap: 4 }}>
            {deckCards
              .slice()
              .sort((a, b) => a.cost - b.cost)
              .map((c) => (
                <button key={c.code} className="chip" onClick={() => toggle(c)} title="Togli">
                  <Die n={c.cost} size={14} /> {c.name} ✕
                </button>
              ))}
            {list.length === 0 && <span className="muted small">Scegli {CONFIG.deckSize} personaggi diversi qui sotto.</span>}
          </div>
        </div>
        {free.length < cards.length && <p className="muted small">Qui non ci sono le carte create che arrivano solo con un effetto e quelle ancora da finire.</p>}
        <CardBrowser cards={free} picked={picked} onPick={toggle} mine={mine} />
      </div>
    </div>
  );
}

export function DeckList({
  decks,
  activeId,
  cards,
  mine,
  onChange,
  onSelect,
  onShare,
  onImport,
  onBack,
}: {
  decks: Deck[];
  activeId: string;
  cards: CardDef[];
  mine?: CardDef[];
  onChange: (d: Deck[]) => void;
  onSelect: (id: string) => void;
  onShare: (d: Deck) => void;
  onImport: () => void;
  onBack: () => void;
}) {
  const [editing, setEditing] = useState<Deck | null>(null);
  const byCode = new Map(cards.map((c) => [c.code, c]));
  if (editing) {
    return (
      <DeckEditor
        deck={editing}
        cards={cards}
        mine={mine}
        onCancel={() => setEditing(null)}
        onSave={(d) => {
          const exists = decks.some((x) => x.id === d.id);
          onChange(exists ? decks.map((x) => (x.id === d.id ? d : x)) : [...decks, d]);
          onSelect(d.id);
          setEditing(null);
        }}
      />
    );
  }
  return (
    <div className="app">
      <div className="topbar">
        <button className="icon-btn" onClick={onBack} aria-label="Indietro">
          ←
        </button>
        <h2>Mazzi</h2>
        <button className="btn small" onClick={onImport} title="Importa un mazzo da un link o un codice">
          Importa
        </button>
        <button className="btn small" onClick={() => setEditing({ id: newId(), name: 'Nuovo mazzo', cards: [] })}>
          + Nuovo
        </button>
      </div>
      <div className="page">
        <p className="muted small">Un mazzo ha {CONFIG.deckSize} carte diverse, scelte liberamente dal catalogo. Il mazzo con ★ è quello con cui giochi. Con «Condividi» mandi un mazzo a qualcuno con un link.</p>
        {decks.map((d) => {
          const valid = d.cards.length === CONFIG.deckSize && d.cards.every((c) => byCode.has(c) && !byCode.get(c)!.only);
          const avg = valid ? (d.cards.reduce((a, c) => a + byCode.get(c)!.cost, 0) / d.cards.length).toFixed(1) : '—';
          return (
            <div key={d.id} className="panel deck-item">
              <button className="icon-btn" onClick={() => onSelect(d.id)} aria-label="Usa questo mazzo" style={{ color: d.id === activeId ? 'var(--gold2)' : undefined }}>
                {d.id === activeId ? '★' : '☆'}
              </button>
              <div className="grow">
                <b>{d.name}</b>
                <div className="muted small">
                  {d.cards.length}/{CONFIG.deckSize} carte · Costo medio {avg} {valid ? '' : d.cards.some((c) => byCode.get(c)?.only) ? '· contiene una carta che ora arriva solo con un effetto o è da finire' : '· incompleto'}
                </div>
              </div>
              <div className="deck-actions">
                <button className="btn small" onClick={() => setEditing(d)}>
                  Modifica
                </button>
                <button className="btn small" onClick={() => onShare(d)} title="Condividi con un link">
                  Condividi
                </button>
                <button className="btn small" onClick={() => setEditing({ ...d, id: newId(), name: `${d.name} (copia)` })} title="Duplica">
                  ⧉
                </button>
                {decks.length > 1 && (
                  <button
                    className="btn small danger"
                    onClick={() => {
                      if (confirm(`Eliminare il mazzo «${d.name}»?`)) {
                        const rest = decks.filter((x) => x.id !== d.id);
                        onChange(rest);
                        if (activeId === d.id) onSelect(rest[0].id);
                      }
                    }}
                    title="Elimina"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CardsScreen({ cards, mine, onBack }: { cards: CardDef[]; mine?: CardDef[]; onBack: () => void }) {
  return (
    <div className="app">
      <div className="topbar">
        <button className="icon-btn" onClick={onBack} aria-label="Indietro">
          ←
        </button>
        <h2>Carte</h2>
      </div>
      <div className="page">
        <CardBrowser cards={cards} mine={mine} />
      </div>
    </div>
  );
}
