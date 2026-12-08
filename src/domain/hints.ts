import type { Color, MoveRecord, PieceType, Square } from './chess';
import type { Score } from './ports/EnginePort';
import { scoreInCentipawns } from './candidates';

export type HintStage = 'idea' | 'piece' | 'move';

export type HintTheme = 'mate' | 'check' | 'promotion' | 'capture' | 'castle' | 'defense' | 'quiet';

export type Hint =
  | { stage: 'idea'; theme: HintTheme }
  | { stage: 'piece'; theme: HintTheme; piece: PieceType; from: Square }
  | { stage: 'move'; theme: HintTheme; move: MoveRecord };

export interface HintFacts {
  bestMove: MoveRecord;
  /** Tipo de pieza que se mueve, resuelto por quien tiene el snapshot legal. */
  piece: PieceType;
  score: Score;
  sideToMove: Color;
}

export function nextHintStage(
  current: HintStage | null,
  available: readonly HintStage[],
): HintStage | null {
  if (available.length === 0) return null;
  if (!current) return available[0] ?? null;
  const index = available.indexOf(current);
  if (index < 0) return available[0] ?? null;
  return available[index + 1] ?? null;
}

export function hintTheme(facts: HintFacts): HintTheme {
  const { san } = facts.bestMove;
  if (san.includes('#')) return 'mate';
  if (san.includes('=')) return 'promotion';
  if (san.includes('+')) return 'check';
  if (san.includes('x')) return 'capture';
  if (san.startsWith('O-O')) return 'castle';
  const rawCp = scoreInCentipawns(facts.score);
  const cp = facts.sideToMove === 'w' ? rawCp : -rawCp;
  const share = 1 / (1 + Math.exp(-cp / 400));
  return share < 0.4 ? 'defense' : 'quiet';
}

export function buildHint(stage: HintStage, facts: HintFacts): Hint {
  const theme = hintTheme(facts);
  if (stage === 'idea') return { stage, theme };
  if (stage === 'piece') {
    return { stage, theme, piece: facts.piece, from: facts.bestMove.from };
  }
  return { stage, theme, move: facts.bestMove };
}
