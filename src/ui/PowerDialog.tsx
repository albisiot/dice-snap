// «Quanto è forte?»: il bot gioca da solo tante partite con la carta e senza, e la pagina dice che differenza fa.
import { useEffect, useRef, useState } from 'react';
import { powerSummary, type PowerPair, type PowerVerdict } from '../engine/power';
import { W } from '../engine/theme';
import type { CardDef, Threat } from '../engine/types';
import { Modal } from './common';
import { Pick } from './editorParts';
import { measurePower } from './powerClient';

/** Coppie di partite per ogni giro: 200 partite. */
const ROUND = 100;
const VERDICTS: Record<PowerVerdict, string> = {
  none: 'Ancora troppo poche partite per dirlo.',
  strong: 'Molto forte: aiuta a vincere molto più di una carta qualsiasi dello stesso Costo.',
  good: 'Buona: aiuta un po’ più di una carta qualsiasi dello stesso Costo.',
  even: 'Nella media: non si vede differenza con una carta qualsiasi dello stesso Costo.',
  low: 'Un po’ debole: aiuta meno di una carta qualsiasi dello stesso Costo.',
  weak: 'Molto debole: una carta qualsiasi dello stesso Costo al suo posto rende molto di più.',
};
const COLORS: Record<PowerVerdict, string> = { none: 'var(--muted)', strong: 'var(--gold2)', good: 'var(--ok)', even: 'var(--text)', low: 'var(--warn)', weak: 'var(--warn)' };
const num = (n: number) => String(Math.abs(n)).replace('.', ',');

export function PowerDialog({ card, cards, threats, deck, onClose }: { card: CardDef; cards: CardDef[]; threats: Threat[]; /** Il tuo mazzo, se si può giocare. */ deck: { name: string; cards: string[] } | null; onClose: () => void }) {
  const [where, setWhere] = useState<'any' | 'mine'>('any');
  const [pairs, setPairs] = useState<PowerPair[]>([]);
  /** La prossima coppia da giocare, e quante se ne avevano all'inizio di questo giro. */
  const [next, setNext] = useState(0);
  const [base, setBase] = useState(0);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const start = () => {
    const from = next;
    const to = from + ROUND;
    setNext(to);
    setBase(pairs.length);
    setError(null);
    setRunning(true);
    stop.current = measurePower({
      cards,
      threats,
      card,
      ...(where === 'mine' && deck ? { deck: deck.cards } : {}),
      from,
      to,
      onPairs: (p) => setPairs((l) => [...l, ...p]),
      onDone: () => setRunning(false),
      onError: (why) => {
        setError(why);
        setRunning(false);
      },
    });
  };
  const halt = () => {
    stop.current?.();
    setRunning(false);
  };
  const s = powerSummary(pairs);
  const shown = s.pairs > 0;
  const bar = (label: string, n: number, color: string) => (
    <div className="power-row">
      <span className="small">{label}</span>
      <div className="power-bar">
        <div style={{ width: `${n}%`, background: color }} />
      </div>
      <b>{n}</b>
    </div>
  );
  return (
    <Modal onClose={onClose} title={`Quanto è forte «${card.name || 'questa carta'}»?`}>
      <div className="page power">
        <p className="muted small" style={{ margin: 0 }}>
          Il bot gioca contro se stesso tante partite a due a due, uguali in tutto: in una c'è la tua carta (di solito già in mano all'inizio), nell'altra al suo posto una carta qualsiasi
          dello stesso Costo.
        </p>
        {deck && (
          <Pick
            label="Con quale mazzo"
            value={where}
            options={[
              { v: 'any', label: 'mazzi a caso, ogni volta diversi' },
              { v: 'mine', label: `il tuo mazzo «${deck.name}»` },
            ]}
            onChange={(v) => {
              halt();
              setWhere(v as 'any' | 'mine');
              setPairs([]);
              setNext(0);
            }}
          />
        )}
        {shown && (
          <>
            <b role="status" style={{ color: COLORS[s.verdict] }}>
              {VERDICTS[s.verdict]}
            </b>
            <div className="muted small">Partite vinte su 100:</div>
            {bar('con la carta', s.with, 'var(--gold)')}
            {bar('con un’altra', s.without, 'var(--muted)')}
            {s.verdict !== 'none' && (
              <div className="small">
                A fine partita vale in media <b>{s.gain === 0 ? `quanto l'altra` : `${num(s.gain)} ${W.pres} in ${s.gain > 0 ? 'più' : 'meno'}`}</b> <span className="muted">(può sbagliare di {num(s.error)})</span>.
              </div>
            )}
          </>
        )}
        {running && <progress max={ROUND} value={pairs.length - base} aria-label="Partite giocate" />}
        {next > 0 && (
          <div className="muted small">
            {pairs.length * 2} partite giocate{running ? ` su ${(base + ROUND) * 2}…` : '.'}
          </div>
        )}
        {error && <div className="error small">Non riesco a giocare le partite: {error}</div>}
        <div className="row wrap">
          {running ? (
            <button type="button" className="btn" onClick={halt}>
              Ferma
            </button>
          ) : (
            <button type="button" className="btn primary" onClick={start}>
              {pairs.length ? 'Altre 200 partite' : 'Gioca 200 partite'}
            </button>
          )}
        </div>
        <div className="muted small">
          È solo un'indicazione: il bot non sa sfruttare ogni combinazione, e una carta fatta per un mazzo preciso rende di più lì. Più partite, risultato più sicuro.
        </div>
      </div>
    </Modal>
  );
}
