import type { LadderProgress } from '../../domain/ladder';
import type { ArchivePort } from '../../domain/ports/ArchivePort';
import type { StoredGame } from '../../domain/persistence';
import type { GameReview } from '../../domain/review';

/**
 * Archivo en memoria. Es el respaldo cuando el navegador bloquea IndexedDB (modo privado) y el
 * doble que usan las pruebas de aplicación.
 */
export class MemoryArchive implements ArchivePort {
  private games = new Map<string, StoredGame>();
  private reviews = new Map<string, GameReview>();
  private progress: LadderProgress | null = null;

  saveGame(game: StoredGame): Promise<void> {
    this.games.set(game.id, game);
    return Promise.resolve();
  }

  listGames(limit: number): Promise<StoredGame[]> {
    return Promise.resolve(
      [...this.games.values()]
        .sort((a, b) => b.finishedAt.localeCompare(a.finishedAt))
        .slice(0, limit),
    );
  }

  deleteGame(id: string): Promise<void> {
    this.games.delete(id);
    this.reviews.delete(id);
    return Promise.resolve();
  }

  saveReview(review: GameReview): Promise<void> {
    this.reviews.set(review.id, review);
    return Promise.resolve();
  }

  getReview(gameId: string): Promise<GameReview | null> {
    return Promise.resolve(this.reviews.get(gameId) ?? null);
  }

  listReviews(limit: number): Promise<GameReview[]> {
    return Promise.resolve(
      [...this.reviews.values()]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit),
    );
  }

  loadProgress(): Promise<LadderProgress | null> {
    return Promise.resolve(this.progress);
  }

  saveProgress(progress: LadderProgress): Promise<void> {
    this.progress = progress;
    return Promise.resolve();
  }

  clearAll(): Promise<void> {
    this.games.clear();
    this.reviews.clear();
    this.progress = null;
    return Promise.resolve();
  }
}
