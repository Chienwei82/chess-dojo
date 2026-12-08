import { describe, expect, it } from 'vitest';
import { DEFAULT_AI_SETTINGS } from '../config/ai';
import { CLASSIFICATION_CONFIG } from '../config/classification';
import { getLevel } from '../config/levels';
import type { MoveRecord } from '../domain/chess';
import { assessMove } from '../domain/classification';
import { ChessJsRules } from '../infrastructure/rules/ChessJsRules';
import { buildChatPrompt } from './chatContract';
import { buildReviewPrompt, parseReviewSummary } from './reviewContract';
import { reviewMove } from '../domain/review';
import type { GameReview } from '../domain/review';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const rules = new ChessJsRules();
const legal = (uci: string): MoveRecord =>
  rules.getSnapshot().legalMoves.find((move) => move.uci === uci) as MoveRecord;

const settings = { ...DEFAULT_AI_SETTINGS, model: 'rival', language: 'es' as const };

describe('prompts de revisión y chat', () => {
  it('el resumen de revisión incluye solo hechos medidos y limpia bloques de código', () => {
    const move = legal('e2e4');
    const reviewed = reviewMove(
      {
        ply: 1,
        move,
        before: { type: 'cp', value: 20 },
        after: { type: 'cp', value: 400 },
        beforeSideToMove: 'w',
        afterSideToMove: 'b',
      },
      CLASSIFICATION_CONFIG,
    );
    const review: GameReview = {
      version: 1,
      id: 'g1',
      createdAt: '2026-12-08T10:00:00.000Z',
      level: 10,
      startFen: START_FEN,
      moves: [reviewed],
      accuracy: 42.5,
      critical: [
        {
          ply: 1,
          move,
          category: reviewed.assessment.category,
          lossPercentage: reviewed.assessment.lossPercentage,
        },
      ],
      summary: null,
      summaryModel: null,
      summaryIssue: null,
      usage: { inputTokens: 0, outputTokens: 0 },
    };
    const prompt = buildReviewPrompt({ review, history: [move], level: getLevel(10), settings });
    expect(prompt.systemPrompt).toContain('Spanish');
    expect(prompt.systemPrompt).toContain('Never invent');
    const context = JSON.parse(prompt.userPrompt) as {
      userAccuracyPercentage: number;
      criticalMoments: unknown[];
    };
    expect(context.userAccuracyPercentage).toBe(42.5);
    expect(context.criticalMoments).toHaveLength(1);
    expect(parseReviewSummary('```\n Bien jugado.  ```')).toBe('Bien jugado.');
  });

  it('el prompt del chat describe la jugada consultada y la mejor jugada', () => {
    const query = legal('e2e4');
    const assessment = assessMove(
      { type: 'cp', value: 20 },
      { type: 'cp', value: 400 },
      'w',
      'w',
      'b',
      CLASSIFICATION_CONFIG,
    );
    const prompt = buildChatPrompt(
      {
        query: { move: query, fen: START_FEN, sideToMove: 'w', ply: 1 },
        queryAssessment: assessment,
        queryScoreAfter: { type: 'cp', value: 400 },
        bestMove: legal('d2d4'),
        bestScore: { type: 'cp', value: 20 },
        history: [],
        level: getLevel(10),
        settings,
      },
      '¿Por qué no e4?',
    );
    expect(prompt.systemPrompt).toContain('ONLY the engine facts');
    const context = JSON.parse(prompt.userPrompt) as {
      question: string;
      queriedMove: { san: string; classification: string };
      engineBestMove: { san: string };
    };
    expect(context.question).toBe('¿Por qué no e4?');
    expect(context.queriedMove.san).toBe('e4');
    expect(context.queriedMove.classification).toBe(assessment.category);
    expect(context.engineBestMove.san).toBe('d4');
  });
});
