import { z } from 'zod';
import { DEFAULT_AI_SETTINGS } from '../config/ai';
import type { LadderProgress } from '../domain/ladder';
import type { AiSettings } from '../domain/llm';
import { DATA_BUNDLE_FORMAT, DATA_BUNDLE_VERSION } from '../domain/persistence';
import type { DataBundle } from '../domain/persistence';
import type { ArchivePort } from '../domain/ports/ArchivePort';
import type { SimpleSettings, StoragePort } from '../domain/ports/StoragePort';

export interface AiSettingsStore {
  load(): AiSettings;
  save(settings: AiSettings): void;
  clear(): void;
}

export interface SecretStore {
  forget(): void;
}

export interface DataTransferDependencies {
  archive: ArchivePort;
  settings: StoragePort;
  aiSettings: AiSettingsStore;
  keys: SecretStore;
}

export type DataBundleErrorKind = 'invalidJson' | 'invalidShape' | 'unsupportedVersion';

export class DataBundleError extends Error {
  constructor(readonly kind: DataBundleErrorKind) {
    super(kind);
    this.name = 'DataBundleError';
  }
}

const squareSchema = z.string().regex(/^[a-h][1-8]$/);
const uciSchema = z.string().regex(/^[a-h][1-8][a-h][1-8][nbrq]?$/);
const scoreSchema = z.union([
  z.object({ type: z.literal('cp'), value: z.number() }),
  z.object({ type: z.literal('mate'), value: z.number() }),
]);
const moveSchema = z.object({
  from: squareSchema,
  to: squareSchema,
  promotion: z.enum(['n', 'b', 'r', 'q']).optional(),
  uci: uciSchema,
  san: z.string(),
  localizedSan: z.string(),
  color: z.enum(['w', 'b']),
});
const usageSchema = z.object({
  inputTokens: z.number().nonnegative(),
  outputTokens: z.number().nonnegative(),
});
const assessmentSchema = z.object({
  category: z.enum(['best', 'good', 'inaccuracy', 'mistake', 'blunder']),
  beforeWinProbability: z.number(),
  afterWinProbability: z.number(),
  lossPercentage: z.number(),
});
const reviewedMoveSchema = z.object({
  ply: z.number().int().positive(),
  move: moveSchema,
  scoreBefore: scoreSchema,
  scoreAfter: scoreSchema,
  assessment: assessmentSchema,
});
const gameReviewSchema = z.object({
  version: z.literal(1),
  id: z.string().min(1),
  createdAt: z.string(),
  level: z.number().int(),
  startFen: z.string(),
  moves: z.array(reviewedMoveSchema),
  accuracy: z.number(),
  critical: z.array(
    z.object({
      ply: z.number().int().positive(),
      move: moveSchema,
      category: z.enum(['best', 'good', 'inaccuracy', 'mistake', 'blunder']),
      lossPercentage: z.number(),
    }),
  ),
  summary: z.string().nullable(),
  summaryModel: z.string().nullable(),
  summaryIssue: z.string().nullable(),
  usage: usageSchema,
});
const storedGameSchema = z.object({
  id: z.string().min(1),
  createdAt: z.string(),
  finishedAt: z.string(),
  level: z.number().int(),
  mode: z.enum(['manual', 'ladder']),
  startFen: z.string(),
  finalFen: z.string(),
  pgn: z.string(),
  outcome: z.enum(['win', 'loss', 'draw']),
  history: z.array(moveSchema),
});
const ladderSchema = z.object({
  version: z.literal(1),
  currentLevel: z.number().int(),
  records: z.array(
    z.object({
      levelId: z.number().int(),
      played: z.number().int().nonnegative(),
      wins: z.number().int().nonnegative(),
      losses: z.number().int().nonnegative(),
      draws: z.number().int().nonnegative(),
    }),
  ),
  updatedAt: z.string(),
});
const settingsSchema = z.object({
  level: z.number().int(),
  quality: z.enum(['low', 'medium', 'high']),
  studyMode: z.boolean(),
  reducedMotion: z.boolean(),
  mode: z.enum(['manual', 'ladder']).default('manual'),
  musicEnabled: z.boolean().default(false),
  musicVolume: z.number().default(0.5),
  sfxEnabled: z.boolean().default(true),
});
const aiSettingsSchema = z.object({
  provider: z.enum(['openai-compatible', 'anthropic']),
  baseUrl: z.string(),
  model: z.string(),
  reviewModel: z.string(),
  modelPresets: z.array(z.string()),
  inputPricePerMillion: z.number(),
  outputPricePerMillion: z.number(),
  coachFrequency: z.enum(['always', 'mistakes', 'onDemand']),
  explanationDepth: z.enum(['beginner', 'intermediate', 'advanced']),
  language: z.enum(['es', 'en']),
  notation: z.enum(['es', 'en']),
});
const bundleSchema = z.object({
  format: z.literal(DATA_BUNDLE_FORMAT),
  version: z.number().int().positive(),
  exportedAt: z.string(),
  settings: settingsSchema,
  aiSettings: aiSettingsSchema,
  games: z.array(storedGameSchema),
  reviews: z.array(gameReviewSchema),
  progress: ladderSchema,
});

/** Valida y migra un JSON exportado. Nunca acepta claves: el contrato no las contempla. */
export function parseDataBundle(text: string): DataBundle {
  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch {
    throw new DataBundleError('invalidJson');
  }
  const parsed = bundleSchema.safeParse(raw);
  if (!parsed.success) throw new DataBundleError('invalidShape');
  if (parsed.data.version > DATA_BUNDLE_VERSION) throw new DataBundleError('unsupportedVersion');
  return migrateBundle(parsed.data as DataBundle);
}

/** Punto único de migración del formato exportado (v1 es la primera versión). */
export function migrateBundle(bundle: DataBundle): DataBundle {
  return { ...bundle, version: DATA_BUNDLE_VERSION, format: DATA_BUNDLE_FORMAT };
}

export interface ExportInput {
  settings: SimpleSettings;
  aiSettings: AiSettings;
  progress: LadderProgress;
  now?: () => Date;
}

export async function exportDataBundle(
  dependencies: DataTransferDependencies,
  input: ExportInput,
): Promise<DataBundle> {
  const now = input.now ?? (() => new Date());
  const [games, reviews] = await Promise.all([
    dependencies.archive.listGames(500),
    dependencies.archive.listReviews(500),
  ]);
  return {
    format: DATA_BUNDLE_FORMAT,
    version: DATA_BUNDLE_VERSION,
    exportedAt: now().toISOString(),
    settings: input.settings,
    aiSettings: input.aiSettings,
    games,
    reviews,
    progress: input.progress,
  };
}

export interface ImportSummary {
  games: number;
  reviews: number;
}

export async function importDataBundle(
  text: string,
  dependencies: DataTransferDependencies,
): Promise<ImportSummary> {
  const bundle = parseDataBundle(text);
  await dependencies.archive.clearAll();
  for (const game of bundle.games) await dependencies.archive.saveGame(game);
  for (const review of bundle.reviews) await dependencies.archive.saveReview(review);
  await dependencies.archive.saveProgress(bundle.progress);
  dependencies.settings.saveSettings(bundle.settings);
  dependencies.aiSettings.save({ ...DEFAULT_AI_SETTINGS, ...bundle.aiSettings });
  return { games: bundle.games.length, reviews: bundle.reviews.length };
}

/** Borra partidas, revisiones, progreso, ajustes, ajustes de IA y la clave guardada. */
export async function deleteAllData(dependencies: DataTransferDependencies): Promise<void> {
  await dependencies.archive.clearAll();
  dependencies.settings.clearSettings();
  dependencies.aiSettings.clear();
  dependencies.keys.forget();
}
