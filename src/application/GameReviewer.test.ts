import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_AI_SETTINGS } from '../config/ai';
import { CLASSIFICATION_CONFIG } from '../config/classification';
import { REVIEW_CONFIG } from '../config/review';
import { getLevel } from '../config/levels';
import type { StoredGame } from '../domain/persistence';
import { toStoredGame } from '../domain/persistence';
import type { AnalysisRequest, AnalysisResult, EnginePort } from '../domain/ports/EnginePort';
import type { LlmProvider } from '../domain/ports/LlmProvider';
import { ChessJsRules } from '../infrastructure/rules/ChessJsRules';
import { MemoryArchive } from '../infrastructure/storage/MemoryArchive';
import { GameReviewer } from './GameReviewer';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4_FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const AFTER_E5_FEN = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';

const scores: Record<string, number> = {
  [START_FEN]: 20,
  [AFTER_E4_FEN]: -30,
  [AFTER_E5_FEN]: 25,
};

const fakeEngine = (calls: string[] = []): EnginePort => ({
  analyze: vi.fn((request: AnalysisRequest) => {
    calls.push(request.fen);
    const cp = scores[request.fen] ?? 0;
    return Promise.resolve({
      bestMove: 'e2e4',
      candidates: [{ move: 'e2e4', multiPv: 1, score: { type: 'cp', value: cp }, pv: ['e2e4'] }],
    } satisfies AnalysisResult);
  }),
  cancel: vi.fn(),
  terminate: vi.fn(),
});

const finishedGame = (): StoredGame => {
  const rules = new ChessJsRules();
  rules.playMove({ from: 'e2', to: 'e4' });
  rules.playMove({ from: 'e7', to: 'e5' });
  return toStoredGame({
    id: 'game-7',
    createdAt: '2026-12-08T10:00:00.000Z',
    finishedAt: '2026-12-08T10:04:00.000Z',
    level: 8,
    mode: 'manual',
    startFen: START_FEN,
    game: rules.getSnapshot(),
    outcome: 'draw',
  });
};

describe('revisión post-partida', () => {
  it('analiza cada posición una vez, calcula precisión y guarda el resumen del LLM', async () => {
    const calls: string[] = [];
    const archive = new MemoryArchive();
    const provider: LlmProvider = {
      complete: vi.fn().mockResolvedValue({
        text: '```\nBuena partida en general.\n```',
        usage: { inputTokens: 30, outputTokens: 10 },
      }),
    };
    const reviewer = new GameReviewer({
      engine: fakeEngine(calls),
      rules: new ChessJsRules(),
      providerFactory: () => provider,
      classification: CLASSIFICATION_CONFIG,
      config: REVIEW_CONFIG,
      archive,
      now: () => new Date('2026-12-08T11:00:00.000Z'),
    });
    const review = await reviewer.review({
      game: finishedGame(),
      settings: { ...DEFAULT_AI_SETTINGS, model: 'rival', reviewModel: 'revisor' },
      level: getLevel(8),
    });

    expect(calls).toEqual([START_FEN, AFTER_E4_FEN, AFTER_E5_FEN]);
    expect(review).not.toBeNull();
    expect(review?.moves).toHaveLength(1);
    expect(review?.moves[0]?.move.uci).toBe('e2e4');
    expect(review?.accuracy).toBeGreaterThan(0);
    expect(review?.accuracy).toBeLessThanOrEqual(100);
    expect(review?.summary).toBe('Buena partida en general.');
    expect(review?.summaryModel).toBe('revisor');
    expect(reviewer.getSnapshot().status).toBe('done');
    expect((await archive.getReview('game-7'))?.summary).toBe('Buena partida en general.');
  });

  it('sin proveedor deja la revisión sin resumen y no falla', async () => {
    const reviewer = new GameReviewer({
      engine: fakeEngine(),
      rules: new ChessJsRules(),
      providerFactory: () => null,
      classification: CLASSIFICATION_CONFIG,
      config: REVIEW_CONFIG,
    });
    const review = await reviewer.review({
      game: finishedGame(),
      settings: DEFAULT_AI_SETTINGS,
      level: getLevel(8),
    });
    expect(review?.summary).toBeNull();
    expect(review?.moves).toHaveLength(1);
  });

  it('marca un momento crítico cuando la jugada pierde mucha probabilidad', async () => {
    const engine: EnginePort = {
      analyze: vi.fn((request: AnalysisRequest) => {
        const cp = request.fen === START_FEN ? 0 : 900;
        return Promise.resolve({
          bestMove: 'e2e4',
          candidates: [
            { move: 'e2e4', multiPv: 1, score: { type: 'cp', value: cp }, pv: ['e2e4'] },
          ],
        } satisfies AnalysisResult);
      }),
      cancel: vi.fn(),
      terminate: vi.fn(),
    };
    const reviewer = new GameReviewer({
      engine,
      rules: new ChessJsRules(),
      providerFactory: () => null,
      classification: CLASSIFICATION_CONFIG,
      config: REVIEW_CONFIG,
    });
    const review = await reviewer.review({
      game: finishedGame(),
      settings: DEFAULT_AI_SETTINGS,
      level: getLevel(8),
    });
    expect(review?.critical).toHaveLength(1);
    expect(review?.critical[0]?.category).toBe('blunder');
    expect(review?.accuracy).toBeLessThan(50);
  });

  it('cancela la revisión en curso sin publicar resultados parciales', async () => {
    let resolveAnalysis!: (value: AnalysisResult) => void;
    const cancel = vi.fn();
    const engine: EnginePort = {
      analyze: vi.fn(
        () =>
          new Promise<AnalysisResult>((resolve) => {
            resolveAnalysis = resolve;
          }),
      ),
      cancel,
      terminate: vi.fn(),
    };
    const reviewer = new GameReviewer({
      engine,
      rules: new ChessJsRules(),
      providerFactory: () => null,
      classification: CLASSIFICATION_CONFIG,
      config: REVIEW_CONFIG,
    });
    const pending = reviewer.review({
      game: finishedGame(),
      settings: DEFAULT_AI_SETTINGS,
      level: getLevel(8),
    });
    reviewer.cancel();
    resolveAnalysis({
      bestMove: 'e2e4',
      candidates: [{ move: 'e2e4', multiPv: 1, score: { type: 'cp', value: 0 }, pv: ['e2e4'] }],
    });
    await expect(pending).resolves.toBeNull();
    expect(cancel).toHaveBeenCalled();
  });
});
