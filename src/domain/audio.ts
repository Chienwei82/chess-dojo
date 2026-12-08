import type { MoveAnimationPlan } from './animation';
import type { MoveRecord } from './chess';

export type SfxName = 'move' | 'capture' | 'check' | 'checkmate' | 'promotion' | 'ui';

export interface PlannedSfx {
  name: SfxName;
  /** Retardo en segundos respecto al inicio de la animación. */
  delaySeconds: number;
}

const at = (name: SfxName, durationMs: number, fraction: number): PlannedSfx => ({
  name,
  delaySeconds: Math.max(0, (durationMs * fraction) / 1_000),
});

/**
 * Sonido de una animación de jugada. La prioridad refleja lo que el jugador debe oír
 * primero: mate, promoción, captura, jaque y, por último, el movimiento simple.
 */
export function sfxForPlan(plan: MoveAnimationPlan): PlannedSfx {
  if (plan.checkmate) return at('checkmate', plan.durationMs, 0.68);
  if (plan.promotion) return at('promotion', plan.durationMs, 0.62);
  if (plan.capture) return at('capture', plan.durationMs, 0.46);
  if (plan.check) return at('check', plan.durationMs, 0.68);
  return { name: 'move', delaySeconds: 0 };
}

/** Sonido de una jugada sin animación (modo estudio o movimiento reducido). */
export function sfxForMove(move: MoveRecord): PlannedSfx {
  if (move.san.includes('#')) return { name: 'checkmate', delaySeconds: 0 };
  if (move.promotion) return { name: 'promotion', delaySeconds: 0 };
  if (move.san.includes('+')) return { name: 'check', delaySeconds: 0 };
  if (move.san.includes('x') || move.san.includes(':')) return { name: 'capture', delaySeconds: 0 };
  return { name: 'move', delaySeconds: 0 };
}

/** Interfaz mínima de ajustes de audio compartida por la persistencia y la UI. */
export interface AudioSettings {
  musicEnabled: boolean;
  musicVolume: number;
  sfxEnabled: boolean;
}

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}
