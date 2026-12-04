import { describe, expect, it } from 'vitest';
import { DEFAULT_AI_SETTINGS } from '../config/ai';
import { addUsage, costForUsage, emptyUsage } from './llm';

describe('costo de tokens por partida', () => {
  it('calcula entrada y salida con precios editables por millón', () => {
    const settings = {
      ...DEFAULT_AI_SETTINGS,
      inputPricePerMillion: 2,
      outputPricePerMillion: 10,
    };
    expect(costForUsage({ inputTokens: 1000, outputTokens: 100 }, settings)).toBeCloseTo(0.003);
    expect(addUsage(emptyUsage(), { inputTokens: 1000, outputTokens: 100 }, settings)).toEqual({
      inputTokens: 1000,
      outputTokens: 100,
      estimatedCost: 0.003,
    });
  });
});
