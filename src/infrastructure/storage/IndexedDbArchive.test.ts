import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredGame } from '../../domain/persistence';
import { IndexedDbArchive } from './IndexedDbArchive';

const { openDB } = vi.hoisted(() => ({ openDB: vi.fn() }));

vi.mock('idb', () => ({ openDB }));

const game: StoredGame = {
  id: 'game-test',
  createdAt: '2026-12-09T10:00:00.000Z',
  finishedAt: '2026-12-09T10:05:00.000Z',
  level: 10,
  mode: 'manual',
  startFen: '8/8/8/8/8/8/8/K6k w - - 0 1',
  finalFen: '8/8/8/8/8/8/8/K6k w - - 0 1',
  pgn: '',
  outcome: 'draw',
  history: [],
};

function fakeDatabase() {
  return { put: vi.fn(() => Promise.resolve(undefined)) };
}

describe('IndexedDbArchive', () => {
  beforeEach(() => {
    openDB.mockReset();
  });

  it('reabre la base tras un fallo en lugar de cachear el rechazo', async () => {
    openDB.mockRejectedValueOnce(new Error('IndexedDB bloqueada'));
    const db = fakeDatabase();
    openDB.mockResolvedValueOnce(db);
    const archive = new IndexedDbArchive();

    await expect(archive.saveGame(game)).rejects.toThrow('IndexedDB bloqueada');
    await archive.saveGame(game);

    expect(openDB).toHaveBeenCalledTimes(2);
    expect(db.put).toHaveBeenCalledWith('meta', expect.objectContaining({ key: 'schemaVersion' }));
    expect(db.put).toHaveBeenCalledWith('games', game);
  });

  it('abre una sola vez cuando la base funciona', async () => {
    const db = fakeDatabase();
    openDB.mockResolvedValue(db);
    const archive = new IndexedDbArchive();

    await archive.saveGame(game);
    await archive.saveGame({ ...game, id: 'game-2' });

    expect(openDB).toHaveBeenCalledTimes(1);
    expect(db.put).toHaveBeenCalledTimes(3);
  });
});
