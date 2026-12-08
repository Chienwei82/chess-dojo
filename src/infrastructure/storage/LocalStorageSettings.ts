import { clampVolume } from '../../domain/audio';
import type { TrainingMode } from '../../domain/ladder';
import { clampLevel } from '../../domain/ladder';
import type { RenderQuality, SimpleSettings, StoragePort } from '../../domain/ports/StoragePort';

const STORAGE_KEY = 'chess-dojo:settings:v1';
const QUALITIES: RenderQuality[] = ['low', 'medium', 'high'];
const MODES: TrainingMode[] = ['manual', 'ladder'];

export class LocalStorageSettings implements StoragePort {
  constructor(private readonly storage: Storage) {}

  loadSettings(defaults: SimpleSettings): SimpleSettings {
    try {
      const raw: unknown = JSON.parse(this.storage.getItem(STORAGE_KEY) ?? 'null');
      if (!raw || typeof raw !== 'object') return defaults;
      const value = raw as Partial<SimpleSettings>;
      return {
        level:
          typeof value.level === 'number' && Number.isInteger(value.level) && value.level >= 1
            ? clampLevel(value.level)
            : defaults.level,
        mode:
          typeof value.mode === 'string' && MODES.includes(value.mode) ? value.mode : defaults.mode,
        quality:
          typeof value.quality === 'string' && QUALITIES.includes(value.quality)
            ? value.quality
            : defaults.quality,
        studyMode: typeof value.studyMode === 'boolean' ? value.studyMode : defaults.studyMode,
        reducedMotion:
          typeof value.reducedMotion === 'boolean' ? value.reducedMotion : defaults.reducedMotion,
        musicEnabled:
          typeof value.musicEnabled === 'boolean' ? value.musicEnabled : defaults.musicEnabled,
        musicVolume:
          typeof value.musicVolume === 'number' && Number.isFinite(value.musicVolume)
            ? clampVolume(value.musicVolume)
            : defaults.musicVolume,
        sfxEnabled: typeof value.sfxEnabled === 'boolean' ? value.sfxEnabled : defaults.sfxEnabled,
      };
    } catch {
      return defaults;
    }
  }

  saveSettings(settings: SimpleSettings): void {
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Los ajustes siguen funcionando en memoria si el navegador bloquea localStorage.
    }
  }

  clearSettings(): void {
    try {
      this.storage.removeItem(STORAGE_KEY);
    } catch {
      // Sin datos que borrar si el almacenamiento está bloqueado.
    }
  }
}
