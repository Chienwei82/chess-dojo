import { scoreInCentipawns } from './candidates';
import type { Color } from './chess';
import type { Score } from './ports/EnginePort';

export interface EvaluationBar {
  /** Proporción del ancho ocupada por las blancas, acotada para seguir viéndose. */
  whiteShare: number;
  /** Etiqueta desde el punto de vista de las blancas (+1.2, -0.4, M3). */
  label: string;
}

export const MIN_BAR_SHARE = 0.02;
export const MAX_BAR_SHARE = 0.98;

function clampShare(value: number): number {
  return Math.min(MAX_BAR_SHARE, Math.max(MIN_BAR_SHARE, value));
}

export function scoreLabel(score: Score, sideToMove: Color): string {
  if (score.type === 'mate') {
    const whiteMate = sideToMove === 'w' ? score.value : -score.value;
    return `${whiteMate > 0 ? '' : '-'}M${Math.abs(score.value)}`;
  }
  const whiteCp = sideToMove === 'w' ? score.value : -score.value;
  const pawns = (whiteCp / 100).toFixed(1);
  return `${whiteCp >= 0 ? '+' : ''}${pawns}`;
}

/**
 * La barra siempre se expresa desde las blancas. La probabilidad logística es la misma que usa la
 * clasificación de jugadas, de modo que la barra y las categorías cuentan la misma historia.
 */
export function evaluationBar(
  score: Score | null,
  sideToMove: Color,
  logisticScaleCp = 400,
): EvaluationBar | null {
  if (!score) return null;
  const rawCp = scoreInCentipawns(score);
  const whiteCp = sideToMove === 'w' ? rawCp : -rawCp;
  const whiteShare = 1 / (1 + Math.exp(-whiteCp / logisticScaleCp));
  return { whiteShare: clampShare(whiteShare), label: scoreLabel(score, sideToMove) };
}
