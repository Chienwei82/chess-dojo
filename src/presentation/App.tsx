import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { deleteAllData, exportDataBundle, importDataBundle } from '../application/dataTransfer';
import type { GameSessionState } from '../application/GameSession';
import type { createCompositionRoot } from '../compositionRoot';
import { getLevel } from '../config/levels';
import type { MoveAnimationPlan } from '../domain/animation';
import type { MoveRecord, Square } from '../domain/chess';
import type { TrainingMode } from '../domain/ladder';
import { hintStagesForLevel } from '../domain/levels';
import type { AiSettings } from '../domain/llm';
import type { StoredGame } from '../domain/persistence';
import type { BoardArrow } from '../domain/ports/BoardRenderer';
import type { Translator } from '../i18n';
import { createTranslator, issueText } from '../i18n';
import { AiSettingsDialog } from './AiSettingsDialog';
import { ChatPanel } from './ChatPanel';
import { CoachPanel } from './CoachPanel';
import { DataDialog } from './DataDialog';
import { FenImportPanel } from './FenImportPanel';
import { HintPanel } from './HintPanel';
import { HistoryPanel } from './HistoryPanel';
import type { HistoryRow } from './HistoryPanel';
import { LadderPanel } from './LadderPanel';
import { PanelTabs } from './PanelTabs';
import type { PanelTab } from './PanelTabs';
import { PreferencesDialog } from './PreferencesDialog';
import { PromotionDialog } from './PromotionDialog';
import { ReviewPanel } from './ReviewPanel';
import { usePreferences } from './usePreferences';

type Composition = ReturnType<typeof createCompositionRoot>;

// El tablero 3D y three.js se descargan después del primer render: la interfaz aparece antes y
// el chunk del motor de render queda cacheado por separado.
const BoardView = lazy(async () => {
  const module = await import('./BoardView');
  return { default: module.BoardView };
});

const QUALITY_LABELS = {
  low: 'qualityLow',
  medium: 'qualityMedium',
  high: 'qualityHigh',
} as const;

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
  const {
    quality,
    studyMode,
    reducedMotion: manualReducedMotion,
    musicEnabled,
    sfxEnabled,
    musicVolume,
    setQuality,
    setStudyMode,
    setReducedMotion: setManualReducedMotion,
    setMusicEnabled,
    setSfxEnabled,
    setMusicVolume,
  } = usePreferences(storage, settings, state.level.id, state.mode);
  const [tab, setTab] = useState<PanelTab>('play');
  const [systemReducedMotion, setSystemReducedMotion] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const reducedMotion = manualReducedMotion || systemReducedMotion;
  const [aiConfig, setAiConfig] = useState<AiSettings>(aiSettings);
  const [apiKey, setApiKey] = useState(storedKey.key);
  const [remembered, setRemembered] = useState(storedKey.remembered);
  const [aiOpen, setAiOpen] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [dataOpen, setDataOpen] = useState(false);
  const [view, setView] = useState<'orbit' | 'top'>(settings.studyMode ? 'top' : 'orbit');
  const [lastGame, setLastGame] = useState<StoredGame | null>(null);
  const [reviewPly, setReviewPly] = useState<number | null>(null);
  const [dataStatus, setDataStatus] = useState<string | null>(null);
  const panelRef = useRef<HTMLElement>(null);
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

  const changeMusic = (enabled: boolean) => {
    setMusicEnabled(enabled);
    // Primer toque: crea o reanuda el AudioContext respetando la política de autoplay.
    audioDirector.setMusicEnabled(enabled);
  };
  const toggleMusic = () => changeMusic(!musicEnabled);
  const toggleSfx = (enabled: boolean) => {
    setSfxEnabled(enabled);
    audioDirector.setSfxEnabled(enabled);
  };
  const changeVolume = (volume: number) => {
    setMusicVolume(volume);
    audioDirector.setVolume(volume);
  };
  const changeStudyMode = (enabled: boolean) => {
    setStudyMode(enabled);
    if (enabled) setView('top');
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
    // Cada pestaña empieza arriba; el panel lateral conserva su propio scroll.
    panelRef.current?.scrollTo({ top: 0 });
  }, [tab]);

  const rows: HistoryRow[] = Array.from(
    { length: Math.ceil(state.game.history.length / 2) },
    (_, index) => ({
      number: index + 1,
      white: state.game.history[index * 2] ?? null,
      black: state.game.history[index * 2 + 1] ?? null,
    }),
  );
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

  const undo = () => {
    audioDirector.playUi();
    session.undo();
  };

  const loadFen = (fen: string): boolean => {
    const loaded = session.loadFen(fen);
    if (loaded) {
      chat.reset();
      clearReview();
    }
    return loaded;
  };

  const exportPgn = () =>
    download('chess-dojo.pgn', state.game.pgn || '[Result "*"]\n\n*', 'application/x-chess-pgn');
  const exportFen = () => download('chess-dojo.fen.txt', `${state.game.fen}\n`, 'text/plain');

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

  const closeAi = useCallback(() => setAiOpen(false), []);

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
          <Suspense
            fallback={
              <div className="board-canvas board-loading" role="status" aria-live="polite">
                <span>{t('loadingBoard')}</span>
              </div>
            }
          >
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
          </Suspense>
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

        <aside className="control-panel" aria-label={t('controls')} ref={panelRef}>
          <PanelTabs active={tab} onChange={setTab} t={t} />

          <div
            className="tab-panel"
            role="tabpanel"
            id="panel-play"
            aria-labelledby="tab-play"
            tabIndex={0}
            hidden={tab !== 'play'}
          >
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

            <div className="panel-actions">
              <button className="button-primary" type="button" onClick={startNewGame}>
                {t('newGame')}
              </button>
              <button
                className="button-secondary"
                type="button"
                disabled={state.game.history.length === 0}
                onClick={undo}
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
            <HistoryPanel rows={rows} historyLength={historyLength} displaySan={displaySan} t={t} />

            <details className="panel-disclosure export-section">
              <summary>
                <span className="disclosure-title">{t('exportPosition')}</span>
                <span className="disclosure-meta">PGN · FEN</span>
              </summary>
              <div className="disclosure-body">
                <div className="action-grid">
                  <button className="button-secondary" type="button" onClick={exportPgn}>
                    {t('downloadPgn')}
                  </button>
                  <button className="button-secondary" type="button" onClick={exportFen}>
                    {t('exportFen')}
                  </button>
                </div>
                <label className="fen-label">
                  {t('currentFen')}
                  <input
                    readOnly
                    value={state.game.fen}
                    onFocus={(event) => event.target.select()}
                  />
                </label>
                <FenImportPanel onLoad={loadFen} t={t} />
              </div>
            </details>
          </div>

          <div
            className="tab-panel"
            role="tabpanel"
            id="panel-train"
            aria-labelledby="tab-train"
            tabIndex={0}
            hidden={tab !== 'train'}
          >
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

            <LadderPanel
              mode={state.mode}
              progress={state.ladder}
              lastResult={state.lastResult}
              onMode={(mode: TrainingMode) => session.setMode(mode)}
              t={t}
            />
          </div>

          <div
            className="tab-panel"
            role="tabpanel"
            id="panel-settings"
            aria-labelledby="tab-settings"
            tabIndex={0}
            hidden={tab !== 'settings'}
          >
            <section className="panel-section settings-hub" aria-label={t('tabSettings')}>
              <p className="settings-intro">{t('settingsIntro')}</p>
              <dl className="settings-summary">
                <div>
                  <dt>{t('graphicQuality')}</dt>
                  <dd>{t(QUALITY_LABELS[quality])}</dd>
                </div>
                <div>
                  <dt>{t('audioSection')}</dt>
                  <dd>{musicEnabled ? t('musicOn') : t('musicOff')}</dd>
                </div>
                <div>
                  <dt>{t('studyMode')}</dt>
                  <dd>{studyMode ? t('enabled') : t('disabled')}</dd>
                </div>
              </dl>
              <div className="settings-actions">
                <button
                  className="button-primary"
                  type="button"
                  onClick={() => setPreferencesOpen(true)}
                >
                  {t('openPreferences')}
                </button>
                <button className="button-secondary" type="button" onClick={() => setAiOpen(true)}>
                  {t('aiSettings')}
                </button>
                <button
                  className="button-secondary"
                  type="button"
                  onClick={() => setDataOpen(true)}
                >
                  {t('dataTitle')}
                </button>
              </div>
              <small>{t('settingsSaved')}</small>
            </section>
          </div>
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
      {preferencesOpen && (
        <PreferencesDialog
          quality={quality}
          studyMode={studyMode}
          reducedMotion={manualReducedMotion}
          systemReducedMotion={systemReducedMotion}
          musicEnabled={musicEnabled}
          sfxEnabled={sfxEnabled}
          musicVolume={musicVolume}
          onQuality={setQuality}
          onStudyMode={changeStudyMode}
          onReducedMotion={setManualReducedMotion}
          onMusic={changeMusic}
          onSfx={toggleSfx}
          onVolume={changeVolume}
          onClose={() => setPreferencesOpen(false)}
          t={t}
        />
      )}
      {dataOpen && (
        <DataDialog
          memoryOnly={memoryOnly}
          status={dataStatus}
          onExport={() => void exportData()}
          onImport={(file) => void importData(file)}
          onDelete={() => void removeAllData()}
          onClose={() => setDataOpen(false)}
          t={t}
        />
      )}
    </div>
  );
}
