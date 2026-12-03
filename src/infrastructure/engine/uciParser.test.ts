import { describe, expect, it } from 'vitest';
import { parseBestMove, parseInfoLine } from './uciParser';

describe('parser UCI', () => {
  it('parsea MultiPV, score cp y toda la variante principal', () => {
    expect(
      parseInfoLine(
        'info depth 12 seldepth 18 multipv 2 score cp -34 nodes 1200 pv e7e5 g1f3 b8c6',
      ),
    ).toEqual({
      move: 'e7e5',
      multiPv: 2,
      score: { type: 'cp', value: -34 },
      pv: ['e7e5', 'g1f3', 'b8c6'],
    });
  });

  it('parsea mate aunque los campos cambien de orden y asume MultiPV 1', () => {
    expect(parseInfoLine('info score mate -4 pv h4h8 depth 20')).toMatchObject({
      move: 'h4h8',
      multiPv: 1,
      score: { type: 'mate', value: -4 },
    });
  });

  it('ignora líneas incompletas y parsea bestmove con ponderación', () => {
    expect(parseInfoLine('info depth 3 nodes 40')).toBeNull();
    expect(parseInfoLine('uciok')).toBeNull();
    expect(parseBestMove('bestmove e2e4 ponder e7e5')).toBe('e2e4');
    expect(parseBestMove('bestmove (none)')).toBeNull();
  });
});
