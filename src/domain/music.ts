import type { Random } from './ports/Random';
import { clamp01 } from './tension';

/** Escala pentatónica menor: tónica, tercera menor, cuarta, quinta y séptima menor. */
export const PENTATONIC_MINOR: readonly number[] = [0, 3, 5, 7, 10];

/** Progresión lo-fi i – VI – III – VII en semitonos relativos a la tónica. */
export const LO_FI_PROGRESSION: readonly number[] = [0, -4, 3, -2];

export type MusicVoice = 'lead' | 'bass' | 'pad' | 'percussion';

export interface MusicNote {
  midi: number;
  beats: number;
  gain: number;
  voice: MusicVoice;
}

export interface MusicStep {
  index: number;
  /** Posición en negras desde el inicio del plan; avanza de forma monótona. */
  startBeat: number;
  /** Duración del paso en negras. */
  beats: number;
  tension: number;
  notes: MusicNote[];
}

export interface MusicPlanOptions {
  bpm: number;
  /** MIDI de la tónica grave (por defecto A2 = 45). */
  rootMidi: number;
  scale: readonly number[];
  progression: readonly number[];
  /** Pasos por negra: 2 genera corcheas. */
  stepsPerBeat: number;
  beatsPerBar: number;
  barsPerChord: number;
  /** Tensión mínima para que entre la percusión. */
  percussionThreshold: number;
}

const BASS_VELOCITY = 0.15;
const PAD_VELOCITY = 0.05;
const LEAD_MIN_VELOCITY = 0.07;
const LEAD_MAX_VELOCITY = 0.13;

/**
 * Planificador procedural determinista: cada paso consume el RNG inyectado en un orden
 * fijo, de modo que la misma semilla y la misma secuencia de tensiones producen la misma
 * música. No conoce Web Audio: solo describe notas.
 */
export class MusicPlanner {
  private step = 0;
  private degree = 4;

  constructor(
    private readonly random: Random,
    private readonly options: MusicPlanOptions,
  ) {}

  get optionsSnapshot(): MusicPlanOptions {
    return this.options;
  }

  next(tension: number): MusicStep {
    const level = clamp01(tension);
    const { stepsPerBeat, beatsPerBar, barsPerChord, scale, progression, rootMidi } = this.options;
    const beatsPerStep = 1 / stepsPerBeat;
    const index = this.step;
    this.step += 1;

    // Siempre en el mismo orden: la secuencia depende solo de la semilla y de la tensión.
    const bassRoll = this.random.next();
    const melodyRoll = this.random.next();
    const pitchRoll = this.random.next();
    const lengthRoll = this.random.next();
    const percussionRoll = this.random.next();

    const stepsPerBar = stepsPerBeat * beatsPerBar;
    const bar = Math.floor(index / stepsPerBar);
    const stepInBar = index % stepsPerBar;
    const chordIndex = progressionsIndex(
      Math.floor(bar / Math.max(1, barsPerChord)),
      progression.length,
    );
    const chordRoot = progression[chordIndex] ?? 0;
    const notes: MusicNote[] = [];

    if (stepInBar === 0 && bar % Math.max(1, barsPerChord) === 0) {
      const padBeats = beatsPerBar * Math.max(1, barsPerChord) * 0.96;
      for (const interval of [0, 7, 15]) {
        notes.push({
          midi: rootMidi + chordRoot + interval,
          beats: padBeats,
          gain: PAD_VELOCITY,
          voice: 'pad',
        });
      }
    }

    const halfBar = stepsPerBar / 2;
    const bassBeat = stepInBar === 0 || (stepInBar === halfBar && bassRoll < 0.75);
    if (bassBeat) {
      notes.push({
        midi: rootMidi + chordRoot,
        beats: halfBar === stepInBar ? 1.5 : 2,
        gain: BASS_VELOCITY,
        voice: 'bass',
      });
    }

    const density = 0.3 + 0.5 * level;
    if (melodyRoll < density) {
      const move = Math.floor(pitchRoll * 5) - 2;
      const span = Math.max(1, scale.length);
      this.degree = Math.min(span * 2 - 1, Math.max(0, this.degree + move));
      const octave = Math.floor(this.degree / span);
      const semitone = scale[this.degree % span] ?? 0;
      notes.push({
        midi: rootMidi + 12 + octave * 12 + semitone,
        beats: lengthRoll < 0.55 ? 1 : 2,
        gain: LEAD_MIN_VELOCITY + (LEAD_MAX_VELOCITY - LEAD_MIN_VELOCITY) * level,
        voice: 'lead',
      });
    }

    const percussionChance =
      level >= this.options.percussionThreshold
        ? ((level - this.options.percussionThreshold) /
            Math.max(0.0001, 1 - this.options.percussionThreshold)) *
          0.9
        : 0;
    if (percussionChance > 0 && percussionRoll < percussionChance && stepInBar % 2 === 1) {
      notes.push({
        midi: 0,
        beats: 0.25,
        gain: 0.05 + 0.06 * level,
        voice: 'percussion',
      });
    }

    return {
      index,
      startBeat: index * beatsPerStep,
      beats: beatsPerStep,
      tension: level,
      notes,
    };
  }
}

function progressionsIndex(value: number, length: number): number {
  if (length <= 0) return 0;
  return ((value % length) + length) % length;
}
