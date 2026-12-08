import type { AudioSettings } from '../domain/audio';
import { LO_FI_PROGRESSION, PENTATONIC_MINOR } from '../domain/music';
import type { MusicPlanOptions } from '../domain/music';
import type { TensionConfig, TensionSmoothing } from '../domain/tension';

/** Pesos documentados del cálculo de tensión (0 a 1). */
export const TENSION_CONFIG: TensionConfig = {
  weights: {
    base: 0.08,
    swing: 0.55,
    check: 0.22,
    material: 0.1,
    phase: 0.12,
    gameOver: 0.22,
  },
  swingSaturation: 0.3,
  materialReference: 78,
  fullPhasePlies: 40,
};

export const TENSION_SMOOTHING: TensionSmoothing = { riseMs: 1_200, fallMs: 3_200 };

export const MUSIC_PLAN: MusicPlanOptions = {
  bpm: 68,
  rootMidi: 45,
  scale: PENTATONIC_MINOR,
  progression: LO_FI_PROGRESSION,
  stepsPerBeat: 2,
  beatsPerBar: 4,
  barsPerChord: 2,
  percussionThreshold: 0.55,
};

export const MUSIC_LEVEL = 0.5;
export const SFX_LEVEL = 0.8;
/** Cada cuánto se recalcula la tensión suavizada. */
export const AUDIO_TICK_MS = 400;
/** Ventana de anticipación del planificador de música, en segundos. */
export const MUSIC_LOOKAHEAD_SECONDS = 1.2;
export const MUSIC_SCHEDULER_MS = 250;
export const MUSIC_FADE_SECONDS = 0.8;

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  musicEnabled: false,
  musicVolume: 0.5,
  sfxEnabled: true,
};
