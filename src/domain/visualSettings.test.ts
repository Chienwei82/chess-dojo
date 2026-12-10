import { describe, expect, it } from 'vitest';
import { automaticQuality, QualityGovernor, qualityProfile } from './visualSettings';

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

describe('gobernador de calidad', () => {
  it('baja un perfil tras 1,5 s de frames lentos', () => {
    const governor = new QualityGovernor('high');
    let changes = 0;
    for (let index = 0; index < 40; index += 1) {
      if (governor.sample(40)) changes += 1;
    }
    expect(governor.quality).toBe('medium');
    expect(changes).toBe(1);
  });

  it('nunca supera la calidad elegida por el usuario', () => {
    const governor = new QualityGovernor('medium');
    for (let index = 0; index < 900; index += 1) governor.sample(10);
    expect(governor.quality).toBe('medium');
  });

  it('recupera el techo tras 6 s de frames holgados', () => {
    const governor = new QualityGovernor('high');
    for (let index = 0; index < 40; index += 1) governor.sample(40);
    expect(governor.quality).toBe('medium');
    let upgraded: string | null = null;
    for (let index = 0; index < 620; index += 1) {
      const change = governor.sample(10);
      if (change) upgraded = change;
    }
    expect(upgraded).toBe('high');
    expect(governor.quality).toBe('high');
  });

  it('ignora muestras inválidas y pausas largas', () => {
    const governor = new QualityGovernor('high');
    expect(governor.sample(400)).toBeNull();
    expect(governor.sample(0)).toBeNull();
    expect(governor.sample(Number.NaN)).toBeNull();
    expect(governor.quality).toBe('high');
  });

  it('reset vuelve al nuevo techo y limpia los acumuladores', () => {
    const governor = new QualityGovernor('high');
    for (let index = 0; index < 40; index += 1) governor.sample(40);
    governor.reset('low');
    expect(governor.quality).toBe('low');
    for (let index = 0; index < 120; index += 1) expect(governor.sample(40)).toBeNull();
  });
});
