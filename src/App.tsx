// Navigazione fra le schermate e stato salvato nel browser.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { fullCatalog, type Overrides } from './data/catalog';
import { customFor, customRefs, dropCardRefs, mergeCustom, type MergeResult } from './data/custom';
import { dropThreatRefs, dropThreatRules, isCustomThreat, mergeThreats, remapThreatRefs, threatsFor, threatsWith, type ThreatOverrides } from './data/threatMods';
import { CONFIG } from './engine/config';
import type { CardDef, EffectSpec } from './engine/types';
import { rememberCardNames } from './engine/effects/templates';
import { setExtraThreats } from './engine/effects/threatList';
import { validateDeck } from './engine/game';
import { newMatch, prepareMatch, trialMatch, type MatchRecord, type TrialWhat } from './engine/match';
import { backState, useBack } from './ui/back';
import { CardsScreen, DeckList } from './ui/Decks';
import { Home } from './ui/Home';
// EDITOR e Guida stanno in file a parte, caricati quando servono (vedi ui/later.tsx).
import { Editor, Guide } from './ui/later';
import { Match } from './ui/Match';
import { BrokenMatch, Safe } from './ui/Safe';
import { codeFromText, decodeShare, overridesFor, remapOverrides } from './ui/share';
import { ImportDialog, PasteDialog, ShareDialog, type Decoded, type ShareRequest } from './ui/ShareDialogs';
import {
  loadCustom,
  loadDecks,
  loadMatch,
  loadOverrides,
  loadSettings,
  loadThreatMods,
  saveCustom,
  saveDecks,
  saveMatch,
  saveOverrides,
  saveSettings,
  saveThreatMods,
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
  const [customRaw, setCustomRaw] = useState<unknown>(loadCustom);
  const [threatRaw, setThreatRaw] = useState<unknown>(loadThreatMods);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [record, setRecord] = useState<MatchRecord | null>(loadMatch);
  const [matchKey, setMatchKey] = useState(0);
  const [sharing, setSharing] = useState<ShareRequest | null>(null);
  const [pasting, setPasting] = useState(false);
  const [incoming, setIncoming] = useState<Decoded | null>(null);
  // Scheda dell'EDITOR da aprire (dopo un'importazione di soli Imprevisti: «Imprevisti»).
  const [editorTab, setEditorTab] = useState<{ tab: 'cards' | 'threats'; n: number }>({ tab: 'cards', n: 0 });
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  // Un link di condivisione (…#alea=codice): si legge all'avvio e a ogni cambio dell'indirizzo.
  useEffect(() => {
    const check = () => {
      const code = codeFromText(location.hash.replace(/^#/, ''));
      if (!location.hash.includes('alea=')) return;
      history.replaceState(backState(), '', location.pathname + location.search);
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

  // C'è una partita da riprendere: appena l'app è ferma se ne compila il catalogo, così «Riprendi» parte subito.
  useEffect(() => {
    if (!record) return;
    const go = () => {
      try {
        prepareMatch(record);
      } catch {
        /* se il catalogo salvato non va, se ne accorge la partita quando si apre */
      }
    };
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(go, { timeout: 3000 });
      return () => window.cancelIdleCallback(id);
    }
    const t = setTimeout(go, 1000);
    return () => clearTimeout(t);
  }, [record]);

  // Gli Imprevisti ufficiali con le tue modifiche e quelli creati (ricontrollati: quelli non validi si ignorano).
  // Prima delle carte: i loro effetti possono portare in gioco un Imprevisto creato.
  const threatSet = useMemo(() => threatsWith(threatRaw), [threatRaw]);
  const threats = threatSet.threats;
  const threatMods = (threatRaw && typeof threatRaw === 'object' && !Array.isArray(threatRaw) ? threatRaw : {}) as ThreatOverrides;
  // Carte ufficiali con le modifiche + carte create (ricontrollate a ogni cambio, anche degli Imprevisti).
  const full = useMemo(() => {
    void threatSet;
    return fullCatalog(overrides, customRaw);
  }, [overrides, customRaw, threatSet]);
  const catalog = full.cards;
  const custom = full.custom;
  const deck = decks.find((d) => d.id === settings.deckId) ?? decks[0];
  // I nomi delle carte create, per i testi degli effetti (come faceva prima la compilazione qui sotto, che non serve più).
  useMemo(() => rememberCardNames(catalog), [catalog]);
  const deckError = useMemo(() => {
    if (!deck) return 'Crea un mazzo per giocare.';
    // Per controllare il mazzo basta sapere quali carte esistono: compilare gli effetti di tutto il catalogo
    // (circa 40 ms all'avvio, di più sui telefoni) non serve.
    return validateDeck({ cards: Object.fromEntries(catalog.map((c) => [c.code, c])) }, deck.cards);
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
  /** Toglie dalle carte del catalogo modificate gli effetti che indicano qualcosa di cancellato. */
  const dropFromOverrides = (drop: (effects: EffectSpec[]) => EffectSpec[]) => {
    const next: Overrides = {};
    let changed = false;
    for (const [code, o] of Object.entries(overrides)) {
      const effects = o.effects && drop(o.effects);
      changed ||= !!o.effects && effects!.length !== o.effects.length;
      next[code] = o.effects ? { ...o, effects } : o;
    }
    if (changed) updateOverrides(next);
  };
  /** Nuove carte create; removed: il codice di una carta cancellata, da togliere anche dai mazzi. */
  const updateCustom = (list: CardDef[], removed?: string) => {
    if (removed) {
      // Una carta cancellata sparisce dai mazzi e dagli effetti che la indicavano (anche nelle modifiche alle carte del catalogo).
      list = list.map((c) => ({ ...c, effects: dropCardRefs(c.effects, removed) }));
      if (decks.some((d) => d.cards.includes(removed))) updateDecks(decks.map((d) => ({ ...d, cards: d.cards.filter((c) => c !== removed) })));
      dropFromOverrides((e) => dropCardRefs(e, removed));
    }
    setCustomRaw(list);
    saveCustom(list);
  };
  /** Imprevisti modificati e creati; removed: il codice di uno creato appena cancellato, da togliere dagli effetti delle carte. */
  const updateThreatMods = (m: ThreatOverrides, removed?: string) => {
    if (removed) {
      const list = custom.map((c) => ({ ...c, effects: dropThreatRefs(c.effects, removed) }));
      if (list.some((c, i) => c.effects.length !== custom[i].effects.length)) updateCustom(list);
      dropFromOverrides((e) => dropThreatRefs(e, removed));
    }
    // Anche le regole degli altri Imprevisti che diventavano quello cancellato.
    const next = removed ? dropThreatRules(m, removed) : m;
    setThreatRaw(next);
    saveThreatMods(next);
  };
  /** Carte create e Imprevisti ricevuti (link o file): si aggiungono ai tuoi, con i codici sistemati. */
  const receive = (cards: CardDef[], its: ThreatOverrides = {}) => {
    const tm = mergeThreats(threatMods, its);
    if (Object.keys(its).length) updateThreatMods(tm.mods);
    // Un Imprevisto per cui non c'era più posto non si può indicare.
    const lost = Object.keys(its).filter((id) => isCustomThreat(id) && !Object.hasOwn(tm.map, id));
    const fix = (e: EffectSpec[]) => remapThreatRefs(lost.reduce(dropThreatRefs, e), tm.map);
    const m: MergeResult = mergeCustom(custom, cards.map((c) => ({ ...c, effects: fix(c.effects) })));
    if (m.added.length) updateCustom(m.list);
    return { cards: m, threats: tm };
  };

  const startMatch = () => {
    if (!deck || deckError) return;
    const rec = newMatch(catalog, threats, deck.cards, settings.level, freshSeed());
    saveMatch(rec);
    setRecord(rec);
    setMatchKey((k) => k + 1);
    setScreen('match');
  };

  /** Una partita di prova dell'EDITOR: sopra l'EDITOR, che resta aperto com'è. Non si salva. */
  const [trial, setTrial] = useState<{ rec: MatchRecord; what: TrialWhat; n: number; scroll: number } | null>(null);
  const startTrial = (what: TrialWhat) => {
    // Il mazzo scelto, se si può giocare; altrimenti dodici carte del catalogo.
    const cards = deck && !deckError ? deck.cards : catalog.slice(0, CONFIG.deckSize).map((c) => c.code);
    setTrial((t) => ({ rec: trialMatch(catalog, threats, cards, settings.level, freshSeed(), what), what, n: (t?.n ?? 0) + 1, scroll: t?.scroll ?? window.scrollY }));
  };
  const exitTrial = () => {
    if (!trial) return;
    const y = trial.scroll;
    setTrial(null);
    // I nomi visti nella prova (magari non salvati) tornano quelli di prima.
    rememberCardNames(catalog);
    setExtraThreats(threats);
    requestAnimationFrame(() => window.scrollTo(0, y));
  };
  useBack(exitTrial, 1, !!trial);
  const inTrial = !!trial;
  useEffect(() => {
    if (inTrial) window.scrollTo(0, 0);
  }, [inTrial]);

  const back = () => setScreen('home');
  const exitMatch = () => {
    setRecord(loadMatch());
    back();
  };
  // Il tasto Indietro del telefono fa come la freccia in alto; la partita resta salvata.
  useBack(screen === 'match' ? exitMatch : back, 0, screen !== 'home');

  const shareDeck = (d: Deck) => {
    const deckMods = overridesFor(d.cards, overrides);
    // Le carte create nel mazzo e quelle che le carte (anche modificate) del mazzo indicano.
    const mine = customFor([...d.cards, ...Object.values(deckMods).flatMap((o) => customRefs(o.effects))], custom);
    setSharing({ title: `il mazzo «${d.name}»`, deck: d, deckMods, custom: mine, threats: threatsFor([...mine, ...Object.values(deckMods)].map((c) => c.effects), threatMods) });
  };
  const acceptImport = (applyCards: boolean) => {
    if (!incoming) return;
    const { payload } = incoming;
    const done: string[] = [];
    const cards = payload.cards ?? {};
    const nCards = Object.keys(cards).length;
    // Le carte create arrivano sempre (un mazzo che le contiene senza di loro non si gioca).
    const { cards: m, threats: tm } = receive(payload.custom ?? [], payload.threats);
    if (m.added.length) done.push(m.added.length === 1 ? `Aggiunta la carta creata «${m.added[0].name}».` : `Aggiunte ${m.added.length} carte create.`);
    if (m.full.length) done.push(`Non c'era posto per: ${m.full.join(', ')}.`);
    if (payload.deck) {
      let name = payload.deck.name;
      for (let i = 2; decks.some((d) => d.name === name); i++) name = `${payload.deck.name} (${i})`;
      const d: Deck = { id: newId(), name, cards: payload.deck.cards.map((c) => m.map[c] ?? c) };
      updateDecks([...decks, d]);
      updateSettings({ ...settings, deckId: d.id });
      done.push(`Mazzo «${name}» aggiunto e scelto per giocare.`);
    }
    if (nCards && (applyCards || !payload.deck)) {
      updateOverrides({ ...overrides, ...remapOverrides(cards, m.map, tm.map) });
      done.push(nCards === 1 ? 'Applicata 1 carta modificata.' : `Applicate ${nCards} carte modificate.`);
    }
    const nThreats = Object.keys(payload.threats ?? {}).length;
    if (tm.changed.length) done.push(tm.changed.length === 1 ? 'Applicato 1 Imprevisto modificato.' : `Applicati ${tm.changed.length} Imprevisti modificati.`);
    if (tm.added.length) done.push(tm.added.length === 1 ? `Aggiunto l'Imprevisto «${tm.added[0]}».` : `Aggiunti ${tm.added.length} Imprevisti creati.`);
    if (tm.full.length) done.push(`Non c'era posto per: ${tm.full.join(', ')}.`);
    setIncoming(null);
    if (!payload.deck) setEditorTab((t) => ({ tab: nThreats && !nCards && !payload.custom?.length ? 'threats' : 'cards', n: t.n + 1 }));
    if (screen !== 'match') setScreen(payload.deck ? 'decks' : 'editor');
    if (!done.length && (m.same.length || tm.same.length)) done.push(m.same.length ? 'Avevi già queste carte.' : 'Avevi già questi Imprevisti.');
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
      {incoming && <ImportDialog data={incoming} overrides={overrides} custom={custom} threatMods={threatMods} onCancel={() => setIncoming(null)} onAccept={acceptImport} />}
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
      <Safe key={matchKey} fallback={(e) => <BrokenMatch error={e} onRestart={deckError ? undefined : startMatch} onBack={exitMatch} />}>
        <Match record={record} speed={settings.speed} onExit={exitMatch} onRematch={startMatch} />
      </Safe>,
    );
  }
  if (screen === 'decks') {
    return view(
      <DeckList
        decks={decks}
        activeId={deck?.id ?? ''}
        cards={catalog}
        mine={custom}
        onChange={updateDecks}
        onSelect={(id) => updateSettings({ ...settings, deckId: id })}
        onShare={shareDeck}
        onImport={() => setPasting(true)}
        onBack={back}
      />,
    );
  }
  if (screen === 'cards') return view(<CardsScreen cards={catalog} mine={custom} onBack={back} />);
  if (screen === 'editor') {
    return view(
      <>
        <div className="screen" hidden={!!trial}>
          <Editor
            key={editorTab.n}
            initialTab={editorTab.tab}
            overrides={overrides}
            onChange={updateOverrides}
            custom={custom}
            customErrors={full.customErrors}
            onCustomChange={updateCustom}
            onReceive={receive}
            threats={threats}
            threatMods={threatMods}
            threatErrors={threatSet.errors}
            onThreatChange={updateThreatMods}
            onShare={setSharing}
            onImport={() => setPasting(true)}
            onTry={startTrial}
            deck={deck && !deckError ? deck : null}
            onNotice={(text) => setNotice({ text })}
            onBack={back}
          />
        </div>
        {trial && (
          <Safe key={trial.n} fallback={(e) => <BrokenMatch error={e} trial onRestart={() => startTrial(trial.what)} onBack={exitTrial} />}>
            <Match record={trial.rec} speed={settings.speed} onExit={exitTrial} onRematch={() => startTrial(trial.what)} />
          </Safe>
        )}
      </>,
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
