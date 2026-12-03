import type { UciMove } from '../chess';

export type Score = { type: 'cp'; value: number } | { type: 'mate'; value: number };

export interface EngineCandidate {
  move: UciMove;
  multiPv: number;
  score: Score;
  pv: UciMove[];
}

export interface EngineOptions {
  multiPv: number;
  limitStrength: boolean;
  uciElo: number | null;
  skill: number;
  depth: number | null;
  movetimeMs: number | null;
}

export interface AnalysisRequest {
  fen: string;
  moves?: UciMove[];
  options: EngineOptions;
}

export interface AnalysisResult {
  bestMove: UciMove;
  candidates: EngineCandidate[];
}

export interface EnginePort {
  analyze(request: AnalysisRequest): Promise<AnalysisResult>;
  cancel(): void;
  terminate(): void;
}
