import type {
  AnalysisRequest,
  AnalysisResult,
  EngineCandidate,
  EnginePort,
} from '../../domain/ports/EnginePort';
import { parseBestMove, parseInfoLine } from './uciParser';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: Error) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface AnalysisJob {
  request: AnalysisRequest;
  result: Deferred<AnalysisResult>;
  cancelled: boolean;
}

interface ActiveAnalysis {
  job: AnalysisJob;
  candidates: Map<number, EngineCandidate>;
  bestMove: Deferred<string>;
  searching: boolean;
}

interface LineWaiter {
  predicate: (line: string) => boolean;
  result: Deferred<string>;
}

export class EngineCancelledError extends Error {
  constructor() {
    super('Análisis cancelado');
    this.name = 'EngineCancelledError';
  }
}

export class StockfishEngine implements EnginePort {
  private worker: Worker | null = null;
  private workerPromise: Promise<Worker> | null = null;
  private active: ActiveAnalysis | null = null;
  private readonly queue: AnalysisJob[] = [];
  private readonly waiters = new Set<LineWaiter>();
  private pumping = false;
  private terminated = false;

  constructor(private readonly engineBaseUrl = '/engine') {}

  analyze(request: AnalysisRequest): Promise<AnalysisResult> {
    if (this.terminated) return Promise.reject(new Error('El motor está detenido'));
    const job: AnalysisJob = { request, result: deferred<AnalysisResult>(), cancelled: false };
    this.queue.push(job);
    void this.pump();
    return job.result.promise;
  }

  cancel(): void {
    for (const job of this.queue.splice(0)) {
      job.cancelled = true;
      job.result.reject(new EngineCancelledError());
    }
    if (!this.active || this.active.job.cancelled) return;
    this.active.job.cancelled = true;
    if (this.active.searching) this.worker?.postMessage('stop');
  }

  terminate(): void {
    if (this.terminated) return;
    this.terminated = true;
    this.cancel();
    if (this.active?.searching) this.active.bestMove.reject(new EngineCancelledError());
    for (const waiter of this.waiters) waiter.result.reject(new EngineCancelledError());
    this.waiters.clear();
    this.worker?.terminate();
    this.worker = null;
    this.workerPromise = null;
  }

  private async pump(): Promise<void> {
    if (this.pumping || this.terminated) return;
    this.pumping = true;
    try {
      while (this.queue.length > 0 && !this.terminated) {
        const job = this.queue.shift();
        if (!job || job.cancelled) continue;
        const active: ActiveAnalysis = {
          job,
          candidates: new Map(),
          bestMove: deferred<string>(),
          searching: false,
        };
        this.active = active;
        try {
          const result = await this.runAnalysis(active);
          if (job.cancelled) throw new EngineCancelledError();
          job.result.resolve(result);
        } catch (error) {
          job.result.reject(error instanceof Error ? error : new Error('Fallo del motor'));
        } finally {
          this.active = null;
        }
      }
    } finally {
      this.pumping = false;
      if (this.queue.length > 0 && !this.terminated) void this.pump();
    }
  }

  private async runAnalysis(active: ActiveAnalysis): Promise<AnalysisResult> {
    const worker = await this.getWorker();
    const { options } = active.job.request;
    this.throwIfCancelled(active);
    worker.postMessage(`setoption name MultiPV value ${options.multiPv}`);
    worker.postMessage(`setoption name Skill Level value ${options.skill}`);
    worker.postMessage(
      `setoption name UCI_LimitStrength value ${options.limitStrength ? 'true' : 'false'}`,
    );
    if (options.limitStrength && options.uciElo !== null) {
      worker.postMessage(`setoption name UCI_Elo value ${options.uciElo}`);
    }
    await this.waitForLine('isready', (line) => line === 'readyok');
    this.throwIfCancelled(active);

    const moves = active.job.request.moves;
    worker.postMessage(
      `position fen ${active.job.request.fen}${moves?.length ? ` moves ${moves.join(' ')}` : ''}`,
    );
    const limit =
      options.depth !== null ? `depth ${options.depth}` : `movetime ${options.movetimeMs ?? 500}`;
    active.searching = true;
    worker.postMessage(`go ${limit}`);
    const bestMoveLine = await active.bestMove.promise;
    active.searching = false;
    this.throwIfCancelled(active);
    const bestMove = parseBestMove(bestMoveLine);
    if (!bestMove) throw new Error(`Respuesta bestmove inválida: ${bestMoveLine}`);
    return {
      bestMove,
      candidates: [...active.candidates.values()].sort((a, b) => a.multiPv - b.multiPv),
    };
  }

  private throwIfCancelled(active: ActiveAnalysis): void {
    if (active.job.cancelled || this.terminated) throw new EngineCancelledError();
  }

  private async getWorker(): Promise<Worker> {
    if (this.workerPromise) return this.workerPromise;
    const promise = this.createWorker();
    this.workerPromise = promise;
    try {
      return await promise;
    } catch (error) {
      if (this.workerPromise === promise) this.workerPromise = null;
      throw error;
    }
  }

  private async createWorker(): Promise<Worker> {
    const response = await fetch(`${this.engineBaseUrl}/manifest.json`);
    if (!response.ok) throw new Error(`No se pudo cargar Stockfish (${response.status})`);
    const manifest = (await response.json()) as { script: string };
    if (!/^stockfish-[\w-]+\.js$/.test(manifest.script)) {
      throw new Error('Manifiesto de Stockfish inválido');
    }
    if (this.terminated) throw new EngineCancelledError();

    const worker = new Worker(`${this.engineBaseUrl}/${manifest.script}`);
    this.worker = worker;
    worker.onmessage = (event: MessageEvent<string>) => this.handleLine(event.data);
    worker.onerror = (event) => {
      event.preventDefault();
      const error = new Error(event.message || 'Stockfish no pudo iniciarse');
      if (this.active?.searching) this.active.bestMove.reject(error);
      for (const waiter of this.waiters) waiter.result.reject(error);
      this.waiters.clear();
      if (this.worker === worker) {
        this.worker = null;
        this.workerPromise = null;
        worker.terminate();
      }
    };
    await this.waitForLine('uci', (line) => line === 'uciok');
    return worker;
  }

  private waitForLine(command: string, predicate: (line: string) => boolean): Promise<string> {
    const result = deferred<string>();
    const waiter = { predicate, result };
    this.waiters.add(waiter);
    this.worker?.postMessage(command);
    return result.promise.finally(() => this.waiters.delete(waiter));
  }

  private handleLine(line: string): void {
    for (const waiter of [...this.waiters]) {
      if (waiter.predicate(line)) waiter.result.resolve(line);
    }
    const info = parseInfoLine(line);
    if (info && this.active) this.active.candidates.set(info.multiPv, info);
    if (line.startsWith('bestmove ')) this.active?.bestMove.resolve(line);
  }
}
