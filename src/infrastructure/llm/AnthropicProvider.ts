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

const streamEventSchema = z.object({
  type: z.string(),
  delta: z
    .object({
      type: z.string().optional(),
      text: z.string().optional(),
      stop_reason: z.string().nullable().optional(),
    })
    .optional(),
  message: z
    .object({ usage: z.object({ input_tokens: z.number().nonnegative().optional() }).optional() })
    .optional(),
  usage: z.object({ output_tokens: z.number().nonnegative().optional() }).optional(),
  error: z.object({ message: z.string().optional() }).optional(),
});

const responseSchema = z.object({
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
  usage: z
    .object({
      input_tokens: z.number().nonnegative().optional(),
      output_tokens: z.number().nonnegative().optional(),
    })
    .optional(),
});

export class AnthropicProvider implements LlmProvider {
  constructor(
    private readonly apiKey: string,
    private readonly baseUrl = 'https://api.anthropic.com/v1',
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async complete(
    request: LlmCompletionRequest,
    { signal }: { signal: AbortSignal },
  ): Promise<LlmCompletion> {
    const response = await fetchWithNetworkErrors(
      this.fetcher,
      `${this.baseUrl.replace(/\/+$/, '')}/messages`,
      {
        method: 'POST',
        signal,
        headers: {
          'x-api-key': this.apiKey,
          'anthropic-version': '2026-10-21',
          'anthropic-dangerous-direct-browser-access': 'true',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: request.model,
          max_tokens: request.maxTokens,
          system: request.systemPrompt,
          messages: [{ role: 'user', content: request.userPrompt }],
        }),
      },
    );
    await throwForHttpError(response);
    const parsed = responseSchema.safeParse(await readJson(response));
    const text = parsed.success
      ? parsed.data.content
          .filter((block) => block.type === 'text')
          .map((block) => block.text ?? '')
          .join('\n')
      : '';
    if (!parsed.success || !text) throw new Error('La respuesta de Messages no contiene texto.');
    return {
      text,
      usage: {
        inputTokens: parsed.data.usage?.input_tokens ?? 0,
        outputTokens: parsed.data.usage?.output_tokens ?? 0,
      },
    };
  }

  async stream(
    request: LlmCompletionRequest,
    { signal, onToken }: LlmStreamOptions,
  ): Promise<LlmCompletion> {
    const response = await fetchWithNetworkErrors(
      this.fetcher,
      `${this.baseUrl.replace(/\/+$/, '')}/messages`,
      {
        method: 'POST',
        signal,
        headers: {
          'x-api-key': this.apiKey,
          'anthropic-version': '2026-10-21',
          'anthropic-dangerous-direct-browser-access': 'true',
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({
          model: request.model,
          max_tokens: request.maxTokens,
          system: request.systemPrompt,
          messages: [{ role: 'user', content: request.userPrompt }],
          stream: true,
        }),
      },
    );
    await throwForHttpError(response);
    let text = '';
    const usage = { inputTokens: 0, outputTokens: 0 };
    for await (const payload of readServerSentEvents(response)) {
      if (payload === '[DONE]') break;
      const parsed = streamEventSchema.safeParse(parseJsonPayload(payload));
      if (!parsed.success) continue;
      const event = parsed.data;
      if (event.type === 'error') {
        throw new LlmProviderError('server', event.error?.message ?? 'Error de streaming.');
      }
      if (event.type === 'message_start') {
        usage.inputTokens = event.message?.usage?.input_tokens ?? usage.inputTokens;
      }
      if (event.type === 'content_block_delta' && event.delta?.text) {
        text += event.delta.text;
        onToken(event.delta.text);
      }
      if (event.type === 'message_delta') {
        usage.outputTokens = event.usage?.output_tokens ?? usage.outputTokens;
      }
    }
    if (!text) throw new Error('El flujo de Messages no contiene texto.');
    return { text, usage };
  }
}
