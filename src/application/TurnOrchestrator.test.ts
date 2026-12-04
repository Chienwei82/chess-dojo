import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_AI_SETTINGS } from '../config/ai';
import { CLASSIFICATION_CONFIG } from '../config/classification';
import type { MoveRecord } from '../domain/chess';
import type { LevelDefinition } from '../domain/levels';
import type { AnalysisRequest, AnalysisResult, EnginePort } from '../domain/ports/EnginePort';
import type { LlmCompletion, LlmProvider } from '../domain/ports/LlmProvider';
import { LlmProviderError } from '../domain/ports/LlmProvider';
import { TurnOrchestrator } from './TurnOrchestrator';
import type { TurnContext } from './TurnOrchestrator';

const beforeFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const afterFen = 'rnbqkbnr/pppppppp/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1';
const userMove: MoveRecord = {
  from: 'g1',
  to: 'f3',
  uci: 'g1f3',
  san: 'Nf3',
  localizedSan: 'Cf3',
  color: 'w',
};
const blackMove: MoveRecord = {
  from: 'g8',
  to: 'f6',
  uci: 'g8f6',
  san: 'Nf6',
  localizedSan: 'Cf6',
  color: 'b',
};
const before: AnalysisResult = {
  bestMove: 'g1f3',
  candidates: [{ move: 'g1f3', multiPv: 1, score: { type: 'cp', value: 30 }, pv: ['g1f3'] }],
};
const after: AnalysisResult = {
  bestMove: 'g8f6',
  candidates: [{ move: 'g8f6', multiPv: 1, score: { type: 'cp', value: -20 }, pv: ['g8f6'] }],
};
const level: LevelDefinition = {
  id: 10,
  label: 'Nivel 10',
  targetElo: 1350,
  candidates: { count: 2, evalWindowCp: 100 },
  blunderProbability: 0,
  help: { hints: false, evaluationBar: false, bestMoveArrow: false, blunderWarning: false },
};
const context = (): TurnContext => ({
  id: 1,
  beforeFen,
  afterFen,
  beforeLegalMoves: [userMove],
  legalMoves: [blackMove],
  history: [userMove],
  userMove,
  level,
  settings: { ...DEFAULT_AI_SETTINGS, model: 'editable' },
});
const valid = JSON.stringify({
  userMoveComment: 'Desarrollas una pieza.',
  move: 'g8f6',
  explanation: 'Desarrollo mi caballo.',
  mood: 'confident',
});
const engine = (): EnginePort => ({
  analyze: vi.fn((request: AnalysisRequest) =>
    Promise.resolve(request.fen === beforeFen ? before : after),
  ),
  cancel: vi.fn(),
  terminate: vi.fn(),
});
const providerWith = (handler: LlmProvider['complete']): LlmProvider => ({ complete: handler });
const completion = (text: string): LlmCompletion => ({
  text,
  usage: { inputTokens: 10, outputTokens: 2 },
});
const create = (
  provider: LlmProvider | null,
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>,
) =>
  new TurnOrchestrator({
    engine: engine(),
    providerFactory: () => provider,
    classification: CLASSIFICATION_CONFIG,
    random: { next: () => 0.99 },
    timeoutMs: 1000,
    ...(sleep ? { sleep } : {}),
  });

describe('TurnOrchestrator con proveedor falso', () => {
  it('analiza antes/después, localiza el prompt y devuelve el contrato y uso', async () => {
    const complete = vi.fn<LlmProvider['complete']>().mockResolvedValue(completion(valid));
    const result = await create(providerWith(complete)).runTurn(context(), {
      signal: new AbortController().signal,
    });
    expect(result).toMatchObject({
      selectedMove: 'g8f6',
      source: 'llm',
      userMoveComment: 'Desarrollas una pieza.',
    });
    expect(result.usage).toEqual({ inputTokens: 10, outputTokens: 2 });
    expect(result.assessment?.category).toBe('good');
    expect(complete.mock.calls[0]?.[0].userPrompt).toContain('"san":"Cf3"');
    expect(complete.mock.calls[0]?.[0].userPrompt).toContain('"san":"Cf6"');
  });

  it('informa dos reintentos con el error concreto y acumula su uso', async () => {
    const complete = vi
      .fn<LlmProvider['complete']>()
      .mockResolvedValueOnce(completion('basura'))
      .mockResolvedValueOnce(completion(valid.replace('g8f6', 'e7e5')))
      .mockResolvedValueOnce(completion(valid));
    const onRetry = vi.fn();
    const result = await create(providerWith(complete)).runTurn(context(), {
      signal: new AbortController().signal,
      onRetry,
    });
    expect(complete).toHaveBeenCalledTimes(3);
    expect(onRetry).toHaveBeenNthCalledWith(1, { kind: 'invalidJson', retry: 1 });
    expect(onRetry).toHaveBeenNthCalledWith(2, { kind: 'invalidMove', retry: 2 });
    expect(complete.mock.calls[2]?.[0].systemPrompt).toContain('invalidMove');
    expect(result.usage).toEqual({ inputTokens: 30, outputTokens: 6 });
  });

  it('usa la mejor candidata legal tras respuestas inválidas', async () => {
    const complete = vi.fn<LlmProvider['complete']>().mockResolvedValue(completion('{}'));
    const result = await create(providerWith(complete)).runTurn(context(), {
      signal: new AbortController().signal,
    });
    expect(result).toMatchObject({
      selectedMove: 'g8f6',
      source: 'fallback',
      issue: { kind: 'invalidContract' },
    });
    expect(complete).toHaveBeenCalledTimes(3);
  });

  it('cancela sin convertir la cancelación en fallback', async () => {
    const controller = new AbortController();
    const complete = vi
      .fn<LlmProvider['complete']>()
      .mockImplementation(
        (_request, { signal }) =>
          new Promise((_resolve, reject) =>
            signal.addEventListener('abort', () => reject(new DOMException('Abort', 'AbortError'))),
          ),
      );
    const pending = create(providerWith(complete)).runTurn(context(), {
      signal: controller.signal,
    });
    await vi.waitFor(() => expect(complete).toHaveBeenCalled());
    controller.abort();
    await expect(pending).rejects.toMatchObject({ kind: 'aborted' });
  });

  it('aplica backoff de 429 y conserva la partida', async () => {
    const complete = vi
      .fn<LlmProvider['complete']>()
      .mockRejectedValueOnce(
        new LlmProviderError('rateLimit', '429', { status: 429, retryAfterMs: 1234 }),
      )
      .mockResolvedValueOnce(completion(valid));
    const sleep = vi.fn<(ms: number, signal: AbortSignal) => Promise<void>>().mockResolvedValue();
    const result = await create(providerWith(complete), sleep).runTurn(context(), {
      signal: new AbortController().signal,
    });
    expect(sleep).toHaveBeenCalledWith(1234, expect.any(AbortSignal));
    expect(result.source).toBe('llm');
  });

  it('agota el timeout, lo comunica y usa fallback', async () => {
    const complete = vi.fn<LlmProvider['complete']>().mockImplementation(
      (_request, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new DOMException('Timeout', 'AbortError')));
        }),
    );
    const orchestrator = new TurnOrchestrator({
      engine: engine(),
      providerFactory: () => providerWith(complete),
      classification: CLASSIFICATION_CONFIG,
      random: { next: () => 0.99 },
      timeoutMs: 1,
    });
    const result = await orchestrator.runTurn(context(), {
      signal: new AbortController().signal,
    });
    expect(result).toMatchObject({ source: 'fallback', issue: { kind: 'timeout' } });
    expect(complete).toHaveBeenCalledTimes(3);
  });

  it('omite el comentario a demanda durante el turno y lo solicita aparte', async () => {
    const settings = {
      ...DEFAULT_AI_SETTINGS,
      model: 'editable',
      coachFrequency: 'onDemand' as const,
    };
    const complete = vi.fn<LlmProvider['complete']>().mockResolvedValue(completion(valid));
    const orchestrator = create(providerWith(complete));
    const first = await orchestrator.runTurn(
      { ...context(), settings },
      { signal: new AbortController().signal },
    );
    expect(first.userMoveComment).toBeNull();
    const requested = await orchestrator.requestUserComment(1, {
      signal: new AbortController().signal,
    });
    expect(requested.comment).toBe('Desarrollas una pieza.');
    expect(complete).toHaveBeenCalledTimes(2);
  });
});
