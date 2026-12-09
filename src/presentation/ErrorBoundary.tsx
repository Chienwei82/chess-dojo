import { Component } from 'react';
import type { ReactNode } from 'react';

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Última red de seguridad de la interfaz. El estado de la partida vive fuera de React
 * (`GameSession`), así que si un componente falla al renderizar se puede ofrecer una
 * recarga sin corromper nada. Sin telemetría por diseño: el detalle se muestra en pantalla.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="error-screen" role="alert">
        <h1>Algo ha fallado / Something went wrong</h1>
        <p>
          La partida no se ha perdido: se guarda en este navegador. Recarga para continuar.
          <br />
          Your game is safe in this browser. Reload to continue.
        </p>
        <pre>{error.message}</pre>
        <button className="button-primary" type="button" onClick={() => window.location.reload()}>
          Recargar / Reload
        </button>
      </div>
    );
  }
}
