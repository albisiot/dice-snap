// Pezzi dell'EDITOR usati per le carte e per gli Imprevisti: la scelta da un elenco lungo (con ricerca e gruppi),
// i passi indietro («Annulla») e la barra con l'anteprima e «Salva», sempre in vista.
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Modal } from './common';
import { meanings } from './synonyms';

export interface PickOption {
  v: string;
  label: string;
  group?: string;
  /** Una riga che spiega (si cerca anche lì). */
  hint?: string;
}

/**
 * Le voci che adesso non valgono, con il perché. Se non ne vale nessuna l'errore sta in un altro campo: qui non si
 * spegne niente, così si può comunque scegliere.
 */
export function badOptions(options: PickOption[], check?: (v: string) => string | null): Map<string, string> {
  const bad = new Map<string, string>();
  if (check) for (const o of options) {
    const why = check(o.v);
    if (why) bad.set(o.v, why);
  }
  return bad.size === options.length ? new Map() : bad;
}

/** Da quante voci in su un elenco si apre con la ricerca invece che col menu del telefono. */
const LONG = 12;
/** Senza accenti, virgolette e maiuscole: «Affinita» trova «affinità». */
export const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[«»"'’`]/g, ' ')
    .toLowerCase();

/**
 * Le voci che contengono tutte le parole cercate; prima quelle dove stanno nel nome.
 * wide: vale anche il significato delle parole («cura» trova «+1 Influenza»), dopo le voci con le parole esatte.
 */
export function searchOptions(options: PickOption[], query: string, wide = false): PickOption[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return options;
  const senses = wide ? words.map((w) => meanings(w).map(plain)) : null;
  const rank = (o: PickOption) => {
    const name = plain(o.label);
    if (words.every((w) => name.includes(w))) return name.startsWith(words[0]) ? 0 : 1;
    const all = `${name} ${plain(o.group ?? '')} ${plain(o.hint ?? '')} ${o.v}`;
    if (words.every((w) => all.includes(w))) return 2;
    if (!senses) return 5;
    const means = (text: string) => senses.every((s) => s.some((x) => text.includes(x)));
    return means(name) ? 3 : means(all) ? 4 : 5;
  };
  const found = options
    .map((o, i) => ({ o, i, r: rank(o) }))
    .filter((x) => x.r < 5)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.o);
  if (found.length || !senses || words.length < 2) return found;
  // «cura tutte»: nessuna voce dice tutto, quindi quelle che dicono almeno una parola (prima chi ne dice di più).
  const some = (o: PickOption) => {
    const all = plain(`${o.label} ${o.hint ?? ''}`);
    return senses.filter((s) => s.some((x) => all.includes(x))).length;
  };
  return options
    .map((o, i) => ({ o, i, n: some(o) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.o);
}

/** Una scelta: menu normale se le voci sono poche, altrimenti un bottone che apre l'elenco con ricerca e gruppi. options può essere una funzione: si prepara solo quando serve. */
export function Pick({ label, value, current, options, onChange, long, check, bare, chips, wide }: { label: ReactNode; value: string; /** Il nome della voce scelta (se options è una funzione). */ current?: string; options: PickOption[] | (() => PickOption[]); onChange: (v: string) => void; long?: boolean; /** Perché una voce adesso non vale (null: vale). */ check?: (v: string) => string | null; /** Solo il bottone, senza l'etichetta sopra. */ bare?: boolean; /** Le scorciatoie ai gruppi (false: sono troppi). */ chips?: boolean; /** La ricerca capisce anche le parole di tutti i giorni. */ wide?: boolean }) {
  const [open, setOpen] = useState(false);
  if (Array.isArray(options) && !long && options.length <= LONG) {
    const bad = badOptions(options, check);
    return (
      <label className="field">
        <span>{label}</span>
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          {options.map((o) => (
            <option key={o.v} value={o.v} disabled={bad.has(o.v) && o.v !== value} title={bad.get(o.v)}>
              {bad.has(o.v) ? `${o.label} (qui non vale)` : o.label}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const text = current ?? (Array.isArray(options) ? options.find((o) => o.v === value)?.label : undefined) ?? value;
  return (
    <div className={bare ? undefined : 'field'}>
      {!bare && <span>{label}</span>}
      <button type="button" className={bare ? 'btn small' : 'pickbtn'} onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span className="grow">{text}</span>
        {!bare && <span aria-hidden>⌕</span>}
      </button>
      {open && (
        <PickList
          title={typeof label === 'string' ? label : 'Scegli'}
          value={value}
          options={Array.isArray(options) ? options : options()}
          check={check}
          chips={chips}
          wide={wide}
          onClose={() => setOpen(false)}
          onPick={(v) => {
            setOpen(false);
            if (v !== value) onChange(v);
          }}
        />
      )}
    </div>
  );
}

function PickList({ title, value, options, check, chips = true, wide, onPick, onClose }: { title: string; value: string; options: PickOption[]; check?: (v: string) => string | null; chips?: boolean; wide?: boolean; onPick: (v: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const list = useRef<HTMLDivElement>(null);
  // Si controllano una volta sola, quando si apre l'elenco.
  const [bad] = useState(() => badOptions(options, check));
  const all = searchOptions(options, q, wide);
  const found = all.filter((o) => !bad.has(o.v));
  const off = all.filter((o) => bad.has(o.v));
  const groups = [...new Set(found.map((o) => o.group ?? ''))];
  // Con la ricerca l'ordine è quello dei risultati migliori: niente gruppi.
  const grouped = !q.trim() && groups.length > 1;
  useEffect(() => {
    list.current?.querySelector('.on')?.scrollIntoView({ block: 'center' });
  }, []);
  const item = (o: PickOption) => (
    <button type="button" key={o.v} className={`pick-item ${o.v === value ? 'on' : ''}`} onClick={() => onPick(o.v)}>
      <span>{o.label}</span>
      {o.hint && <span className="muted small">{o.hint}</span>}
      {!grouped && o.group && <span className="pick-in">{o.group}</span>}
    </button>
  );
  /** Le voci spente, divise per motivo: il motivo si legge una volta sola. */
  const reasons = [...new Set(off.map((o) => bad.get(o.v)!))];
  const offList = reasons.map((why) => (
    <section key={why}>
      <div className="small pick-why">{why.charAt(0).toUpperCase() + why.slice(1)}.</div>
      {off
        .filter((o) => bad.get(o.v) === why)
        .map((o) => (
          <div key={o.v} className={`pick-item off ${o.v === value ? 'on' : ''}`} aria-disabled="true">
            <span>{o.label}</span>
          </div>
        ))}
    </section>
  ));
  // Fuori dal modulo: dentro un'etichetta o un riquadro che scorre la finestra si comporterebbe male.
  return createPortal(
    <Modal onClose={onClose} title={title}>
      <div className="pick">
        <input
          type="search"
          placeholder={`Cerca fra ${options.length - bad.size} voci…`}
          value={q}
          // Sul telefono la tastiera coprirebbe l'elenco: si apre solo toccando la ricerca.
          autoFocus={typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && found.length && q.trim()) onPick(found[0].v);
          }}
          aria-label="Cerca"
        />
        {grouped && chips && (
          <div className="pick-jump">
            {groups.map((g, i) => (
              <button type="button" key={g} className="chip" onClick={() => list.current?.querySelector(`[data-g="${i}"]`)?.scrollIntoView({ block: 'start' })}>
                {g}
              </button>
            ))}
          </div>
        )}
        <div className="pick-list" ref={list}>
          {grouped
            ? groups.map((g, i) => (
                <section key={g} data-g={i}>
                  <h4>{g}</h4>
                  {found.filter((o) => (o.group ?? '') === g).map(item)}
                </section>
              ))
            : found.map(item)}
          {all.length === 0 && <div className="muted small">Nessuna voce con queste parole.</div>}
          {off.length > 0 &&
            (q.trim() ? (
              offList
            ) : (
              <details className="more">
                <summary>Qui non valgono ({off.length})</summary>
                {offList}
              </details>
            ))}
        </div>
      </div>
    </Modal>,
    document.body,
  );
}

/** Quanti passi indietro si ricordano. */
const MAX_UNDO = 60;
/** Chi scrive in fretta nello stesso campo fa un passo solo. */
const SAME_STEP = 900;

/** Un modulo con i passi indietro. set(nuovo, campo): campo unisce le modifiche ravvicinate allo stesso campo. */
export function useHistory<T>(initial: T): { value: T; set: (next: T | ((v: T) => T), field?: string) => void; undo: () => void; canUndo: boolean } {
  const [state, setState] = useState<{ value: T; past: T[]; field: string; at: number }>({ value: initial, past: [], field: '', at: 0 });
  const set = useCallback((next: T | ((v: T) => T), field = '') => {
    const at = Date.now();
    setState((s) => {
      const value = typeof next === 'function' ? (next as (v: T) => T)(s.value) : next;
      if (JSON.stringify(value) === JSON.stringify(s.value)) return s;
      const join = !!field && field === s.field && at - s.at < SAME_STEP;
      return { value, past: join ? s.past : [...s.past.slice(-MAX_UNDO + 1), s.value], field, at };
    });
  }, []);
  const undo = useCallback(() => setState((s) => (s.past.length ? { value: s.past[s.past.length - 1], past: s.past.slice(0, -1), field: '', at: 0 } : s)), []);
  return { value: state.value, set, undo, canUndo: state.past.length > 0 };
}

/** La barra in fondo al modulo, sempre in vista: che cosa hai fatto finora e i bottoni. */
export function SaveBar({
  title,
  text,
  error,
  dirty,
  canUndo,
  onUndo,
  onOpen,
  onTry,
  tryTitle,
  scene,
  onScene,
  onSave,
}: {
  title: ReactNode;
  /** Il testo dell'anteprima (due righe: toccandolo si apre intera). */
  text: string;
  error: string | null;
  dirty: boolean;
  canUndo: boolean;
  onUndo: () => void;
  onOpen: () => void;
  onTry: () => void;
  tryTitle: string;
  /** La situazione scelta per la prova, in breve (vuoto: dal turno 1). */
  scene: string;
  onScene: () => void;
  onSave: () => void;
}) {
  return (
    <div className="savebar">
      <button type="button" className="savebar-card" onClick={onOpen} title="Guarda l'anteprima intera">
        <span className="savebar-title">{title}</span>
        <span className={`savebar-text ${error ? 'error' : 'muted'}`}>{error ?? text}</span>
      </button>
      <div className="savebar-btns">
        <button type="button" className="btn small" disabled={!canUndo} onClick={onUndo} title="Torna indietro di una modifica (Ctrl+Z)">
          ↶ Annulla
        </button>
        <span className="split">
          <button type="button" className="btn small" disabled={!!error} onClick={onTry} title={scene ? `Comincia una prova ${scene} (senza salvare)` : tryTitle}>
            ▶ Prova
          </button>
          <button type="button" className={`btn small ${scene ? 'on' : ''}`} disabled={!!error} onClick={onScene} aria-label="Scegli da dove comincia la prova" title={scene ? `Situazione scelta: ${scene}` : 'Scegli da dove comincia la prova: turno, carte già in gioco, Imprevisti'}>
            ⚙
          </button>
        </span>
        <button type="button" className="btn primary small" disabled={!!error || !dirty} onClick={onSave}>
          Salva
        </button>
      </div>
    </div>
  );
}

/** Ctrl+Z (⌘Z) fuori dai campi di testo: annulla l'ultima modifica del modulo, se è quello che si vede. */
export function useUndoKey(undo: () => void, form: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      const at = e.target as HTMLElement | null;
      // Durante una prova l'EDITOR resta aperto ma nascosto; con una finestra aperta si aspetta che si chiuda.
      if (!form.current?.offsetParent || document.querySelector('.modal-back')) return;
      if (at?.closest('textarea, input:not([type=checkbox]):not([type=number])')) return;
      e.preventDefault();
      undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, form]);
}
