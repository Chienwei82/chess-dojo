import { describe, expect, it } from 'vitest';
import type { MoveRecord, PieceType, Square } from './chess';
import { buildHint, hintTheme, nextHintStage } from './hints';
import type { HintFacts } from './hints';
import { LEVELS } from '../config/levels';
import { getLevel } from '../config/levels';
import { hintStagesForLevel } from './levels';

const move = (san: string, from: Square = 'e2', to: Square = 'e4'): MoveRecord => ({
  from,
  to,
  uci: `${from}${to}` as MoveRecord['uci'],
  san,
  localizedSan: san,
  color: 'w',
});

const facts = (san: string, piece: PieceType = 'p', cp = 60): HintFacts => ({
  bestMove: move(san),
  piece,
  score: { type: 'cp', value: cp },
  sideToMove: 'w',
});

describe('pistas progresivas', () => {
  it('recorre idea, pieza y jugada sin salirse de lo disponible', () => {
    expect(nextHintStage(null, ['idea', 'piece'])).toBe('idea');
    expect(nextHintStage('idea', ['idea', 'piece'])).toBe('piece');
    expect(nextHintStage('piece', ['idea', 'piece'])).toBeNull();
    expect(nextHintStage(null, [])).toBeNull();
  });

  it('limita las pistas según el nivel y la tabla de ayuda', () => {
    expect(hintStagesForLevel(getLevel(1))).toEqual(['idea']);
    expect(hintStagesForLevel(getLevel(9))).toEqual(['idea', 'piece']);
    expect(hintStagesForLevel(getLevel(14))).toEqual(['idea', 'piece', 'move']);
    expect(hintStagesForLevel(getLevel(21))).toEqual([]);
    expect(LEVELS.filter((level) => level.help.hints).length).toBeGreaterThan(0);
  });

  it('deduce el tema desde el SAN y la evaluación', () => {
    expect(hintTheme(facts('Qh5#'))).toBe('mate');
    expect(hintTheme(facts('Qh5+'))).toBe('check');
    expect(hintTheme(facts('e8=Q'))).toBe('promotion');
    expect(hintTheme(facts('Nxe5'))).toBe('capture');
    expect(hintTheme(facts('O-O'))).toBe('castle');
    expect(hintTheme(facts('Ke2'))).toBe('quiet');
    expect(hintTheme(facts('Ke2', 'k', -300))).toBe('defense');
  });

  it('construye cada etapa con los datos necesarios', () => {
    expect(buildHint('idea', facts('Nxe5', 'n'))).toEqual({ stage: 'idea', theme: 'capture' });
    expect(buildHint('piece', facts('Nxe5', 'n'))).toMatchObject({
      stage: 'piece',
      piece: 'n',
      from: 'e2',
    });
    expect(buildHint('move', facts('Nxe5', 'n')).stage).toBe('move');
  });
});
