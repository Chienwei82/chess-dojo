import type { GameSnapshot, MoveRecord } from './chess';
import type { GameOutcome, LadderProgress, TrainingMode } from './ladder';
import type { AiSettings } from './llm';
import type { SimpleSettings } from './ports/StoragePort';
import type { GameReview } from './review';

export const DATA_BUNDLE_FORMAT = 'chess-dojo-backup';
export const DATA_BUNDLE_VERSION = 1;

/** Partida terminada tal como se guarda en IndexedDB y se exporta. */
export interface StoredGame {
  id: string;
  createdAt: string;
  finishedAt: string;
  level: number;
  mode: TrainingMode;
  startFen: string;
  finalFen: string;
  pgn: string;
  outcome: GameOutcome;
  history: MoveRecord[];
}

export interface DataBundle {
  format: typeof DATA_BUNDLE_FORMAT;
  version: number;
  exportedAt: string;
  settings: SimpleSettings;
  aiSettings: AiSettings;
  games: StoredGame[];
  reviews: GameReview[];
  progress: LadderProgress;
}

export interface StoredGameInput {
  id: string;
  createdAt: string;
  finishedAt: string;
  level: number;
  mode: TrainingMode;
  startFen: string;
  game: GameSnapshot;
  outcome: GameOutcome;
}

export function toStoredGame(input: StoredGameInput): StoredGame {
  return {
    id: input.id,
    createdAt: input.createdAt,
    finishedAt: input.finishedAt,
    level: input.level,
    mode: input.mode,
    startFen: input.startFen,
    finalFen: input.game.fen,
    pgn: input.game.pgn,
    outcome: input.outcome,
    history: input.game.history.map((move) => ({
      from: move.from,
      to: move.to,
      ...(move.promotion ? { promotion: move.promotion } : {}),
      uci: move.uci,
      san: move.san,
      localizedSan: move.localizedSan,
      color: move.color,
    })),
  };
}

/** La exportación nunca incluye claves: el contrato de ajustes no tiene ese campo. */
export function bundleHasNoSecrets(bundle: DataBundle): boolean {
  const serialized = JSON.stringify(bundle);
  return !/api[-_]?key|authorization|bearer|secret/i.test(serialized);
}
