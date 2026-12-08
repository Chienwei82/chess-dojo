import { describe, expect, it } from 'vitest';
import { automaticQuality, qualityProfile } from './visualSettings';

describe('calidad visual', () => {
  it('limita DPR y elimina los efectos costosos en calidad baja', () => {
    expect(qualityProfile('low', true, 3)).toMatchObject({
      pixelRatio: 1,
      shadows: false,
      outlines: false,
      bloom: false,
      petals: 0,
    });
    expect(qualityProfile('medium', true, 3).pixelRatio).toBe(1.5);
    expect(qualityProfile('high', false, 3).pixelRatio).toBe(2);
    expect(qualityProfile('high', true, 3).pixelRatio).toBe(1.5);
  });

  it('selecciona una calidad inicial conservadora en móviles modestos', () => {
    expect(automaticQuality(true, 4)).toBe('low');
    expect(automaticQuality(true, 8)).toBe('medium');
    expect(automaticQuality(false, 4)).toBe('high');
  });
});
