import { describe, expect, it } from 'vitest';
import type { MoveRecord } from './chess';
import {
  computeAccuracy,
  criticalMoments,
  moveAccuracy,
  movesForColor,
  reviewMove,
} from './review';
import type { ReviewedMove } from './review';
import { CLASSIFICATION_CONFIG } from '../config/classification';
import { classifyByLoss } from './classification';

const move = (san: string, color: 'w' | 'b' = 'w'): MoveRecord => ({
  from: 'e2',
  to: 'e4',
  uci: 'e2e4',
  san,
  localizedSan: san,
  color,
});

const reviewed = (ply: number, before: number, after: number): ReviewedMove =>
  reviewMove(
    {
      ply,
      move: move('e4'),
      before: { type: 'cp', value: before },
      after: { type: 'cp', value: after },
      beforeSideToMove: 'w',
      afterSideToMove: 'b',
    },
    CLASSIFICATION_CONFIG,
  );

describe('revisión post-partida', () => {
  it('calcula la precisión por pérdida de probabilidad de ganar', () => {
    expect(moveAccuracy(0.6, 0.6)).toBeCloseTo(100, 3);
    expect(moveAccuracy(0.6, 0.3)).toBeLessThan(30);
    expect(moveAccuracy(0.6, 0.9)).toBeCloseTo(100, 3);
  });

  it('promedia las jugadas y trata una partida vacía como perfecta', () => {
    expect(computeAccuracy([])).toBe(100);
    // El score posterior se expresa desde el bando que mueve: 0 y 0 es una posición igualada.
    const perfect = reviewed(1, 0, 0);
    const blunder = reviewed(2, 0, 600);
    expect(computeAccuracy([perfect])).toBeCloseTo(100, 3);
    expect(computeAccuracy([blunder])).toBeLessThan(30);
    const mixed = computeAccuracy([perfect, blunder]);
    expect(mixed).toBeGreaterThan(30);
    expect(mixed).toBeLessThan(100);
  });

  it('clasifica y ordena los momentos críticos', () => {
    const withLoss = (ply: number, loss: number): ReviewedMove => ({
      ...reviewed(ply, 0, 0),
      assessment: {
        category: classifyByLoss(loss, CLASSIFICATION_CONFIG),
        beforeWinProbability: 0.6,
        afterWinProbability: 0.6 - loss / 100,
        lossPercentage: loss,
      },
    });
    const moves = [withLoss(1, 0), withLoss(2, 12), withLoss(3, 35), withLoss(4, 5)];
    const critical = criticalMoments(moves, { criticalLossPercentage: 10, maxCriticalMoments: 2 });
    expect(critical).toHaveLength(2);
    expect(critical[0]?.ply).toBe(3);
    expect(critical[0]?.lossPercentage).toBe(35);
    expect(critical[1]?.ply).toBe(2);
    expect(critical[0]?.category).toBe('blunder');
    expect(critical[1]?.category).toBe('mistake');
  });

  it('separa las jugadas del usuario de las del rival', () => {
    const moves = [reviewed(1, 0, 0), { ...reviewed(2, 0, 0), move: move('e5', 'b') }];
    expect(movesForColor(moves, 'w')).toHaveLength(1);
    expect(movesForColor(moves, 'b')).toHaveLength(1);
  });
});
