import { Chess } from 'chess.js';
import type { Move } from 'chess.js';
import type {
  GameSnapshot,
  GameStatus,
  MoveInput,
  MoveRecord,
  PromotionPiece,
  Square,
} from '../../domain/chess';
import { toUci } from '../../domain/chess';
import type { RulesPort } from '../../domain/ports/RulesPort';

const SPANISH_PIECES: Record<string, string> = {
  N: 'C',
  B: 'A',
  R: 'T',
  Q: 'D',
  K: 'R',
};

export function localizeSan(san: string): string {
  return san.replace(/[NBRQK]/g, (piece) => SPANISH_PIECES[piece] ?? piece);
}

function toRecord(move: Move): MoveRecord {
  const input: MoveInput = {
    from: move.from,
    to: move.to,
    ...(move.promotion ? { promotion: move.promotion as PromotionPiece } : {}),
  };

  return {
    ...input,
    uci: toUci(input),
    san: move.san,
    localizedSan: localizeSan(move.san),
    color: move.color,
  };
}

export class ChessJsRules implements RulesPort {
  private chess: Chess;

  constructor(fen?: string) {
    this.chess = new Chess(fen);
  }

  reset(fen?: string): GameSnapshot {
    if (fen) this.chess.load(fen);
    else this.chess.reset();
    return this.getSnapshot();
  }

  getLegalMoves(from?: Square): MoveRecord[] {
    const options = from ? { square: from, verbose: true as const } : { verbose: true as const };
    return this.chess.moves(options).map(toRecord);
  }

  playMove(move: MoveInput): MoveRecord {
    return toRecord(this.chess.move(move));
  }

  undo(): MoveRecord | null {
    const move = this.chess.undo();
    return move ? toRecord(move) : null;
  }

  replay(startFen: string | null, moves: readonly MoveInput[]): GameSnapshot {
    const board = new Chess(startFen ?? undefined);
    for (const move of moves) board.move(move);
    return this.snapshotOf(board);
  }

  getSnapshot(): GameSnapshot {
    return this.snapshotOf(this.chess);
  }

  private snapshotOf(chess: Chess): GameSnapshot {
    const history = chess.history({ verbose: true }).map(toRecord);
    const board = chess
      .board()
      .flat()
      .filter((piece) => piece !== null);
    const status = statusOf(chess);
    const checkedKing = chess.isCheck()
      ? (board.find((piece) => piece.type === 'k' && piece.color === chess.turn())?.square ?? null)
      : null;

    return {
      fen: chess.fen(),
      pgn: chess.pgn(),
      turn: chess.turn(),
      board,
      history,
      legalMoves: chess.moves({ verbose: true }).map(toRecord),
      lastMove: history.at(-1) ?? null,
      status,
      isGameOver: chess.isGameOver(),
      checkedKing,
    };
  }
}

function statusOf(chess: Chess): GameStatus {
  if (chess.isCheckmate()) return 'checkmate';
  if (chess.isStalemate()) return 'stalemate';
  if (chess.isThreefoldRepetition()) return 'draw-repetition';
  if (chess.isInsufficientMaterial()) return 'draw-insufficient-material';
  if (chess.isDrawByFiftyMoves()) return 'draw-fifty-move';
  if (chess.isDraw()) return 'draw';
  if (chess.isCheck()) return 'check';
  return 'playing';
}
