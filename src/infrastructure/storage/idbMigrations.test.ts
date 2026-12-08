import { describe, expect, it } from 'vitest';
import {
  DATABASE_VERSION,
  GAMES_STORE,
  META_STORE,
  PROGRESS_STORE,
  REVIEWS_STORE,
  applyMigrations,
} from './idbMigrations';
import type { UpgradeDatabase, UpgradeStore } from './idbMigrations';

class FakeStore implements UpgradeStore {
  readonly indexes: string[] = [];

  createIndex(name: string): this {
    this.indexes.push(name);
    return this;
  }
}

class FakeDatabase implements UpgradeDatabase {
  readonly stores = new Map<string, FakeStore>();
  readonly transactions: string[] = [];
  readonly objectStoreNames = { contains: (name: string): boolean => this.stores.has(name) };

  createObjectStore(name: string): FakeStore {
    const store = new FakeStore();
    this.stores.set(name, store);
    return store;
  }

  transaction(name: string): { objectStore: (store: string) => FakeStore } {
    this.transactions.push(name);
    return {
      objectStore: (store: string) => {
        const found = this.stores.get(store);
        if (!found) throw new Error(`Almacén inexistente: ${store}`);
        return found;
      },
    };
  }
}

describe('migraciones de IndexedDB', () => {
  it('crea los almacenes y el índice de partidas al abrir una base nueva', () => {
    const db = new FakeDatabase();
    applyMigrations(db, 0);
    expect([...db.stores.keys()].sort()).toEqual(
      [GAMES_STORE, REVIEWS_STORE, PROGRESS_STORE, META_STORE].sort(),
    );
    expect(db.stores.get(GAMES_STORE)?.indexes).toEqual(['finishedAt', 'level']);
    expect(db.stores.get(REVIEWS_STORE)?.indexes).toEqual(['createdAt']);
    expect(db.stores.get(PROGRESS_STORE)?.indexes).toEqual([]);
  });

  it('actualiza de v1 a v2 sin borrar datos, solo añadiendo el índice por nivel', () => {
    const db = new FakeDatabase();
    const games = db.createObjectStore(GAMES_STORE);
    games.createIndex('finishedAt');
    db.createObjectStore(REVIEWS_STORE);
    db.createObjectStore(PROGRESS_STORE);
    db.createObjectStore(META_STORE);

    applyMigrations(db, 1);
    expect(db.stores.size).toBe(4);
    expect(games.indexes).toEqual(['finishedAt', 'level']);
    expect(db.transactions).toEqual([GAMES_STORE]);
  });

  it('no toca nada si la base ya está en la versión del código', () => {
    const db = new FakeDatabase();
    applyMigrations(db, 0);
    db.transactions.length = 0;
    applyMigrations(db, DATABASE_VERSION);
    expect(db.transactions).toEqual([]);
    expect(db.stores.get(GAMES_STORE)?.indexes).toEqual(['finishedAt', 'level']);
  });
});
