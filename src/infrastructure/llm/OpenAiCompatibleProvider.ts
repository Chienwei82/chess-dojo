import { z } from 'zod';
import type {
  LlmCompletion,
  LlmCompletionRequest,
  LlmProvider,
  LlmStreamOptions,
} from '../../domain/ports/LlmProvider';
import { LlmProviderError } from '../../domain/ports/LlmProvider';
import { fetchWithNetworkErrors, readJson, throwForHttpError } from './http';
import { parseJsonPayload, readServerSentEvents } from './sse';

const responseSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable().optional() }) })),
  usage: z
    .object({
      prompt_tokens: z.number().nonnegative().optional(),
      completion_tokens: z.number().nonnegative().optional(),
    })
    .optional(),
});

const chunkSchema = z.object({
  choices: z
    .array(
      z.object({
        delta: z.object({ content: z.string().nullable().optional() }).optional(),
      }),
    )
    .optional(),
  usage: z
    .object({
      prompt_tokens: z.number().nonnegative().optional(),
      completion_tokens: z.number().nonnegative().optional(),
    })
    .nullable()
    .optional(),
});

const STREAM_HINT = /stream|sse|server-sent/i;

export class OpenAiCompatibleProvider implements LlmProvider {
  private readonly unsupportedJsonModels = new Set<string>();

  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async complete(
    request: LlmCompletionRequest,
    { signal }: { signal: AbortSignal },
  ): Promise<LlmCompletion> {
    const jsonUnsupported = this.unsupportedJsonModels.has(request.model);
    const response = await fetchWithNetworkErrors(
      this.fetcher,
      `${this.baseUrl.replace(/\/+$/, '')}/chat/completions`,
      {
        method: 'POST',
        signal,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: request.model,
          messages: [
            { role: 'system', content: request.systemPrompt },
            { role: 'user', content: request.userPrompt },
          ],
          max_completion_tokens: request.maxTokens,
          ...(!jsonUnsupported ? { response_format: { type: 'json_object' } } : {}),
        }),
      },
    );
    if (!response.ok && response.status === 400 && !jsonUnsupported) {
      const errorBody = await response.clone().text();
      if (/response_format|json_object|json schema/i.test(errorBody)) {
        this.unsupportedJsonModels.add(request.model);
        throw new LlmProviderError(
          'formatUnsupported',
          'El endpoint no admite response_format; el siguiente intento lo omitirá.',
          { status: 400 },
        );
      }
    }
    await throwForHttpError(response);
    const parsed = responseSchema.safeParse(await readJson(response));
    const choice = parsed.success ? parsed.data.choices[0] : undefined;
    if (!parsed.success || !choice?.message.content) {
      throw new Error('La respuesta de Chat Completions no contiene texto.');
    }
    return {
      text: choice.message.content,
      usage: {
        inputTokens: parsed.data.usage?.prompt_tokens ?? 0,
        outputTokens: parsed.data.usage?.completion_tokens ?? 0,
      },
    };
  }

  async stream(
    request: LlmCompletionRequest,
    { signal, onToken }: LlmStreamOptions,
  ): Promise<LlmCompletion> {
    const response = await fetchWithNetworkErrors(
      this.fetcher,
      `${this.baseUrl.replace(/\/+$/, '')}/chat/completions`,
      {
        method: 'POST',
        signal,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({
          model: request.model,
          messages: [
            { role: 'system', content: request.systemPrompt },
            { role: 'user', content: request.userPrompt },
          ],
          max_completion_tokens: request.maxTokens,
          stream: true,
        }),
      },
    );
    if (!response.ok && response.status === 400) {
      const errorBody = await response.clone().text();
      if (STREAM_HINT.test(errorBody)) {
        throw new LlmProviderError(
          'formatUnsupported',
          'El endpoint no admite streaming; se usará la respuesta completa.',
          { status: 400 },
        );
      }
    }
    await throwForHttpError(response);
    let text = '';
    const usage = { inputTokens: 0, outputTokens: 0 };
    for await (const payload of readServerSentEvents(response)) {
      if (payload === '[DONE]') break;
      const parsed = chunkSchema.safeParse(parseJsonPayload(payload));
      if (!parsed.success) continue;
      const delta = parsed.data.choices?.[0]?.delta?.content;
      if (delta) {
        text += delta;
        onToken(delta);
      }
      if (parsed.data.usage) {
        usage.inputTokens = parsed.data.usage.prompt_tokens ?? usage.inputTokens;
        usage.outputTokens = parsed.data.usage.completion_tokens ?? usage.outputTokens;
      }
    }
    if (!text) throw new Error('El flujo de Chat Completions no contiene texto.');
    return { text, usage };
  }
}
