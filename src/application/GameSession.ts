import { chooseOpponentCandidate, filterCandidates } from '../domain/candidates';
import type { GameSnapshot, MoveInput, MoveRecord, PromotionPiece, Square } from '../domain/chess';
import { moveFromUci } from '../domain/chess';
import { EventBus } from '../domain/events/EventBus';
import type { Unsubscribe } from '../domain/events/EventBus';
import type { LevelDefinition } from '../domain/levels';
import { engineOptionsForLevel } from '../domain/levels';
import type { EnginePort } from '../domain/ports/EnginePort';
import type { Random } from '../domain/ports/Random';
import type { RulesPort } from '../domain/ports/RulesPort';
import { initialTurnState, turnReducer } from './turnMachine';
import type { TurnEvent, TurnState } from './turnMachine';

interface PendingPromotion {
  from: Square;
  to: Square;
}

export interface GameSessionState {
  game: GameSnapshot;
  turn: TurnState;
  level: LevelDefinition;
  pendingPromotion: PendingPromotion | null;
  message: string | null;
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
}

export class GameSession {
  private readonly bus = new EventBus<SessionEvents>();
  private state: GameSessionState;
  private generation = 0;
  private disposed = false;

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
    };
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
    };
    this.publish();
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
    try {
      const move = this.dependencies.rules.playMove(input);
      this.state = {
        ...this.state,
        game: this.dependencies.rules.getSnapshot(),
        pendingPromotion: null,
        message: null,
      };
      this.bus.emit('move', move);
      if (this.state.game.isGameOver) {
        this.dispatch({ type: 'GAME_OVER' });
      } else {
        this.dispatch({ type: 'USER_MOVE_COMMITTED' });
        void this.runOpponentTurn(this.generation);
      }
    } catch {
      this.state = { ...this.state, message: 'Esa jugada no es legal.' };
      this.publish();
    }
  }

  private async runOpponentTurn(generation: number): Promise<void> {
    try {
      const analysis = await this.dependencies.engine.analyze({
        fen: this.state.game.fen,
        options: engineOptionsForLevel(this.state.level),
      });
      if (!this.isCurrent(generation)) return;
      this.dispatch({ type: 'ANALYSIS_READY' });
      const selected = chooseOpponentCandidate(
        analysis.candidates,
        this.state.level,
        this.dependencies.random,
      );
      const legalMoves = this.dependencies.rules.getLegalMoves();
      const legalCandidates = filterCandidates(
        analysis.candidates,
        this.state.level.candidates,
      ).filter((candidate) => legalMoves.some((move) => move.uci === candidate.move));
      const fallback =
        legalCandidates[0] ??
        analysis.candidates.find((candidate) =>
          legalMoves.some((move) => move.uci === candidate.move),
        ) ??
        null;
      const candidate =
        selected && legalMoves.some((move) => move.uci === selected.move) ? selected : fallback;
      if (candidate) this.playOpponentMove(moveFromUci(candidate.move));
      else if (legalMoves[0]) this.playOpponentMove(legalMoves[0]);
    } catch {
      if (!this.isCurrent(generation)) return;
      const legalMoves = this.dependencies.rules.getLegalMoves();
      const fallback = legalMoves[0];
      const message = 'Stockfish no está disponible; se usó una jugada legal de respaldo.';
      this.state = { ...this.state, message };
      this.bus.emit('engineError', message);
      if (fallback) {
        this.dispatch({ type: 'ANALYSIS_READY' });
        this.playOpponentMove(fallback);
      } else {
        this.dispatch({ type: 'GAME_OVER' });
      }
    }
  }

  private playOpponentMove(input: MoveInput): void {
    this.dispatch({ type: 'OPPONENT_MOVE_READY' });
    const move = this.dependencies.rules.playMove(input);
    this.state = { ...this.state, game: this.dependencies.rules.getSnapshot() };
    this.bus.emit('move', move);
    this.dispatch({ type: 'ANIMATION_FINISHED', gameOver: this.state.game.isGameOver });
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
    this.dependencies.engine.cancel();
  }

  private publish(): void {
    this.bus.emit('change', this.state);
  }
}
