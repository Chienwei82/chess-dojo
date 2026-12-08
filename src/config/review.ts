import type { ReviewConfig } from '../domain/review';

/** Umbrales de la revisión post-partida. Un momento crítico es un error o blunder. */
export const REVIEW_CONFIG: ReviewConfig = {
  criticalLossPercentage: 10,
  maxCriticalMoments: 3,
};
