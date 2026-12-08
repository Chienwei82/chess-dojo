import type { SfxName } from '../audio';

/**
 * Puerto de audio del juego. La implementación real usa Web Audio y no necesita
 * archivos de sonido: la música y los efectos se sintetizan por completo.
 */
export interface AudioEngine {
  /**
   * Crea o reanuda el contexto de audio. Debe invocarse desde un gesto del usuario
   * (toque o clic) para respetar la política de autoplay de iOS y Android.
   */
  unlock(): Promise<void>;
  /** Enciende o apaga la música; al encenderla delega en `unlock()` si hace falta. */
  setMusicEnabled(enabled: boolean): void;
  setSfxEnabled(enabled: boolean): void;
  /** Volumen maestro entre 0 y 1. */
  setVolume(volume: number): void;
  /** Tensión musical entre 0 y 1; la implementación la suaviza al aplicar rampas. */
  setTension(tension: number): void;
  /** Efecto puntual, con retardo opcional en segundos para sincronizarlo con la animación. */
  playSfx(name: SfxName, delaySeconds?: number): void;
  dispose(): void;
}
