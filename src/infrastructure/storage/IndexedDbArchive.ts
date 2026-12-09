import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';
import type { LadderProgress } from '../../domain/ladder';
import type { ArchivePort } from '../../domain/ports/ArchivePort';
import type { StoredGame } from '../../domain/persistence';
import type { GameReview } from '../../domain/review';
import {
  applyMigrations,
  DATABASE_NAME,
  DATABASE_VERSION,
  GAMES_STORE,
  META_STORE,
  PROGRESS_KEY,
  PROGRESS_STORE,
  REVIEWS_STORE,
} from './idbMigrations';

interface DojoSchema extends DBSchema {
  games: {
    key: string;
    value: StoredGame;
    indexes: { finishedAt: string; level: number };
  };
  reviews: {
    key: string;
    value: GameReview;
    indexes: { createdAt: string };
  };
  progress: {
    key: string;
    value: { id: string; progress: LadderProgress };
  };
  meta: {
    key: string;
    value: { key: string; schemaVersion: number };
  };
}

export class IndexedDbArchive implements ArchivePort {
  private database: Promise<IDBPDatabase<DojoSchema>> | null = null;

  private open(): Promise<IDBPDatabase<DojoSchema>> {
    this.database ??= this.openDatabase();
    return this.database;
  }

  /**
   * Si la apertura falla (modo privado, versión futura, base bloqueada) el error no se cachea:
   * la siguiente llamada vuelve a intentarlo en lugar de dejar la sesión sin persistencia.
   */
  private openDatabase(): Promise<IDBPDatabase<DojoSchema>> {
    const opening = openDB<DojoSchema>(DATABASE_NAME, DATABASE_VERSION, {
      upgrade: (db, oldVersion, _newVersion, transaction) => {
        applyMigrations(db, oldVersion, transaction);
      },
    }).then(async (db) => {
      await db.put(META_STORE, { key: 'schemaVersion', schemaVersion: DATABASE_VERSION });
      return db;
    });
    void opening.catch(() => {
      if (this.database === opening) this.database = null;
    });
    return opening;
  }

  async saveGame(game: StoredGame): Promise<void> {
    const db = await this.open();
    await db.put(GAMES_STORE, game);
  }

  async listGames(limit: number): Promise<StoredGame[]> {
    const db = await this.open();
    const games = await db.getAll(GAMES_STORE);
    return games.sort((a, b) => b.finishedAt.localeCompare(a.finishedAt)).slice(0, limit);
  }

  async deleteGame(id: string): Promise<void> {
    const db = await this.open();
    await db.delete(GAMES_STORE, id);
  }

  async saveReview(review: GameReview): Promise<void> {
    const db = await this.open();
    await db.put(REVIEWS_STORE, review);
  }

  async getReview(gameId: string): Promise<GameReview | null> {
    const db = await this.open();
    return (await db.get(REVIEWS_STORE, gameId)) ?? null;
  }

  async listReviews(limit: number): Promise<GameReview[]> {
    const db = await this.open();
    const reviews = await db.getAll(REVIEWS_STORE);
    return reviews.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  }

  async loadProgress(): Promise<LadderProgress | null> {
    const db = await this.open();
    const entry = await db.get(PROGRESS_STORE, PROGRESS_KEY);
    return entry?.progress ?? null;
  }

  async saveProgress(progress: LadderProgress): Promise<void> {
    const db = await this.open();
    await db.put(PROGRESS_STORE, { id: PROGRESS_KEY, progress });
  }

  async clearAll(): Promise<void> {
    const db = await this.open();
    await Promise.all([db.clear(GAMES_STORE), db.clear(REVIEWS_STORE), db.clear(PROGRESS_STORE)]);
  }
}
