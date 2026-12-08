import { assessMove } from './classification';
import type { ClassificationConfig, MoveAssessment, MoveClassification } from './classification';
import type { Color, MoveRecord } from './chess';
import type { Score } from './ports/EnginePort';
import type { TokenUsage } from './ports/LlmProvider';

export interface ReviewConfig {
  /** Pérdida mínima (puntos porcentuales) para considerar una jugada momento crítico. */
  criticalLossPercentage: number;
  /** Número máximo de momentos críticos que se muestran. */
  maxCriticalMoments: number;
}

export interface ReviewedMove {
  /** Media jugada 1-based dentro del historial completo. */
  ply: number;
  move: MoveRecord;
  scoreBefore: Score;
  scoreAfter: Score;
  assessment: MoveAssessment;
}

export interface CriticalMoment {
  ply: number;
  move: MoveRecord;
  category: MoveClassification;
  lossPercentage: number;
}

export interface GameReview {
  version: 1;
  id: string;
  createdAt: string;
  level: number;
  startFen: string;
  moves: ReviewedMove[];
  accuracy: number;
  critical: CriticalMoment[];
  summary: string | null;
  summaryModel: string | null;
  summaryIssue: string | null;
  usage: TokenUsage;
}

/** Constantes de la curva de precisión (misma familia que usa Lichess para win%). */
export const ACCURACY_SCALE = 103.1668;
export const ACCURACY_DECAY = 0.04354;
export const ACCURACY_OFFSET = 3.1669;

export function moveAccuracy(winBefore: number, winAfter: number): number {
  const drop = Math.max(0, (winBefore - winAfter) * 100);
  const value = ACCURACY_SCALE * Math.exp(-ACCURACY_DECAY * drop) - ACCURACY_OFFSET;
  return Math.min(100, Math.max(0, value));
}

export function computeAccuracy(moves: ReviewedMove[]): number {
  if (moves.length === 0) return 100;
  const total = moves.reduce(
    (sum, move) =>
      sum + moveAccuracy(move.assessment.beforeWinProbability, move.assessment.afterWinProbability),
    0,
  );
  return total / moves.length;
}

export function reviewMove(
  input: {
    ply: number;
    move: MoveRecord;
    before: Score;
    after: Score;
    beforeSideToMove: Color;
    afterSideToMove: Color;
  },
  classification: ClassificationConfig,
): ReviewedMove {
  return {
    ply: input.ply,
    move: input.move,
    scoreBefore: input.before,
    scoreAfter: input.after,
    assessment: assessMove(
      input.before,
      input.after,
      input.move.color,
      input.beforeSideToMove,
      input.afterSideToMove,
      classification,
    ),
  };
}

export function criticalMoments(moves: ReviewedMove[], config: ReviewConfig): CriticalMoment[] {
  return [...moves]
    .filter((move) => move.assessment.lossPercentage >= config.criticalLossPercentage)
    .sort((a, b) => b.assessment.lossPercentage - a.assessment.lossPercentage)
    .slice(0, config.maxCriticalMoments)
    .map((move) => ({
      ply: move.ply,
      move: move.move,
      category: move.assessment.category,
      lossPercentage: move.assessment.lossPercentage,
    }));
}

export function movesForColor(moves: ReviewedMove[], color: Color): ReviewedMove[] {
  return moves.filter((move) => move.move.color === color);
}
