import type { MoveRecord } from '../domain/chess';
import type { LevelDefinition } from '../domain/levels';
import type { AiSettings } from '../domain/llm';
import type { GameReview } from '../domain/review';
import { localizedSan } from './turnContract';

function languageName(settings: AiSettings): string {
  return settings.language === 'es' ? 'Spanish' : 'English';
}

function formatLoss(value: number): string {
  return `${value.toFixed(1)}%`;
}

export interface ReviewPromptInput {
  review: GameReview;
  history: MoveRecord[];
  level: LevelDefinition;
  settings: AiSettings;
}

export function buildReviewPrompt(input: ReviewPromptInput): {
  systemPrompt: string;
  userPrompt: string;
} {
  const { review, settings } = input;
  const systemPrompt = [
    `You are a chess coach summarising a finished game. Write all prose in ${languageName(settings)}.`,
    `Explanation depth: ${settings.explanationDepth}.`,
    'Use only the supplied engine facts (accuracy and per-move win-probability losses). Never invent tactics, threats, or variations that are not listed.',
    'Write plain text: no JSON, no markdown, at most 120 words.',
    'Structure: overall performance, the two or three critical moments and one concrete training advice.',
  ].join('\n');

  const userPrompt = JSON.stringify({
    language: settings.language,
    notation: settings.notation,
    opponentLevel: { label: input.level.label, approximateElo: input.level.targetElo },
    userColor: 'white',
    plies: input.history.length,
    userAccuracyPercentage: Number(review.accuracy.toFixed(1)),
    userMoves: review.moves.map((move) => ({
      ply: move.ply,
      san: localizedSan(move.move, settings.notation),
      classification: move.assessment.category,
      winProbabilityLossPercentage: Number(move.assessment.lossPercentage.toFixed(1)),
      evaluationBefore: move.scoreBefore,
      evaluationAfter: move.scoreAfter,
    })),
    criticalMoments: review.critical.map((moment) => ({
      ply: moment.ply,
      san: localizedSan(moment.move, settings.notation),
      classification: moment.category,
      winProbabilityLossPercentage: Number(moment.lossPercentage.toFixed(1)),
    })),
    summaryOfLosses: review.moves
      .map(
        (move) =>
          `${localizedSan(move.move, settings.notation)}: ${formatLoss(move.assessment.lossPercentage)}`,
      )
      .slice(-12),
    instruction: 'Summarise the performance using only these values.',
  });

  return { systemPrompt, userPrompt };
}

/** El resumen es texto libre: se limpian bloques de código y espacios sobrantes. */
export function parseReviewSummary(text: string): string {
  return text
    .replace(/```[a-z]*\s*/gi, '')
    .replace(/```/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
