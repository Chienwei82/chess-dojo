export const DATABASE_NAME = 'chess-dojo';
export const DATABASE_VERSION = 2;

export const GAMES_STORE = 'games';
export const REVIEWS_STORE = 'reviews';
export const PROGRESS_STORE = 'progress';
export const META_STORE = 'meta';
export const PROGRESS_KEY = 'ladder';

/**
 * Contrato mínimo de `IDBDatabase` que necesita la migración. Se declara así para poder probar la
 * cadena de migraciones sin IndexedDB real (Vitest corre en Node).
 */
export interface UpgradeStore {
  createIndex(name: string, keyPath: string, options?: { unique?: boolean }): unknown;
}

/** La transacción `versionchange` que IndexedDB pasa al abrir la base en modo actualización. */
export interface UpgradeTransaction {
  objectStore(name: string): UpgradeStore;
}

export interface UpgradeDatabase {
  objectStoreNames: { contains(name: string): boolean };
  createObjectStore(name: string, options: { keyPath: string }): UpgradeStore;
}

/**
 * Migraciones aditivas y ordenadas:
 * - v1: crea los almacenes de partidas, revisiones, progreso y metadatos.
 * - v2: añade el índice `level` en partidas para el historial de la escalera.
 *
 * Los índices se crean a través de la transacción `versionchange` recibida en `upgrade`:
 * `IDBDatabase.transaction()` lanza `InvalidStateError` mientras esa transacción está viva.
 *
 * Nunca se borran datos existentes: una base abierta con una versión anterior se completa y, si la
 * versión guardada es más nueva que la del código, el adaptador cierra la base y usa memoria.
 */
export function applyMigrations(
  db: UpgradeDatabase,
  oldVersion: number,
  transaction: UpgradeTransaction,
): void {
  if (oldVersion < 1) {
    const games = db.createObjectStore(GAMES_STORE, { keyPath: 'id' });
    games.createIndex('finishedAt', 'finishedAt');
    const reviews = db.createObjectStore(REVIEWS_STORE, { keyPath: 'id' });
    reviews.createIndex('createdAt', 'createdAt');
    db.createObjectStore(PROGRESS_STORE, { keyPath: 'id' });
    db.createObjectStore(META_STORE, { keyPath: 'key' });
  }
  if (oldVersion < 2 && db.objectStoreNames.contains(GAMES_STORE)) {
    transaction.objectStore(GAMES_STORE).createIndex('level', 'level');
  }
}
