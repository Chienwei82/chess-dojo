import { DEFAULT_AI_SETTINGS } from '../config/ai';
import { CLASSIFICATION_CONFIG } from '../config/classification';
import type { GameSnapshot, MoveInput, MoveRecord, PromotionPiece, Square } from '../domain/chess';
import { evaluationBar } from '../domain/evaluation';
import type { EvaluationBar } from '../domain/evaluation';
import { EventBus } from '../domain/events/EventBus';
import type { Unsubscribe } from '../domain/events/EventBus';
import { buildHint, nextHintStage } from '../domain/hints';
import type { Hint, HintStage } from '../domain/hints';
import { emptyLadder, outcomeForUser, recordLadderResult } from '../domain/ladder';
import type { GameOutcome, LadderProgress, TrainingMode } from '../domain/ladder';
import type { LevelDefinition } from '../domain/levels';
import { helpEngineOptions, hintStagesForLevel } from '../domain/levels';
import type { AiSettings, Mood, UsageTotals } from '../domain/llm';
import { addUsage, emptyUsage } from '../domain/llm';
import type { MoveAssessment } from '../domain/classification';
import { toStoredGame } from '../domain/persistence';
import type { StoredGame } from '../domain/persistence';
import type { ArchivePort } from '../domain/ports/ArchivePort';
import type { EnginePort, Score } from '../domain/ports/EnginePort';
import type { LlmProvider } from '../domain/ports/LlmProvider';
import type { Random } from '../domain/ports/Random';
import type { RulesPort } from '../domain/ports/RulesPort';
import { fallbackExplanation, TurnOrchestrator } from './TurnOrchestrator';
import type { MoveSource, TurnIssue } from './TurnOrchestrator';
import { initialTurnState, turnReducer } from './turnMachine';
import type { TurnEvent, TurnState } from './turnMachine';

interface PendingPromotion {
  from: Square;
  to: Square;
}

export interface CoachComment {
  id: number;
  ply: number;
  userMove: MoveRecord;
  opponentMove: MoveRecord;
  userMoveComment: string | null;
  explanation: string;
  mood: Mood;
  assessment: MoveAssessment | null;
  source: MoveSource;
  issue: TurnIssue | null;
}

/** Lectura de ayuda de la posición actual: barra, flecha y base de las pistas. */
export interface PositionInsight {
  fen: string;
  score: Score | null;
  bar: EvaluationBar | null;
  bestMove: MoveRecord | null;
}

export interface LadderSummary {
  outcome: GameOutcome;
  previousLevel: number;
  nextLevel: number;
}

export interface GameSessionState {
  game: GameSnapshot;
  turn: TurnState;
  level: LevelDefinition;
  pendingPromotion: PendingPromotion | null;
  message: string | null;
  comments: CoachComment[];
  usage: UsageTotals;
  retry: TurnIssue | null;
  startFen: string;
  mode: TrainingMode;
  ladder: LadderProgress;
  insight: PositionInsight | null;
  hint: Hint | null;
  hintStage: HintStage | null;
  lastResult: LadderSummary | null;
  gameId: string;
}

interface SessionEvents {
  change: GameSessionState;
  move: MoveRecord;
  engineError: string;
  gameOver: StoredGame;
}

interface GameSessionDependencies {
  rules: RulesPort;
  engine: EnginePort;
  levels: LevelDefinition[];
  initialLevel: number;
  random: Random;
  providerFactory?: (settings: AiSettings, apiKey: string) => LlmProvider | null;
  archive?: ArchivePort;
  initialMode?: TrainingMode;
  now?: () => Date;
  idFactory?: () => string;
}

export class GameSession {
  private readonly bus = new EventBus<SessionEvents>();
  private state: GameSessionState;
  private generation = 0;
  private nextTurnId = 1;
  private disposed = false;
  private gameEnded = false;
  private startedAt: string;
  private aiSettings: AiSettings = { ...DEFAULT_AI_SETTINGS };
  private apiKey = '';
  private readonly orchestrator: TurnOrchestrator;
  private readonly controllers = new Set<AbortController>();
  private readonly now: () => Date;
  private readonly idFactory: () => string;
  private insightTimer: ReturnType<typeof setTimeout> | null = null;
  private insightToken = 0;

  constructor(private readonly dependencies: GameSessionDependencies) {
    const level = this.levelFor(dependencies.initialLevel);
    this.now = dependencies.now ?? (() => new Date());
    this.idFactory = dependencies.idFactory ?? (() => `game-${Date.now().toString(36)}`);
    this.startedAt = this.now().toISOString();
    const game = dependencies.rules.getSnapshot();
    this.state = {
      game,
      turn: initialTurnState,
      level,
      pendingPromotion: null,
      message: null,
      comments: [],
      usage: emptyUsage(),
      retry: null,
      startFen: game.fen,
      mode: dependencies.initialMode ?? 'manual',
      ladder: emptyLadder(level.id, this.startedAt),
      insight: null,
      hint: null,
      hintStage: null,
      lastResult: null,
      gameId: this.idFactory(),
    };
    this.orchestrator = new TurnOrchestrator({
      engine: dependencies.engine,
      random: dependencies.random,
      classification: CLASSIFICATION_CONFIG,
      providerFactory: () =>
        this.apiKey && this.aiSettings.model
          ? (dependencies.providerFactory?.(this.aiSettings, this.apiKey) ?? null)
          : null,
    });
  }

  readonly getSnapshot = (): GameSessionState => this.state;
  readonly subscribe = (listener: () => void): Unsubscribe =>
    this.bus.subscribe('change', listener);

  onMove(listener: (move: MoveRecord) => void): Unsubscribe {
    return this.bus.subscribe('move', listener);
  }

  onEngineError(listener: (message: string) => void): Unsubscribe {
    return this.bus.subscribe('engineError', listener);
  }

  onGameOver(listener: (game: StoredGame) => void): Unsubscribe {
    return this.bus.subscribe('gameOver', listener);
  }

  /** Carga el progreso de la escalera desde el archivo local. */
  async hydrate(): Promise<void> {
    const archive = this.dependencies.archive;
    if (!archive) return;
    try {
      const progress = await archive.loadProgress();
      if (!progress || this.disposed) return;
      const level =
        this.state.mode === 'ladder' ? this.levelFor(progress.currentLevel) : this.state.level;
      this.state = { ...this.state, ladder: progress, level };
      this.publish();
    } catch {
      // Sin archivo disponible se mantiene el progreso en memoria.
    }
  }

  setMode(mode: TrainingMode): void {
    if (mode === this.state.mode) return;
    this.state = { ...this.state, mode, lastResult: null };
    if (mode === 'ladder')
      this.state = { ...this.state, level: this.levelFor(this.state.ladder.currentLevel) };
    this.publish();
  }

  newGame(): void {
    this.invalidateEngine();
    this.dependencies.rules.reset();
    this.gameEnded = false;
    this.startedAt = this.now().toISOString();
    this.state = {
      ...this.state,
      game: this.dependencies.rules.getSnapshot(),
      turn: initialTurnState,
      pendingPromotion: null,
      message: null,
      comments: [],
      usage: emptyUsage(),
      retry: null,
      startFen: this.dependencies.rules.getSnapshot().fen,
      insight: null,
      hint: null,
      hintStage: null,
      lastResult: null,
      gameId: this.idFactory(),
    };
    this.publish();
    this.refreshInsight();
  }

  selectSquare(square: Square): void {
    const { phase, selectedSquare } = this.state.turn;
    if (
      this.state.pendingPromotion ||
      this.state.game.isGameOver ||
      this.state.game.turn !== 'w' ||
      (phase !== 'idle' && phase !== 'userMoving')
    )
      return;
    if (!selectedSquare) {
      this.selectIfMovable(square);
      return;
    }
    if (selectedSquare === square) {
      this.dispatch({ type: 'CANCEL_SELECTION' });
      return;
    }

    const destinations = this.dependencies.rules
      .getLegalMoves(selectedSquare)
      .filter((move) => move.to === square);
    const first = destinations[0];
    if (first) {
      if (destinations.some((move) => move.promotion)) {
        this.state = {
          ...this.state,
          pendingPromotion: { from: selectedSquare, to: square },
        };
        this.publish();
      } else {
        this.playUserMove({ from: selectedSquare, to: square });
      }
      return;
    }
    if (!this.selectIfMovable(square)) this.dispatch({ type: 'CANCEL_SELECTION' });
  }

  completePromotion(piece: PromotionPiece): void {
    const pending = this.state.pendingPromotion;
    if (!pending) return;
    this.state = { ...this.state, pendingPromotion: null };
    this.playUserMove({ ...pending, promotion: piece });
  }

  cancelPromotion(): void {
    if (!this.state.pendingPromotion) return;
    this.state = { ...this.state, pendingPromotion: null };
    this.dispatch({ type: 'CANCEL_SELECTION' });
  }

  undo(): void {
    if (this.state.game.history.length === 0) return;
    this.invalidateEngine();
    do {
      this.dependencies.rules.undo();
    } while (
      this.dependencies.rules.getSnapshot().history.length > 0 &&
      this.dependencies.rules.getSnapshot().turn === 'b'
    );
    this.gameEnded = false;
    this.state = {
      ...this.state,
      game: this.dependencies.rules.getSnapshot(),
      turn: initialTurnState,
      pendingPromotion: null,
      message: null,
      retry: null,
      insight: null,
      hint: null,
      hintStage: null,
      lastResult: null,
      comments: this.state.comments.filter(
        (comment) => comment.ply <= this.dependencies.rules.getSnapshot().history.length,
      ),
    };
    this.publish();
    this.refreshInsight();
  }

  /**
   * Importa una posición para practicar finales. Debe ser legal y con las blancas en juego: la
   * aplicación conserva el color del usuario en todas las fases. El historial se reinicia.
   */
  loadFen(input: string): boolean {
    const fen = input.trim();
    if (!fen) return false;
    let snapshot: GameSnapshot;
    try {
      snapshot = this.dependencies.rules.replay(fen, []);
    } catch {
      this.notify('invalidFen');
      return false;
    }
    if (snapshot.turn !== 'w') {
      this.notify('fenBlackToMove');
      return false;
    }
    if (snapshot.isGameOver) {
      this.notify('fenGameOver');
      return false;
    }
    this.invalidateEngine();
    this.dependencies.rules.reset(fen);
    this.gameEnded = false;
    this.startedAt = this.now().toISOString();
    this.state = {
      ...this.state,
      game: this.dependencies.rules.getSnapshot(),
      turn: initialTurnState,
      pendingPromotion: null,
      message: null,
      comments: [],
      usage: emptyUsage(),
      retry: null,
      startFen: this.dependencies.rules.getSnapshot().fen,
      insight: null,
      hint: null,
      hintStage: null,
      lastResult: null,
      gameId: this.idFactory(),
    };
    this.publish();
    this.refreshInsight();
    return true;
  }

  /** Snapshot reconstruido para navegar la revisión sin tocar la partida en curso. */
  previewPly(ply: number): GameSnapshot {
    const history = this.state.game.history;
    const count = Math.max(0, Math.min(ply, history.length));
    try {
      return this.dependencies.rules.replay(this.state.startFen, history.slice(0, count));
    } catch {
      return this.state.game;
    }
  }

  /** Pista siguiente del ciclo idea -> pieza -> jugada, limitado por el nivel. */
  requestHint(): void {
    const stages = hintStagesForLevel(this.state.level);
    if (stages.length === 0) {
      this.notify('noHints');
      return;
    }
    const nextStage = nextHintStage(this.state.hintStage, stages);
    if (!nextStage) {
      this.state = { ...this.state, hint: null, hintStage: null };
      this.publish();
      return;
    }
    if (this.state.game.isGameOver || this.state.game.turn !== 'w') return;
    const generation = this.generation;
    const fen = this.state.game.fen;
    void this.computeInsight(generation, fen).then((insight) => {
      if (this.disposed || !this.isFresh(generation, fen)) return;
      if (!insight?.bestMove || !insight.score) {
        this.notify('noInsight');
        return;
      }
      const piece =
        this.state.game.board.find((item) => item.square === insight.bestMove?.from)?.type ?? 'p';
      const hint = buildHint(nextStage, {
        bestMove: insight.bestMove,
        piece,
        score: insight.score,
        sideToMove: this.state.game.turn,
      });
      this.state = { ...this.state, insight, hint, hintStage: nextStage };
      this.publish();
    });
  }

  clearHint(): void {
    if (!this.state.hint && !this.state.hintStage) return;
    this.state = { ...this.state, hint: null, hintStage: null };
    this.publish();
  }

  configureAi(settings: AiSettings, apiKey: string): void {
    this.aiSettings = { ...settings, modelPresets: [...settings.modelPresets] };
    this.apiKey = apiKey;
  }

  requestCoachComment(turnId: number): void {
    const controller = new AbortController();
    const generation = this.generation;
    this.controllers.add(controller);
    const run = async (): Promise<void> => {
      try {
        const result = await this.orchestrator.requestUserComment(turnId, {
          signal: controller.signal,
          onRetry: (issue) => {
            if (this.disposed || generation !== this.generation) return;
            this.state = { ...this.state, retry: issue };
            this.publish();
          },
        });
        if (this.disposed || generation !== this.generation) return;
        this.state = {
          ...this.state,
          usage: addUsage(this.state.usage, result.usage, this.aiSettings),
          retry: null,
          comments: this.state.comments.map((comment) =>
            comment.id === turnId
              ? { ...comment, userMoveComment: result.comment, issue: result.issue }
              : comment,
          ),
          message:
            result.issue && this.aiSettings.language === 'es'
              ? 'No se pudo obtener el comentario del coach.'
              : result.issue
                ? 'The coach comment could not be retrieved.'
                : null,
        };
        this.publish();
      } catch {
        // Una cancelación o respuesta obsoleta no altera la partida.
      } finally {
        this.controllers.delete(controller);
      }
    };
    void run();
  }

  setLevel(id: number): void {
    const level = this.dependencies.levels.find((item) => item.id === id);
    if (!level) return;
    this.state = { ...this.state, level, hint: null, hintStage: null, insight: null };
    this.publish();
    this.refreshInsight();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.insightTimer !== null) clearTimeout(this.insightTimer);
    this.insightTimer = null;
    this.invalidateEngine();
    this.dependencies.engine.terminate();
    this.bus.clear();
  }

  private selectIfMovable(square: Square): boolean {
    if (this.dependencies.rules.getLegalMoves(square).length === 0) return false;
    this.dispatch({ type: 'SELECT', square });
    return true;
  }

  private playUserMove(input: MoveInput): void {
    const before = this.dependencies.rules.getSnapshot();
    try {
      const move = this.dependencies.rules.playMove(input);
      const game = this.dependencies.rules.getSnapshot();
      this.state = {
        ...this.state,
        game,
        pendingPromotion: null,
        message: null,
        retry: null,
        insight: null,
        hint: null,
        hintStage: null,
      };
      this.bus.emit('move', move);
      if (game.isGameOver) {
        this.dispatch({ type: 'GAME_OVER' });
        this.finishGame();
      } else {
        this.dispatch({ type: 'USER_MOVE_COMMITTED' });
        const controller = new AbortController();
        this.controllers.add(controller);
        void this.runOpponentTurn(
          this.generation,
          {
            id: this.nextTurnId++,
            beforeFen: before.fen,
            afterFen: game.fen,
            beforeLegalMoves: before.legalMoves,
            legalMoves: game.legalMoves,
            history: game.history,
            userMove: move,
            level: this.state.level,
            settings: this.aiSettings,
          },
          controller,
        );
      }
    } catch {
      this.state = {
        ...this.state,
        message:
          this.aiSettings.language === 'es' ? 'Esa jugada no es legal.' : 'That move is not legal.',
      };
      this.publish();
    }
  }

  private async runOpponentTurn(
    generation: number,
    context: Parameters<TurnOrchestrator['runTurn']>[0],
    controller: AbortController,
  ): Promise<void> {
    try {
      let result = await this.orchestrator.runTurn(context, {
        signal: controller.signal,
        onAnalysisReady: () => {
          if (this.isCurrent(generation)) this.dispatch({ type: 'ANALYSIS_READY' });
        },
        onRetry: (issue) => {
          if (!this.isCurrent(generation)) return;
          this.state = { ...this.state, retry: issue };
          this.publish();
        },
      });
      if (!this.isCurrent(generation)) return;
      const legalMoves = this.dependencies.rules.getLegalMoves();
      const selected = legalMoves.find((move) => move.uci === result.selectedMove);
      const opponentMove = selected ?? legalMoves[0];
      if (!selected && result.selectedMove) {
        result = { ...result, source: 'fallback', issue: { kind: 'invalidMove' } };
      }
      this.state = {
        ...this.state,
        usage: addUsage(this.state.usage, result.usage, context.settings),
        retry: null,
      };
      if (result.source === 'fallback') {
        this.state = {
          ...this.state,
          message:
            context.settings.language === 'es'
              ? 'El LLM no respondió correctamente; se usó la candidata del motor.'
              : 'The LLM did not respond correctly; an engine candidate was used.',
        };
      }
      if (!opponentMove) {
        this.dispatch({ type: 'GAME_OVER' });
        this.finishGame();
        return;
      }
      const playedMove = this.playOpponentMove(opponentMove);
      const comment: CoachComment = {
        id: context.id,
        ply: context.history.length,
        userMove: context.userMove,
        opponentMove: playedMove,
        userMoveComment: result.userMoveComment,
        explanation:
          result.explanation ||
          fallbackExplanation(result.source, result.bestAlternative, context.settings),
        mood: result.mood,
        assessment: result.assessment,
        source: result.source,
        issue: result.issue,
      };
      this.state = { ...this.state, comments: [...this.state.comments, comment] };
      this.publish();
    } catch {
      if (!this.isCurrent(generation)) return;
      const legalMoves = this.dependencies.rules.getLegalMoves();
      const fallback = legalMoves[0];
      const message =
        context.settings.language === 'es'
          ? 'Stockfish no está disponible; se usó una jugada legal de respaldo.'
          : 'Stockfish is unavailable; a legal fallback move was used.';
      this.state = { ...this.state, message, retry: null };
      this.bus.emit('engineError', message);
      if (fallback) {
        this.dispatch({ type: 'ANALYSIS_READY' });
        this.playOpponentMove(fallback);
      } else {
        this.dispatch({ type: 'GAME_OVER' });
        this.finishGame();
      }
    } finally {
      this.controllers.delete(controller);
    }
  }

  private playOpponentMove(input: MoveInput): MoveRecord {
    this.dispatch({ type: 'OPPONENT_MOVE_READY' });
    const move = this.dependencies.rules.playMove(input);
    this.state = { ...this.state, game: this.dependencies.rules.getSnapshot() };
    this.bus.emit('move', move);
    this.dispatch({ type: 'ANIMATION_FINISHED', gameOver: this.state.game.isGameOver });
    if (this.state.game.isGameOver) this.finishGame();
    else this.refreshInsight();
    return move;
  }

  /** Persiste la partida terminada, actualiza la escalera y publica el evento de fin. */
  private finishGame(): void {
    const outcome = outcomeForUser(this.state.game, 'w');
    if (!outcome || this.gameEnded) return;
    this.gameEnded = true;
    const now = this.now();
    const level = this.state.level;
    const finishedAt = now.toISOString();
    let ladder = this.state.ladder;
    let lastResult: LadderSummary | null = null;
    if (this.state.mode === 'ladder') {
      const result = recordLadderResult(ladder, level.id, outcome, finishedAt);
      ladder = result.progress;
      lastResult = {
        outcome,
        previousLevel: result.previousLevel,
        nextLevel: result.nextLevel,
      };
    }
    const stored = toStoredGame({
      id: this.state.gameId,
      createdAt: this.startedAt,
      finishedAt,
      level: level.id,
      mode: this.state.mode,
      startFen: this.state.startFen,
      game: this.state.game,
      outcome,
    });
    this.state = {
      ...this.state,
      ladder,
      lastResult,
      level: lastResult ? this.levelFor(lastResult.nextLevel) : level,
      insight: null,
      hint: null,
      hintStage: null,
    };
    this.publish();
    const archive = this.dependencies.archive;
    if (archive) {
      void archive.saveGame(stored).catch(() => undefined);
      if (lastResult) void archive.saveProgress(ladder).catch(() => undefined);
    }
    this.bus.emit('gameOver', stored);
  }

  /**
   * La ayuda se recalcula con un pequeño retardo: arrastrar el slider de nivel no debe encolar un
   * análisis por cada paso. Solo la última petición publica resultado (token).
   */
  private refreshInsight(): void {
    if (!this.dependencies.levels.length) return;
    const level = this.state.level;
    if (!level.help.evaluationBar && !level.help.bestMoveArrow && !level.help.hints) {
      if (this.state.insight) {
        this.state = { ...this.state, insight: null };
        this.publish();
      }
      return;
    }
    if (this.insightTimer !== null) clearTimeout(this.insightTimer);
    this.insightToken += 1;
    const token = this.insightToken;
    this.insightTimer = setTimeout(() => {
      this.insightTimer = null;
      if (this.disposed) return;
      const generation = this.generation;
      const fen = this.state.game.fen;
      void this.computeInsight(generation, fen).then((insight) => {
        if (this.disposed || !insight || token !== this.insightToken) return;
        if (!this.isFresh(generation, fen)) return;
        this.state = { ...this.state, insight };
        this.publish();
      });
    }, 250);
  }

  private async computeInsight(generation: number, fen: string): Promise<PositionInsight | null> {
    if (this.state.game.isGameOver || this.state.game.turn !== 'w') return null;
    try {
      const analysis = await this.dependencies.engine.analyze({
        fen,
        options: helpEngineOptions(),
      });
      if (this.disposed || !this.isFresh(generation, fen)) return null;
      const score = analysis.candidates[0]?.score ?? null;
      return {
        fen,
        score,
        bar: evaluationBar(score, 'w', CLASSIFICATION_CONFIG.logisticScaleCp),
        bestMove: this.state.game.legalMoves.find((move) => move.uci === analysis.bestMove) ?? null,
      };
    } catch {
      return null;
    }
  }

  private isFresh(generation: number, fen: string): boolean {
    return !this.disposed && generation === this.generation && this.state.game.fen === fen;
  }

  private levelFor(id: number): LevelDefinition {
    const level =
      this.dependencies.levels.find((item) => item.id === id) ?? this.dependencies.levels[0];
    if (!level) throw new Error('La configuración no contiene niveles');
    return level;
  }

  private notify(
    kind: 'invalidFen' | 'fenBlackToMove' | 'fenGameOver' | 'noHints' | 'noInsight',
  ): void {
    const es = this.aiSettings.language === 'es';
    const messages: Record<typeof kind, [string, string]> = {
      invalidFen: ['Ese FEN no es válido.', 'That FEN is not valid.'],
      fenBlackToMove: [
        'El FEN debe tener a las blancas en juego: juegas con blancas.',
        'The FEN must have White to move: you play White.',
      ],
      fenGameOver: [
        'Esa posición ya está terminada; elige otra para practicar.',
        'That position is already over; choose another one to practise.',
      ],
      noHints: [
        'Este nivel no ofrece pistas: sube el nivel de ayuda bajando la fuerza del rival.',
        'This level offers no hints: lower the opponent strength to enable them.',
      ],
      noInsight: [
        'El motor no pudo analizar la posición.',
        'The engine could not analyse the position.',
      ],
    };
    this.state = { ...this.state, message: es ? messages[kind][0] : messages[kind][1] };
    this.publish();
  }

  private dispatch(event: TurnEvent): void {
    const turn = turnReducer(this.state.turn, event);
    this.state = { ...this.state, turn };
    this.publish();
  }

  private isCurrent(generation: number): boolean {
    return !this.disposed && generation === this.generation && this.state.game.turn === 'b';
  }

  private invalidateEngine(): void {
    this.generation += 1;
    for (const controller of this.controllers) controller.abort();
    this.controllers.clear();
    this.dependencies.engine.cancel();
  }

  private publish(): void {
    this.bus.emit('change', this.state);
  }
}
