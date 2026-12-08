import type { RenderQuality } from './ports/StoragePort';

export interface QualityProfile {
  pixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  outlines: boolean;
  bloom: boolean;
  petals: number;
}

export function qualityProfile(
  quality: RenderQuality,
  mobile: boolean,
  devicePixelRatio: number,
): QualityProfile {
  const cap = mobile ? 1.5 : 2;
  const pixelRatio =
    quality === 'low'
      ? 1
      : Math.min(Math.max(devicePixelRatio, 1), quality === 'medium' ? 1.5 : cap);
  return {
    pixelRatio,
    shadows: quality !== 'low',
    shadowMapSize: quality === 'high' ? 1024 : 512,
    outlines: quality !== 'low',
    bloom: quality === 'high',
    petals: quality === 'high' ? 36 : quality === 'medium' ? 20 : 0,
  };
}

export function automaticQuality(mobile: boolean, hardwareConcurrency: number): RenderQuality {
  if (mobile && hardwareConcurrency > 0 && hardwareConcurrency <= 4) return 'low';
  return mobile ? 'medium' : 'high';
}
