import type { EngineOptions } from './ports/EnginePort';
import type { HintStage } from './hints';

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

/**
 * Pistas disponibles según el nivel: los niveles bajos reciben la ayuda completa y los altos se
 * quedan sin pistas. El orden es siempre idea -> pieza -> jugada.
 */
export function hintStagesForLevel(level: LevelDefinition): HintStage[] {
  if (!level.help.hints) return [];
  if (level.id <= 6) return ['idea'];
  if (level.id <= 12) return ['idea', 'piece'];
  return ['idea', 'piece', 'move'];
}

/**
 * Análisis de referencia para barras, flechas y pistas. No usa la fuerza del rival: la verdad
 * táctica de la ayuda es siempre la del motor al máximo, independiente del nivel elegido.
 */
export function helpEngineOptions(): EngineOptions {
  return {
    multiPv: 3,
    limitStrength: false,
    uciElo: null,
    skill: 20,
    depth: 12,
    movetimeMs: null,
  };
}

export function levelOffersHelp(level: LevelDefinition): boolean {
  return level.help.hints || level.help.evaluationBar || level.help.bestMoveArrow;
}
