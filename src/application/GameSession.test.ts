import { describe, expect, it, vi } from 'vitest';
import { LEVELS } from '../config/levels';
import type { AnalysisResult, EnginePort } from '../domain/ports/EnginePort';
import { ChessJsRules } from '../infrastructure/rules/ChessJsRules';
import { GameSession } from './GameSession';

const analysis: AnalysisResult = {
  bestMove: 'e7e5',
  candidates: [{ move: 'e7e5', multiPv: 1, score: { type: 'cp', value: 20 }, pv: ['e7e5'] }],
};

const createSession = (engine: EnginePort) =>
  new GameSession({
    rules: new ChessJsRules(),
    engine,
    levels: LEVELS,
    initialLevel: 10,
    random: { next: () => 0.99 },
  });

describe('GameSession', () => {
  it('juega el turno humano y valida la respuesta del motor', async () => {
    const engine: EnginePort = {
      analyze: vi.fn().mockResolvedValue(analysis),
      cancel: vi.fn(),
      terminate: vi.fn(),
    };
    const session = createSession(engine);
    session.selectSquare('e2');
    session.selectSquare('e4');
    await vi.waitFor(() => expect(session.getSnapshot().game.history).toHaveLength(2));
    expect(session.getSnapshot().game.history[1]?.uci).toBe('e7e5');
    expect(session.getSnapshot().turn.phase).toBe('idle');
    session.dispose();
  });

  it('cancela un análisis obsoleto al deshacer', async () => {
    let resolveAnalysis!: (value: AnalysisResult) => void;
    const cancel = vi.fn();
    const engine: EnginePort = {
      analyze: vi.fn().mockReturnValue(
        new Promise<AnalysisResult>((resolve) => {
          resolveAnalysis = resolve;
        }),
      ),
      cancel,
      terminate: vi.fn(),
    };
    const session = createSession(engine);
    session.selectSquare('e2');
    session.selectSquare('e4');
    session.undo();
    resolveAnalysis(analysis);
    await Promise.resolve();
    expect(cancel).toHaveBeenCalled();
    expect(session.getSnapshot().game.history).toHaveLength(0);
    expect(session.getSnapshot().turn.phase).toBe('idle');
    session.dispose();
  });
});
