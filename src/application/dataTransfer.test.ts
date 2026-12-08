import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_AI_SETTINGS } from '../config/ai';
import { DEFAULT_AUDIO_SETTINGS } from '../config/audio';
import { emptyLadder } from '../domain/ladder';
import type { AiSettings } from '../domain/llm';
import { DATA_BUNDLE_FORMAT, DATA_BUNDLE_VERSION, bundleHasNoSecrets } from '../domain/persistence';
import type { StoredGame } from '../domain/persistence';
import type { SimpleSettings } from '../domain/ports/StoragePort';
import type { GameReview } from '../domain/review';
import { MemoryArchive } from '../infrastructure/storage/MemoryArchive';
import { ChessJsRules } from '../infrastructure/rules/ChessJsRules';
import {
  DataBundleError,
  deleteAllData,
  exportDataBundle,
  importDataBundle,
  parseDataBundle,
} from './dataTransfer';
import type { DataTransferDependencies } from './dataTransfer';
import { toStoredGame } from '../domain/persistence';

const settings: SimpleSettings = {
  level: 10,
  mode: 'ladder',
  quality: 'medium',
  studyMode: false,
  reducedMotion: false,
  ...DEFAULT_AUDIO_SETTINGS,
};

const aiSettings: AiSettings = { ...DEFAULT_AI_SETTINGS, model: 'modelo-libre' };

const game = (): StoredGame => {
  const rules = new ChessJsRules();
  rules.playMove({ from: 'e2', to: 'e4' });
  rules.playMove({ from: 'e7', to: 'e5' });
  return toStoredGame({
    id: 'game-1',
    createdAt: '2026-12-08T10:00:00.000Z',
    finishedAt: '2026-12-08T10:05:00.000Z',
    level: 10,
    mode: 'ladder',
    startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    game: rules.getSnapshot(),
    outcome: 'win',
  });
};

const review = (): GameReview => ({
  version: 1,
  id: 'game-1',
  createdAt: '2026-12-08T10:06:00.000Z',
  level: 10,
  startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  moves: [],
  accuracy: 88.5,
  critical: [],
  summary: 'Resumen',
  summaryModel: 'modelo-libre',
  summaryIssue: null,
  usage: { inputTokens: 10, outputTokens: 5 },
});

const createDependencies = () => {
  const savedSettings: SimpleSettings[] = [];
  const savedAi: AiSettings[] = [];
  const clearSettings = vi.fn();
  const clearAi = vi.fn();
  const forget = vi.fn();
  const dependencies: DataTransferDependencies = {
    archive: new MemoryArchive(),
    settings: {
      loadSettings: (defaults: SimpleSettings) => defaults,
      saveSettings: (value: SimpleSettings) => savedSettings.push(value),
      clearSettings,
    },
    aiSettings: {
      load: () => ({ ...DEFAULT_AI_SETTINGS }),
      save: (value: AiSettings) => savedAi.push(value),
      clear: clearAi,
    },
    keys: { forget },
  };
  return { dependencies, savedSettings, savedAi, clearSettings, clearAi, forget };
};

describe('exportación e importación de datos', () => {
  it('genera un JSON versionado sin claves y lo vuelve a leer', async () => {
    const { dependencies } = createDependencies();
    await dependencies.archive.saveGame(game());
    await dependencies.archive.saveReview(review());
    await dependencies.archive.saveProgress(emptyLadder(12, '2026-12-08T10:00:00.000Z'));

    const bundle = await exportDataBundle(dependencies, {
      settings,
      aiSettings,
      progress: emptyLadder(12, '2026-12-08T10:00:00.000Z'),
      now: () => new Date('2026-12-08T11:00:00.000Z'),
    });
    expect(bundle).toMatchObject({
      format: DATA_BUNDLE_FORMAT,
      version: DATA_BUNDLE_VERSION,
      exportedAt: '2026-12-08T11:00:00.000Z',
    });
    expect(bundle.games).toHaveLength(1);
    expect(bundle.reviews).toHaveLength(1);
    expect(bundleHasNoSecrets(bundle)).toBe(true);
    expect(JSON.stringify(bundle)).not.toMatch(/apiKey|authorization/i);

    const parsed = parseDataBundle(JSON.stringify(bundle));
    expect(parsed.settings.mode).toBe('ladder');
    expect(parsed.games[0]?.history.map((move) => move.uci)).toEqual(['e2e4', 'e7e5']);
  });

  it('importa el paquete reemplazando el archivo y los ajustes', async () => {
    const { dependencies, savedSettings, savedAi } = createDependencies();
    await dependencies.archive.saveGame({ ...game(), id: 'vieja' });
    const bundle = await exportDataBundle(dependencies, {
      settings,
      aiSettings,
      progress: emptyLadder(14, '2026-12-08T10:00:00.000Z'),
    });
    bundle.games = [game()];

    const summary = await importDataBundle(JSON.stringify(bundle), dependencies);
    expect(summary).toEqual({ games: 1, reviews: 0 });
    const games = await dependencies.archive.listGames(10);
    expect(games.map((item) => item.id)).toEqual(['game-1']);
    expect((await dependencies.archive.loadProgress())?.currentLevel).toBe(14);
    expect(savedSettings[0]?.mode).toBe('ladder');
    expect(savedAi[0]?.model).toBe('modelo-libre');
  });

  it('rechaza JSON roto, formas inválidas y versiones futuras', () => {
    expect(() => parseDataBundle('{no-json')).toThrow(DataBundleError);
    expect(() => parseDataBundle('{}')).toThrow(DataBundleError);
    const future = {
      format: DATA_BUNDLE_FORMAT,
      version: DATA_BUNDLE_VERSION + 1,
      exportedAt: '2026-12-08T10:00:00.000Z',
      settings,
      aiSettings,
      games: [],
      reviews: [],
      progress: emptyLadder(1),
    };
    expect(() => parseDataBundle(JSON.stringify(future))).toThrow(DataBundleError);
    try {
      parseDataBundle(JSON.stringify(future));
    } catch (error) {
      expect((error as DataBundleError).kind).toBe('unsupportedVersion');
    }
  });

  it('borra partidas, revisiones, progreso, ajustes y la clave', async () => {
    const { dependencies, clearSettings, clearAi, forget } = createDependencies();
    await dependencies.archive.saveGame(game());
    await dependencies.archive.saveReview(review());
    await dependencies.archive.saveProgress(emptyLadder(8));

    await deleteAllData(dependencies);
    expect(await dependencies.archive.listGames(10)).toEqual([]);
    expect(await dependencies.archive.listReviews(10)).toEqual([]);
    expect(await dependencies.archive.loadProgress()).toBeNull();
    expect(clearSettings).toHaveBeenCalled();
    expect(clearAi).toHaveBeenCalled();
    expect(forget).toHaveBeenCalled();
  });
});
