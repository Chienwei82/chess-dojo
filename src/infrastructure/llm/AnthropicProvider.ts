import { z } from 'zod';
import type {
  LlmCompletion,
  LlmCompletionRequest,
  LlmProvider,
} from '../../domain/ports/LlmProvider';
import { fetchWithNetworkErrors, readJson, throwForHttpError } from './http';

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
}
