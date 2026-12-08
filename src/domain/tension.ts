import type { BoardPiece, GameStatus, PieceType } from './chess';

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Valor de material por pieza; el rey no cuenta como material en juego. */
export const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

/** Material de la posición inicial sin reyes (2 × 39 peones-punto). */
export const STARTING_MATERIAL = 78;

export interface TensionWeights {
  /** Tensión ambiente mínima con la partida en marcha. */
  base: number;
  /** Peso de un cambio brusco de evaluación. */
  swing: number;
  /** Peso del jaque o del mate. */
  check: number;
  /** Peso del material todavía en juego. */
  material: number;
  /** Peso del avance de la partida. */
  phase: number;
  /** Tensión de reposo cuando la partida ha terminado. */
  gameOver: number;
}

export interface TensionConfig {
  weights: TensionWeights;
  /** Cambio de probabilidad de victoria que satura el factor de evaluación. */
  swingSaturation: number;
  /** Material de referencia para normalizar el material en juego. */
  materialReference: number;
  /** Número de medias jugadas que se considera partida avanzada. */
  fullPhasePlies: number;
}

export interface TensionSmoothing {
  riseMs: number;
  fallMs: number;
}

export interface TensionInput {
  status: GameStatus;
  isGameOver: boolean;
  board: readonly BoardPiece[];
  plyCount: number;
  /** Cambio absoluto de probabilidad de victoria (0 a 1) de la última jugada evaluada. */
  winProbabilitySwing: number;
}

export function materialInPlay(
  board: readonly BoardPiece[],
  reference = STARTING_MATERIAL,
): number {
  if (reference <= 0) return 0;
  const total = board.reduce((sum, piece) => sum + PIECE_VALUES[piece.type], 0);
  return clamp01(total / reference);
}

export function phaseProgress(plyCount: number, fullPhasePlies: number): number {
  if (fullPhasePlies <= 0) return 1;
  return clamp01(plyCount / fullPhasePlies);
}

/** 0 sin jaque, 0,55 con jaque y 1 con mate. */
export function checkPressure(status: GameStatus): number {
  if (status === 'checkmate') return 1;
  if (status === 'check') return 0.55;
  return 0;
}

export function swingPressure(swing: number, saturation: number): number {
  if (saturation <= 0) return swing > 0 ? 1 : 0;
  return clamp01(Math.abs(swing) / saturation);
}

/**
 * Tensión objetivo (0 a 1) de la posición actual. Suma lineal de pesos documentados
 * en `config/audio.ts`: ambiente + evaluación + jaque + material + fase.
 */
export function tensionTarget(input: TensionInput, config: TensionConfig): number {
  if (input.isGameOver) return clamp01(config.weights.gameOver);
  const { weights } = config;
  const total =
    weights.base +
    weights.swing * swingPressure(input.winProbabilitySwing, config.swingSaturation) +
    weights.check * checkPressure(input.status) +
    weights.material * materialInPlay(input.board, config.materialReference) +
    weights.phase * phaseProgress(input.plyCount, config.fullPhasePlies);
  return clamp01(total);
}

/**
 * Aproximación exponencial hacia la tensión objetivo. Sube más rápido de lo que baja
 * para que la música nunca dé un salto, y respeta el tiempo transcurrido sin acumular
 * tiempo cuando la pestaña está oculta.
 */
export function smoothTension(
  current: number,
  target: number,
  elapsedMs: number,
  smoothing: TensionSmoothing,
): number {
  const from = clamp01(current);
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return from;
  const timeConstant = target > from ? smoothing.riseMs : smoothing.fallMs;
  if (timeConstant <= 0) return clamp01(target);
  const factor = 1 - Math.exp(-elapsedMs / timeConstant);
  return clamp01(from + (target - from) * factor);
}
