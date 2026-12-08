import { describe, expect, it, vi } from 'vitest';
import { LEVELS } from '../config/levels';
import { DEFAULT_AI_SETTINGS } from '../config/ai';
import type { UciMove } from '../domain/chess';
import type { AnalysisResult, EnginePort } from '../domain/ports/EnginePort';
import type { LlmCompletion, LlmProvider } from '../domain/ports/LlmProvider';
import { ChessJsRules } from '../infrastructure/rules/ChessJsRules';
import { GameSession } from './GameSession';

const analysis: AnalysisResult = {
  bestMove: 'e7e5',
  candidates: [{ move: 'e7e5', multiPv: 1, score: { type: 'cp', value: 20 }, pv: ['e7e5'] }],
};

const createSession = (engine: EnginePort, provider?: LlmProvider, level = 10) =>
  new GameSession({
    rules: new ChessJsRules(),
    engine,
    levels: LEVELS,
    initialLevel: level,
    random: { next: () => 0.99 },
    ...(provider ? { providerFactory: () => provider } : {}),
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
  it('aborta el LLM e ignora su respuesta obsoleta después de deshacer', async () => {
    const engine: EnginePort = {
      analyze: vi.fn().mockResolvedValue(analysis),
      cancel: vi.fn(),
      terminate: vi.fn(),
    };
    let resolveLlm!: (value: LlmCompletion) => void;
    let llmSignal: AbortSignal | undefined;
    const complete = vi.fn<LlmProvider['complete']>().mockImplementation((_request, { signal }) => {
      llmSignal = signal;
      return new Promise<LlmCompletion>((resolve) => {
        resolveLlm = resolve;
      });
    });
    const provider: LlmProvider = { complete };
    const session = createSession(engine, provider);
    session.configureAi({ ...DEFAULT_AI_SETTINGS, model: 'fake' }, 'secret');
    session.selectSquare('e2');
    session.selectSquare('e4');
    await vi.waitFor(() => expect(complete).toHaveBeenCalled());
    session.undo();
    expect(llmSignal?.aborted).toBe(true);
    resolveLlm({
      text: JSON.stringify({
        userMoveComment: null,
        move: 'e7e5',
        explanation: 'obsoleta',
        mood: 'neutral',
      }),
      usage: { inputTokens: 1, outputTokens: 1 },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(session.getSnapshot().game.history).toHaveLength(0);
    expect(session.getSnapshot().comments).toHaveLength(0);
    session.dispose();
  });

  it('continúa con la candidata del motor si el LLM devuelve basura', async () => {
    const engine: EnginePort = {
      analyze: vi.fn().mockResolvedValue(analysis),
      cancel: vi.fn(),
      terminate: vi.fn(),
    };
    const provider: LlmProvider = {
      complete: vi.fn<LlmProvider['complete']>().mockResolvedValue({
        text: 'no es JSON',
        usage: { inputTokens: 5, outputTokens: 1 },
      }),
    };
    const session = createSession(engine, provider);
    session.configureAi({ ...DEFAULT_AI_SETTINGS, model: 'fake' }, 'secret');
    session.selectSquare('e2');
    session.selectSquare('e4');
    await vi.waitFor(() => expect(session.getSnapshot().game.history).toHaveLength(2));
    expect(session.getSnapshot().game.history[1]?.uci).toBe('e7e5');
    expect(session.getSnapshot().comments[0]).toMatchObject({
      source: 'fallback',
      issue: { kind: 'invalidJson' },
    });
    expect(session.getSnapshot().message).toContain('candidata del motor');
    session.dispose();
  });

  it('completa un mate con el LLM eligiendo candidatas legales y acumula costo', async () => {
    const moves: UciMove[] = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
    const engine: EnginePort = {
      analyze: vi.fn().mockImplementation(() => {
        const move = moves.shift()!;
        return Promise.resolve({
          bestMove: move,
          candidates: [{ move, multiPv: 1, score: { type: 'cp', value: 20 }, pv: [move] }],
        } satisfies AnalysisResult);
      }),
      cancel: vi.fn(),
      terminate: vi.fn(),
    };
    const llmMoves = ['e7e5', 'd8h4'];
    const provider: LlmProvider = {
      complete: vi.fn().mockImplementation(() =>
        Promise.resolve({
          text: JSON.stringify({
            userMoveComment: 'Comentario',
            move: llmMoves.shift(),
            explanation: 'Explicación',
            mood: 'confident',
          }),
          usage: { inputTokens: 20, outputTokens: 4 },
        }),
      ),
    };
    // Nivel 19 no ofrece ayudas: así el motor simulado no recibe análisis extra de la barra.
    const session = createSession(engine, provider, 19);
    session.configureAi(
      { ...DEFAULT_AI_SETTINGS, model: 'fake', inputPricePerMillion: 2, outputPricePerMillion: 10 },
      'secret',
    );
    session.selectSquare('f2');
    session.selectSquare('f3');
    await vi.waitFor(() => expect(session.getSnapshot().game.history).toHaveLength(2));
    session.selectSquare('g2');
    session.selectSquare('g4');
    await vi.waitFor(() => expect(session.getSnapshot().game.status).toBe('checkmate'));
    expect(session.getSnapshot().game.history.map((move) => move.uci)).toEqual([
      'f2f3',
      'e7e5',
      'g2g4',
      'd8h4',
    ]);
    expect(session.getSnapshot().comments).toHaveLength(2);
    expect(session.getSnapshot().usage).toEqual({
      inputTokens: 40,
      outputTokens: 8,
      estimatedCost: 0.00016,
    });
    session.dispose();
  });
});
