// Il tasto Indietro del telefono (e del browser): chiude la finestra aperta o torna alla schermata prima, invece di uscire
// dal gioco. L'app non cambia indirizzo quando cambia schermata, quindi per ogni cosa che si può chiudere si aggiunge una
// voce alla cronologia del browser; quando la si chiude con un bottone, la voce in più si toglie.
import { useEffect, useRef, useState } from 'react';

type Closable = { run: () => void; level: number };
/** Quello che serve della cronologia del browser (nei test se ne usa una finta). */
export type HistoryLike = Pick<History, 'state' | 'pushState' | 'go'>;

const depthOf = (state: unknown): number => {
  const n = (state as { alea?: unknown } | null)?.alea;
  return typeof n === 'number' && n > 0 ? n : 0;
};

export class BackStack {
  private open: Closable[] = [];
  /** Quante voci aggiunte da noi ci sono fino a quella di adesso (dopo una ricarica della pagina restano). */
  private depth: number;
  /** Si sta tornando indietro da soli per togliere le voci di troppo: il prossimo cambio non è il tasto Indietro. */
  private trimming = false;
  private planned = false;

  constructor(private history: HistoryLike) {
    this.depth = depthOf(history.state);
    this.plan();
  }

  /** Lo stato da tenere sulla voce di adesso, se qualcuno ne cambia l'indirizzo. */
  state = () => ({ alea: this.depth });

  /** Qualcosa che il tasto Indietro può chiudere. level: 0 schermata, 1 schermata dentro un'altra, 2 finestra. */
  add(run: () => void, level: number): () => void {
    const it: Closable = { run, level };
    // Le finestre stanno sempre sopra le schermate, in qualunque ordine si aprano.
    const at = this.open.findIndex((x) => x.level > level);
    this.open.splice(at < 0 ? this.open.length : at, 0, it);
    this.plan();
    return () => {
      this.open = this.open.filter((x) => x !== it);
      this.plan();
    };
  }

  /** Chiudere una finestra e aprirne un'altra insieme non cambia la cronologia: si guarda una volta sola, alla fine. */
  private plan() {
    if (this.planned) return;
    this.planned = true;
    queueMicrotask(() => {
      this.planned = false;
      this.sync();
    });
  }

  private sync() {
    if (this.trimming) return;
    while (this.depth < this.open.length) this.history.pushState({ alea: ++this.depth }, '');
    if (this.depth > this.open.length) {
      this.trimming = true;
      this.history.go(this.open.length - this.depth);
      // Il browser risponde sempre con un «popstate»; se non arriva, non si resta fermi ad aspettarlo.
      setTimeout(() => {
        if (!this.trimming) return;
        this.trimming = false;
        this.depth = depthOf(this.history.state);
      }, 1000);
    }
  }

  /** La voce della cronologia è cambiata: per il tasto Indietro, o perché l'abbiamo chiesto noi. */
  moved(state: unknown) {
    this.depth = depthOf(state);
    if (this.trimming) {
      this.trimming = false;
      this.sync();
      return;
    }
    for (const it of this.open.slice(this.depth).reverse()) it.run();
    // Chi non si è chiuso («Uscire senza salvare?» → no) riprende la sua voce.
    setTimeout(() => this.sync(), 50);
  }
}

let stack: BackStack | null = null;

/** Da chiamare all'avvio: comincia ad ascoltare il tasto Indietro. */
export function setupBack() {
  if (stack || typeof window === 'undefined') return;
  const s = new BackStack(window.history);
  stack = s;
  window.addEventListener('popstate', (e) => {
    // Un link di condivisione aperto mentre si gioca è una voce nuova, non un passo indietro (lo legge App.tsx).
    if (window.location.hash.includes('alea=')) window.history.replaceState(s.state(), '');
    else s.moved(e.state);
  });
}

/** Lo stato della cronologia da conservare quando si cambia l'indirizzo della pagina. */
export const backState = (): unknown => stack?.state() ?? null;

/** Finché active è vero, il tasto Indietro chiama run (l'ultima passata). */
export function useBack(run: () => void, level: 0 | 1 | 2, active = true) {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => (active ? stack?.add(() => latest.current(), level) : undefined), [active, level]);
}

/**
 * Un modulo con modifiche da salvare: draft è quello che c'è scritto adesso, onDirty dice a chi sta sopra se è diverso
 * da quando si è aperto. Restituisce la funzione da chiamare quando si salva.
 */
export function useDraft(draft: string, onDirty: (dirty: boolean) => void): () => void {
  const [saved, setSaved] = useState(draft);
  const dirty = draft !== saved;
  const tell = useRef(onDirty);
  useEffect(() => {
    tell.current = onDirty;
  });
  useEffect(() => {
    tell.current(dirty);
    return () => tell.current(false);
  }, [dirty]);
  return () => setSaved(draft);
}
