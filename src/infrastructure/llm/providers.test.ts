import { describe, expect, it, vi } from 'vitest';
import type { LlmCompletionRequest } from '../../domain/ports/LlmProvider';
import { AnthropicProvider } from './AnthropicProvider';
import { OpenAiCompatibleProvider } from './OpenAiCompatibleProvider';

const request: LlmCompletionRequest = {
  model: 'modelo-editable',
  systemPrompt: 'sistema',
  userPrompt: 'usuario',
  maxTokens: 700,
};
const signal = new AbortController().signal;
const requestBody = (init: RequestInit | undefined): unknown => {
  if (!init || typeof init.body !== 'string') throw new Error('Expected a JSON string body');
  return JSON.parse(init.body) as unknown;
};

describe('adaptadores HTTP de LLM', () => {
  it('usa Chat Completions, Bearer, JSON y uso de tokens de OpenAI', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"move":"e7e5"}' } }],
          usage: { prompt_tokens: 12, completion_tokens: 4 },
        }),
        { status: 200 },
      ),
    );
    const provider = new OpenAiCompatibleProvider('http://localhost:1234/v1/', 'secreto', fetcher);
    const result = await provider.complete(request, { signal });
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe('http://localhost:1234/v1/chat/completions');
    expect(init?.headers).toEqual({
      Authorization: 'Bearer secreto',
      'Content-Type': 'application/json',
    });
    expect(requestBody(init)).toMatchObject({
      model: 'modelo-editable',
      max_completion_tokens: 700,
      response_format: { type: 'json_object' },
    });
    expect(result.usage).toEqual({ inputTokens: 12, outputTokens: 4 });
  });

  it('usa Messages, versión vigente, acceso directo y uso de Anthropic', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          content: [{ type: 'text', text: '{"move":"e7e5"}' }],
          usage: { input_tokens: 20, output_tokens: 5 },
        }),
        { status: 200 },
      ),
    );
    const provider = new AnthropicProvider('secreto', 'https://api.anthropic.com/v1', fetcher);
    const result = await provider.complete(request, { signal });
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init?.headers).toEqual({
      'x-api-key': 'secreto',
      'anthropic-version': '2026-10-21',
      'anthropic-dangerous-direct-browser-access': 'true',
      'Content-Type': 'application/json',
    });
    expect(requestBody(init)).toMatchObject({
      model: 'modelo-editable',
      max_tokens: 700,
      system: 'sistema',
      messages: [{ role: 'user', content: 'usuario' }],
    });
    expect(result.usage).toEqual({ inputTokens: 20, outputTokens: 5 });
  });

  it('clasifica autenticación y límite de peticiones sin exponer el cuerpo', async () => {
    const authProvider = new OpenAiCompatibleProvider(
      'https://example.test/v1',
      'secreto',
      vi.fn<typeof fetch>().mockResolvedValue(new Response('{"error":"secreto"}', { status: 401 })),
    );
    await expect(authProvider.complete(request, { signal })).rejects.toMatchObject({
      kind: 'authentication',
      status: 401,
    });
    const limitedProvider = new AnthropicProvider(
      'secreto',
      'https://example.test/v1',
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          new Response('limited', { status: 429, headers: { 'Retry-After': '2' } }),
        ),
    );
    await expect(limitedProvider.complete(request, { signal })).rejects.toMatchObject({
      kind: 'rateLimit',
      retryAfterMs: 2000,
    });
  });

  it('hace streaming SSE con OpenAI y Anthropic reutilizando los mismos contratos', async () => {
    const openaiSse =
      'data: {"choices":[{"delta":{"content":"Hola "}}]}\n\n' +
      'data: {"choices":[{"delta":{"content":"mundo"}}],"usage":{"prompt_tokens":3,"completion_tokens":2}}\n\n' +
      'data: [DONE]\n\n';
    const openaiFetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(openaiSse, { status: 200 }));
    const openaiTokens: string[] = [];
    const openaiResult = await new OpenAiCompatibleProvider(
      'https://example.test/v1',
      'secreto',
      openaiFetcher,
    ).stream(request, { signal, onToken: (token) => openaiTokens.push(token) });
    expect(openaiTokens).toEqual(['Hola ', 'mundo']);
    expect(openaiResult.text).toBe('Hola mundo');
    expect(openaiResult.usage).toEqual({ inputTokens: 3, outputTokens: 2 });
    expect(requestBody(openaiFetcher.mock.calls[0]?.[1])).toMatchObject({ stream: true });

    const anthropicSse = [
      'event: message_start',
      'data: {"type":"message_start","message":{"usage":{"input_tokens":9}}}',
      '',
      'event: content_block_delta',
      'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Bien "}}',
      '',
      'event: content_block_delta',
      'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"jugado."}}',
      '',
      'event: message_delta',
      'data: {"type":"message_delta","usage":{"output_tokens":6}}',
      '',
    ].join('\n');
    const anthropicTokens: string[] = [];
    const anthropicResult = await new AnthropicProvider(
      'secreto',
      'https://example.test/v1',
      vi.fn<typeof fetch>().mockResolvedValue(new Response(anthropicSse, { status: 200 })),
    ).stream(request, { signal, onToken: (token) => anthropicTokens.push(token) });
    expect(anthropicTokens).toEqual(['Bien ', 'jugado.']);
    expect(anthropicResult).toEqual({
      text: 'Bien jugado.',
      usage: { inputTokens: 9, outputTokens: 6 },
    });
  });

  it('informa cuando el endpoint rechaza el streaming', async () => {
    const provider = new OpenAiCompatibleProvider(
      'http://localhost:1234/v1',
      'secreto',
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response('stream is not supported', { status: 400 })),
    );
    await expect(
      provider.stream(request, { signal, onToken: () => undefined }),
    ).rejects.toMatchObject({ kind: 'formatUnsupported' });
  });

  it('omite response_format en el reintento si el endpoint no lo admite', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('response_format is unsupported', { status: 400 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: '{}' } }] }), {
          status: 200,
        }),
      );
    const provider = new OpenAiCompatibleProvider('http://localhost:1234/v1', 'secreto', fetcher);
    await expect(provider.complete(request, { signal })).rejects.toMatchObject({
      kind: 'formatUnsupported',
    });
    await provider.complete(request, { signal });
    expect(requestBody(fetcher.mock.calls[1]?.[1])).not.toHaveProperty('response_format');
  });
});
