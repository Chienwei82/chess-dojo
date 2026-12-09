import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { deleteAllData, exportDataBundle, importDataBundle } from '../application/dataTransfer';
import type { GameSessionState } from '../application/GameSession';
import type { createCompositionRoot } from '../compositionRoot';
import { getLevel } from '../config/levels';
import type { MoveAnimationPlan } from '../domain/animation';
import type { MoveRecord, Square } from '../domain/chess';
import type { TrainingMode } from '../domain/ladder';
import type { AiSettings } from '../domain/llm';
import type { StoredGame } from '../domain/persistence';
import type { BoardArrow } from '../domain/ports/BoardRenderer';
import type { RenderQuality } from '../domain/ports/StoragePort';
import { hintStagesForLevel } from '../domain/levels';
import type { Translator } from '../i18n';
import { createTranslator, issueText } from '../i18n';
import { AiSettingsDialog } from './AiSettingsDialog';
import { BoardView } from './BoardView';
import { ChatPanel } from './ChatPanel';
import { CoachPanel } from './CoachPanel';
import { DataPanel } from './DataPanel';
import { FenImportPanel } from './FenImportPanel';
import { HintPanel } from './HintPanel';
import { LadderPanel } from './LadderPanel';
import { PromotionDialog } from './PromotionDialog';
import { ReviewPanel } from './ReviewPanel';

type Composition = ReturnType<typeof createCompositionRoot>;

function download(filename: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  // Firefox y Safari pueden ignorar el clic si el ancla no está en el documento, y revocar la
  // URL en el mismo tick cancela la descarga en Safari.
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function statusText(state: GameSessionState, t: Translator): string {
  const { game, turn } = state;
  if (game.status === 'checkmate')
    return t(game.turn === 'w' ? 'checkmateBlack' : 'checkmateWhite');
  if (game.status === 'stalemate') return t('stalemate');
  if (game.status === 'draw-repetition') return t('repetition');
  if (game.status === 'draw-fifty-move') return t('fifty');
  if (game.status === 'draw-insufficient-material') return t('insufficient');
  if (game.status === 'draw') return t('draw');
  if (turn.phase === 'analyzing') return t('analyzing');
  if (turn.phase === 'opponentThinking') return t('thinking');
  if (turn.phase === 'animating') return t('applying');
  if (turn.phase === 'userMoving') return t('destination');
  if (game.status === 'check') return t(game.turn === 'w' ? 'checkUser' : 'checkBlack');
  return t(game.turn === 'w' ? 'userTurn' : 'blackTurn');
}

export function App({ composition }: { composition: Composition }) {
  const {
    session,
    storage,
    settings,
    aiStorage,
    aiSettings,
    keyStorage,
    storedKey,
    audioDirector,
    reviewer,
    chat,
    setAi,
    dataTransfer,
    memoryOnly,
  } = composition;
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const review = useSyncExternalStore(reviewer.subscribe, reviewer.getSnapshot);
  const chatState = useSyncExternalStore(chat.subscribe, chat.getSnapshot);
  const [quality, setQuality] = useState<RenderQuality>(settings.quality);
  const [studyMode, setStudyMode] = useState(settings.studyMode);
  const [manualReducedMotion, setManualReducedMotion] = useState(settings.reducedMotion);
  const [musicEnabled, setMusicEnabled] = useState(settings.musicEnabled);
  const [sfxEnabled, setSfxEnabled] = useState(settings.sfxEnabled);
  const [musicVolume, setMusicVolume] = useState(settings.musicVolume);
  const [systemReducedMotion, setSystemReducedMotion] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const reducedMotion = manualReducedMotion || systemReducedMotion;
  const [aiConfig, setAiConfig] = useState<AiSettings>(aiSettings);
  const [apiKey, setApiKey] = useState(storedKey.key);
  const [remembered, setRemembered] = useState(storedKey.remembered);
  const [aiOpen, setAiOpen] = useState(false);
  const [view, setView] = useState<'orbit' | 'top'>(settings.studyMode ? 'top' : 'orbit');
  const [lastGame, setLastGame] = useState<StoredGame | null>(null);
  const [reviewPly, setReviewPly] = useState<number | null>(null);
  const [dataStatus, setDataStatus] = useState<string | null>(null);
  const historyEndRef = useRef<HTMLDivElement>(null);
  const onSquareSelect = useCallback(
    (square: Square) => {
      if (reviewPly === null) session.selectSquare(square);
    },
    [session, reviewPly],
  );
  const onMoveAnimation = useCallback(
    (plan: MoveAnimationPlan) => audioDirector.notifyMoveAnimation(plan),
    [audioDirector],
  );
  const t = createTranslator(aiConfig.language);
  const displaySan = (move: MoveRecord) =>
    aiConfig.notation === 'es' ? move.localizedSan : move.san;

  const toggleMusic = () => {
    const next = !musicEnabled;
    setMusicEnabled(next);
    // Primer toque: crea o reanuda el AudioContext respetando la política de autoplay.
    audioDirector.setMusicEnabled(next);
  };
  const toggleSfx = (enabled: boolean) => {
    setSfxEnabled(enabled);
    audioDirector.setSfxEnabled(enabled);
  };
  const changeVolume = (volume: number) => {
    setMusicVolume(volume);
    audioDirector.setVolume(volume);
  };

  const saveAi = (next: AiSettings, key: string, remember: boolean) => {
    aiStorage.save(next);
    keyStorage.save(key, remember);
    setAi(next, key);
    setAiConfig(next);
    setApiKey(key);
    setRemembered(remember);
    setAiOpen(false);
  };
  const forgetAi = () => {
    keyStorage.forget();
    setAi(aiConfig, '');
    setApiKey('');
    setRemembered(false);
  };

  useEffect(
    () => () => {
      session.dispose();
      audioDirector.dispose();
      reviewer.cancel();
      chat.cancel();
    },
    [session, audioDirector, reviewer, chat],
  );
  useEffect(() => {
    void session.hydrate();
  }, [session]);
  useEffect(
    () =>
      session.onGameOver((game) => {
        setLastGame(game);
        reviewer.reset();
        setReviewPly(null);
      }),
    [session, reviewer],
  );
  useEffect(() => {
    audioDirector.setAnimationsEnabled(!studyMode && !reducedMotion);
  }, [audioDirector, studyMode, reducedMotion]);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setSystemReducedMotion(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    storage.saveSettings({
      level: state.level.id,
      mode: state.mode,
      quality,
      studyMode,
      reducedMotion: manualReducedMotion,
      musicEnabled,
      musicVolume,
      sfxEnabled,
    });
  }, [
    quality,
    studyMode,
    manualReducedMotion,
    musicEnabled,
    musicVolume,
    sfxEnabled,
    state.level.id,
    state.mode,
    storage,
  ]);
  useEffect(() => {
    historyEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [state.game.history.length]);
  const rows = Array.from({ length: Math.ceil(state.game.history.length / 2) }, (_, index) => ({
    number: index + 1,
    white: state.game.history[index * 2],
    black: state.game.history[index * 2 + 1],
  }));
  const stages = hintStagesForLevel(state.level);
  const userCanMove = state.game.turn === 'w' && !state.game.isGameOver;
  const reviewing = reviewPly !== null;
  const historyLength = state.game.history.length;
  const previewGame = useMemo(
    () => (reviewPly === null || historyLength === 0 ? null : session.previewPly(reviewPly)),
    [reviewPly, session, historyLength],
  );
  const arrow = useMemo<BoardArrow | null>(() => {
    const best = state.insight?.bestMove;
    if (previewGame || !best || !state.level.help.bestMoveArrow) return null;
    return { from: best.from, to: best.to };
  }, [previewGame, state.insight, state.level.help.bestMoveArrow]);

  const startReview = () => {
    if (!lastGame) return;
    setReviewPly(lastGame.history.length);
    void reviewer.review({
      game: lastGame,
      settings: aiConfig,
      level: getLevel(lastGame.level),
    });
  };

  /** La revisión pertenece a la última partida terminada: una partida nueva la invalida. */
  const clearReview = () => {
    reviewer.reset();
    setLastGame(null);
    setReviewPly(null);
  };

  const startNewGame = () => {
    audioDirector.playUi();
    session.newGame();
    chat.reset();
    clearReview();
  };

  const closeAi = useCallback(() => setAiOpen(false), []);

  const exportData = async (): Promise<void> => {
    try {
      const bundle = await exportDataBundle(dataTransfer, {
        settings: {
          level: state.level.id,
          mode: state.mode,
          quality,
          studyMode,
          reducedMotion: manualReducedMotion,
          musicEnabled,
          musicVolume,
          sfxEnabled,
        },
        aiSettings: aiConfig,
        progress: state.ladder,
      });
      download('chess-dojo-backup.json', JSON.stringify(bundle, null, 2), 'application/json');
      setDataStatus(t('dataExport'));
    } catch {
      setDataStatus(t('unknownError'));
    }
  };

  const importData = async (file: File): Promise<void> => {
    try {
      const text = await file.text();
      const summary = await importDataBundle(text, dataTransfer);
      setDataStatus(t('dataImported', { games: summary.games, reviews: summary.reviews }));
      window.setTimeout(() => window.location.reload(), 900);
    } catch {
      setDataStatus(t('dataImportError'));
    }
  };

  const removeAllData = async (): Promise<void> => {
    await deleteAllData(dataTransfer);
    setDataStatus(t('dataDeleted'));
    window.setTimeout(() => window.location.reload(), 900);
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <span className="eyebrow">{t('training')}</span>
          <h1>
            CHESS <span>DOJO</span>
          </h1>
        </div>
        <div className="header-actions">
          <span className="local-badge">{t('byok')}</span>
          <button
            className={`audio-button${musicEnabled ? ' active' : ''}`}
            type="button"
            aria-pressed={musicEnabled}
            aria-label={t('musicToggle')}
            title={t('musicToggle')}
            onClick={toggleMusic}
          >
            <span aria-hidden="true">♪</span>
          </button>
          <button className="button-secondary" type="button" onClick={() => setAiOpen(true)}>
            {t('aiSettings')}
          </button>
        </div>
      </header>

      <main className="game-layout">
        <section className="board-panel" aria-label={t('boardLabel')}>
          <div className="board-toolbar">
            <span className={`turn-indicator turn-${state.game.turn}`} aria-live="polite">
              {statusText(state, t)}
            </span>
            <div className="segmented" aria-label={t('camera')}>
              <button
                type="button"
                className={view === 'orbit' ? 'active' : ''}
                disabled={studyMode}
                onClick={() => setView('orbit')}
              >
                3D
              </button>
              <button
                type="button"
                className={view === 'top' ? 'active' : ''}
                disabled={studyMode}
                onClick={() => setView('top')}
              >
                {t('top')}
              </button>
            </div>
          </div>
          <BoardView
            game={state.game}
            previewGame={previewGame}
            selectedSquare={state.turn.selectedSquare}
            onSquareSelect={onSquareSelect}
            onMoveAnimation={onMoveAnimation}
            quality={quality}
            view={view}
            studyMode={studyMode}
            reducedMotion={reducedMotion}
            mood={state.comments.at(-1)?.mood ?? 'neutral'}
            arrow={arrow}
            skipLabel={t('skipAnimation')}
          />
          <HintPanel
            bar={state.insight?.bar ?? null}
            hint={state.hint}
            stages={stages}
            bestMove={state.insight?.bestMove ?? null}
            showBar={state.level.help.evaluationBar}
            showArrow={state.level.help.bestMoveArrow}
            disabled={!userCanMove || reviewing}
            settings={aiConfig}
            onRequestHint={() => session.requestHint()}
            onClearHint={() => session.clearHint()}
            t={t}
          />
          <p className="board-help">{t('boardHelp')}</p>
        </section>

        <aside className="control-panel" aria-label={t('controls')}>
          <section className="panel-section level-section">
            <div className="section-heading">
              <div>
                <span className="eyebrow">{t('opponent')}</span>
                <h2>{state.level.label}</h2>
              </div>
              <strong>
                {state.level.id === 21
                  ? t('unlimited')
                  : t('approximateElo', { elo: state.level.targetElo })}
              </strong>
            </div>
            <input
              aria-label={t('opponent')}
              type="range"
              min="1"
              max="21"
              step="1"
              value={state.level.id}
              disabled={state.mode === 'ladder'}
              onChange={(event) => session.setLevel(Number(event.target.value))}
            />
            <div className="range-labels">
              <span>{t('initial')}</span>
              <span>{t('maximum')}</span>
            </div>
          </section>

          <div className="action-grid">
            <button
              className="button-primary"
              type="button"
              onClick={startNewGame}
            >
              {t('newGame')}
            </button>
            <button
              className="button-secondary"
              type="button"
              disabled={state.game.history.length === 0}
              onClick={() => {
                audioDirector.playUi();
                session.undo();
              }}
            >
              {t('undo')}
            </button>
          </div>
          {state.message && (
            <p className="notice" role="status">
              {state.message}
            </p>
          )}

          {state.retry && (
            <p className="notice" role="status">
              {t('retry', { retry: state.retry.retry ?? 0, error: issueText(t, state.retry) })}
            </p>
          )}

          <CoachPanel
            comments={state.comments}
            usage={state.usage}
            settings={aiConfig}
            onRequestComment={(id) => session.requestCoachComment(id)}
            t={t}
          />

          <ChatPanel
            state={chatState}
            legalMoves={userCanMove && !reviewing ? state.game.legalMoves : []}
            settings={aiConfig}
            hasProvider={Boolean(apiKey && aiConfig.model)}
            disabled={!userCanMove || reviewing}
            onAsk={(move, question) => {
              void chat.ask({
                question,
                query: {
                  move,
                  fen: state.game.fen,
                  sideToMove: state.game.turn,
                  ply: state.game.history.length + 1,
                },
                history: state.game.history,
                level: state.level,
                settings: aiConfig,
              });
            }}
            onCancel={() => chat.cancel()}
            t={t}
          />

          <ReviewPanel
            state={review}
            hasFinishedGame={lastGame !== null}
            totalPlies={lastGame?.history.length ?? state.game.history.length}
            cursor={reviewPly}
            settings={aiConfig}
            onStart={startReview}
            onCancel={() => reviewer.cancel()}
            onNavigate={(ply) => setReviewPly(ply)}
            onExit={() => setReviewPly(null)}
            t={t}
          />

          <LadderPanel
            mode={state.mode}
            progress={state.ladder}
            lastResult={state.lastResult}
            onMode={(mode: TrainingMode) => session.setMode(mode)}
            t={t}
          />

          <section className="panel-section history-section">
            <div className="section-heading compact">
              <h2>{t('moves')}</h2>
              <span>{t('plies', { count: state.game.history.length })}</span>
            </div>
            {rows.length === 0 ? (
              <p className="empty-state">{t('emptyGame')}</p>
            ) : (
              <ol className="move-list">
                {rows.map((row) => (
                  <li key={row.number}>
                    <span className="move-number">{row.number}.</span>
                    <span>{row.white ? displaySan(row.white) : ''}</span>
                    <span>{row.black ? displaySan(row.black) : ''}</span>
                  </li>
                ))}
              </ol>
            )}
            <div ref={historyEndRef} />
          </section>

          <section className="panel-section export-section">
            <h2>{t('exportPosition')}</h2>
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
                {t('downloadPgn')}
              </button>
              <button
                className="button-secondary"
                type="button"
                onClick={() => download('chess-dojo.fen.txt', `${state.game.fen}\n`, 'text/plain')}
              >
                {t('exportFen')}
              </button>
            </div>
            <label className="fen-label">
              {t('currentFen')}
              <input readOnly value={state.game.fen} onFocus={(event) => event.target.select()} />
            </label>
            <FenImportPanel
              onLoad={(fen) => {
                const loaded = session.loadFen(fen);
                if (loaded) {
                  chat.reset();
                  clearReview();
                }
                return loaded;
              }}
              t={t}
            />
          </section>

          <section className="panel-section settings-section">
            <label htmlFor="quality">{t('graphicQuality')}</label>
            <select
              id="quality"
              value={quality}
              onChange={(event) => setQuality(event.target.value as RenderQuality)}
            >
              <option value="low">{t('qualityLow')}</option>
              <option value="medium">{t('qualityMedium')}</option>
              <option value="high">{t('qualityHigh')}</option>
            </select>
            <small>{t('qualityHelp')}</small>
            <label className="visual-toggle">
              <input
                type="checkbox"
                checked={studyMode}
                onChange={(event) => {
                  const enabled = event.target.checked;
                  setStudyMode(enabled);
                  if (enabled) setView('top');
                }}
              />
              {t('studyMode')}
            </label>
            <small>{t('studyHelp')}</small>
            <label className="visual-toggle">
              <input
                type="checkbox"
                checked={manualReducedMotion}
                onChange={(event) => setManualReducedMotion(event.target.checked)}
              />
              {t('reduceMotion')}
            </label>
            {systemReducedMotion && <small>{t('systemReducedMotion')}</small>}
          </section>

          <section className="panel-section settings-section audio-section">
            <h2>{t('audioSection')}</h2>
            <button
              className={`audio-toggle${musicEnabled ? ' active' : ''}`}
              type="button"
              aria-pressed={musicEnabled}
              onClick={toggleMusic}
            >
              {musicEnabled ? t('musicOn') : t('musicOff')}
            </button>
            <label className="visual-toggle">
              <input
                type="checkbox"
                checked={sfxEnabled}
                onChange={(event) => toggleSfx(event.target.checked)}
              />
              {t('sfxToggle')}
            </label>
            <label htmlFor="music-volume">{t('musicVolume')}</label>
            <input
              id="music-volume"
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={musicVolume}
              onChange={(event) => changeVolume(Number(event.target.value))}
            />
            <small>{t('audioHelp')}</small>
          </section>

          <DataPanel
            memoryOnly={memoryOnly}
            status={dataStatus}
            onExport={() => void exportData()}
            onImport={(file) => void importData(file)}
            onDelete={() => void removeAllData()}
            t={t}
          />
        </aside>
      </main>

      {state.pendingPromotion && (
        <PromotionDialog
          onSelect={(piece) => session.completePromotion(piece)}
          onCancel={() => session.cancelPromotion()}
          t={t}
        />
      )}
      {aiOpen && (
        <AiSettingsDialog
          initialSettings={aiConfig}
          initialKey={apiKey}
          initialRemembered={remembered}
          onSave={saveAi}
          onForget={forgetAi}
          onClose={closeAi}
          t={t}
        />
      )}
    </div>
  );
}
