import type { EngineOptions } from './ports/EnginePort';

export interface CandidatePolicy {
  count: number;
  evalWindowCp: number;
}

export interface LevelHelp {
  hints: boolean;
  evaluationBar: boolean;
  bestMoveArrow: boolean;
  blunderWarning: boolean;
}

export interface LevelDefinition {
  id: number;
  label: string;
  targetElo: number;
  candidates: CandidatePolicy;
  blunderProbability: number;
  help: LevelHelp;
}

export function isMaximumLevel(level: LevelDefinition): boolean {
  return level.id === 21;
}

export function engineOptionsForLevel(level: LevelDefinition): EngineOptions {
  const multiPv = Math.min(8, Math.max(4, level.candidates.count + 2));

  if (isMaximumLevel(level)) {
    return {
      multiPv,
      limitStrength: false,
      uciElo: null,
      skill: 20,
      depth: null,
      movetimeMs: 1500,
    };
  }

  if (level.id < 10) {
    return {
      multiPv,
      limitStrength: false,
      uciElo: null,
      skill: 0,
      depth: Math.min(3, 1 + Math.floor((level.id - 1) / 3)),
      movetimeMs: null,
    };
  }

  return {
    multiPv,
    limitStrength: true,
    uciElo: Math.max(1320, Math.min(3190, level.targetElo)),
    skill: Math.min(20, 5 + Math.floor(((level.id - 10) * 15) / 10)),
    depth: null,
    movetimeMs: 250 + (level.id - 10) * 50,
  };
}
