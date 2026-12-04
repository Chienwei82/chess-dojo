export type LlmErrorKind =
  | 'authentication'
  | 'rateLimit'
  | 'timeout'
  | 'network'
  | 'server'
  | 'invalidRequest'
  | 'formatUnsupported'
  | 'aborted';

export class LlmProviderError extends Error {
  readonly status: number | undefined;
  readonly retryAfterMs: number | undefined;

  constructor(
    readonly kind: LlmErrorKind,
    message: string,
    readonly options: {
      status?: number | undefined;
      retryAfterMs?: number | undefined;
      cause?: unknown;
    } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'LlmProviderError';
    this.status = options.status;
    this.retryAfterMs = options.retryAfterMs;
  }
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface LlmCompletionRequest {
  model: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
}

export interface LlmCompletion {
  text: string;
  usage: TokenUsage;
}

export interface LlmProvider {
  complete(request: LlmCompletionRequest, options: { signal: AbortSignal }): Promise<LlmCompletion>;
}
