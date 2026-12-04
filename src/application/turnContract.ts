import { z } from 'zod';
import type { MoveAssessment } from '../domain/classification';
import { scoreInCentipawns } from '../domain/candidates';
import type { MoveRecord } from '../domain/chess';
import type { LevelDefinition } from '../domain/levels';
import type { AiSettings, Mood } from '../domain/llm';
import type { AnalysisResult, EngineCandidate } from '../domain/ports/EnginePort';

export const llmTurnSchema = z
  .object({
    userMoveComment: z.string().nullable(),
    move: z.string().regex(/^[a-h][1-8][a-h][1-8][nbrq]?$/),
    explanation: z.string().min(1),
    mood: z.enum(['neutral', 'happy', 'worried', 'confident', 'surprised']),
  })
  .strict();

export type LlmTurnResponse = z.infer<typeof llmTurnSchema>;
export type ResponseErrorKind = 'invalidJson' | 'invalidContract' | 'invalidMove';

export class ResponseValidationError extends Error {
  constructor(readonly kind: ResponseErrorKind) {
    super(kind);
    this.name = 'ResponseValidationError';
  }
}

export function parseTurnResponse(
  text: string,
  candidates: EngineCandidate[],
  requireComment: boolean,
): LlmTurnResponse {
  const withoutFence = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  const start = withoutFence.indexOf('{');
  const end = withoutFence.lastIndexOf('}');
  if (start < 0 || end < start) throw new ResponseValidationError('invalidJson');
  let raw: unknown;
  try {
    raw = JSON.parse(withoutFence.slice(start, end + 1));
  } catch {
    throw new ResponseValidationError('invalidJson');
  }
  const parsed = llmTurnSchema.safeParse(raw);
  if (!parsed.success || (requireComment && parsed.data.userMoveComment === null)) {
    throw new ResponseValidationError('invalidContract');
  }
  if (!candidates.some((candidate) => candidate.move === parsed.data.move)) {
    throw new ResponseValidationError('invalidMove');
  }
  return parsed.data;
}

export function shouldRequestUserComment(
  frequency: AiSettings['coachFrequency'],
  assessment: MoveAssessment | null,
): boolean {
  if (frequency === 'always') return true;
  if (frequency === 'onDemand') return false;
  return assessment !== null && ['inaccuracy', 'mistake', 'blunder'].includes(assessment.category);
}

interface PromptInput {
  fen: string;
  history: MoveRecord[];
  userMove: MoveRecord;
  legalMoves: MoveRecord[];
  bestAlternative: MoveRecord | null;
  beforeAnalysis: AnalysisResult | null;
  afterAnalysis: AnalysisResult;
  assessment: MoveAssessment | null;
  candidates: EngineCandidate[];
  level: LevelDefinition;
  settings: AiSettings;
  requireComment: boolean;
  onDemand: boolean;
}

export function localizedSan(move: MoveRecord, notation: AiSettings['notation']): string {
  return notation === 'es' ? move.localizedSan : move.san;
}

export function buildTurnPrompt(
  input: PromptInput,
  previousError?: string,
): { systemPrompt: string; userPrompt: string } {
  const { settings } = input;
  const languageName = settings.language === 'es' ? 'Spanish' : 'English';
  const systemPrompt = [
    `You are a chess rival and coach. Write all prose in ${languageName}.`,
    `Explanation depth: ${settings.explanationDepth}. Opponent strength is independent of explanation depth.`,
    'Use only the supplied engine facts. Never invent tactics, evaluations, or move legality.',
    'Choose exactly one candidate and return its UCI string, never SAN.',
    'Return only one JSON object with exactly userMoveComment (string or null), move (UCI), explanation (non-empty string), and mood (neutral, happy, worried, confident, surprised).',
    input.requireComment
      ? 'Comment specifically on the user move using its classification and engine facts.'
      : 'Set userMoveComment to null for this turn.',
    input.onDemand ? 'This is an explicit on-demand request for the user move comment.' : '',
    previousError
      ? `The previous response failed with ${previousError}. Correct that exact error and return the complete contract.`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
  const score = (analysis: AnalysisResult | null) =>
    analysis?.candidates[0]
      ? {
          centipawnsForSideToMove: scoreInCentipawns(analysis.candidates[0].score),
          mate:
            analysis.candidates[0].score.type === 'mate'
              ? analysis.candidates[0].score.value
              : null,
        }
      : null;
  const context = {
    fen: input.fen,
    sideToMove: 'black',
    recentMoves: input.history.slice(-12).map((move) => ({
      uci: move.uci,
      san: localizedSan(move, settings.notation),
      color: move.color,
    })),
    opponentLevel: { label: input.level.label, approximateElo: input.level.targetElo },
    language: settings.language,
    notation: settings.notation,
    explanationDepth: settings.explanationDepth,
    userMove: {
      uci: input.userMove.uci,
      san: localizedSan(input.userMove, settings.notation),
      classification: input.assessment?.category ?? 'unavailable',
      winProbabilityLossPercentage: input.assessment?.lossPercentage ?? null,
    },
    engineFacts: {
      evaluationBeforeUserMove: score(input.beforeAnalysis),
      evaluationAfterUserMove: score(input.afterAnalysis),
      bestAlternative: input.bestAlternative
        ? {
            uci: input.bestAlternative.uci,
            san: localizedSan(input.bestAlternative, settings.notation),
          }
        : null,
    },
    candidates: input.candidates.map((candidate) => ({
      uci: candidate.move,
      san: localizedSan(
        input.legalMoves.find((move) => move.uci === candidate.move)!,
        settings.notation,
      ),
      centipawnsForBlack: scoreInCentipawns(candidate.score),
      mate: candidate.score.type === 'mate' ? candidate.score.value : null,
    })),
  };
  return { systemPrompt, userPrompt: JSON.stringify(context) };
}

export type { Mood };
