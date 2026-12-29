// La rete di sicurezza: se una schermata si rompe si vede un messaggio con che cosa fare, non una pagina vuota.
import { Component, type ReactNode } from 'react';

export class Safe extends Component<{ children: ReactNode; fallback: (error: Error) => ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e : new Error(String(e)) };
  }

  render() {
    return this.state.error ? this.props.fallback(this.state.error) : this.props.children;
  }
}

function Broken({ title, error, children }: { title: string; error: Error; children: ReactNode }) {
  return (
    <div className="app">
      <div className="page">
        <div className="panel broken" role="alert">
          <h2>{title}</h2>
          {children}
          <p className="small muted">Dettaglio: {error.message || error.name}</p>
        </div>
      </div>
    </div>
  );
}

/** La partita non si apre, per esempio perché il salvataggio è rovinato. onRestart manca se il mazzo scelto non si può giocare. */
export function BrokenMatch({ error, onRestart, onBack, trial }: { error: Error; onRestart?: () => void; onBack: () => void; /** Una prova dell'EDITOR. */ trial?: boolean }) {
  if (trial)
    return (
      <Broken title="Questa prova non si apre" error={error}>
        <p>Con questa carta (o questo Imprevisto) la partita non riesce a cominciare o si ferma. Quello che stavi scrivendo nell'EDITOR è ancora lì.</p>
        {onRestart && (
          <button className="btn primary" onClick={onRestart}>
            Riprova
          </button>
        )}
        <button className="btn" onClick={onBack}>
          Torna all'EDITOR
        </button>
      </Broken>
    );
  return (
    <Broken title="Questa partita non si apre" error={error}>
      <p>Il salvataggio è rovinato, oppure qualcosa è andato storto. I tuoi mazzi e le tue carte non sono stati toccati.</p>
      {onRestart && (
        <button className="btn primary" onClick={onRestart}>
          Ricomincia
        </button>
      )}
      <button className="btn" onClick={onBack}>
        Torna al menu
      </button>
    </Broken>
  );
}

/** Si è rotta tutta l'app. */
export function BrokenApp({ error }: { error: Error }) {
  return (
    <Broken title="Qualcosa è andato storto" error={error}>
      <p>Ricarica la pagina per continuare: mazzi, carte create e partita in corso restano salvati.</p>
      <button className="btn primary" onClick={() => location.reload()}>
        Ricarica
      </button>
    </Broken>
  );
}
