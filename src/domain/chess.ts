export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;

export type Square = `${(typeof FILES)[number]}${(typeof RANKS)[number]}`;
export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PromotionPiece = Exclude<PieceType, 'p' | 'k'>;
export type UciMove = `${Square}${Square}${PromotionPiece | ''}`;

export interface MoveInput {
  from: Square;
  to: Square;
  promotion?: PromotionPiece;
}

export interface MoveRecord extends MoveInput {
  uci: UciMove;
  san: string;
  localizedSan: string;
  color: Color;
}

export interface BoardPiece {
  square: Square;
  type: PieceType;
  color: Color;
}

export type GameStatus =
  | 'playing'
  | 'check'
  | 'checkmate'
  | 'stalemate'
  | 'draw-repetition'
  | 'draw-fifty-move'
  | 'draw-insufficient-material'
  | 'draw';

export interface GameSnapshot {
  fen: string;
  pgn: string;
  turn: Color;
  board: BoardPiece[];
  history: MoveRecord[];
  legalMoves: MoveRecord[];
  lastMove: MoveRecord | null;
  status: GameStatus;
  isGameOver: boolean;
  checkedKing: Square | null;
}

export function toUci(move: MoveInput): UciMove {
  return `${move.from}${move.to}${move.promotion ?? ''}`;
}

export function moveFromUci(uci: string): MoveInput {
  if (!/^[a-h][1-8][a-h][1-8][nbrq]?$/.test(uci)) {
    throw new Error(`Jugada UCI inválida: ${uci}`);
  }

  return {
    from: uci.slice(0, 2) as Square,
    to: uci.slice(2, 4) as Square,
    ...(uci.length === 5 ? { promotion: uci[4] as PromotionPiece } : {}),
  };
}
