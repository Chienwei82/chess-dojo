import type { RenderQuality } from '../../domain/ports/StoragePort';
import { automaticQuality } from '../../domain/visualSettings';

export function isMobileDevice(): boolean {
  return window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768;
}

export function detectDefaultQuality(): RenderQuality {
  return automaticQuality(isMobileDevice(), navigator.hardwareConcurrency || 8);
}
