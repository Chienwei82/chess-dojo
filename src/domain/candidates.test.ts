import { describe, expect, it } from 'vitest';
import type { UciMove } from './chess';
import { chooseOpponentCandidate, filterCandidates, scoreInCentipawns } from './candidates';
import type { LevelDefinition } from './levels';
import type { EngineCandidate } from './ports/EnginePort';
import type { Random } from './ports/Random';

const candidate = (move: string, multiPv: number, cp: number): EngineCandidate => ({
  move: move as UciMove,
  multiPv,
  score: { type: 'cp', value: cp },
  pv: [move as UciMove],
});

const level: LevelDefinition = {
  id: 10,
  label: 'Nivel 10',
  targetElo: 1350,
  candidates: { count: 2, evalWindowCp: 100 },
  blunderProbability: 0.5,
  help: { hints: false, evaluationBar: false, bestMoveArrow: false, blunderWarning: false },
};

const sequence = (...values: number[]): Random => ({
  next: () => values.shift() ?? 0,
});

describe('candidatas del motor', () => {
  it('ordena por MultiPV, aplica la ventana y limita el número', () => {
    const result = filterCandidates(
      [candidate('e7e5', 2, 50), candidate('d7d5', 1, 100), candidate('a7a6', 3, -100)],
      { count: 2, evalWindowCp: 100 },
    );
    expect(result.map((item) => item.move)).toEqual(['d7d5', 'e7e5']);
  });

  it('compara mates por delante de puntuaciones centipeón', () => {
    expect(scoreInCentipawns({ type: 'mate', value: 3 })).toBeGreaterThan(
      scoreInCentipawns({ type: 'cp', value: 900 }),
    );
    expect(scoreInCentipawns({ type: 'mate', value: -2 })).toBeLessThan(0);
  });

  it('elige una peor dentro del margen cuando el RNG provoca error', () => {
    const candidates = [
      candidate('d7d5', 1, 100),
      candidate('e7e5', 2, 80),
      candidate('a7a6', 3, -150),
    ];
    expect(chooseOpponentCandidate(candidates, level, sequence(0, 0))?.move).toBe('a7a6');
    expect(chooseOpponentCandidate(candidates, level, sequence(0.99, 0))?.move).toBe('d7d5');
  });

  it('usa una candidata normal si no hay un error dentro del margen', () => {
    const candidates = [candidate('d7d5', 1, 100), candidate('a7a6', 2, -900)];
    expect(chooseOpponentCandidate(candidates, level, sequence(0, 0))?.move).toBe('d7d5');
  });
});
