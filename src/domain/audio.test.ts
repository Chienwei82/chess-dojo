import { describe, expect, it } from 'vitest';
import type { MoveAnimationPlan } from './animation';
import { clampVolume, sfxForMove, sfxForPlan } from './audio';
import type { MoveRecord } from './chess';

const plan = (overrides: Partial<MoveAnimationPlan> = {}): MoveAnimationPlan =>
  ({
    id: '1:e2e4',
    durationMs: 760,
    capture: null,
    promotion: false,
    rook: null,
    enPassant: false,
    castling: false,
    check: false,
    checkmate: false,
    ...overrides,
  }) as MoveAnimationPlan;

const move = (san: string, promotion?: MoveRecord['promotion']): MoveRecord => ({
  from: 'e2',
  to: 'e4',
  uci: 'e2e4',
  san,
  localizedSan: san,
  color: 'w',
  ...(promotion ? { promotion } : {}),
});

describe('efectos de sonido de la partida', () => {
  it('prioriza mate, promoción, captura, jaque y movimiento', () => {
    expect(sfxForPlan(plan({ checkmate: true, check: true, capture: null })).name).toBe(
      'checkmate',
    );
    expect(sfxForPlan(plan({ promotion: true, capture: null })).name).toBe('promotion');
    expect(
      sfxForPlan(
        plan({ capture: { square: 'e4', piece: { square: 'e4', type: 'p', color: 'b' } } }),
      ).name,
    ).toBe('capture');
    expect(sfxForPlan(plan({ check: true })).name).toBe('check');
    expect(sfxForPlan(plan()).name).toBe('move');
    expect(sfxForPlan(plan()).delaySeconds).toBe(0);
  });

  it('retrasa el impacto para que suene con la animación', () => {
    const capture = sfxForPlan(
      plan({ capture: { square: 'e4', piece: { square: 'e4', type: 'p', color: 'b' } } }),
    );
    expect(capture.delaySeconds).toBeCloseTo(0.35, 2);
    const mate = sfxForPlan(plan({ checkmate: true, check: true, durationMs: 1_250 }));
    expect(mate.delaySeconds).toBeGreaterThan(capture.delaySeconds);
    expect(sfxForPlan(plan({ checkmate: true, durationMs: 0 })).delaySeconds).toBe(0);
  });

  it('deduce el sonido de una jugada sin animación desde el SAN', () => {
    expect(sfxForMove(move('Qh5#')).name).toBe('checkmate');
    expect(sfxForMove(move('e8=Q', 'q')).name).toBe('promotion');
    expect(sfxForMove(move('Bb5+')).name).toBe('check');
    expect(sfxForMove(move('Nxe5')).name).toBe('capture');
    expect(sfxForMove(move('e4')).name).toBe('move');
    expect(sfxForMove(move('e4')).delaySeconds).toBe(0);
  });

  it('acota el volumen entre 0 y 1', () => {
    expect(clampVolume(2)).toBe(1);
    expect(clampVolume(-0.5)).toBe(0);
    expect(clampVolume(Number.NaN)).toBe(0);
    expect(clampVolume(0.35)).toBeCloseTo(0.35, 5);
  });
});
