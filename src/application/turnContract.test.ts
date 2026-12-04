import { describe, expect, it } from 'vitest';
import type { EngineCandidate } from '../domain/ports/EnginePort';
import { parseTurnResponse, shouldRequestUserComment } from './turnContract';

const candidates: EngineCandidate[] = [
  { move: 'e7e5', multiPv: 1, score: { type: 'cp', value: 20 }, pv: ['e7e5'] },
];
const valid = {
  userMoveComment: 'Buena jugada',
  move: 'e7e5',
  explanation: 'Controlo el centro',
  mood: 'confident',
};

describe('contrato JSON del turno', () => {
  it('tolera markdown y texto alrededor, pero exige el esquema exacto', () => {
    expect(
      parseTurnResponse(`Claro:\n\`\`\`json\n${JSON.stringify(valid)}\n\`\`\``, candidates, true),
    ).toEqual(valid);
    expect(() => parseTurnResponse('{"move":"e7e5"}', candidates, true)).toThrowError(
      expect.objectContaining({ kind: 'invalidContract' }),
    );
    expect(() => parseTurnResponse('no json', candidates, true)).toThrowError(
      expect.objectContaining({ kind: 'invalidJson' }),
    );
  });

  it('rechaza SAN o una jugada que no sea candidata', () => {
    expect(() =>
      parseTurnResponse(JSON.stringify({ ...valid, move: 'e5' }), candidates, true),
    ).toThrowError(expect.objectContaining({ kind: 'invalidContract' }));
    expect(() =>
      parseTurnResponse(JSON.stringify({ ...valid, move: 'd7d5' }), candidates, true),
    ).toThrowError(expect.objectContaining({ kind: 'invalidMove' }));
  });

  it('aplica la frecuencia del coach independientemente de la fuerza', () => {
    const inaccuracy = {
      category: 'inaccuracy' as const,
      beforeWinProbability: 0.6,
      afterWinProbability: 0.5,
      lossPercentage: 10,
    };
    expect(shouldRequestUserComment('always', null)).toBe(true);
    expect(shouldRequestUserComment('mistakes', inaccuracy)).toBe(true);
    expect(shouldRequestUserComment('mistakes', null)).toBe(false);
    expect(shouldRequestUserComment('onDemand', inaccuracy)).toBe(false);
  });
});
