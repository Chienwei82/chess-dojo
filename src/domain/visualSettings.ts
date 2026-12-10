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

const QUALITY_RANK: Record<RenderQuality, number> = { low: 0, medium: 1, high: 2 };

function lowerQuality(quality: RenderQuality): RenderQuality | null {
  if (quality === 'high') return 'medium';
  if (quality === 'medium') return 'low';
  return null;
}

function higherQuality(quality: RenderQuality): RenderQuality | null {
  if (quality === 'low') return 'medium';
  if (quality === 'medium') return 'high';
  return null;
}

/**
 * Ajusta la calidad efectiva del render según el tiempo de frame, sin superar nunca la calidad
 * elegida por el usuario. La degradación es rápida (1,5 s de frames lentos) y la recuperación
 * lenta (6 s de frames holgados) para evitar oscilaciones entre perfiles.
 */
export class QualityGovernor {
  private ceiling: RenderQuality;
  private effective: RenderQuality;
  private slowMs = 0;
  private fastMs = 0;

  constructor(quality: RenderQuality) {
    this.ceiling = quality;
    this.effective = quality;
  }

  get quality(): RenderQuality {
    return this.effective;
  }

  reset(quality: RenderQuality): void {
    this.ceiling = quality;
    this.effective = quality;
    this.clearSamples();
  }

  /** Devuelve el nuevo perfil si la muestra provoca un cambio; `null` si no hay cambio. */
  sample(frameMs: number): RenderQuality | null {
    // Ignora valores inválidos y pausas largas (pestaña oculta, depuración o cambio de pestaña).
    if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 250) return null;
    if (frameMs > 26) {
      this.slowMs += frameMs;
      this.fastMs = 0;
    } else if (frameMs < 20) {
      this.fastMs += frameMs;
      this.slowMs = Math.max(0, this.slowMs - frameMs);
    } else {
      this.slowMs = Math.max(0, this.slowMs - frameMs * 0.5);
      this.fastMs = 0;
    }
    if (this.effective === this.ceiling) this.fastMs = 0;

    const lower = lowerQuality(this.effective);
    if (lower && this.slowMs >= 1_500) {
      this.effective = lower;
      this.clearSamples();
      return lower;
    }

    const higher = higherQuality(this.effective);
    if (higher && this.fastMs >= 6_000 && QUALITY_RANK[higher] <= QUALITY_RANK[this.ceiling]) {
      this.effective = higher;
      this.clearSamples();
      return higher;
    }
    return null;
  }

  private clearSamples(): void {
    this.slowMs = 0;
    this.fastMs = 0;
  }
}
