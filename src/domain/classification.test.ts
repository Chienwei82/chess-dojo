import { describe, expect, it } from 'vitest';
import { CLASSIFICATION_CONFIG } from '../config/classification';
import { assessMove, classifyByLoss, winProbability } from './classification';

const cp = (value: number) => ({ type: 'cp', value }) as const;

describe('clasificación por pérdida de probabilidad de ganar', () => {
  it('normaliza la evaluación a la perspectiva del jugador entre turnos', () => {
    const assessment = assessMove(cp(0), cp(500), 'w', 'w', 'b', CLASSIFICATION_CONFIG);
    expect(assessment.beforeWinProbability).toBeCloseTo(0.5);
    expect(assessment.afterWinProbability).toBeCloseTo(
      winProbability(cp(-500), 'w', 'w', CLASSIFICATION_CONFIG),
    );
    expect(assessment.lossPercentage).toBeGreaterThan(20);
    expect(assessment.category).toBe('blunder');
  });

  it('mapea mate a una probabilidad extrema sin Infinity ni NaN', () => {
    expect(winProbability({ type: 'mate', value: 2 }, 'w', 'w', CLASSIFICATION_CONFIG)).toBe(1);
    expect(
      winProbability({ type: 'mate', value: -2 }, 'w', 'w', CLASSIFICATION_CONFIG),
    ).toBeLessThan(1e-50);
  });

  it('aplica los umbrales configurables', () => {
    expect(classifyByLoss(0, CLASSIFICATION_CONFIG)).toBe('best');
    expect(classifyByLoss(2, CLASSIFICATION_CONFIG)).toBe('good');
    expect(classifyByLoss(5, CLASSIFICATION_CONFIG)).toBe('inaccuracy');
    expect(classifyByLoss(10, CLASSIFICATION_CONFIG)).toBe('mistake');
    expect(classifyByLoss(20, CLASSIFICATION_CONFIG)).toBe('blunder');
  });
});
