// EDITOR e Guida caricati a parte, solo quando servono: all'avvio il browser legge meno codice.
// Il service worker salva anche questi file, quindi senza rete si aprono lo stesso; in più, appena
// l'app è ferma, li carichiamo in anticipo (preloadLater), così di solito si aprono subito.
// Se un file non arriva, si ricarica la pagina: Chrome si ricorda il fallimento e non richiede
// di nuovo un file che ha già mancato, quindi un semplice «Riprova» non basterebbe.
import { useEffect, useState, type ComponentType, type ReactNode } from 'react';

type LaterOptions<P> = {
  /** La cornice attorno al messaggio, per le schermate intere (barra in alto e «indietro»). */
  frame?: (msg: ReactNode, props: P) => ReactNode;
  /** Cosa succede ricaricando, se c'è qualcosa da sapere. */
  reloadNote?: (props: P) => string | undefined;
};

/**
 * Un componente che arriva da un file a parte. Finché non c'è mostra «Caricamento…»; se il file non
 * arriva (primo avvio senza rete, per esempio) lo dice e propone di ricaricare la pagina.
 */
function later<P extends object>(load: () => Promise<ComponentType<P>>, { frame, reloadNote }: LaterOptions<P> = {}) {
  let ready: ComponentType<P> | null = null;
  let loading: Promise<ComponentType<P>> | null = null;
  const get = () => (loading ??= load().then((c) => (ready = c)));

  function Later(props: P) {
    const [Comp, setComp] = useState<ComponentType<P> | null>(() => ready);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
      if (Comp) return;
      let live = true;
      get().then(
        (c) => live && setComp(() => c),
        () => live && setFailed(true),
      );
      return () => {
        live = false;
      };
    }, [Comp]);

    if (Comp) return <Comp {...props} />;
    const note = reloadNote?.(props);
    const msg = failed ? (
      <div className="later-msg" role="alert">
        <p>Non riesco a caricare questa parte dell'app: controlla la connessione e ricarica la pagina.</p>
        {note && <p className="small muted">{note}</p>}
        <button className="btn small" onClick={() => location.reload()}>
          Ricarica
        </button>
      </div>
    ) : (
      <div className="later-msg muted" role="status">
        Caricamento…
      </div>
    );
    return <>{frame ? frame(msg, props) : msg}</>;
  }

  return { Later, preload: () => void get().catch(() => undefined) };
}

const guide = later(() => import('./Guide').then((m) => m.Guide), {
  // compact: la Guida aperta durante una partita.
  reloadNote: (p) =>
    p.compact ? 'Ricaricando torni alla schermata iniziale: con «Riprendi» la partita riparte dall\'inizio di questo turno.' : undefined,
});

const editor = later(() => import('./Editor').then((m) => m.Editor), {
  frame: (msg, props) => (
    <div className="app wide">
      <div className="topbar">
        <button className="icon-btn" onClick={props.onBack} aria-label="Indietro">
          ←
        </button>
        <h2>EDITOR</h2>
      </div>
      {msg}
    </div>
  ),
});

export const Guide = guide.Later;
export const Editor = editor.Later;

/** Dopo l'avvio, quando il browser non ha altro da fare, carica in anticipo EDITOR e Guida. */
export function preloadLater() {
  const go = () => {
    guide.preload();
    editor.preload();
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(go, { timeout: 4000 });
  else setTimeout(go, 1500);
}
