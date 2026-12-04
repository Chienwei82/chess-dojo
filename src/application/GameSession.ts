import { DEFAULT_AI_SETTINGS } from '../config/ai';
import { CLASSIFICATION_CONFIG } from '../config/classification';
import type { GameSnapshot, MoveInput, MoveRecord, PromotionPiece, Square } from '../domain/chess';
import { EventBus } from '../domain/events/EventBus';
import type { Unsubscribe } from '../domain/events/EventBus';
import type { LevelDefinition } from '../domain/levels';
import type { AiSettings, Mood, UsageTotals } from '../domain/llm';
import { addUsage, emptyUsage } from '../domain/llm';
import type { MoveAssessment } from '../domain/classification';
import type { EnginePort } from '../domain/ports/EnginePort';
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

export interface GameSessionState {
  game: GameSnapshot;
  turn: TurnState;
  level: LevelDefinition;
  pendingPromotion: PendingPromotion | null;
  message: string | null;
  comments: CoachComment[];
  usage: UsageTotals;
  retry: TurnIssue | null;
}

interface SessionEvents {
  change: GameSessionState;
  move: MoveRecord;
  engineError: string;
}

interface GameSessionDependencies {
  rules: RulesPort;
  engine: EnginePort;
  levels: LevelDefinition[];
  initialLevel: number;
  random: Random;
  providerFactory?: (settings: AiSettings, apiKey: string) => LlmProvider | null;
}

export class GameSession {
  private readonly bus = new EventBus<SessionEvents>();
  private state: GameSessionState;
  private generation = 0;
  private nextTurnId = 1;
  private disposed = false;
  private aiSettings: AiSettings = { ...DEFAULT_AI_SETTINGS };
  private apiKey = '';
  private readonly orchestrator: TurnOrchestrator;
  private readonly controllers = new Set<AbortController>();

  constructor(private readonly dependencies: GameSessionDependencies) {
    const level =
      dependencies.levels.find((item) => item.id === dependencies.initialLevel) ??
      dependencies.levels[0];
    if (!level) throw new Error('La configuración no contiene niveles');
    this.state = {
      game: dependencies.rules.getSnapshot(),
      turn: initialTurnState,
      level,
      pendingPromotion: null,
      message: null,
      comments: [],
      usage: emptyUsage(),
      retry: null,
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

  newGame(): void {
    this.invalidateEngine();
    this.dependencies.rules.reset();
    this.state = {
      ...this.state,
      game: this.dependencies.rules.getSnapshot(),
      turn: initialTurnState,
      pendingPromotion: null,
      message: null,
      comments: [],
      usage: emptyUsage(),
      retry: null,
    };
    this.publish();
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
    this.state = {
      ...this.state,
      game: this.dependencies.rules.getSnapshot(),
      turn: initialTurnState,
      pendingPromotion: null,
      message: null,
      retry: null,
      comments: this.state.comments.filter(
        (comment) => comment.ply <= this.dependencies.rules.getSnapshot().history.length,
      ),
    };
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
    this.state = { ...this.state, level };
    this.publish();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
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
      };
      this.bus.emit('move', move);
      if (game.isGameOver) {
        this.dispatch({ type: 'GAME_OVER' });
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
    return move;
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
