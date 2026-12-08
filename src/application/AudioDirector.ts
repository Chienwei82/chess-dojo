import { AUDIO_TICK_MS } from '../config/audio';
import type { MoveAnimationPlan } from '../domain/animation';
import type { AudioSettings, PlannedSfx } from '../domain/audio';
import { clampVolume, sfxForMove, sfxForPlan } from '../domain/audio';
import type { GameSnapshot, MoveRecord } from '../domain/chess';
import type { MoveAssessment } from '../domain/classification';
import type { Unsubscribe } from '../domain/events/EventBus';
import type { AudioEngine } from '../domain/ports/AudioEngine';
import { smoothTension, tensionTarget } from '../domain/tension';
import type { TensionConfig, TensionSmoothing } from '../domain/tension';

/** Vista mínima de la partida que necesita el audio. */
export interface AudioSessionView {
  game: GameSnapshot;
  comments: readonly { assessment: MoveAssessment | null }[];
}

export interface AudioSessionSource {
  subscribe(listener: () => void): Unsubscribe;
  getSnapshot(): AudioSessionView;
  onMove(listener: (move: MoveRecord) => void): Unsubscribe;
}

export interface AudioDirectorOptions {
  audio: AudioEngine;
  session: AudioSessionSource;
  tension: TensionConfig;
  smoothing: TensionSmoothing;
  settings: AudioSettings;
  intervalMs?: number;
  now?: () => number;
  schedule?: (handler: () => void, ms: number) => () => void;
}

const defaultSchedule = (handler: () => void, ms: number): (() => void) => {
  if (typeof window === 'undefined') return () => undefined;
  const id = window.setInterval(handler, ms);
  return () => window.clearInterval(id);
};

/**
 * Orquestador de audio: traduce la partida a tensión musical suavizada y a efectos
 * sincronizados con las animaciones. Nunca crea el contexto de audio por sí solo: solo
 * el gesto del usuario en el interruptor de música lo desbloquea.
 */
export class AudioDirector {
  private readonly audio: AudioEngine;
  private readonly session: AudioSessionSource;
  private readonly tensionConfig: TensionConfig;
  private readonly smoothing: TensionSmoothing;
  private readonly intervalMs: number;
  private readonly now: () => number;
  private readonly schedule: (handler: () => void, ms: number) => () => void;
  private readonly unsubscribers: Unsubscribe[] = [];
  private settings: AudioSettings;
  private tension = 0;
  private target: number;
  private lastTick: number | null = null;
  private animationsEnabled = true;
  private disposed = false;
  private cancelTicker: (() => void) | null = null;

  constructor(options: AudioDirectorOptions) {
    this.audio = options.audio;
    this.session = options.session;
    this.tensionConfig = options.tension;
    this.smoothing = options.smoothing;
    this.intervalMs = options.intervalMs ?? AUDIO_TICK_MS;
    this.now = options.now ?? (() => Date.now());
    this.schedule = options.schedule ?? defaultSchedule;
    this.settings = {
      musicEnabled: options.settings.musicEnabled,
      musicVolume: clampVolume(options.settings.musicVolume),
      sfxEnabled: options.settings.sfxEnabled,
    };
    this.target = this.computeTarget();

    this.audio.setVolume(this.settings.musicVolume);
    this.audio.setSfxEnabled(this.settings.sfxEnabled);
    // La preferencia persistida no crea el AudioContext: el motor queda esperando el
    // primer gesto del usuario para reanudar la música.
    if (this.settings.musicEnabled) this.audio.setMusicEnabled(true);
    this.audio.setTension(this.tension);

    this.unsubscribers.push(this.session.subscribe(this.handleChange));
    this.unsubscribers.push(this.session.onMove(this.handleMove));
    this.cancelTicker = this.schedule(this.tick, this.intervalMs);
  }

  get currentTension(): number {
    return this.tension;
  }

  get targetTension(): number {
    return this.target;
  }

  get audioSettings(): AudioSettings {
    return { ...this.settings };
  }

  setMusicEnabled(enabled: boolean): void {
    if (this.disposed) return;
    this.settings = { ...this.settings, musicEnabled: enabled };
    this.audio.setMusicEnabled(enabled);
    if (enabled) this.unlockAudio();
  }

  setSfxEnabled(enabled: boolean): void {
    if (this.disposed) return;
    this.settings = { ...this.settings, sfxEnabled: enabled };
    this.audio.setSfxEnabled(enabled);
  }

  setVolume(volume: number): void {
    if (this.disposed) return;
    this.settings = { ...this.settings, musicVolume: clampVolume(volume) };
    this.audio.setVolume(this.settings.musicVolume);
  }

  /** Con animaciones el sonido lo dispara la animación; sin ellas, la propia jugada. */
  setAnimationsEnabled(enabled: boolean): void {
    this.animationsEnabled = enabled;
  }

  notifyMoveAnimation(plan: MoveAnimationPlan): void {
    this.emit(sfxForPlan(plan));
  }

  playUi(): void {
    this.emit({ name: 'ui', delaySeconds: 0 });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelTicker?.();
    this.cancelTicker = null;
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.unsubscribers.length = 0;
    this.audio.dispose();
  }

  private unlockAudio(): void {
    void this.audio.unlock().catch(() => undefined);
  }

  private readonly handleChange = (): void => {
    this.target = this.computeTarget();
  };

  private readonly handleMove = (move: MoveRecord): void => {
    if (this.animationsEnabled) return;
    this.emit(sfxForMove(move));
  };

  private readonly tick = (): void => {
    if (this.disposed) return;
    const now = this.now();
    const elapsed = this.lastTick === null ? this.intervalMs : now - this.lastTick;
    this.lastTick = now;
    const next = smoothTension(this.tension, this.target, elapsed, this.smoothing);
    if (next === this.tension) return;
    this.tension = next;
    this.audio.setTension(next);
  };

  private emit(planned: PlannedSfx): void {
    if (this.disposed || !this.settings.sfxEnabled) return;
    this.audio.playSfx(planned.name, planned.delaySeconds);
  }

  private computeTarget(): number {
    const state = this.session.getSnapshot();
    const game = state.game;
    const assessment = state.comments.at(-1)?.assessment ?? null;
    return tensionTarget(
      {
        status: game.status,
        isGameOver: game.isGameOver,
        board: game.board,
        plyCount: game.history.length,
        winProbabilitySwing: assessment ? assessment.lossPercentage / 100 : 0,
      },
      this.tensionConfig,
    );
  }
}
