import type { AudioSettings } from '../audio';
import type { TrainingMode } from '../ladder';

export type RenderQuality = 'low' | 'medium' | 'high';

export interface SimpleSettings extends AudioSettings {
  level: number;
  quality: RenderQuality;
  studyMode: boolean;
  reducedMotion: boolean;
  mode: TrainingMode;
}

/**
 * Ajustes simples (localStorage). Las partidas, revisiones y el progreso de la escalera viven en
 * `ArchivePort` (IndexedDB); este puerto se mantiene síncrono y pequeño.
 */
export interface StoragePort {
  loadSettings(defaults: SimpleSettings): SimpleSettings;
  saveSettings(settings: SimpleSettings): void;
  clearSettings(): void;
}
