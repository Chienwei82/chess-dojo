import { describe, expect, it } from 'vitest';
import { LEVELS, getLevel } from '../config/levels';
import { engineOptionsForLevel } from './levels';

describe('tabla y política de niveles', () => {
  it('contiene 20 niveles y Máximo con el Elo interpolado a 50', () => {
    expect(LEVELS).toHaveLength(21);
    expect(LEVELS.map((level) => level.targetElo)).toEqual([
      400, 500, 600, 700, 800, 950, 1050, 1150, 1250, 1350, 1450, 1550, 1650, 1750, 1850, 2000,
      2100, 2200, 2300, 2400, 3190,
    ]);
    expect(getLevel(21).label).toBe('Máximo');
    for (const level of LEVELS) {
      expect(level.blunderProbability).toBeGreaterThanOrEqual(0);
      expect(level.blunderProbability).toBeLessThanOrEqual(1);
      expect(level.candidates.count).toBeGreaterThan(0);
    }
  });

  it('simula los niveles por debajo del Elo mínimo UCI', () => {
    expect(engineOptionsForLevel(getLevel(1))).toMatchObject({
      limitStrength: false,
      uciElo: null,
      skill: 0,
      depth: 1,
      movetimeMs: null,
    });
    expect(engineOptionsForLevel(getLevel(9)).depth).toBe(3);
  });

  it('limita por Elo a partir del nivel 10 y libera Máximo', () => {
    expect(engineOptionsForLevel(getLevel(10))).toMatchObject({
      limitStrength: true,
      uciElo: 1350,
      movetimeMs: 250,
    });
    expect(engineOptionsForLevel(getLevel(20)).uciElo).toBe(2400);
    expect(engineOptionsForLevel(getLevel(21))).toMatchObject({
      limitStrength: false,
      uciElo: null,
      skill: 20,
      movetimeMs: 1500,
    });
  });
});
