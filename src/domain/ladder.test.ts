import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  clampLevel,
  emptyLadder,
  levelRecord,
  nextLevelFor,
  outcomeForUser,
  recordLadderResult,
  winRate,
} from './ladder';
import { ChessJsRules } from '../infrastructure/rules/ChessJsRules';

describe('escalera de entrenamiento', () => {
  it('sube al ganar, baja al perder y mantiene con tablas', () => {
    expect(nextLevelFor(10, 'win')).toBe(11);
    expect(nextLevelFor(10, 'loss')).toBe(9);
    expect(nextLevelFor(10, 'draw')).toBe(10);
    expect(nextLevelFor(21, 'win')).toBe(21);
    expect(nextLevelFor(1, 'loss')).toBe(1);
    expect(clampLevel(0)).toBe(1);
    expect(clampLevel(99)).toBe(21);
    expect(clampLevel(Number.NaN)).toBe(1);
  });

  it('acumula estadísticas por nivel y mueve el nivel actual', () => {
    let progress = emptyLadder(5, '2026-12-08T00:00:00.000Z');
    const first = recordLadderResult(progress, 5, 'win', '2026-12-08T01:00:00.000Z');
    progress = first.progress;
    expect(first.previousLevel).toBe(5);
    expect(first.nextLevel).toBe(6);
    expect(progress.currentLevel).toBe(6);
    expect(levelRecord(progress, 5)).toMatchObject({ played: 1, wins: 1, losses: 0, draws: 0 });

    progress = recordLadderResult(progress, 6, 'loss').progress;
    progress = recordLadderResult(progress, 6, 'draw').progress;
    expect(levelRecord(progress, 6)).toMatchObject({ played: 2, wins: 0, losses: 1, draws: 1 });
    expect(progress.currentLevel).toBe(6);
    expect(progress.records.map((record) => record.levelId)).toEqual([5, 6]);
    expect(winRate(levelRecord(progress, 6))).toBe(0);
    expect(winRate({ levelId: 1, played: 4, wins: 3, losses: 1, draws: 0 })).toBe(75);
  });

  it('deriva el resultado de la partida desde el punto de vista del usuario', () => {
    const rules = new ChessJsRules();
    expect(outcomeForUser(rules.getSnapshot())).toBeNull();
    rules.playMove({ from: 'f2', to: 'f3' });
    rules.playMove({ from: 'e7', to: 'e5' });
    rules.playMove({ from: 'g2', to: 'g4' });
    rules.playMove({ from: 'd8', to: 'h4' });
    expect(outcomeForUser(rules.getSnapshot())).toBe('loss');

    const fool = new Chess();
    fool.move('f2f3');
    fool.move('e7e5');
    fool.move('g2g4');
    fool.move('d8h4');
    expect(fool.isCheckmate()).toBe(true);

    const stalemate = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    expect(outcomeForUser({ ...rules.getSnapshot(), ...stalemateSnapshot(stalemate) })).toBe(
      'draw',
    );
  });
});

function stalemateSnapshot(chess: Chess) {
  return {
    status: chess.isStalemate() ? ('stalemate' as const) : ('playing' as const),
    isGameOver: chess.isGameOver(),
  };
}
