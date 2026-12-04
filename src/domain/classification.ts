import { scoreInCentipawns } from './candidates';
import type { Color } from './chess';
import type { Score } from './ports/EnginePort';

export type MoveClassification = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export interface ClassificationConfig {
  logisticScaleCp: number;
  bestMaxLossPercentage: number;
  inaccuracyMinLossPercentage: number;
  mistakeMinLossPercentage: number;
  blunderMinLossPercentage: number;
}

export interface MoveAssessment {
  category: MoveClassification;
  beforeWinProbability: number;
  afterWinProbability: number;
  lossPercentage: number;
}

export function winProbability(
  score: Score,
  perspective: Color,
  sideToMove: Color,
  config: ClassificationConfig,
): number {
  const rawCp = scoreInCentipawns(score);
  const perspectiveCp = perspective === sideToMove ? rawCp : -rawCp;
  return 1 / (1 + Math.exp(-perspectiveCp / config.logisticScaleCp));
}

export function classifyByLoss(
  lossPercentage: number,
  config: ClassificationConfig,
): MoveClassification {
  if (lossPercentage >= config.blunderMinLossPercentage) return 'blunder';
  if (lossPercentage >= config.mistakeMinLossPercentage) return 'mistake';
  if (lossPercentage >= config.inaccuracyMinLossPercentage) return 'inaccuracy';
  if (lossPercentage <= config.bestMaxLossPercentage) return 'best';
  return 'good';
}

export function assessMove(
  before: Score,
  after: Score,
  player: Color,
  beforeSideToMove: Color,
  afterSideToMove: Color,
  config: ClassificationConfig,
): MoveAssessment {
  const beforeWinProbability = winProbability(before, player, beforeSideToMove, config);
  const afterWinProbability = winProbability(after, player, afterSideToMove, config);
  const lossPercentage = Math.max(0, (beforeWinProbability - afterWinProbability) * 100);
  return {
    category: classifyByLoss(lossPercentage, config),
    beforeWinProbability,
    afterWinProbability,
    lossPercentage,
  };
}
