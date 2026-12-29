// La situazione da cui comincia una prova dell'EDITOR: turno, Imprevisti, carte già in gioco e altre carte in mano.
import { CONFIG } from '../engine/config';
import type { TrialScene } from '../engine/game';
import { W } from '../engine/theme';
import type { CardDef, Side, Threat } from '../engine/types';
import { Modal } from './common';
import { cardOptions } from './EffectBox';
import { Pick } from './editorParts';
import { isCustomCode } from '../data/custom';

/** Quante carte in più si possono avere in mano (quella da provare si pesca). */
const MAX_HAND = CONFIG.startingHand;

/** Una situazione salvata, senza le carte e gli Imprevisti che non ci sono più; null se è quella normale. */
export function cleanScene(raw: unknown, cards: CardDef[], threats: Threat[]): TrialScene | null {
  const x = (raw && typeof raw === 'object' ? raw : {}) as TrialScene;
  const known = new Map(cards.map((c) => [c.code, c]));
  const turn = Number.isInteger(x.turn) ? Math.min(Math.max(1, x.turn!), CONFIG.turns) : 1;
  const its = Array.from({ length: CONFIG.zones }, (_, z) => {
    const id = Array.isArray(x.threats) ? x.threats[z] : null;
    return typeof id === 'string' && threats.some((t) => t.id === id) ? id : null;
  });
  const board = (Array.isArray(x.board) ? x.board : []).filter((b) => {
    const c = b && known.get(b.code);
    return !!c && c.kind !== 'event' && (b.side === 0 || b.side === 1) && Number.isInteger(b.zone) && b.zone >= 0 && b.zone < CONFIG.zones;
  });
  const hand = (Array.isArray(x.hand) ? x.hand : []).filter((c) => known.has(c)).slice(0, MAX_HAND);
  if (turn === 1 && its.every((t) => !t) && !board.length && !hand.length) return null;
  return { turn, threats: its, board, hand };
}

/** «dal turno 4, con 3 carte in gioco»: in breve, per il bottone. */
export function sceneText(s: TrialScene | null): string {
  if (!s) return '';
  const n = s.board?.length ?? 0;
  const parts = [`dal turno ${s.turn ?? 1}`, n ? (n === 1 ? 'con 1 carta in gioco' : `con ${n} carte in gioco`) : '', s.threats?.some(Boolean) ? `con gli ${W.threats} scelti` : ''];
  return parts.filter(Boolean).join(', ');
}

export function TrialDialog({
  scene,
  what,
  cards,
  threats,
  onChange,
  onStart,
  onClose,
}: {
  scene: TrialScene | null;
  /** Che cosa si prova: il nome, e se è un Imprevisto (sta nel primo rione). */
  what: { name: string; threat: boolean; code: string };
  cards: CardDef[];
  threats: Threat[];
  onChange: (s: TrialScene | null) => void;
  onStart: () => void;
  onClose: () => void;
}) {
  const s: Required<TrialScene> = { turn: 1, threats: Array(CONFIG.zones).fill(null), board: [], hand: [], ...scene };
  const patch = (p: Partial<TrialScene>) => onChange(cleanScene({ ...s, ...p }, cards, threats));
  const names = new Map(cards.map((c) => [c.code, c.name]));
  const units = () => cardOptions(cards.filter((c) => c.kind !== 'event'), isCustomCode);
  const add = (side: Side, zone: number) => {
    const at = s.board.map((b, i) => ({ ...b, i })).filter((b) => b.side === side && b.zone === zone);
    return (
      <div className="scene-side">
        <span className="muted small">{side === 0 ? 'Le tue carte' : "Le carte dell'avversario"}</span>
        <div className="row wrap" style={{ gap: 6 }}>
          {at.map((b) => (
            <button type="button" key={b.i} className="chip on" onClick={() => patch({ board: s.board.filter((_, k) => k !== b.i) })} title="Togli">
              {names.get(b.code)} ✕
            </button>
          ))}
          {at.length < CONFIG.slots && <Pick bare label={side === 0 ? 'Una tua carta' : "Una carta dell'avversario"} value="" current="+ Aggiungi" options={units} onChange={(code) => patch({ board: [...s.board, { side, zone, code }] })} />}
        </div>
      </div>
    );
  };
  return (
    <Modal onClose={onClose} title={`Prova «${what.name}» da una situazione pronta`}>
      <div className="scene">
        <p className="muted small" style={{ margin: 0 }}>
          Scegli da dove comincia la prova. Le carte già in gioco ci sono dal turno prima, senza il loro «All'arrivo». Quello che non scegli è a caso, come in una partita normale.
        </p>
        <Pick
          label="Si comincia dal turno"
          value={String(s.turn)}
          options={Array.from({ length: CONFIG.turns }, (_, i) => ({ v: String(i + 1), label: i === CONFIG.turns - 1 ? `${i + 1} (l'ultimo)` : String(i + 1) }))}
          onChange={(v) => patch({ turn: Number(v) })}
        />
        {Array.from({ length: CONFIG.zones }, (_, z) => (
          <section key={z} className="scene-zone">
            <h4>
              {W.zone.charAt(0).toUpperCase() + W.zone.slice(1)} {z + 1}
            </h4>
            {what.threat && z === 0 ? (
              <div className="small">
                {W.threat}: <b>{what.name}</b>, quello che stai provando.
              </div>
            ) : (
              <Pick
                label={W.threat}
                value={s.threats[z] ?? ''}
                current={threats.find((t) => t.id === s.threats[z])?.name ?? 'a caso'}
                options={() => [{ v: '', label: 'a caso' }, ...threats.map((t) => ({ v: t.id, label: t.name, hint: t.place }))]}
                onChange={(id) => patch({ threats: s.threats.map((t, k) => (k === z ? id || null : t === id ? null : t)) })}
              />
            )}
            {add(0, z)}
            {add(1, z)}
          </section>
        ))}
        <section className="scene-zone">
          <h4>In mano{what.threat ? '' : `, insieme a «${what.name}»`}</h4>
          <div className="row wrap" style={{ gap: 6 }}>
            {s.hand.map((c, i) => (
              <button type="button" key={c} className="chip on" onClick={() => patch({ hand: s.hand.filter((_, k) => k !== i) })} title="Togli">
                {names.get(c)} ✕
              </button>
            ))}
            {s.hand.length < MAX_HAND && (
              <Pick
                bare
                label="Una carta in mano"
                value=""
                current="+ Aggiungi"
                options={() => cardOptions(cards.filter((c) => c.code !== what.code && !s.hand.includes(c.code)), isCustomCode)}
                onChange={(code) => patch({ hand: [...s.hand, code] })}
              />
            )}
          </div>
        </section>
        <div className="muted small">Resta così per le prossime prove, finché non la azzeri.</div>
        <div className="row wrap" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn small" disabled={!scene} onClick={() => onChange(null)}>
            Azzera
          </button>
          <button type="button" className="btn primary small" onClick={onStart}>
            ▶ Comincia la prova
          </button>
        </div>
      </div>
    </Modal>
  );
}
