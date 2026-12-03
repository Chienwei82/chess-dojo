import rawLevels from '../../config/levels.json';
import type { LevelDefinition } from '../domain/levels';

export const LEVELS = rawLevels as LevelDefinition[];

export function getLevel(id: number): LevelDefinition {
  return LEVELS.find((level) => level.id === id) ?? LEVELS[9]!;
}
