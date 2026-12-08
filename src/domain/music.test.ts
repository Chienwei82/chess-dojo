import { describe, expect, it } from 'vitest';
import { MUSIC_PLAN } from '../config/audio';
import { SeededRandom } from '../infrastructure/random/SeededRandom';
import { MusicPlanner, PENTATONIC_MINOR } from './music';
import type { MusicStep } from './music';
import type { Random } from './ports/Random';

const planner = (seed: number): MusicPlanner =>
  new MusicPlanner(new SeededRandom(seed), MUSIC_PLAN);

const run = (instance: MusicPlanner, steps: number, tension: number | number[]): MusicStep[] => {
  const values = Array.isArray(tension) ? tension : Array.from({ length: steps }, () => tension);
  return Array.from({ length: steps }, (_, index) => instance.next(values[index] ?? 0));
};

const countVoice = (steps: MusicStep[], voice: string): number =>
  steps.reduce(
    (total, step) => total + step.notes.filter((note) => note.voice === voice).length,
    0,
  );

describe('planificador de música lo-fi', () => {
  it('es determinista con la misma semilla y cambia con otra', () => {
    const first = run(planner(7), 24, 0.5);
    const second = run(planner(7), 24, 0.5);
    const different = run(planner(8), 24, 0.5);
    expect(second).toEqual(first);
    expect(different).not.toEqual(first);
  });

  it('avanza en corcheas y solo cambia el acorde al inicio de cada dos compases', () => {
    const steps = run(planner(3), 40, 0.4);
    steps.forEach((step, index) => {
      expect(step.index).toBe(index);
      expect(step.startBeat).toBeCloseTo(index * 0.5, 5);
      expect(step.beats).toBeCloseTo(0.5, 5);
    });
    const padSteps = steps.filter((step) => step.notes.some((note) => note.voice === 'pad'));
    const stepsPerChord =
      MUSIC_PLAN.stepsPerBeat * MUSIC_PLAN.beatsPerBar * MUSIC_PLAN.barsPerChord;
    expect(padSteps.map((step) => step.index)).toEqual([0, stepsPerChord, stepsPerChord * 2]);
  });

  it('mantiene la melodía en la escala pentatónica y la armonía en la progresión', () => {
    const steps = run(planner(11), 64, 0.6);
    const lead = steps.flatMap((step) => step.notes.filter((note) => note.voice === 'lead'));
    expect(lead.length).toBeGreaterThan(0);
    for (const note of lead) {
      const offset = (((note.midi - MUSIC_PLAN.rootMidi - 12) % 12) + 12) % 12;
      expect(PENTATONIC_MINOR).toContain(offset);
    }
    const bass = steps.flatMap((step) => step.notes.filter((note) => note.voice === 'bass'));
    expect(bass.length).toBeGreaterThan(0);
    for (const note of bass) {
      const offset = note.midi - MUSIC_PLAN.rootMidi;
      expect(MUSIC_PLAN.progression).toContain(offset);
    }
  });

  it('solo añade percusión suave con tensión alta', () => {
    const calm = run(planner(5), 96, 0.2);
    expect(countVoice(calm, 'percussion')).toBe(0);

    const tense = run(planner(5), 96, 0.92);
    const hits = tense.flatMap((step) => step.notes.filter((note) => note.voice === 'percussion'));
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((note) => note.gain > 0 && note.gain < 0.2)).toBe(true);

    const threshold = run(planner(5), 96, MUSIC_PLAN.percussionThreshold - 0.01);
    expect(countVoice(threshold, 'percussion')).toBe(0);
  });

  it('aumenta la densidad melódica con la tensión usando el mismo flujo aleatorio', () => {
    const calm = run(planner(13), 64, 0.1);
    const tense = run(planner(13), 64, 0.9);
    expect(countVoice(tense, 'lead')).toBeGreaterThan(countVoice(calm, 'lead'));
    expect(tense[0]?.tension).toBeCloseTo(0.9, 5);
    expect(calm[0]?.tension).toBeCloseTo(0.1, 5);
  });

  it('acota la tensión recibida y tolera un RNG degenerado', () => {
    const flat: Random = { next: () => 0 };
    const instance = new MusicPlanner(flat, MUSIC_PLAN);
    const high = instance.next(5);
    const low = instance.next(-3);
    expect(high.tension).toBe(1);
    expect(low.tension).toBe(0);
    expect(low.notes.every((note) => Number.isFinite(note.midi) && note.gain > 0)).toBe(true);
  });
});
