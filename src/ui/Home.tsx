// Schermata iniziale: scelta del mazzo e della difficoltà, partita in corso, menu.
// Stile «Progetto»: una tavola tecnica con il titolo, il dado quotato e le voci del menu come riquadri.
import type { ReactNode } from 'react';
import { BOT_LEVELS, type BotLevel } from '../engine/bot';
import { CONFIG } from '../engine/config';
import type { MatchRecord } from '../engine/match';
import { GAME_SUBTITLE, GAME_TITLE } from '../engine/theme';
import { promptInstall, useInstallState } from './pwa';
import type { Deck, Settings } from './store';

const SPEEDS = [
  { v: 0.6, label: 'Lenta' },
  { v: 1, label: 'Normale' },
  { v: 1.8, label: 'Veloce' },
];

/** Il dado in assonometria, con le quote: solo decorazione. */
function IsoDie() {
  return (
    <svg className="iso-die" viewBox="0 0 84 96" aria-hidden="true">
      <path d="M40 8L68 24V56L40 72L12 56V24Z" fill="rgba(255,211,92,.12)" stroke="#eaf3ff" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M12 24L40 40L68 24M40 40V72" fill="none" stroke="#eaf3ff" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M40 8V40M12 56L40 40M68 56L40 40" fill="none" stroke="#8fd8ff" strokeWidth="1" strokeDasharray="3 3" opacity=".6" />
      <ellipse cx="40" cy="24" rx="4.2" ry="2.4" fill="#ffd35c" />
      <circle cx="19.5" cy="37" r="2.7" fill="#ffd35c" />
      <circle cx="32.5" cy="59" r="2.7" fill="#ffd35c" />
      <circle cx="47" cy="60" r="2.7" fill="#ffd35c" />
      <circle cx="54" cy="48" r="2.7" fill="#ffd35c" />
      <circle cx="61" cy="36" r="2.7" fill="#ffd35c" />
      <path d="M76 24V56M73 24h6M73 56h6" fill="none" stroke="#8fd8ff" strokeWidth="1.1" />
      <text x="80" y="43" fontFamily="'IBM Plex Mono', monospace" fontSize="9" fill="#8fd8ff">
        6
      </text>
      <path d="M12 84H68M12 80v8M68 80v8" fill="none" stroke="#8fd8ff" strokeWidth="1.1" />
      <text x="40" y="96" textAnchor="middle" fontFamily="'IBM Plex Mono', monospace" fontSize="9" fill="#8fd8ff">
        1 DADO
      </text>
    </svg>
  );
}

/** Le icone gialle delle voci del menu (contorni, 24×24). */
const ICONS: Record<'decks' | 'cards' | 'guide' | 'editor', ReactNode> = {
  decks: (
    <>
      <rect x="8" y="3" width="12" height="16" rx="1" />
      <path d="M5 7v12a2 2 0 0 0 2 2h9" />
    </>
  ),
  cards: (
    <>
      <rect x="3" y="3" width="7" height="9" />
      <rect x="14" y="3" width="7" height="9" />
      <rect x="3" y="15" width="7" height="6" />
      <rect x="14" y="15" width="7" height="6" />
    </>
  ),
  guide: (
    <>
      <path d="M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3z" />
      <path d="M21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z" />
    </>
  ),
  editor: (
    <>
      <path d="M4 20l4-1 11-11-3-3L5 16z" />
      <path d="M14 7l3 3" />
    </>
  ),
};

const MENU: { go: 'decks' | 'cards' | 'guide' | 'editor'; ref: string; name: string; sub: string }[] = [
  { go: 'decks', ref: 'A1', name: 'Mazzi', sub: 'crea e modifica' },
  { go: 'cards', ref: 'A2', name: 'Carte', sub: 'tutto il catalogo' },
  { go: 'guide', ref: 'B1', name: 'Come si gioca', sub: 'regole e momenti' },
  { go: 'editor', ref: 'B2', name: 'EDITOR', sub: 'carte e Imprevisti' },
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
            <div className="logo-meta" aria-hidden="true">
              <span>TAV. 01 · CITTÀ DI {GAME_TITLE}</span>
              <span>SCALA 1:1</span>
            </div>
            <div className="logo-main">
              <h1>{GAME_TITLE}</h1>
              <IsoDie />
            </div>
            <p className="logo-tag">
              <svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true">
                <path d="M1 0v12M1 6h17" stroke="#8fd8ff" strokeWidth="1.2" />
                <path d="M1 6l7-3v6z" fill="#8fd8ff" />
              </svg>
              <span>
                <b>{GAME_SUBTITLE}</b>
              </span>
              <svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true">
                <path d="M17 0v12M0 6h17" stroke="#8fd8ff" strokeWidth="1.2" />
                <path d="M17 6l-7-3v6z" fill="#8fd8ff" />
              </svg>
            </p>
          </div>
        </div>

        <div className="home-col play-col">
          {saved && (
            <button className="btn primary big" onClick={onResume}>
              Riprendi la partita (turno {savedTurn})
            </button>
          )}

          <div className="panel play marks">
            <span className="ptab" aria-hidden="true">
              Nuova partita
            </span>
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
                    aria-pressed={settings.level === l.v}
                    onClick={() => onSettings({ ...settings, level: l.v as BotLevel })}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
              <span className="small muted">{BOT_LEVELS.find((l) => l.v === settings.level)?.help}</span>
            </div>
            {deckError && <div className="error">{deckError}</div>}
            {!saved && !deckError && (
              <span className="hand-note" aria-hidden="true">
                si parte da qui
                <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="#ffd35c" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 4c9 0 14 5 14 15" />
                  <path d="M12 15l5 5 4-6" />
                </svg>
              </span>
            )}
            <button
              className={saved ? 'btn' : 'btn primary big play-btn'}
              disabled={!!deckError}
              onClick={onPlay}
              title={saved ? 'Una nuova partita sostituisce quella in corso' : undefined}
            >
              {saved ? (
                'Nuova partita'
              ) : (
                <>
                  <svg width="26" height="26" viewBox="0 0 20 20" aria-hidden="true">
                    <rect x="1.5" y="1.5" width="17" height="17" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
                    <g fill="currentColor">
                      <circle cx="6" cy="6" r="1.6" />
                      <circle cx="14" cy="6" r="1.6" />
                      <circle cx="10" cy="10" r="1.6" />
                      <circle cx="6" cy="14" r="1.6" />
                      <circle cx="14" cy="14" r="1.6" />
                    </g>
                  </svg>
                  Gioca
                  <svg width="28" height="14" viewBox="0 0 28 14" aria-hidden="true">
                    <path d="M0 7h25M19 1l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.4" />
                  </svg>
                </>
              )}
            </button>
            {saved && <span className="small muted replace-note">Una nuova partita sostituisce quella in corso.</span>}
          </div>
        </div>

        <div className="home-col menu-col">
          <nav className="menu" aria-label="Menu">
            {MENU.map((m) => (
              <button key={m.go} className="tile" onClick={() => onGo(m.go)}>
                <span className="ref" aria-hidden="true">
                  {m.ref}
                </span>
                <svg
                  className="ico"
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#ffd35c"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  {ICONS[m.go]}
                </svg>
                <span className="tn">{m.name}</span>
                <span className="ts">{m.sub}</span>
              </button>
            ))}
          </nav>

          <div className="field speed">
            <span>Velocità dello svelamento</span>
            <div className="seg">
              {SPEEDS.map((s) => (
                <button
                  key={s.v}
                  className={settings.speed === s.v ? 'on' : ''}
                  aria-pressed={settings.speed === s.v}
                  onClick={() => onSettings({ ...settings, speed: s.v })}
                >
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
