import type { ClassificationConfig } from '../domain/classification';
import type { Color } from '../domain/chess';
import { EventBus } from '../domain/events/EventBus';
import type { Unsubscribe } from '../domain/events/EventBus';
import { helpEngineOptions } from '../domain/levels';
import type { LevelDefinition } from '../domain/levels';
import type { AiSettings } from '../domain/llm';
import type { StoredGame } from '../domain/persistence';
import type { ArchivePort } from '../domain/ports/ArchivePort';
import type { EngineOptions, EnginePort, Score } from '../domain/ports/EnginePort';
import type { LlmProvider } from '../domain/ports/LlmProvider';
import { LlmProviderError } from '../domain/ports/LlmProvider';
import type { RulesPort } from '../domain/ports/RulesPort';
import { computeAccuracy, criticalMoments, movesForColor, reviewMove } from '../domain/review';
import type { GameReview, ReviewedMove, ReviewConfig } from '../domain/review';
import { buildReviewPrompt, parseReviewSummary } from './reviewContract';
import type { TurnIssue } from './TurnOrchestrator';

export type ReviewStatus = 'idle' | 'running' | 'done' | 'error';

export interface ReviewState {
  status: ReviewStatus;
  analysed: number;
  total: number;
  review: GameReview | null;
  issue: TurnIssue | null;
}

export interface ReviewInput {
  game: StoredGame;
  settings: AiSettings;
  level: LevelDefinition;
}

interface GameReviewerDependencies {
  engine: EnginePort;
  rules: RulesPort;
  providerFactory: () => LlmProvider | null;
  classification: ClassificationConfig;
  config: ReviewConfig;
  archive?: ArchivePort;
  now?: () => Date;
  analysisOptions?: EngineOptions;
  timeoutMs?: number;
}

const EMPTY_STATE: ReviewState = {
  status: 'idle',
  analysed: 0,
  total: 0,
  review: null,
  issue: null,
};

function turnOf(fen: string): Color {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

export class GameReviewer {
  private readonly bus = new EventBus<{ change: ReviewState }>();
  private state: ReviewState = EMPTY_STATE;
  private controller: AbortController | null = null;

  constructor(private readonly dependencies: GameReviewerDependencies) {}

  readonly getSnapshot = (): ReviewState => this.state;
  readonly subscribe = (listener: () => void): Unsubscribe =>
    this.bus.subscribe('change', listener);

  reset(): void {
    this.cancel();
    this.state = EMPTY_STATE;
    this.publish();
  }

  cancel(): void {
    this.controller?.abort();
    this.controller = null;
    this.dependencies.engine.cancel();
  }

  async review(input: ReviewInput): Promise<GameReview | null> {
    this.cancel();
    const controller = new AbortController();
    this.controller = controller;
    const { signal } = controller;
    const options = this.dependencies.analysisOptions ?? helpEngineOptions();
    const history = input.game.history;
    this.state = {
      status: 'running',
      analysed: 0,
      total: history.length,
      review: null,
      issue: null,
    };
    this.publish();

    try {
      const positions: string[] = [];
      for (let ply = 0; ply <= history.length; ply += 1) {
        positions.push(
          this.dependencies.rules.replay(input.game.startFen, history.slice(0, ply)).fen,
        );
      }
      const scores: (Score | null)[] = [];
      for (const fen of positions) {
        const analysis = await this.dependencies.engine.analyze({
          fen,
          options: { ...options, multiPv: 1 },
        });
        if (signal.aborted) return null;
        scores.push(analysis.candidates[0]?.score ?? null);
        this.state = { ...this.state, analysed: scores.length - 1 };
        this.publish();
      }

      const reviewed: ReviewedMove[] = [];
      history.forEach((move, index) => {
        const before = scores[index];
        const after = scores[index + 1];
        if (!before || !after) return;
        reviewed.push(
          reviewMove(
            {
              ply: index + 1,
              move,
              before,
              after,
              beforeSideToMove: turnOf(positions[index] ?? ''),
              afterSideToMove: turnOf(positions[index + 1] ?? ''),
            },
            this.dependencies.classification,
          ),
        );
      });

      const userMoves = movesForColor(reviewed, 'w');
      const review: GameReview = {
        version: 1,
        id: input.game.id,
        createdAt: (this.dependencies.now ?? (() => new Date()))().toISOString(),
        level: input.game.level,
        startFen: input.game.startFen,
        moves: userMoves,
        accuracy: computeAccuracy(userMoves),
        critical: criticalMoments(userMoves, this.dependencies.config),
        summary: null,
        summaryModel: null,
        summaryIssue: null,
        usage: { inputTokens: 0, outputTokens: 0 },
      };
      this.state = {
        status: 'running',
        analysed: history.length,
        total: history.length,
        review,
        issue: null,
      };
      this.publish();

      const withSummary = await this.summarise(review, input, signal);
      if (signal.aborted) return null;
      this.state = {
        status: 'done',
        analysed: history.length,
        total: history.length,
        review: withSummary.review,
        issue: withSummary.issue,
      };
      this.publish();
      await this.persist(withSummary.review);
      return withSummary.review;
    } catch (error) {
      if (signal.aborted) return null;
      this.state = {
        ...this.state,
        status: 'error',
        issue: { kind: error instanceof LlmProviderError ? error.kind : 'engine' },
      };
      this.publish();
      return null;
    } finally {
      if (this.controller === controller) this.controller = null;
    }
  }

  /** Resumen opcional del LLM con el modelo de revisión si está configurado. */
  private async summarise(
    review: GameReview,
    input: ReviewInput,
    signal: AbortSignal,
  ): Promise<{ review: GameReview; issue: TurnIssue | null }> {
    const provider = this.dependencies.providerFactory();
    if (!provider || review.moves.length === 0) return { review, issue: null };
    const model = input.settings.reviewModel.trim() || input.settings.model;
    if (!model) return { review, issue: null };
    const prompt = buildReviewPrompt({
      review,
      history: input.game.history,
      level: input.level,
      settings: input.settings,
    });
    const timeout = new AbortController();
    const abort = () => timeout.abort(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => timeout.abort('timeout'), this.dependencies.timeoutMs ?? 45_000);
    try {
      const completion = await provider.complete(
        {
          model,
          systemPrompt: prompt.systemPrompt,
          userPrompt: prompt.userPrompt,
          maxTokens: 600,
        },
        { signal: timeout.signal },
      );
      const summary = parseReviewSummary(completion.text);
      return {
        review: {
          ...review,
          summary: summary || null,
          summaryModel: model,
          summaryIssue: summary ? null : 'invalidContract',
          usage: completion.usage,
        },
        issue: null,
      };
    } catch (error) {
      if (signal.aborted) return { review, issue: null };
      const issue: TurnIssue = {
        kind: error instanceof LlmProviderError ? error.kind : 'server',
      };
      return {
        review: { ...review, summaryIssue: issue.kind },
        issue,
      };
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    }
  }

  private async persist(review: GameReview): Promise<void> {
    const archive = this.dependencies.archive;
    if (!archive) return;
    try {
      await archive.saveReview(review);
    } catch {
      // La revisión sigue visible en memoria aunque el archivo falle.
    }
  }

  private publish(): void {
    this.bus.emit('change', this.state);
  }
}
