import { describe, expect, it } from 'vitest';
import { TENSION_CONFIG, TENSION_SMOOTHING } from '../config/audio';
import type { MoveAnimationPlan } from '../domain/animation';
import type { SfxName } from '../domain/audio';
import type { BoardPiece, GameSnapshot, MoveRecord } from '../domain/chess';
import type { MoveAssessment } from '../domain/classification';
import type { AudioEngine } from '../domain/ports/AudioEngine';
import { AudioDirector } from './AudioDirector';
import type { AudioSessionSource, AudioSessionView } from './AudioDirector';

class FakeAudio implements AudioEngine {
  unlocked = 0;
  music: boolean[] = [];
  sfx: boolean[] = [];
  volumes: number[] = [];
  tensions: number[] = [];
  effects: { name: SfxName; delaySeconds: number | undefined }[] = [];
  disposals = 0;

  unlock(): Promise<void> {
    this.unlocked += 1;
    return Promise.resolve();
  }

  setMusicEnabled(enabled: boolean): void {
    this.music.push(enabled);
  }

  setSfxEnabled(enabled: boolean): void {
    this.sfx.push(enabled);
  }

  setVolume(volume: number): void {
    this.volumes.push(volume);
  }

  setTension(tension: number): void {
    this.tensions.push(tension);
  }

  playSfx(name: SfxName, delaySeconds?: number): void {
    this.effects.push({ name, delaySeconds });
  }

  dispose(): void {
    this.disposals += 1;
  }
}

class FakeSession implements AudioSessionSource {
  private changeListeners: (() => void)[] = [];
  private moveListeners: ((move: MoveRecord) => void)[] = [];

  constructor(private view: AudioSessionView) {}

  subscribe(listener: () => void): () => void {
    this.changeListeners.push(listener);
    return () => {
      this.changeListeners = this.changeListeners.filter((item) => item !== listener);
    };
  }

  getSnapshot(): AudioSessionView {
    return this.view;
  }

  onMove(listener: (move: MoveRecord) => void): () => void {
    this.moveListeners.push(listener);
    return () => {
      this.moveListeners = this.moveListeners.filter((item) => item !== listener);
    };
  }

  publish(view: AudioSessionView): void {
    this.view = view;
    for (const listener of this.changeListeners) listener();
  }

  emitMove(move: MoveRecord): void {
    for (const listener of this.moveListeners) listener(move);
  }

  get listenerCount(): number {
    return this.changeListeners.length + this.moveListeners.length;
  }
}

const board: BoardPiece[] = [
  { square: 'd1', type: 'q', color: 'w' },
  { square: 'd8', type: 'q', color: 'b' },
];

const snapshot = (overrides: Partial<GameSnapshot> = {}): GameSnapshot => ({
  fen: 'start',
  pgn: '',
  turn: 'w',
  board,
  history: [],
  legalMoves: [],
  lastMove: null,
  status: 'playing',
  isGameOver: false,
  checkedKing: null,
  ...overrides,
});

const view = (
  overrides: Partial<GameSnapshot> = {},
  assessment?: MoveAssessment,
): AudioSessionView => ({
  game: snapshot(overrides),
  comments: assessment ? [{ assessment }] : [],
});

const move = (san: string): MoveRecord => ({
  from: 'e2',
  to: 'e4',
  uci: 'e2e4',
  san,
  localizedSan: san,
  color: 'w',
});

const capturePlan = {
  id: '2:d1d8',
  durationMs: 760,
  capture: { square: 'd8', piece: { square: 'd8', type: 'q', color: 'b' } },
  promotion: false,
  rook: null,
  enPassant: false,
  castling: false,
  check: false,
  checkmate: false,
  move: move('Qxd8'),
  mover: { square: 'd1', type: 'q', color: 'w' },
} as MoveAnimationPlan;

interface Harness {
  audio: FakeAudio;
  session: FakeSession;
  director: AudioDirector;
  tick: (elapsedMs?: number) => void;
}

const createHarness = (
  settings: { musicEnabled?: boolean; musicVolume?: number; sfxEnabled?: boolean } = {},
): Harness => {
  const audio = new FakeAudio();
  const session = new FakeSession(view());
  let now = 0;
  const handlers: (() => void)[] = [];
  const director = new AudioDirector({
    audio,
    session,
    tension: TENSION_CONFIG,
    smoothing: TENSION_SMOOTHING,
    settings: {
      musicEnabled: settings.musicEnabled ?? false,
      musicVolume: settings.musicVolume ?? 0.5,
      sfxEnabled: settings.sfxEnabled ?? true,
    },
    intervalMs: 400,
    now: () => now,
    schedule: (handler) => {
      handlers.push(handler);
      return () => {
        const index = handlers.indexOf(handler);
        if (index >= 0) handlers.splice(index, 1);
      };
    },
  });
  const tick = (elapsedMs = 400): void => {
    now += elapsedMs;
    for (const handler of [...handlers]) handler();
  };
  return { audio, session, director, tick };
};

describe('AudioDirector', () => {
  it('arranca apagado: nunca crea el AudioContext sin un gesto', () => {
    const { audio, tick } = createHarness();
    tick();
    tick();
    expect(audio.unlocked).toBe(0);
    expect(audio.music).toEqual([]);
    expect(audio.volumes).toEqual([0.5]);
  });

  it('el interruptor de música desbloquea el audio y lo enciende', async () => {
    const { audio, director, tick } = createHarness();
    director.setMusicEnabled(true);
    await Promise.resolve();
    expect(audio.unlocked).toBe(1);
    expect(audio.music).toEqual([true]);
    director.setMusicEnabled(false);
    expect(audio.music).toEqual([true, false]);
    tick();
    expect(audio.tensions.length).toBeGreaterThan(0);
  });

  it('restaura la preferencia guardada sin crear el contexto por sí solo', () => {
    const { audio } = createHarness({ musicEnabled: true, musicVolume: 0.35 });
    expect(audio.music).toEqual([true]);
    expect(audio.unlocked).toBe(0);
    expect(audio.volumes.at(-1)).toBeCloseTo(0.35, 5);
  });

  it('aplica el interruptor de efectos y acota el volumen', () => {
    const { audio, director } = createHarness({ sfxEnabled: false });
    expect(audio.sfx).toEqual([false]);
    director.playUi();
    expect(audio.effects).toEqual([]);
    director.setSfxEnabled(true);
    director.playUi();
    expect(audio.effects).toEqual([{ name: 'ui', delaySeconds: 0 }]);
    director.setVolume(3);
    expect(audio.volumes.at(-1)).toBe(1);
    director.setVolume(-2);
    expect(audio.volumes.at(-1)).toBe(0);
  });

  it('sube la tensión con la partida sin saltos y la deja caer al terminar', () => {
    const { audio, session, director, tick } = createHarness();
    expect(director.currentTension).toBe(0);
    const initialTarget = director.targetTension;

    session.publish(
      view(
        { status: 'check', history: [move('Qd8+')] },
        {
          category: 'blunder',
          beforeWinProbability: 0.5,
          afterWinProbability: 0.2,
          lossPercentage: 30,
        },
      ),
    );
    expect(director.targetTension).toBeGreaterThan(initialTarget);

    tick();
    const first = director.currentTension;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(director.targetTension);
    tick();
    expect(director.currentTension).toBeGreaterThan(first);
    expect(audio.tensions.at(-1)).toBe(director.currentTension);

    session.publish(view({ status: 'checkmate', isGameOver: true }));
    tick();
    expect(director.targetTension).toBeCloseTo(TENSION_CONFIG.weights.gameOver, 5);
    const falling = director.currentTension;
    tick();
    expect(director.currentTension).toBeLessThan(falling);
    expect(director.currentTension).toBeGreaterThanOrEqual(TENSION_CONFIG.weights.gameOver);
  });

  it('dispara los efectos desde la jugada cuando no hay animaciones', () => {
    const { audio, session, director } = createHarness();
    director.setAnimationsEnabled(false);
    session.emitMove(move('Qh5#'));
    expect(audio.effects).toEqual([{ name: 'checkmate', delaySeconds: 0 }]);
    director.setSfxEnabled(false);
    session.emitMove(move('Nxe5'));
    expect(audio.effects).toHaveLength(1);
  });

  it('sincroniza el efecto con la animación cuando está activa', () => {
    const { audio, session, director } = createHarness();
    session.emitMove(move('Qxd8'));
    expect(audio.effects).toEqual([]);
    director.notifyMoveAnimation(capturePlan);
    expect(audio.effects).toHaveLength(1);
    expect(audio.effects[0]?.name).toBe('capture');
    expect(audio.effects[0]?.delaySeconds).toBeGreaterThan(0);
  });

  it('se desuscribe y libera el motor al desmontar', () => {
    const { audio, session, director, tick } = createHarness();
    director.setAnimationsEnabled(false);
    expect(session.listenerCount).toBe(2);
    director.dispose();
    expect(session.listenerCount).toBe(0);
    expect(audio.disposals).toBe(1);
    const before = audio.tensions.length;
    tick();
    session.emitMove(move('e4'));
    expect(audio.tensions).toHaveLength(before);
    expect(audio.effects).toEqual([]);
  });
});
