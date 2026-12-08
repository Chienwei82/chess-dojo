import {
  MUSIC_FADE_SECONDS,
  MUSIC_LEVEL,
  MUSIC_LOOKAHEAD_SECONDS,
  MUSIC_SCHEDULER_MS,
  SFX_LEVEL,
} from '../../config/audio';
import type { SfxName } from '../../domain/audio';
import { clampVolume } from '../../domain/audio';
import type { MusicNote, MusicPlanOptions, MusicStep } from '../../domain/music';
import { MusicPlanner } from '../../domain/music';
import type { AudioEngine } from '../../domain/ports/AudioEngine';
import type { Random } from '../../domain/ports/Random';
import { clamp01 } from '../../domain/tension';

type AudioContextConstructor = new (options?: AudioContextOptions) => AudioContext;

interface WebAudioGlobals {
  AudioContext?: AudioContextConstructor;
  webkitAudioContext?: AudioContextConstructor;
}

interface OscillatorVoice {
  type: OscillatorType;
  midi: number;
  startTime: number;
  duration: number;
  peak: number;
  attack: number;
  release: number;
  detune?: number;
}

interface NoiseVoice {
  startTime: number;
  duration: number;
  peak: number;
  frequency: number;
  q: number;
}

interface SfxTone {
  type: OscillatorType;
  midi: number;
  offset: number;
  duration: number;
  peak: number;
}

interface SfxRecipe {
  tones: SfxTone[];
  noises: NoiseVoice[];
}

const noise = (offset: number, duration: number, peak: number, frequency: number): NoiseVoice => ({
  startTime: offset,
  duration,
  peak,
  frequency,
  q: 0.9,
});

const SFX_RECIPES: Record<SfxName, SfxRecipe> = {
  move: {
    tones: [{ type: 'sine', midi: 74, offset: 0, duration: 0.09, peak: 0.16 }],
    noises: [],
  },
  capture: {
    tones: [{ type: 'triangle', midi: 48, offset: 0, duration: 0.14, peak: 0.18 }],
    noises: [noise(0, 0.14, 0.16, 1_400)],
  },
  check: {
    tones: [
      { type: 'triangle', midi: 84, offset: 0, duration: 0.07, peak: 0.12 },
      { type: 'triangle', midi: 88, offset: 0.09, duration: 0.09, peak: 0.1 },
    ],
    noises: [],
  },
  checkmate: {
    tones: [
      { type: 'triangle', midi: 79, offset: 0, duration: 0.16, peak: 0.13 },
      { type: 'triangle', midi: 74, offset: 0.16, duration: 0.16, peak: 0.12 },
      { type: 'triangle', midi: 71, offset: 0.32, duration: 0.18, peak: 0.11 },
      { type: 'sine', midi: 43, offset: 0.32, duration: 0.6, peak: 0.14 },
    ],
    noises: [],
  },
  promotion: {
    tones: [
      { type: 'triangle', midi: 72, offset: 0, duration: 0.08, peak: 0.11 },
      { type: 'triangle', midi: 76, offset: 0.08, duration: 0.08, peak: 0.11 },
      { type: 'triangle', midi: 79, offset: 0.16, duration: 0.08, peak: 0.12 },
      { type: 'triangle', midi: 84, offset: 0.24, duration: 0.16, peak: 0.13 },
    ],
    noises: [],
  },
  ui: {
    tones: [{ type: 'sine', midi: 84, offset: 0, duration: 0.05, peak: 0.09 }],
    noises: [],
  },
};

interface WebAudioEngineOptions {
  plan: MusicPlanOptions;
  random: Random;
  lookaheadSeconds?: number;
  schedulerMs?: number;
  fadeSeconds?: number;
}

/**
 * Adaptador de audio sin archivos: sintetiza música lo-fi y efectos con Web Audio.
 * El contexto se crea de forma perezosa en `unlock()`, que debe venir de un gesto del
 * usuario; el grafo termina en un compresor que evita saturación y clics.
 */
export class WebAudioEngine implements AudioEngine {
  private readonly planner: MusicPlanner;
  private readonly lookaheadSeconds: number;
  private readonly schedulerMs: number;
  private readonly fadeSeconds: number;
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private sfxBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private timer: number | null = null;
  private nextStepTime = 0;
  private tension = 0;
  private volume = 0.5;
  private musicEnabled = false;
  private sfxEnabled = true;
  private disposed = false;
  private gestureBound = false;
  private readonly onFirstGesture = (): void => {
    this.unbindGesture();
    void this.unlock();
  };
  private readonly onVisibilityChange = (): void => {
    if (typeof document === 'undefined') return;
    if (document.hidden) {
      this.stopScheduler();
      void this.context?.suspend().catch(() => undefined);
      return;
    }
    if (!this.context || this.context.state !== 'suspended') return;
    void this.context
      .resume()
      .then(() => {
        if (this.musicEnabled) this.startScheduler();
      })
      .catch(() => undefined);
  };

  constructor(options: WebAudioEngineOptions) {
    this.planner = new MusicPlanner(options.random, options.plan);
    this.lookaheadSeconds = options.lookaheadSeconds ?? MUSIC_LOOKAHEAD_SECONDS;
    this.schedulerMs = options.schedulerMs ?? MUSIC_SCHEDULER_MS;
    this.fadeSeconds = options.fadeSeconds ?? MUSIC_FADE_SECONDS;
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  async unlock(): Promise<void> {
    if (this.disposed) return;
    const context = this.ensureContext();
    if (!context) return;
    if (context.state === 'suspended') {
      try {
        await context.resume();
      } catch {
        // El navegador aún no acepta el gesto: se reintenta en el siguiente toque.
        this.bindGesture();
        return;
      }
    }
    this.playSilentPulse(context);
    this.unbindGesture();
    if (this.musicEnabled) this.startScheduler();
  }

  setMusicEnabled(enabled: boolean): void {
    if (this.disposed) return;
    this.musicEnabled = enabled;
    if (!enabled) {
      this.unbindGesture();
      this.stopScheduler();
      this.fadeMusic(0);
      return;
    }
    if (this.context?.state === 'running') {
      this.startScheduler();
      return;
    }
    // Preferencia restaurada sin contexto: el primer gesto lo crea o lo reanuda.
    this.bindGesture();
  }

  setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
    const context = this.context;
    const bus = this.sfxBus;
    if (!context || !bus) return;
    bus.gain.setTargetAtTime(enabled ? SFX_LEVEL : 0, context.currentTime, 0.05);
  }

  setVolume(volume: number): void {
    this.volume = clampVolume(volume);
    const context = this.context;
    const master = this.master;
    if (!context || !master) return;
    master.gain.setTargetAtTime(this.volume, context.currentTime, 0.05);
  }

  setTension(tension: number): void {
    this.tension = clamp01(tension);
    const context = this.context;
    const filter = this.musicFilter;
    if (!context || !filter) return;
    filter.frequency.setTargetAtTime(
      900 + 1_500 * this.tension,
      context.currentTime,
      this.fadeSeconds,
    );
  }

  playSfx(name: SfxName, delaySeconds = 0): void {
    if (!this.sfxEnabled) return;
    const context = this.context;
    const bus = this.sfxBus;
    if (!context || !bus || context.state !== 'running') return;
    const recipe = SFX_RECIPES[name];
    const start = context.currentTime + 0.02 + Math.max(0, delaySeconds);
    for (const tone of recipe.tones) {
      this.startVoice(
        {
          type: tone.type,
          midi: tone.midi,
          startTime: start + tone.offset,
          duration: tone.duration,
          peak: tone.peak,
          attack: 0.006,
          release: 0.14,
        },
        bus,
      );
    }
    for (const effect of recipe.noises) {
      this.startNoise({ ...effect, startTime: start + effect.startTime }, bus);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopScheduler();
    this.unbindGesture();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    const context = this.context;
    this.context = null;
    this.master = null;
    this.musicBus = null;
    this.musicFilter = null;
    this.sfxBus = null;
    this.noiseBuffer = null;
    if (context) void context.close().catch(() => undefined);
  }

  private ensureContext(): AudioContext | null {
    if (this.context) return this.context;
    const globals = window as unknown as WebAudioGlobals;
    const Constructor = globals.AudioContext ?? globals.webkitAudioContext;
    if (!Constructor) return null;
    let context: AudioContext;
    try {
      context = new Constructor({ latencyHint: 'interactive' });
    } catch {
      return null;
    }

    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.knee.value = 24;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    limiter.connect(context.destination);

    const master = context.createGain();
    master.gain.value = this.volume;
    master.connect(limiter);

    const musicBus = context.createGain();
    musicBus.gain.value = 0;
    const musicFilter = context.createBiquadFilter();
    musicFilter.type = 'lowpass';
    musicFilter.frequency.value = 900 + 1_500 * this.tension;
    musicFilter.Q.value = 0.4;
    musicBus.connect(musicFilter);
    musicFilter.connect(master);

    const sfxBus = context.createGain();
    sfxBus.gain.value = this.sfxEnabled ? SFX_LEVEL : 0;
    sfxBus.connect(master);

    this.context = context;
    this.master = master;
    this.musicBus = musicBus;
    this.musicFilter = musicFilter;
    this.sfxBus = sfxBus;
    return context;
  }

  private startScheduler(): void {
    const context = this.context;
    if (!context || this.timer !== null || !this.musicEnabled) return;
    if (typeof window === 'undefined') return;
    this.nextStepTime = context.currentTime + 0.08;
    this.fadeMusic(MUSIC_LEVEL);
    this.timer = window.setInterval(this.schedule, this.schedulerMs);
    this.schedule();
  }

  private stopScheduler(): void {
    if (this.timer === null) return;
    if (typeof window !== 'undefined') window.clearInterval(this.timer);
    this.timer = null;
  }

  private readonly schedule = (): void => {
    const context = this.context;
    if (!context || context.state !== 'running' || !this.musicEnabled) return;
    const secondsPerBeat = 60 / this.planner.optionsSnapshot.bpm;
    const horizon = context.currentTime + this.lookaheadSeconds;
    while (this.nextStepTime < horizon) {
      const step = this.planner.next(this.tension);
      this.emitStep(step, this.nextStepTime, secondsPerBeat);
      this.nextStepTime += step.beats * secondsPerBeat;
    }
  };

  private emitStep(step: MusicStep, startTime: number, secondsPerBeat: number): void {
    for (const note of step.notes) {
      this.playMusicNote(note, startTime, secondsPerBeat);
    }
  }

  private playMusicNote(note: MusicNote, startTime: number, secondsPerBeat: number): void {
    const bus = this.musicBus;
    if (!bus) return;
    const duration = Math.max(0.08, note.beats * secondsPerBeat);
    if (note.voice === 'percussion') {
      this.startNoise(
        { startTime, duration: 0.12, peak: note.gain, frequency: 4_200, q: 1.1 },
        bus,
      );
      return;
    }
    if (note.voice === 'pad') {
      this.startVoice(
        {
          type: 'triangle',
          midi: note.midi,
          startTime,
          duration,
          peak: note.gain,
          attack: 1.1,
          release: 1.4,
          detune: -6,
        },
        bus,
      );
      this.startVoice(
        {
          type: 'sine',
          midi: note.midi,
          startTime,
          duration,
          peak: note.gain * 0.7,
          attack: 1.4,
          release: 1.6,
          detune: 7,
        },
        bus,
      );
      return;
    }
    this.startVoice(
      {
        type: note.voice === 'bass' ? 'sine' : 'triangle',
        midi: note.midi,
        startTime,
        duration,
        peak: note.gain,
        attack: note.voice === 'bass' ? 0.04 : 0.06,
        release: note.voice === 'bass' ? 0.35 : 0.5,
      },
      bus,
    );
  }

  private startVoice(voice: OscillatorVoice, bus: GainNode): void {
    const context = this.context;
    if (!context) return;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = voice.type;
    oscillator.frequency.setValueAtTime(midiToFrequency(voice.midi), voice.startTime);
    if (voice.detune !== undefined) {
      oscillator.detune.setValueAtTime(voice.detune, voice.startTime);
    }
    const end = voice.startTime + voice.duration;
    const sustain = Math.max(voice.startTime + voice.attack, end);
    envelope.gain.setValueAtTime(0.0001, voice.startTime);
    envelope.gain.linearRampToValueAtTime(voice.peak, voice.startTime + voice.attack);
    envelope.gain.setValueAtTime(voice.peak, sustain);
    envelope.gain.exponentialRampToValueAtTime(0.0001, end + voice.release);
    oscillator.connect(envelope);
    envelope.connect(bus);
    oscillator.start(voice.startTime);
    oscillator.stop(end + voice.release + 0.05);
  }

  private startNoise(voice: NoiseVoice, bus: GainNode): void {
    const context = this.context;
    if (!context) return;
    const source = context.createBufferSource();
    source.buffer = this.ensureNoiseBuffer(context);
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = voice.frequency;
    filter.Q.value = voice.q;
    const envelope = context.createGain();
    const end = voice.startTime + voice.duration;
    envelope.gain.setValueAtTime(0.0001, voice.startTime);
    envelope.gain.linearRampToValueAtTime(voice.peak, voice.startTime + 0.005);
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(bus);
    source.start(voice.startTime);
    source.stop(end + 0.02);
  }

  private fadeMusic(target: number): void {
    const context = this.context;
    const bus = this.musicBus;
    if (!context || !bus) return;
    bus.gain.setTargetAtTime(target, context.currentTime, Math.max(0.01, this.fadeSeconds / 3));
  }

  private ensureNoiseBuffer(context: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const length = Math.floor(context.sampleRate * 0.25);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 0x2545f491;
    for (let index = 0; index < length; index += 1) {
      seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
      data[index] = (seed / 4_294_967_296) * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private playSilentPulse(context: AudioContext): void {
    try {
      const buffer = context.createBuffer(1, 1, context.sampleRate);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.start(0);
    } catch {
      // Un pulso silencioso fallido no impide reproducir audio.
    }
  }

  private bindGesture(): void {
    if (this.gestureBound || typeof document === 'undefined') return;
    this.gestureBound = true;
    document.addEventListener('pointerdown', this.onFirstGesture, { once: true });
    document.addEventListener('keydown', this.onFirstGesture, { once: true });
  }

  private unbindGesture(): void {
    if (!this.gestureBound || typeof document === 'undefined') return;
    this.gestureBound = false;
    document.removeEventListener('pointerdown', this.onFirstGesture);
    document.removeEventListener('keydown', this.onFirstGesture);
  }
}

function midiToFrequency(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}
