import type { AudioSettings } from '../audio';

export type RenderQuality = 'low' | 'medium' | 'high';

export interface SimpleSettings extends AudioSettings {
  level: number;
  quality: RenderQuality;
  studyMode: boolean;
  reducedMotion: boolean;
}

export interface StoragePort {
  loadSettings(defaults: SimpleSettings): SimpleSettings;
  saveSettings(settings: SimpleSettings): void;
}
