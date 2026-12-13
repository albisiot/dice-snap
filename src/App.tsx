// Navigazione fra le schermate e stato salvato nel browser.
import { useMemo, useState } from 'react';
import { THREATS, catalogWith, type Overrides } from './data/catalog';
import { buildDb } from './engine/effects/compile';
import { validateDeck } from './engine/game';
import { newMatch, type MatchRecord } from './engine/match';
import { CardsScreen, DeckList } from './ui/Decks';
import { Editor } from './ui/Editor';
import { Guide } from './ui/Guide';
import { Home } from './ui/Home';
import { Match } from './ui/Match';
import {
  loadDecks,
  loadMatch,
  loadOverrides,
  loadSettings,
  saveDecks,
  saveMatch,
  saveOverrides,
  saveSettings,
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

  if (screen === 'match' && record) {
    return (
      <Match
        key={matchKey}
        record={record}
        speed={settings.speed}
        onExit={() => {
          setRecord(loadMatch());
          back();
        }}
        onRematch={startMatch}
      />
    );
  }
  if (screen === 'decks') {
    return (
      <DeckList
        decks={decks}
        activeId={deck?.id ?? ''}
        cards={catalog}
        onChange={updateDecks}
        onSelect={(id) => updateSettings({ ...settings, deckId: id })}
        onBack={back}
      />
    );
  }
  if (screen === 'cards') return <CardsScreen cards={catalog} onBack={back} />;
  if (screen === 'editor') return <Editor overrides={overrides} onChange={updateOverrides} onBack={back} />;
  if (screen === 'guide') {
    return (
      <div className="app">
        <div className="topbar">
          <button className="icon-btn" onClick={back} aria-label="Indietro">
            ←
          </button>
          <h2>Come si gioca</h2>
        </div>
        <Guide />
      </div>
    );
  }
  return (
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
    />
  );
}
