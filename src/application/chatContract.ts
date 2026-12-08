import type { MoveAssessment } from '../domain/classification';
import type { Color, MoveRecord } from '../domain/chess';
import type { LevelDefinition } from '../domain/levels';
import type { AiSettings } from '../domain/llm';
import type { Score } from '../domain/ports/EnginePort';
import { localizedSan } from './turnContract';

export interface ChatMoveQuery {
  /** Jugada que el usuario pregunta por qué no se jugó. */
  move: MoveRecord;
  /** Posición antes de la jugada consultada. */
  fen: string;
  sideToMove: Color;
  /** Media jugada desde la que se hace la pregunta. */
  ply: number;
}

export interface ChatFacts {
  query: ChatMoveQuery;
  queryAssessment: MoveAssessment | null;
  queryScoreAfter: Score | null;
  bestMove: MoveRecord | null;
  bestScore: Score | null;
  history: MoveRecord[];
  level: LevelDefinition;
  settings: AiSettings;
}

export interface ChatPrompt {
  systemPrompt: string;
  userPrompt: string;
}

export function buildChatPrompt(facts: ChatFacts, question: string): ChatPrompt {
  const { settings, query } = facts;
  const languageName = settings.language === 'es' ? 'Spanish' : 'English';
  const systemPrompt = [
    `You are a chess coach answering a specific student question. Write all prose in ${languageName}.`,
    `Explanation depth: ${settings.explanationDepth}.`,
    'Answer using ONLY the engine facts in the payload. Never invent tactics, threats, piece positions or variations.',
    'If the facts do not contain something the student asks about, say that the engine facts do not cover it.',
    'Never suggest that an illegal move is legal: the queried move and the best move are already validated by the rules engine.',
    'Write plain text, at most 120 words, no JSON and no markdown headings.',
  ].join('\n');

  const userPrompt = JSON.stringify({
    question,
    language: settings.language,
    notation: settings.notation,
    opponentLevel: { label: facts.level.label, approximateElo: facts.level.targetElo },
    recentMoves: facts.history.slice(-10).map((move) => ({
      uci: move.uci,
      san: localizedSan(move, settings.notation),
      color: move.color,
    })),
    position: {
      fen: query.fen,
      ply: query.ply,
      sideToMove: query.sideToMove,
      moveNumber: Math.ceil(query.ply / 2),
    },
    queriedMove: {
      uci: query.move.uci,
      san: localizedSan(query.move, settings.notation),
      classification: facts.queryAssessment?.category ?? 'unavailable',
      winProbabilityLossPercentage: facts.queryAssessment?.lossPercentage ?? null,
      evaluationAfter: facts.queryScoreAfter,
    },
    engineBestMove: facts.bestMove
      ? {
          uci: facts.bestMove.uci,
          san: localizedSan(facts.bestMove, settings.notation),
          evaluation: facts.bestScore,
        }
      : null,
  });

  return { systemPrompt, userPrompt };
}
