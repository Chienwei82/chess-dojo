import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_AI_SETTINGS } from '../config/ai';
import { LEVELS } from '../config/levels';
import type { AnalysisResult, EnginePort } from '../domain/ports/EnginePort';
import { ChessJsRules } from '../infrastructure/rules/ChessJsRules';
import { MemoryArchive } from '../infrastructure/storage/MemoryArchive';
import { GameSession } from './GameSession';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const MATE_IN_ONE = '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1';

const analysis = (move: string, cp = 30): AnalysisResult => ({
  bestMove: move as AnalysisResult['bestMove'],
  candidates: [
    {
      move: move as AnalysisResult['bestMove'],
      multiPv: 1,
      score: { type: 'cp', value: cp },
      pv: [],
    },
  ],
});

const engineReturning = (move = 'g1f3', cp = 30): EnginePort => ({
  analyze: vi.fn().mockResolvedValue(analysis(move, cp)),
  cancel: vi.fn(),
  terminate: vi.fn(),
});

const createSession = (engine: EnginePort, level = 10, archive?: MemoryArchive) =>
  new GameSession({
    rules: new ChessJsRules(),
    engine,
    levels: LEVELS,
    initialLevel: level,
    random: { next: () => 0.99 },
    ...(archive ? { archive } : {}),
    now: () => new Date('2026-12-08T12:00:00.000Z'),
    idFactory: () => 'game-test',
  });

describe('GameSession: entrenamiento y persistencia', () => {
  it('ofrece pistas progresivas solo si el nivel las permite', async () => {
    const session = createSession(engineReturning(), 1);
    session.requestHint();
    await vi.waitFor(() => expect(session.getSnapshot().hint).not.toBeNull());
    expect(session.getSnapshot().hint).toMatchObject({ stage: 'idea', theme: 'quiet' });

    // El nivel 1 solo ofrece la idea: la siguiente petición cierra el ciclo.
    session.requestHint();
    expect(session.getSnapshot().hint).toBeNull();
    session.dispose();

    const expert = createSession(engineReturning(), 19);
    expert.requestHint();
    expect(expert.getSnapshot().hint).toBeNull();
    expect(expert.getSnapshot().message).toContain('pistas');
    expert.dispose();
  });

  it('publica la barra de evaluación y la mejor jugada cuando el nivel lo permite', async () => {
    const session = createSession(engineReturning('g1f3', 120), 10);
    session.requestHint();
    await vi.waitFor(() => expect(session.getSnapshot().insight).not.toBeNull());
    expect(session.getSnapshot().insight?.bestMove?.uci).toBe('g1f3');
    expect(session.getSnapshot().insight?.bar?.label).toBe('+1.2');
    session.dispose();
  });

  it('importa posiciones FEN con las blancas en juego y rechaza el resto', () => {
    const session = createSession(engineReturning(), 19);
    expect(session.loadFen(MATE_IN_ONE)).toBe(true);
    expect(session.getSnapshot().startFen).toBe(MATE_IN_ONE);
    expect(session.getSnapshot().game.history).toHaveLength(0);
    expect(session.getSnapshot().game.turn).toBe('w');

    expect(session.loadFen(START_FEN.replace(' w ', ' b '))).toBe(false);
    expect(session.getSnapshot().message).toContain('blancas');
    expect(session.loadFen('no-es-un-fen')).toBe(false);
    expect(session.getSnapshot().message).toBeTruthy();
    session.dispose();
  });

  it('reconstruye posiciones para navegar la revisión', () => {
    const session = createSession(engineReturning(), 19);
    session.loadFen(MATE_IN_ONE);
    session.selectSquare('e1');
    session.selectSquare('e8');
    expect(session.previewPly(0).history).toHaveLength(0);
    expect(session.previewPly(1).history).toHaveLength(1);
    expect(session.previewPly(1).fen).toBe(session.getSnapshot().game.fen);
    session.dispose();
  });

  it('guarda la partida terminada y sube de nivel en la escalera', async () => {
    const archive = new MemoryArchive();
    const session = createSession(engineReturning(), 19, archive);
    session.setMode('ladder');
    session.configureAi(DEFAULT_AI_SETTINGS, '');
    session.loadFen(MATE_IN_ONE);
    session.selectSquare('e1');
    session.selectSquare('e8');

    await vi.waitFor(async () => expect(await archive.listGames(10)).toHaveLength(1));
    const games = await archive.listGames(10);
    expect(games[0]).toMatchObject({ id: 'game-test', outcome: 'win', mode: 'ladder', level: 19 });
    expect(games[0]?.history).toHaveLength(1);
    expect(session.getSnapshot().lastResult).toEqual({
      outcome: 'win',
      previousLevel: 19,
      nextLevel: 20,
    });
    expect(session.getSnapshot().level.id).toBe(20);
    expect((await archive.loadProgress())?.currentLevel).toBe(20);
    session.dispose();
  });

  it('en modo manual no toca la escalera pero archiva la partida', async () => {
    const archive = new MemoryArchive();
    const session = createSession(engineReturning(), 19, archive);
    session.loadFen(MATE_IN_ONE);
    session.selectSquare('e1');
    session.selectSquare('e8');
    await vi.waitFor(async () => expect(await archive.listGames(10)).toHaveLength(1));
    expect(session.getSnapshot().lastResult).toBeNull();
    expect(session.getSnapshot().level.id).toBe(19);
    expect(await archive.loadProgress()).toBeNull();
    session.dispose();
  });

  it('recupera el progreso de la escalera al hidratar la sesión', async () => {
    const archive = new MemoryArchive();
    await archive.saveProgress({
      version: 1,
      currentLevel: 7,
      records: [{ levelId: 7, played: 2, wins: 1, losses: 1, draws: 0 }],
      updatedAt: '2026-12-08T09:00:00.000Z',
    });
    const session = new GameSession({
      rules: new ChessJsRules(),
      engine: engineReturning(),
      levels: LEVELS,
      initialLevel: 3,
      initialMode: 'ladder',
      random: { next: () => 0.99 },
      archive,
    });
    await session.hydrate();
    expect(session.getSnapshot().ladder.currentLevel).toBe(7);
    expect(session.getSnapshot().level.id).toBe(7);
    session.dispose();
  });
});
