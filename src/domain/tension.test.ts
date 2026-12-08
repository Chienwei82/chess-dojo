import { describe, expect, it } from 'vitest';
import { TENSION_CONFIG, TENSION_SMOOTHING } from '../config/audio';
import type { BoardPiece, Color, PieceType } from './chess';
import {
  STARTING_MATERIAL,
  checkPressure,
  materialInPlay,
  phaseProgress,
  smoothTension,
  swingPressure,
  tensionTarget,
} from './tension';
import type { TensionInput } from './tension';

const piece = (type: PieceType, color: Color = 'w'): BoardPiece => ({
  square: 'a1',
  type,
  color,
});

/** 78 puntos de material: la posición inicial completa sin reyes. */
const fullMaterial: BoardPiece[] = [
  ...Array.from({ length: 16 }, () => piece('p')),
  piece('n'),
  piece('n'),
  piece('b'),
  piece('b'),
  piece('r'),
  piece('r'),
  piece('q'),
  piece('n', 'b'),
  piece('n', 'b'),
  piece('b', 'b'),
  piece('b', 'b'),
  piece('r', 'b'),
  piece('r', 'b'),
  piece('q', 'b'),
];

const input = (overrides: Partial<TensionInput> = {}): TensionInput => ({
  status: 'playing',
  isGameOver: false,
  board: fullMaterial,
  plyCount: 0,
  winProbabilitySwing: 0,
  ...overrides,
});

describe('tensión de la partida', () => {
  it('normaliza el material y la fase sin salirse de 0 a 1', () => {
    expect(materialInPlay(fullMaterial)).toBeCloseTo(1, 5);
    expect(materialInPlay([])).toBe(0);
    expect(materialInPlay([piece('q')])).toBeCloseTo(9 / STARTING_MATERIAL, 5);
    expect(phaseProgress(0, 40)).toBe(0);
    expect(phaseProgress(20, 40)).toBe(0.5);
    expect(phaseProgress(120, 40)).toBe(1);
    expect(phaseProgress(10, 0)).toBe(1);
  });

  it('traduce jaque y mate a presión creciente', () => {
    expect(checkPressure('playing')).toBe(0);
    expect(checkPressure('check')).toBeGreaterThan(0);
    expect(checkPressure('checkmate')).toBe(1);
    expect(swingPressure(0.15, 0.3)).toBeCloseTo(0.5, 5);
    expect(swingPressure(0.9, 0.3)).toBe(1);
    expect(swingPressure(-0.4, 0.3)).toBe(1);
  });

  it('parte de una tensión ambiente baja y sube con la evaluación, el jaque y el avance', () => {
    const opening = tensionTarget(input(), TENSION_CONFIG);
    expect(opening).toBeCloseTo(0.18, 2);

    const swing = tensionTarget(input({ winProbabilitySwing: 0.3 }), TENSION_CONFIG);
    expect(swing).toBeGreaterThan(opening);
    expect(swing - opening).toBeCloseTo(TENSION_CONFIG.weights.swing, 2);

    const saturated = tensionTarget(input({ winProbabilitySwing: 0.9 }), TENSION_CONFIG);
    expect(saturated).toBeCloseTo(swing, 5);

    const checked = tensionTarget(
      input({ status: 'check', winProbabilitySwing: 0.3 }),
      TENSION_CONFIG,
    );
    expect(checked).toBeGreaterThan(swing);

    const advanced = tensionTarget(input({ plyCount: 60 }), TENSION_CONFIG);
    expect(advanced).toBeGreaterThan(opening);
  });

  it('nunca pasa de 1 y vuelve a una tensión calmada al terminar la partida', () => {
    const maxed = tensionTarget(
      input({ status: 'check', winProbabilitySwing: 1, plyCount: 200 }),
      TENSION_CONFIG,
    );
    expect(maxed).toBeLessThanOrEqual(1);
    expect(
      tensionTarget(input({ status: 'checkmate', isGameOver: true }), TENSION_CONFIG),
    ).toBeCloseTo(TENSION_CONFIG.weights.gameOver, 5);
    expect(tensionTarget(input({ isGameOver: true, plyCount: 40 }), TENSION_CONFIG)).toBeCloseTo(
      TENSION_CONFIG.weights.gameOver,
      5,
    );
  });

  it('sube más rápido de lo que baja y no acumula tiempo oculto', () => {
    const rising = smoothTension(0, 1, 400, TENSION_SMOOTHING);
    const falling = 1 - smoothTension(1, 0, 400, TENSION_SMOOTHING);
    expect(rising).toBeGreaterThan(0);
    expect(rising).toBeLessThan(1);
    expect(rising).toBeGreaterThan(falling);

    expect(smoothTension(0.4, 0.9, 0, TENSION_SMOOTHING)).toBeCloseTo(0.4, 5);
    expect(smoothTension(0.4, 0.9, -50, TENSION_SMOOTHING)).toBeCloseTo(0.4, 5);
    expect(smoothTension(0.2, 1, 60_000, TENSION_SMOOTHING)).toBeCloseTo(1, 6);
    expect(smoothTension(1.4, 0.2, 60_000, TENSION_SMOOTHING)).toBeCloseTo(0.2, 6);
    expect(smoothTension(0.5, 0.5, 400, TENSION_SMOOTHING)).toBeCloseTo(0.5, 6);
  });
});
