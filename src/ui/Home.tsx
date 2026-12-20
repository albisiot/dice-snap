// Schermata iniziale: scelta del mazzo e della difficoltà, partita in corso, menu.
import { BOT_LEVELS, type BotLevel } from '../engine/bot';
import { CONFIG } from '../engine/config';
import type { MatchRecord } from '../engine/match';
import { GAME_SUBTITLE, GAME_TITLE } from '../engine/theme';
import { Die } from './common';
import { promptInstall, useInstallState } from './pwa';
import type { Deck, Settings } from './store';

const SPEEDS = [
  { v: 0.6, label: 'Lenta' },
  { v: 1, label: 'Normale' },
  { v: 1.8, label: 'Veloce' },
];

export function Home({
  decks,
  settings,
  saved,
  deckError,
  onSettings,
  onPlay,
  onResume,
  onGo,
}: {
  decks: Deck[];
  settings: Settings;
  saved: MatchRecord | null;
  deckError: string | null;
  onSettings: (s: Settings) => void;
  onPlay: () => void;
  onResume: () => void;
  onGo: (screen: 'decks' | 'cards' | 'editor' | 'guide') => void;
}) {
  const deck = decks.find((d) => d.id === settings.deckId) ?? decks[0];
  const savedTurn = saved ? Math.min(saved.turns.length + 1, CONFIG.turns) : 0;
  const install = useInstallState();

  return (
    <div className="app home-app">
      <div className="home">
        <div className="home-col logo-col">
          <div className="logo">
            <div className="dice-row">
              <Die n={3} size={34} />
              <Die n={5} size={34} />
              <Die n={6} size={34} />
            </div>
            <h1>{GAME_TITLE}</h1>
            <p>{GAME_SUBTITLE}</p>
          </div>
        </div>

        <div className="home-col play-col">
          {saved && (
            <button className="btn primary big" onClick={onResume}>
              Riprendi la partita (turno {savedTurn})
            </button>
          )}

          <div className="panel play">
            <label className="field">
              <span>Mazzo</span>
              <select value={deck?.id} onChange={(e) => onSettings({ ...settings, deckId: e.target.value })}>
                {decks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.cards.length}/{CONFIG.deckSize})
                  </option>
                ))}
              </select>
            </label>
            <div className="field">
              <span>Avversario</span>
              <div className="seg">
                {BOT_LEVELS.map((l) => (
                  <button
                    key={l.v}
                    className={settings.level === l.v ? 'on' : ''}
                    onClick={() => onSettings({ ...settings, level: l.v as BotLevel })}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
              <span className="small muted">{BOT_LEVELS.find((l) => l.v === settings.level)?.help}</span>
            </div>
            {deckError && <div className="error">{deckError}</div>}
            <button
              className={saved ? 'btn' : 'btn primary big'}
              disabled={!!deckError}
              onClick={onPlay}
              title={saved ? 'Una nuova partita sostituisce quella in corso' : undefined}
            >
              {saved ? 'Nuova partita' : 'Gioca'}
            </button>
            {saved && <span className="small muted replace-note">Una nuova partita sostituisce quella in corso.</span>}
          </div>
        </div>

        <div className="home-col menu-col">
          <div className="menu">
            <button className="btn" onClick={() => onGo('decks')}>
              Mazzi <span className="muted small">crea e modifica</span>
            </button>
            <button className="btn" onClick={() => onGo('cards')}>
              Carte <span className="muted small">tutto il catalogo</span>
            </button>
            <button className="btn" onClick={() => onGo('guide')}>
              Come si gioca <span className="muted small">regole e momenti</span>
            </button>
            <button className="btn" onClick={() => onGo('editor')}>
              EDITOR <span className="muted small">carte e Imprevisti</span>
            </button>
          </div>

          <div className="field speed">
            <span>Velocità dello svelamento</span>
            <div className="seg">
              {SPEEDS.map((s) => (
                <button key={s.v} className={settings.speed === s.v ? 'on' : ''} onClick={() => onSettings({ ...settings, speed: s.v })}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          {install === 'prompt' && (
            <button className="btn install" onClick={() => void promptInstall()}>
              Installa l'app <span className="muted small">si gioca anche senza rete</span>
            </button>
          )}
          {install === 'ios' && (
            <p className="small muted install-hint">
              Per averla come app: tocca <b>Condividi</b> e poi <b>Aggiungi alla schermata Home</b>. Funziona anche senza rete.
            </p>
          )}
          <p className="small muted home-note">
            Si gioca contro il computer, tutto nel browser. Mazzi, modifiche e partita in corso restano salvati su questo dispositivo.
          </p>
        </div>
      </div>
    </div>
  );
}
