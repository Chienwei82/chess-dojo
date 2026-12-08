import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_AI_SETTINGS } from '../config/ai';
import { CLASSIFICATION_CONFIG } from '../config/classification';
import { getLevel } from '../config/levels';
import type { MoveRecord } from '../domain/chess';
import type { AnalysisRequest, AnalysisResult, EnginePort } from '../domain/ports/EnginePort';
import type { LlmProvider } from '../domain/ports/LlmProvider';
import { ChessJsRules } from '../infrastructure/rules/ChessJsRules';
import { CoachChat } from './CoachChat';
import type { ChatQuestionInput } from './CoachChat';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// Tras la jugada consultada el motor devuelve una evaluación favorable a las negras.
const fakeEngine = (cpAfterQuery = 400): EnginePort => ({
  analyze: vi.fn((request: AnalysisRequest) => {
    const cp = request.fen === START_FEN ? 20 : cpAfterQuery;
    return Promise.resolve({
      bestMove: 'd2d4',
      candidates: [{ move: 'd2d4', multiPv: 1, score: { type: 'cp', value: cp }, pv: ['d2d4'] }],
    } satisfies AnalysisResult);
  }),
  cancel: vi.fn(),
  terminate: vi.fn(),
});

const rules = new ChessJsRules();
const moveOf = (uci: string): MoveRecord =>
  rules.getSnapshot().legalMoves.find((move) => move.uci === uci) ?? fail(uci);

function fail(uci: string): never {
  throw new Error(`Jugada no legal en la posición inicial: ${uci}`);
}

const input = (): ChatQuestionInput => ({
  question: '¿Por qué no e4?',
  query: { move: moveOf('e2e4'), fen: START_FEN, sideToMove: 'w', ply: 1 },
  history: [],
  level: getLevel(10),
  settings: { ...DEFAULT_AI_SETTINGS, model: 'modelo-libre' },
});

describe('chat con el coach', () => {
  it('evalúa la jugada consultada y hace streaming con el proveedor', async () => {
    const complete = vi
      .fn()
      .mockResolvedValue({ text: 'completo', usage: { inputTokens: 0, outputTokens: 0 } });
    const stream = vi.fn((_request: unknown, { onToken }: { onToken: (t: string) => void }) => {
      onToken('Pierde ');
      onToken('un peón.');
      return Promise.resolve({
        text: 'Pierde un peón.',
        usage: { inputTokens: 40, outputTokens: 8 },
      });
    });
    const provider: LlmProvider = { complete, stream };
    const chat = new CoachChat({
      engine: fakeEngine(),
      rules: new ChessJsRules(),
      providerFactory: () => provider,
      classification: CLASSIFICATION_CONFIG,
    });
    const states: string[] = [];
    chat.subscribe(() => states.push(chat.getSnapshot().messages.at(-1)?.answer ?? ''));

    const message = await chat.ask(input());
    expect(message).toMatchObject({ source: 'llm', streaming: false, issue: null });
    expect(message?.answer).toBe('Pierde un peón.');
    expect(message?.usage).toEqual({ inputTokens: 40, outputTokens: 8 });
    expect(message?.bestMove?.uci).toBe('d2d4');
    expect(message?.assessment?.lossPercentage).toBeGreaterThan(10);
    expect(states).toContain('Pierde ');
    expect(complete).not.toHaveBeenCalled();
  });

  it('usa complete cuando el proveedor no soporta streaming', async () => {
    const provider: LlmProvider = {
      complete: vi
        .fn()
        .mockResolvedValue({ text: 'Sin streaming.', usage: { inputTokens: 5, outputTokens: 2 } }),
    };
    const chat = new CoachChat({
      engine: fakeEngine(),
      rules: new ChessJsRules(),
      providerFactory: () => provider,
      classification: CLASSIFICATION_CONFIG,
    });
    const message = await chat.ask(input());
    expect(message?.answer).toBe('Sin streaming.');
    expect(message?.source).toBe('llm');
  });

  it('sin proveedor responde con los hechos del motor', async () => {
    const chat = new CoachChat({
      engine: fakeEngine(),
      rules: new ChessJsRules(),
      providerFactory: () => null,
      classification: CLASSIFICATION_CONFIG,
    });
    const message = await chat.ask(input());
    expect(message?.source).toBe('local');
    expect(message?.answer).toContain('probabilidad de ganar');
    expect(message?.answer).toContain('d4');
  });

  it('rechaza jugadas ilegales y errores del proveedor', async () => {
    const chat = new CoachChat({
      engine: fakeEngine(),
      rules: new ChessJsRules(),
      providerFactory: () => null,
      classification: CLASSIFICATION_CONFIG,
    });
    const illegal = await chat.ask({
      ...input(),
      query: {
        move: moveOf('e2e4'),
        fen: START_FEN.replace(' w ', ' b '),
        sideToMove: 'b',
        ply: 1,
      },
    });
    expect(illegal).toBeNull();
    expect(chat.getSnapshot().messages).toHaveLength(0);

    const failing = new CoachChat({
      engine: fakeEngine(),
      rules: new ChessJsRules(),
      providerFactory: () => ({
        complete: vi.fn().mockRejectedValue(new Error('boom')),
      }),
      classification: CLASSIFICATION_CONFIG,
    });
    const message = await failing.ask(input());
    expect(message?.source).toBe('fallback');
    expect(message?.issue).toEqual({ kind: 'server' });
  });
});
