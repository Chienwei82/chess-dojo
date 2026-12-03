import type { RenderQuality } from '../../domain/ports/StoragePort';

export function isMobileDevice(): boolean {
  return window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768;
}

export function detectDefaultQuality(): RenderQuality {
  return isMobileDevice() ? 'medium' : 'high';
}
