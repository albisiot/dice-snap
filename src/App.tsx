// Navigazione fra le schermate e stato salvato nel browser.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { THREATS, catalogWith, type Overrides } from './data/catalog';
import { buildDb } from './engine/effects/compile';
import { validateDeck } from './engine/game';
import { newMatch, type MatchRecord } from './engine/match';
import { CardsScreen, DeckList } from './ui/Decks';
import { Editor } from './ui/Editor';
import { Guide } from './ui/Guide';
import { Home } from './ui/Home';
import { Match } from './ui/Match';
import { codeFromText, decodeShare, overridesFor } from './ui/share';
import { ImportDialog, PasteDialog, ShareDialog, type Decoded, type ShareRequest } from './ui/ShareDialogs';
import {
  loadDecks,
  loadMatch,
  loadOverrides,
  loadSettings,
  saveDecks,
  saveMatch,
  saveOverrides,
  saveSettings,
  newId,
  type Deck,
  type Settings,
} from './ui/store';

type Screen = 'home' | 'match' | 'decks' | 'cards' | 'editor' | 'guide';

function freshSeed(): number {
  return (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
}

export function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [decks, setDecks] = useState<Deck[]>(loadDecks);
  const [overrides, setOverrides] = useState<Overrides>(loadOverrides);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [record, setRecord] = useState<MatchRecord | null>(loadMatch);
  const [matchKey, setMatchKey] = useState(0);
  const [sharing, setSharing] = useState<ShareRequest | null>(null);
  const [pasting, setPasting] = useState(false);
  const [incoming, setIncoming] = useState<Decoded | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  // Un link di condivisione (…#alea=codice): si legge all'avvio e a ogni cambio dell'indirizzo.
  useEffect(() => {
    const check = () => {
      const code = codeFromText(location.hash.replace(/^#/, ''));
      if (!location.hash.includes('alea=')) return;
      history.replaceState(null, '', location.pathname + location.search);
      if (!code) {
        setNotice({ text: 'Il link di condivisione non è valido.', error: true });
        return;
      }
      decodeShare(code).then(
        (d) => {
          setSharing(null);
          setPasting(false);
          setIncoming(d);
        },
        (e: Error) => setNotice({ text: e.message, error: true }),
      );
    };
    check();
    window.addEventListener('hashchange', check);
    return () => window.removeEventListener('hashchange', check);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), notice.error ? 8000 : 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const catalog = useMemo(() => catalogWith(overrides).cards, [overrides]);
  const deck = decks.find((d) => d.id === settings.deckId) ?? decks[0];
  const deckError = useMemo(() => {
    if (!deck) return 'Crea un mazzo per giocare.';
    const db = buildDb(catalog, THREATS);
    return validateDeck(db, deck.cards);
  }, [deck, catalog]);

  const updateDecks = (d: Deck[]) => {
    setDecks(d);
    saveDecks(d);
  };
  const updateSettings = (s: Settings) => {
    setSettings(s);
    saveSettings(s);
  };
  const updateOverrides = (o: Overrides) => {
    setOverrides(o);
    saveOverrides(o);
  };

  const startMatch = () => {
    if (!deck || deckError) return;
    const rec = newMatch(catalog, THREATS, deck.cards, settings.level, freshSeed());
    saveMatch(rec);
    setRecord(rec);
    setMatchKey((k) => k + 1);
    setScreen('match');
  };

  const back = () => setScreen('home');

  const shareDeck = (d: Deck) => setSharing({ title: `il mazzo «${d.name}»`, deck: d, deckMods: overridesFor(d.cards, overrides) });
  const acceptImport = (applyCards: boolean) => {
    if (!incoming) return;
    const { payload } = incoming;
    const done: string[] = [];
    const cards = payload.cards ?? {};
    const nCards = Object.keys(cards).length;
    if (payload.deck) {
      let name = payload.deck.name;
      for (let i = 2; decks.some((d) => d.name === name); i++) name = `${payload.deck.name} (${i})`;
      const d: Deck = { id: newId(), name, cards: payload.deck.cards };
      updateDecks([...decks, d]);
      updateSettings({ ...settings, deckId: d.id });
      done.push(`Mazzo «${name}» aggiunto e scelto per giocare.`);
    }
    if (nCards && (applyCards || !payload.deck)) {
      updateOverrides({ ...overrides, ...cards });
      done.push(nCards === 1 ? 'Applicata 1 carta modificata.' : `Applicate ${nCards} carte modificate.`);
    }
    setIncoming(null);
    if (screen !== 'match') setScreen(payload.deck ? 'decks' : 'editor');
    setNotice({ text: done.length ? done.join(' ') : 'Niente da aggiungere.' });
  };

  const overlays = (
    <>
      {sharing && <ShareDialog req={sharing} onClose={() => setSharing(null)} />}
      {pasting && (
        <PasteDialog
          onClose={() => setPasting(false)}
          onDecoded={(d) => {
            setPasting(false);
            setIncoming(d);
          }}
        />
      )}
      {incoming && <ImportDialog data={incoming} overrides={overrides} onCancel={() => setIncoming(null)} onAccept={acceptImport} />}
      {notice && (
        <div className={`toast ${notice.error ? 'bad' : ''}`} role="status" onClick={() => setNotice(null)}>
          {notice.text}
        </div>
      )}
    </>
  );
  const view = (el: ReactNode) => (
    <>
      {el}
      {overlays}
    </>
  );

  if (screen === 'match' && record) {
    return view(
      <Match
        key={matchKey}
        record={record}
        speed={settings.speed}
        onExit={() => {
          setRecord(loadMatch());
          back();
        }}
        onRematch={startMatch}
      />,
    );
  }
  if (screen === 'decks') {
    return view(
      <DeckList
        decks={decks}
        activeId={deck?.id ?? ''}
        cards={catalog}
        onChange={updateDecks}
        onSelect={(id) => updateSettings({ ...settings, deckId: id })}
        onShare={shareDeck}
        onImport={() => setPasting(true)}
        onBack={back}
      />,
    );
  }
  if (screen === 'cards') return view(<CardsScreen cards={catalog} onBack={back} />);
  if (screen === 'editor') {
    return view(
      <Editor
        overrides={overrides}
        onChange={updateOverrides}
        onShare={(title, cards) => setSharing({ title, cards })}
        onImport={() => setPasting(true)}
        onBack={back}
      />,
    );
  }
  if (screen === 'guide') {
    return view(
      <div className="app">
        <div className="topbar">
          <button className="icon-btn" onClick={back} aria-label="Indietro">
            ←
          </button>
          <h2>Come si gioca</h2>
        </div>
        <Guide />
      </div>,
    );
  }
  return view(
    <Home
      decks={decks}
      settings={settings}
      saved={record}
      deckError={deckError}
      onSettings={updateSettings}
      onPlay={startMatch}
      onResume={() => {
        setMatchKey((k) => k + 1);
        setScreen('match');
      }}
      onGo={setScreen}
    />,
  );
}
