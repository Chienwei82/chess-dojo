import { assessMove } from '../domain/classification';
import type { ClassificationConfig, MoveAssessment } from '../domain/classification';
import { buildOpponentCandidates, filterCandidates } from '../domain/candidates';
import type { Color, MoveRecord, UciMove } from '../domain/chess';
import type { LevelDefinition } from '../domain/levels';
import { engineOptionsForLevel } from '../domain/levels';
import type { AiSettings, Mood } from '../domain/llm';
import type { AnalysisResult, EngineCandidate, EnginePort } from '../domain/ports/EnginePort';
import type { LlmErrorKind, LlmProvider, TokenUsage } from '../domain/ports/LlmProvider';
import { LlmProviderError } from '../domain/ports/LlmProvider';
import type { Random } from '../domain/ports/Random';
import {
  buildTurnPrompt,
  localizedSan,
  parseTurnResponse,
  ResponseValidationError,
  shouldRequestUserComment,
} from './turnContract';
import type { ResponseErrorKind } from './turnContract';

export interface TurnContext {
  id: number;
  beforeFen: string;
  afterFen: string;
  beforeLegalMoves: MoveRecord[];
  legalMoves: MoveRecord[];
  history: MoveRecord[];
  userMove: MoveRecord;
  level: LevelDefinition;
  settings: AiSettings;
}

export type TurnIssueKind = LlmErrorKind | ResponseErrorKind | 'engine';
export interface TurnIssue {
  kind: TurnIssueKind;
  status?: number;
  retry?: number;
}

export type MoveSource = 'llm' | 'local' | 'fallback';
export interface TurnResult {
  id: number;
  selectedMove: UciMove | null;
  userMoveComment: string | null;
  explanation: string;
  mood: Mood;
  assessment: MoveAssessment | null;
  bestAlternative: MoveRecord | null;
  usage: TokenUsage;
  source: MoveSource;
  issue: TurnIssue | null;
}

export interface OnDemandCommentResult {
  comment: string | null;
  usage: TokenUsage;
  issue: TurnIssue | null;
}

interface PreparedTurn {
  context: TurnContext;
  beforeAnalysis: AnalysisResult | null;
  afterAnalysis: AnalysisResult;
  assessment: MoveAssessment | null;
  bestAlternative: MoveRecord | null;
  candidates: EngineCandidate[];
  fallback: EngineCandidate | null;
}

interface TurnOrchestratorDependencies {
  engine: EnginePort;
  providerFactory: () => LlmProvider | null;
  classification: ClassificationConfig;
  random: Random;
  timeoutMs?: number;
  sleep?: (milliseconds: number, signal: AbortSignal) => Promise<void>;
}

export interface TurnRunOptions {
  signal: AbortSignal;
  onRetry?: (issue: TurnIssue) => void;
  onAnalysisReady?: () => void;
}

const NO_USAGE: TokenUsage = { inputTokens: 0, outputTokens: 0 };
const MAX_ATTEMPTS = 3;

function turnOf(fen: string): Color {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

function wait(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new LlmProviderError('aborted', 'Turno cancelado.'));
      return;
    }
    const timer = setTimeout(resolve, milliseconds);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new LlmProviderError('aborted', 'Turno cancelado.'));
      },
      { once: true },
    );
  });
}

function issueFrom(error: unknown): TurnIssue {
  if (error instanceof LlmProviderError) {
    return {
      kind: error.kind,
      ...(error.status === undefined ? {} : { status: error.status }),
    };
  }
  if (error instanceof ResponseValidationError) return { kind: error.kind };
  return { kind: 'server' };
}

function canRetry(issue: TurnIssue): boolean {
  return !['authentication', 'invalidRequest', 'aborted'].includes(issue.kind);
}

export class TurnOrchestrator {
  private latestPrepared: PreparedTurn | null = null;
  private readonly timeoutMs: number;
  private readonly sleep: (milliseconds: number, signal: AbortSignal) => Promise<void>;

  constructor(private readonly dependencies: TurnOrchestratorDependencies) {
    this.timeoutMs = dependencies.timeoutMs ?? 45_000;
    this.sleep = dependencies.sleep ?? wait;
  }

  async runTurn(context: TurnContext, options: TurnRunOptions): Promise<TurnResult> {
    const { signal } = options;
    const beforeAnalysis = await this.analyzeBefore(context, signal);
    this.throwIfAborted(signal);
    const afterAnalysis = await this.dependencies.engine.analyze({
      fen: context.afterFen,
      options: engineOptionsForLevel(context.level),
    });
    this.throwIfAborted(signal);
    const legal = (candidate: EngineCandidate) =>
      context.legalMoves.some((move) => move.uci === candidate.move);
    const candidates = buildOpponentCandidates(
      afterAnalysis.candidates,
      context.level,
      this.dependencies.random,
    ).filter(legal);
    const fallback =
      filterCandidates(afterAnalysis.candidates, context.level.candidates).find(legal) ??
      afterAnalysis.candidates.find(legal) ??
      null;
    const bestAlternative =
      context.beforeLegalMoves.find((move) => move.uci === beforeAnalysis?.bestMove) ?? null;
    const beforeScore = beforeAnalysis?.candidates[0]?.score;
    const afterScore = afterAnalysis.candidates[0]?.score;
    const assessment =
      beforeScore && afterScore
        ? assessMove(
            beforeScore,
            afterScore,
            context.userMove.color,
            turnOf(context.beforeFen),
            turnOf(context.afterFen),
            this.dependencies.classification,
          )
        : null;
    const prepared: PreparedTurn = {
      context,
      beforeAnalysis,
      afterAnalysis,
      assessment,
      bestAlternative,
      candidates,
      fallback,
    };
    this.latestPrepared = prepared;
    options.onAnalysisReady?.();
    const provider = this.dependencies.providerFactory();
    if (!provider || !fallback) return this.localResult(prepared);
    return this.completeWithRetries(prepared, provider, options, false);
  }

  async requestUserComment(
    turnId: number,
    options: TurnRunOptions,
  ): Promise<OnDemandCommentResult> {
    const prepared = this.latestPrepared;
    const provider = this.dependencies.providerFactory();
    if (!prepared || prepared.context.id !== turnId || !provider || !prepared.fallback) {
      return { comment: null, usage: NO_USAGE, issue: { kind: 'invalidRequest' } };
    }
    const result = await this.completeWithRetries(prepared, provider, options, true);
    return { comment: result.userMoveComment, usage: result.usage, issue: result.issue };
  }

  private async analyzeBefore(
    context: TurnContext,
    signal: AbortSignal,
  ): Promise<AnalysisResult | null> {
    try {
      return await this.dependencies.engine.analyze({
        fen: context.beforeFen,
        options: engineOptionsForLevel(context.level),
      });
    } catch (error) {
      this.throwIfAborted(signal, error);
      return null;
    }
  }

  private localResult(prepared: PreparedTurn): TurnResult {
    const pool =
      prepared.candidates.length > 0
        ? prepared.candidates
        : prepared.fallback
          ? [prepared.fallback]
          : [];
    const index = Math.min(
      pool.length - 1,
      Math.floor(this.dependencies.random.next() * pool.length),
    );
    return {
      id: prepared.context.id,
      selectedMove: pool[index]?.move ?? prepared.fallback?.move ?? null,
      userMoveComment: null,
      explanation: '',
      mood: 'neutral',
      assessment: prepared.assessment,
      bestAlternative: prepared.bestAlternative,
      usage: NO_USAGE,
      source: 'local',
      issue: null,
    };
  }

  private async completeWithRetries(
    prepared: PreparedTurn,
    provider: LlmProvider,
    options: TurnRunOptions,
    onDemand: boolean,
  ): Promise<TurnResult> {
    const { context } = prepared;
    const requireComment =
      onDemand || shouldRequestUserComment(context.settings.coachFrequency, prepared.assessment);
    const usage = { inputTokens: 0, outputTokens: 0 };
    let lastIssue: TurnIssue = { kind: 'server' };
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      try {
        const prompt = buildTurnPrompt(
          {
            fen: context.afterFen,
            history: context.history,
            userMove: context.userMove,
            legalMoves: context.legalMoves,
            bestAlternative: prepared.bestAlternative,
            beforeAnalysis: prepared.beforeAnalysis,
            afterAnalysis: prepared.afterAnalysis,
            assessment: prepared.assessment,
            candidates: prepared.candidates,
            level: context.level,
            settings: context.settings,
            requireComment,
            onDemand,
          },
          attempt === 0 ? undefined : lastIssue.kind,
        );
        const completion = await this.completeWithTimeout(
          provider,
          prompt,
          context.settings,
          options.signal,
        );
        usage.inputTokens += completion.usage.inputTokens;
        usage.outputTokens += completion.usage.outputTokens;
        const response = parseTurnResponse(completion.text, prepared.candidates, requireComment);
        return {
          id: context.id,
          selectedMove: response.move as UciMove,
          userMoveComment: requireComment ? response.userMoveComment : null,
          explanation: response.explanation,
          mood: response.mood,
          assessment: prepared.assessment,
          bestAlternative: prepared.bestAlternative,
          usage,
          source: 'llm',
          issue: null,
        };
      } catch (error) {
        this.throwIfAborted(options.signal, error);
        const issue = issueFrom(error);
        lastIssue = issue;
        if (attempt === MAX_ATTEMPTS - 1 || !canRetry(issue)) break;
        options.onRetry?.({ ...issue, retry: attempt + 1 });
        if (issue.kind === 'rateLimit') {
          const retryAfter = error instanceof LlmProviderError ? error.retryAfterMs : undefined;
          await this.sleep(retryAfter ?? 1000 * 2 ** attempt, options.signal);
        }
      }
    }
    return {
      id: context.id,
      selectedMove: prepared.fallback?.move ?? null,
      userMoveComment: null,
      explanation: '',
      mood: 'worried',
      assessment: prepared.assessment,
      bestAlternative: prepared.bestAlternative,
      usage,
      source: 'fallback',
      issue: lastIssue,
    };
  }

  private async completeWithTimeout(
    provider: LlmProvider,
    prompt: { systemPrompt: string; userPrompt: string },
    settings: AiSettings,
    signal: AbortSignal,
  ) {
    const controller = new AbortController();
    const abort = () => controller.abort(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => controller.abort('timeout'), this.timeoutMs);
    try {
      return await provider.complete(
        {
          model: settings.model,
          systemPrompt: prompt.systemPrompt,
          userPrompt: prompt.userPrompt,
          maxTokens: 700,
        },
        { signal: controller.signal },
      );
    } catch (error) {
      if (signal.aborted) throw new LlmProviderError('aborted', 'Turno cancelado.');
      if (controller.signal.aborted) throw new LlmProviderError('timeout', 'Tiempo agotado.');
      throw error;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    }
  }

  private throwIfAborted(signal: AbortSignal, error?: unknown): void {
    if (
      signal.aborted ||
      (error instanceof LlmProviderError && error.kind === 'aborted') ||
      (error instanceof DOMException && error.name === 'AbortError')
    ) {
      throw new LlmProviderError('aborted', 'Turno cancelado.');
    }
  }
}

export function fallbackExplanation(
  source: MoveSource,
  bestAlternative: MoveRecord | null,
  settings: AiSettings,
): string {
  if (source !== 'fallback') return '';
  const alternative = bestAlternative ? localizedSan(bestAlternative, settings.notation) : '';
  return settings.language === 'es'
    ? `El rival usa la candidata del motor.${alternative ? ` La mejor alternativa para tu jugada era ${alternative}.` : ''}`
    : `The opponent is using an engine candidate.${alternative ? ` The best alternative to your move was ${alternative}.` : ''}`;
}
