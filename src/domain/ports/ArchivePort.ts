import type { LadderProgress } from '../ladder';
import type { StoredGame } from '../persistence';
import type { GameReview } from '../review';

/**
 * Archivo local de entrenamiento. Detrás de este puerto viven IndexedDB (navegador) y una
 * implementación en memoria (modo privado o navegadores que bloquean el almacenamiento).
 */
export interface ArchivePort {
  saveGame(game: StoredGame): Promise<void>;
  listGames(limit: number): Promise<StoredGame[]>;
  deleteGame(id: string): Promise<void>;
  saveReview(review: GameReview): Promise<void>;
  getReview(gameId: string): Promise<GameReview | null>;
  listReviews(limit: number): Promise<GameReview[]>;
  loadProgress(): Promise<LadderProgress | null>;
  saveProgress(progress: LadderProgress): Promise<void>;
  clearAll(): Promise<void>;
}
