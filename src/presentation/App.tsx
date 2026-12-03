import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { createCompositionRoot } from '../compositionRoot';
import type { Square } from '../domain/chess';
import type { RenderQuality } from '../domain/ports/StoragePort';
import type { GameSessionState } from '../application/GameSession';
import { BoardView } from './BoardView';
import { PromotionDialog } from './PromotionDialog';

type Composition = ReturnType<typeof createCompositionRoot>;

function download(filename: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function statusText(state: GameSessionState): string {
  const { game, turn } = state;
  if (game.status === 'checkmate') {
    return `Jaque mate · ganan las ${game.turn === 'w' ? 'negras' : 'blancas'}`;
  }
  if (game.status === 'stalemate') return 'Tablas por rey ahogado';
  if (game.status === 'draw-repetition') return 'Tablas por triple repetición';
  if (game.status === 'draw-fifty-move') return 'Tablas por la regla de 50 jugadas';
  if (game.status === 'draw-insufficient-material') return 'Tablas por material insuficiente';
  if (game.status === 'draw') return 'Partida tablas';
  if (turn.phase === 'analyzing') return 'Stockfish está analizando…';
  if (turn.phase === 'opponentThinking') return 'El rival está eligiendo…';
  if (turn.phase === 'animating') return 'Aplicando la jugada…';
  if (turn.phase === 'userMoving') return 'Elige una casilla de destino';
  if (game.status === 'check')
    return game.turn === 'w' ? 'Jaque · te toca defender' : 'Jaque a las negras';
  return game.turn === 'w' ? 'Tu turno · juegas con blancas' : 'Turno de las negras';
}

export function App({ composition }: { composition: Composition }) {
  const { session, storage, settings } = composition;
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [quality, setQuality] = useState<RenderQuality>(settings.quality);
  const [view, setView] = useState<'orbit' | 'top'>('orbit');
  const historyEndRef = useRef<HTMLDivElement>(null);
  const onSquareSelect = useCallback((square: Square) => session.selectSquare(square), [session]);

  useEffect(() => () => session.dispose(), [session]);
  useEffect(
    () => storage.saveSettings({ level: state.level.id, quality }),
    [quality, state.level.id, storage],
  );
  useEffect(
    () => historyEndRef.current?.scrollIntoView({ block: 'nearest' }),
    [state.game.history.length],
  );

  const rows = Array.from({ length: Math.ceil(state.game.history.length / 2) }, (_, index) => ({
    number: index + 1,
    white: state.game.history[index * 2],
    black: state.game.history[index * 2 + 1],
  }));

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <span className="eyebrow">ENTRENAMIENTO TÁCTICO</span>
          <h1>
            CHESS <span>DOJO</span>
          </h1>
        </div>
        <span className="local-badge">100% local · sin registro</span>
      </header>

      <main className="game-layout">
        <section className="board-panel" aria-label="Partida de ajedrez">
          <div className="board-toolbar">
            <span className={`turn-indicator turn-${state.game.turn}`} aria-live="polite">
              {statusText(state)}
            </span>
            <div className="segmented" aria-label="Vista de cámara">
              <button
                type="button"
                className={view === 'orbit' ? 'active' : ''}
                onClick={() => setView('orbit')}
              >
                3D
              </button>
              <button
                type="button"
                className={view === 'top' ? 'active' : ''}
                onClick={() => setView('top')}
              >
                Cenital
              </button>
            </div>
          </div>
          <BoardView
            game={state.game}
            selectedSquare={state.turn.selectedSquare}
            onSquareSelect={onSquareSelect}
            quality={quality}
            view={view}
          />
          <p className="board-help">
            Toca una pieza blanca y después su destino. Arrastra para orbitar en vista 3D.
          </p>
        </section>

        <aside className="control-panel" aria-label="Controles de la partida">
          <section className="panel-section level-section">
            <div className="section-heading">
              <div>
                <span className="eyebrow">RIVAL</span>
                <h2>{state.level.label}</h2>
              </div>
              <strong>
                {state.level.id === 21 ? 'Sin límite' : `≈ ${state.level.targetElo} Elo`}
              </strong>
            </div>
            <input
              aria-label="Nivel del rival"
              type="range"
              min="1"
              max="21"
              step="1"
              value={state.level.id}
              onChange={(event) => session.setLevel(Number(event.target.value))}
            />
            <div className="range-labels">
              <span>Inicial</span>
              <span>Máximo</span>
            </div>
          </section>

          <div className="action-grid">
            <button className="button-primary" type="button" onClick={() => session.newGame()}>
              Nueva partida
            </button>
            <button
              className="button-secondary"
              type="button"
              disabled={state.game.history.length === 0}
              onClick={() => session.undo()}
            >
              Deshacer turno
            </button>
          </div>
          {state.message && (
            <p className="notice" role="status">
              {state.message}
            </p>
          )}

          <section className="panel-section history-section">
            <div className="section-heading compact">
              <h2>Jugadas</h2>
              <span>{state.game.history.length} medias jugadas</span>
            </div>
            {rows.length === 0 ? (
              <p className="empty-state">La partida aún no ha comenzado.</p>
            ) : (
              <ol className="move-list">
                {rows.map((row) => (
                  <li key={row.number}>
                    <span className="move-number">{row.number}.</span>
                    <span>{row.white?.localizedSan}</span>
                    <span>{row.black?.localizedSan}</span>
                  </li>
                ))}
              </ol>
            )}
            <div ref={historyEndRef} />
          </section>

          <section className="panel-section export-section">
            <h2>Exportar posición</h2>
            <div className="action-grid">
              <button
                className="button-secondary"
                type="button"
                onClick={() =>
                  download(
                    'chess-dojo.pgn',
                    state.game.pgn || '[Result "*"]\n\n*',
                    'application/x-chess-pgn',
                  )
                }
              >
                Descargar PGN
              </button>
              <button
                className="button-secondary"
                type="button"
                onClick={() => download('chess-dojo.fen.txt', `${state.game.fen}\n`, 'text/plain')}
              >
                Exportar FEN
              </button>
            </div>
            <label className="fen-label">
              FEN actual
              <input readOnly value={state.game.fen} onFocus={(event) => event.target.select()} />
            </label>
          </section>

          <section className="panel-section settings-section">
            <label htmlFor="quality">Calidad gráfica</label>
            <select
              id="quality"
              value={quality}
              onChange={(event) => setQuality(event.target.value as RenderQuality)}
            >
              <option value="low">Baja · DPR 1</option>
              <option value="medium">Media · equilibrada</option>
              <option value="high">Alta · nítida</option>
            </select>
            <small>
              La calidad inicial se detecta según el dispositivo. DPR limitado a 1,5 en móvil y 2 en
              escritorio.
            </small>
          </section>
        </aside>
      </main>

      {state.pendingPromotion && (
        <PromotionDialog
          onSelect={(piece) => session.completePromotion(piece)}
          onCancel={() => session.cancelPromotion()}
        />
      )}
    </div>
  );
}
