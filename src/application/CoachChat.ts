import { assessMove } from '../domain/classification';
import type { ClassificationConfig, MoveAssessment } from '../domain/classification';
import type { Color, MoveRecord } from '../domain/chess';
import { EventBus } from '../domain/events/EventBus';
import type { Unsubscribe } from '../domain/events/EventBus';
import type { LevelDefinition } from '../domain/levels';
import { helpEngineOptions } from '../domain/levels';
import type { AiSettings } from '../domain/llm';
import type { EnginePort } from '../domain/ports/EnginePort';
import type {
  LlmCompletion,
  LlmErrorKind,
  LlmProvider,
  TokenUsage,
} from '../domain/ports/LlmProvider';
import { LlmProviderError } from '../domain/ports/LlmProvider';
import type { RulesPort } from '../domain/ports/RulesPort';
import { buildChatPrompt } from './chatContract';
import type { ChatMoveQuery } from './chatContract';
import { localizedSan } from './turnContract';

export interface ChatQuestionInput {
  question: string;
  query: ChatMoveQuery;
  history: MoveRecord[];
  level: LevelDefinition;
  settings: AiSettings;
}

export type ChatSource = 'llm' | 'local' | 'fallback';

export interface ChatMessage {
  id: number;
  question: string;
  ply: number;
  move: MoveRecord;
  bestMove: MoveRecord | null;
  assessment: MoveAssessment | null;
  answer: string;
  streaming: boolean;
  source: ChatSource;
  issue: { kind: LlmErrorKind | 'engine' } | null;
  usage: TokenUsage;
}

export interface ChatState {
  messages: ChatMessage[];
}

interface CoachChatDependencies {
  engine: EnginePort;
  rules: RulesPort;
  providerFactory: () => LlmProvider | null;
  classification: ClassificationConfig;
  timeoutMs?: number;
}

const NO_USAGE: TokenUsage = { inputTokens: 0, outputTokens: 0 };

function turnOf(fen: string): Color {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

/** Respuesta determinista con los hechos del motor cuando no hay proveedor disponible. */
export function localChatAnswer(
  move: MoveRecord,
  assessment: MoveAssessment | null,
  bestMove: MoveRecord | null,
  settings: AiSettings,
): string {
  const played = localizedSan(move, settings.notation);
  const best = bestMove ? localizedSan(bestMove, settings.notation) : null;
  if (settings.language === 'es') {
    return [
      `Tu jugada ${played}${assessment ? ` pierde ${assessment.lossPercentage.toFixed(1)} puntos de probabilidad de ganar` : ' no se pudo clasificar'}.`,
      best ? `El motor prefiere ${best}.` : '',
      'Configura una API key para recibir la explicación del coach.',
    ]
      .filter(Boolean)
      .join(' ');
  }
  return [
    `Your move ${played}${assessment ? ` loses ${assessment.lossPercentage.toFixed(1)} win-probability points` : ' could not be classified'}.`,
    best ? `The engine prefers ${best}.` : '',
    'Add an API key to receive the coach explanation.',
  ]
    .filter(Boolean)
    .join(' ');
}

export class CoachChat {
  private readonly bus = new EventBus<{ change: ChatState }>();
  private state: ChatState = { messages: [] };
  private nextId = 1;
  private controller: AbortController | null = null;

  constructor(private readonly dependencies: CoachChatDependencies) {}

  readonly getSnapshot = (): ChatState => this.state;
  readonly subscribe = (listener: () => void): Unsubscribe =>
    this.bus.subscribe('change', listener);

  reset(): void {
    this.cancel();
    this.state = { messages: [] };
    this.publish();
  }

  cancel(): void {
    this.controller?.abort();
    this.controller = null;
  }

  async ask(input: ChatQuestionInput): Promise<ChatMessage | null> {
    const { query } = input;
    const before = this.dependencies.rules.replay(query.fen, []);
    if (!before.legalMoves.some((move) => move.uci === query.move.uci)) return null;

    this.cancel();
    const controller = new AbortController();
    this.controller = controller;
    const id = this.nextId++;
    const base: ChatMessage = {
      id,
      question: input.question,
      ply: query.ply,
      move: query.move,
      bestMove: null,
      assessment: null,
      answer: '',
      streaming: true,
      source: 'local',
      issue: null,
      usage: NO_USAGE,
    };
    this.state = { messages: [...this.state.messages, base] };
    this.publish();

    try {
      const beforeAnalysis = await this.dependencies.engine.analyze({
        fen: query.fen,
        options: { ...helpEngineOptions(), multiPv: 2 },
      });
      if (controller.signal.aborted) return null;
      const afterSnapshot = this.dependencies.rules.replay(query.fen, [query.move]);
      const afterAnalysis = await this.dependencies.engine.analyze({
        fen: afterSnapshot.fen,
        options: { ...helpEngineOptions(), multiPv: 1 },
      });
      if (controller.signal.aborted) return null;

      const beforeScore = beforeAnalysis.candidates[0]?.score;
      const afterScore = afterAnalysis.candidates[0]?.score;
      const assessment =
        beforeScore && afterScore
          ? assessMove(
              beforeScore,
              afterScore,
              query.move.color,
              turnOf(query.fen),
              turnOf(afterSnapshot.fen),
              this.dependencies.classification,
            )
          : null;
      const bestMove =
        before.legalMoves.find((move) => move.uci === beforeAnalysis.bestMove) ?? null;
      const facts: ChatMessage = {
        ...base,
        bestMove,
        assessment,
        answer: localChatAnswer(query.move, assessment, bestMove, input.settings),
        source: 'local',
      };
      this.replace(facts);
      this.publish();

      const provider = this.dependencies.providerFactory();
      if (!provider) {
        const local = { ...facts, streaming: false };
        this.replace(local);
        this.publish();
        return local;
      }

      const prompt = buildChatPrompt(
        {
          query,
          queryAssessment: assessment,
          queryScoreAfter: afterScore ?? null,
          bestMove,
          bestScore: beforeScore ?? null,
          history: input.history,
          level: input.level,
          settings: input.settings,
        },
        input.question,
      );
      return await this.streamAnswer(
        provider,
        facts,
        {
          model: input.settings.model,
          systemPrompt: prompt.systemPrompt,
          userPrompt: prompt.userPrompt,
          maxTokens: 500,
        },
        controller,
      );
    } catch {
      if (controller.signal.aborted) return null;
      const failed: ChatMessage = {
        ...base,
        answer: localChatAnswer(query.move, null, null, input.settings),
        streaming: false,
        source: 'fallback',
        issue: { kind: 'engine' },
      };
      this.replace(failed);
      this.publish();
      return failed;
    } finally {
      if (this.controller === controller) this.controller = null;
    }
  }

  private async streamAnswer(
    provider: LlmProvider,
    facts: ChatMessage,
    request: { model: string; systemPrompt: string; userPrompt: string; maxTokens: number },
    controller: AbortController,
  ): Promise<ChatMessage | null> {
    let answer = '';
    const onToken = (token: string) => {
      if (controller.signal.aborted) return;
      answer += token;
      this.replace({ ...facts, answer, streaming: true });
      this.publish();
    };
    try {
      const completion = await this.callProvider(provider, request, controller.signal, onToken);
      if (controller.signal.aborted) return null;
      const final: ChatMessage = {
        ...facts,
        answer: completion.text.trim() || facts.answer,
        streaming: false,
        source: 'llm',
        issue: null,
        usage: completion.usage,
      };
      this.replace(final);
      this.publish();
      return final;
    } catch (error) {
      if (controller.signal.aborted) return null;
      const kind = error instanceof LlmProviderError ? error.kind : 'server';
      const failed: ChatMessage = {
        ...facts,
        streaming: false,
        source: 'fallback',
        issue: { kind },
      };
      this.replace(failed);
      this.publish();
      return failed;
    }
  }

  private replace(message: ChatMessage): void {
    this.state = {
      ...this.state,
      messages: this.state.messages.map((item) => (item.id === message.id ? message : item)),
    };
  }

  private publish(): void {
    this.bus.emit('change', this.state);
  }

  private async callProvider(
    provider: LlmProvider,
    request: { model: string; systemPrompt: string; userPrompt: string; maxTokens: number },
    signal: AbortSignal,
    onToken: (token: string) => void,
  ): Promise<LlmCompletion> {
    const timeout = new AbortController();
    const abort = () => timeout.abort(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => timeout.abort('timeout'), this.dependencies.timeoutMs ?? 45_000);
    try {
      if (!provider.stream) return await provider.complete(request, { signal: timeout.signal });
      try {
        return await provider.stream(request, { signal: timeout.signal, onToken });
      } catch (error) {
        if (error instanceof LlmProviderError && error.kind === 'formatUnsupported') {
          return await provider.complete(request, { signal: timeout.signal });
        }
        throw error;
      }
    } catch (error) {
      if (signal.aborted) throw new LlmProviderError('aborted', 'Pregunta cancelada.');
      if (timeout.signal.aborted) throw new LlmProviderError('timeout', 'Tiempo agotado.');
      throw error;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    }
  }
}
