export type RenderQuality = 'low' | 'medium' | 'high';

export interface SimpleSettings {
  level: number;
  quality: RenderQuality;
}

export interface StoragePort {
  loadSettings(defaults: SimpleSettings): SimpleSettings;
  saveSettings(settings: SimpleSettings): void;
}
