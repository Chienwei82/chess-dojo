import { describe, expect, it } from 'vitest';
import { MAX_BAR_SHARE, MIN_BAR_SHARE, evaluationBar, scoreLabel } from './evaluation';

describe('barra de evaluación', () => {
  it('traduce centipeones a proporción desde las blancas', () => {
    expect(evaluationBar({ type: 'cp', value: 0 }, 'w')?.whiteShare).toBeCloseTo(0.5, 5);
    expect(evaluationBar({ type: 'cp', value: 400 }, 'w')?.whiteShare).toBeGreaterThan(0.7);
    expect(evaluationBar({ type: 'cp', value: 400 }, 'b')?.whiteShare).toBeLessThan(0.3);
    expect(evaluationBar(null, 'w')).toBeNull();
  });

  it('acota los extremos para que la barra siga viéndose', () => {
    expect(evaluationBar({ type: 'mate', value: 1 }, 'w')?.whiteShare).toBe(MAX_BAR_SHARE);
    expect(evaluationBar({ type: 'mate', value: 1 }, 'b')?.whiteShare).toBe(MIN_BAR_SHARE);
  });

  it('etiqueta con peones y mate desde el punto de vista blanco', () => {
    expect(scoreLabel({ type: 'cp', value: 123 }, 'w')).toBe('+1.2');
    expect(scoreLabel({ type: 'cp', value: 123 }, 'b')).toBe('-1.2');
    expect(scoreLabel({ type: 'cp', value: -80 }, 'b')).toBe('+0.8');
    expect(scoreLabel({ type: 'mate', value: 3 }, 'b')).toBe('-M3');
    expect(scoreLabel({ type: 'mate', value: -2 }, 'b')).toBe('M2');
  });
});
