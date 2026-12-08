import type { Color, GameSnapshot } from './chess';

export type GameOutcome = 'win' | 'loss' | 'draw';
export type TrainingMode = 'manual' | 'ladder';

export interface LevelRecord {
  levelId: number;
  played: number;
  wins: number;
  losses: number;
  draws: number;
}

export interface LadderProgress {
  version: 1;
  currentLevel: number;
  records: LevelRecord[];
  updatedAt: string;
}

export const LADDER_MIN_LEVEL = 1;
export const LADDER_MAX_LEVEL = 21;

export function emptyLadder(
  level = LADDER_MIN_LEVEL,
  updatedAt = new Date().toISOString(),
): LadderProgress {
  return {
    version: 1,
    currentLevel: clampLevel(level),
    records: [],
    updatedAt,
  };
}

export function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return LADDER_MIN_LEVEL;
  return Math.min(LADDER_MAX_LEVEL, Math.max(LADDER_MIN_LEVEL, Math.round(level)));
}

export function outcomeForUser(game: GameSnapshot, userColor: Color = 'w'): GameOutcome | null {
  if (!game.isGameOver) return null;
  if (game.status === 'checkmate') return game.turn === userColor ? 'loss' : 'win';
  return 'draw';
}

export function levelRecord(progress: LadderProgress, levelId: number): LevelRecord {
  return (
    progress.records.find((record) => record.levelId === levelId) ?? {
      levelId,
      played: 0,
      wins: 0,
      losses: 0,
      draws: 0,
    }
  );
}

export function nextLevelFor(levelId: number, outcome: GameOutcome): number {
  if (outcome === 'win') return clampLevel(levelId + 1);
  if (outcome === 'loss') return clampLevel(levelId - 1);
  return clampLevel(levelId);
}

export interface LadderResult {
  progress: LadderProgress;
  previousLevel: number;
  nextLevel: number;
  outcome: GameOutcome;
}

/**
 * Ganar sube un nivel, perder sugiere bajar uno y las tablas mantienen. El progreso guarda el
 * siguiente nivel, no un Elo: la escalera es una ruta de práctica, no una calificación.
 */
export function recordLadderResult(
  progress: LadderProgress,
  levelId: number,
  outcome: GameOutcome,
  updatedAt = new Date().toISOString(),
): LadderResult {
  const id = clampLevel(levelId);
  const current = levelRecord(progress, id);
  const updated: LevelRecord = {
    levelId: id,
    played: current.played + 1,
    wins: current.wins + (outcome === 'win' ? 1 : 0),
    losses: current.losses + (outcome === 'loss' ? 1 : 0),
    draws: current.draws + (outcome === 'draw' ? 1 : 0),
  };
  const records = [...progress.records.filter((record) => record.levelId !== id), updated].sort(
    (a, b) => a.levelId - b.levelId,
  );
  const nextLevel = nextLevelFor(id, outcome);
  return {
    progress: { version: 1, currentLevel: nextLevel, records, updatedAt },
    previousLevel: progress.currentLevel,
    nextLevel,
    outcome,
  };
}

export function winRate(record: LevelRecord): number {
  if (record.played === 0) return 0;
  return (record.wins / record.played) * 100;
}
