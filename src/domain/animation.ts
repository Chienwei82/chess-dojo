import type { BoardPiece, Color, GameSnapshot, MoveRecord, Square } from './chess';
import type { Mood } from './llm';

export type PieceExpression = Mood | 'ko';

export interface AnimatedCapture {
  square: Square;
  piece: BoardPiece;
}

export interface MoveAnimationPlan {
  id: string;
  move: MoveRecord;
  mover: BoardPiece;
  capture: AnimatedCapture | null;
  rook: { from: Square; to: Square } | null;
  promotion: boolean;
  enPassant: boolean;
  castling: boolean;
  check: boolean;
  checkmate: boolean;
  checkedKing: Square | null;
  threatened: Square[];
  durationMs: number;
}

const opposite = (color: Color): Color => (color === 'w' ? 'b' : 'w');
const fileOf = (square: Square): number => square.charCodeAt(0) - 97;
const rankOf = (square: Square): number => Number(square[1]);
const squareAt = (file: number, rank: number): Square | null =>
  file >= 0 && file < 8 && rank >= 1 && rank <= 8
    ? (`${String.fromCharCode(97 + file)}${rank}` as Square)
    : null;

function attacks(piece: BoardPiece, target: Square, board: Map<Square, BoardPiece>): boolean {
  const file = fileOf(piece.square);
  const rank = rankOf(piece.square);
  const targetFile = fileOf(target);
  const targetRank = rankOf(target);
  const dx = targetFile - file;
  const dy = targetRank - rank;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);

  if (piece.type === 'p') return ay === 1 && ax === 1 && dy === (piece.color === 'w' ? 1 : -1);
  if (piece.type === 'n') return (ax === 1 && ay === 2) || (ax === 2 && ay === 1);
  if (piece.type === 'k') return Math.max(ax, ay) === 1;
  if (ax === 0 && ay === 0) return false;

  const diagonal = ax === ay;
  const straight = dx === 0 || dy === 0;
  if (piece.type === 'b' && !diagonal) return false;
  if (piece.type === 'r' && !straight) return false;
  if (piece.type === 'q' && !diagonal && !straight) return false;

  const stepFile = Math.sign(dx);
  const stepRank = Math.sign(dy);
  const steps = Math.max(ax, ay);
  for (let step = 1; step < steps; step += 1) {
    const between = squareAt(file + stepFile * step, rank + stepRank * step);
    if (between && board.has(between)) return false;
  }
  return true;
}

export function threatenedSquares(board: BoardPiece[], byColor: Color): Square[] {
  const positions = new Map(board.map((piece) => [piece.square, piece]));
  return board
    .filter(
      (target) =>
        target.color === opposite(byColor) &&
        board.some((piece) => piece.color === byColor && attacks(piece, target.square, positions)),
    )
    .map((piece) => piece.square);
}

function rookMove(move: MoveRecord, mover: BoardPiece): { from: Square; to: Square } | null {
  if (mover.type !== 'k' || fileOf(move.from) !== 4 || Math.abs(fileOf(move.to) - 4) !== 2) {
    return null;
  }
  const rank = rankOf(move.from);
  return fileOf(move.to) === 6
    ? { from: `h${rank}` as Square, to: `f${rank}` as Square }
    : { from: `a${rank}` as Square, to: `d${rank}` as Square };
}

export function planMoveAnimation(
  before: GameSnapshot,
  after: GameSnapshot,
): MoveAnimationPlan | null {
  const move = after.lastMove;
  if (!move || after.history.length !== before.history.length + 1) return null;
  const mover = before.board.find((piece) => piece.square === move.from);
  if (!mover) return null;

  const isCapture = move.san.includes('x');
  const enPassant =
    isCapture &&
    mover.type === 'p' &&
    move.from[0] !== move.to[0] &&
    !before.board.some((piece) => piece.square === move.to);
  const captureSquare = enPassant ? (`${move.to[0]}${move.from[1]}` as Square) : move.to;
  const capturedPiece = isCapture
    ? before.board.find((piece) => piece.square === captureSquare)
    : undefined;
  const rook = rookMove(move, mover);
  const checkmate = after.status === 'checkmate';
  const check = checkmate || after.status === 'check';
  const durationMs = checkmate
    ? 1_250
    : move.promotion
      ? 820
      : rook || isCapture
        ? 760
        : mover.type === 'n'
          ? 620
          : 540;

  return {
    id: `${after.history.length}:${move.uci}`,
    move,
    mover,
    capture: capturedPiece ? { square: captureSquare, piece: capturedPiece } : null,
    rook,
    promotion: Boolean(move.promotion),
    enPassant,
    castling: Boolean(rook),
    check,
    checkmate,
    checkedKing: after.checkedKing,
    threatened: threatenedSquares(after.board, move.color).filter(
      (square) => square !== after.checkedKing,
    ),
    durationMs,
  };
}
