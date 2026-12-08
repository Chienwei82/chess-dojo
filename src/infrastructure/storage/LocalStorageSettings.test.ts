import { describe, expect, it } from 'vitest';
import { DEFAULT_AUDIO_SETTINGS } from '../../config/audio';
import type { SimpleSettings } from '../../domain/ports/StoragePort';
import { LocalStorageSettings } from './LocalStorageSettings';

class MemoryStorage implements Storage {
  private readonly data = new Map<string, string>();

  get length(): number {
    return this.data.size;
  }

  clear(): void {
    this.data.clear();
  }

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

const defaults: SimpleSettings = {
  level: 10,
  mode: 'manual',
  quality: 'high',
  studyMode: false,
  reducedMotion: false,
  ...DEFAULT_AUDIO_SETTINGS,
};

describe('ajustes persistidos', () => {
  it('guarda y recupera el interruptor y el volumen de música y los efectos', () => {
    const storage = new MemoryStorage();
    const settings = new LocalStorageSettings(storage);
    settings.saveSettings({
      ...defaults,
      musicEnabled: true,
      musicVolume: 0.8,
      sfxEnabled: false,
    });
    expect(settings.loadSettings(defaults)).toMatchObject({
      musicEnabled: true,
      musicVolume: 0.8,
      sfxEnabled: false,
    });
  });

  it('mantiene la música apagada por defecto en ajustes antiguos', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      'chess-dojo:settings:v1',
      JSON.stringify({ level: 4, quality: 'low', studyMode: true, reducedMotion: true }),
    );
    expect(new LocalStorageSettings(storage).loadSettings(defaults)).toMatchObject({
      level: 4,
      quality: 'low',
      studyMode: true,
      reducedMotion: true,
      musicEnabled: false,
      musicVolume: DEFAULT_AUDIO_SETTINGS.musicVolume,
      sfxEnabled: true,
      mode: 'manual',
    });
  });

  it('persiste el modo de entrenamiento y permite borrar los ajustes', () => {
    const storage = new MemoryStorage();
    const settings = new LocalStorageSettings(storage);
    settings.saveSettings({ ...defaults, mode: 'ladder', level: 25 });
    expect(settings.loadSettings(defaults)).toMatchObject({ mode: 'ladder', level: 21 });
    settings.clearSettings();
    expect(settings.loadSettings(defaults)).toEqual(defaults);
  });

  it('acota volúmenes fuera de rango y descarta JSON inválido', () => {
    const storage = new MemoryStorage();
    const settings = new LocalStorageSettings(storage);
    settings.saveSettings({ ...defaults, musicVolume: 4 });
    expect(settings.loadSettings(defaults).musicVolume).toBe(1);

    storage.setItem('chess-dojo:settings:v1', JSON.stringify({ musicVolume: -3 }));
    expect(settings.loadSettings(defaults).musicVolume).toBe(0);

    storage.setItem('chess-dojo:settings:v1', '{no-es-json');
    expect(settings.loadSettings(defaults)).toEqual(defaults);
  });
});
