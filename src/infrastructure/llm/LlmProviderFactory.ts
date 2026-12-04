import type { AiSettings } from '../../domain/llm';
import type { LlmProvider } from '../../domain/ports/LlmProvider';
import { AnthropicProvider } from './AnthropicProvider';
import { OpenAiCompatibleProvider } from './OpenAiCompatibleProvider';

export function createLlmProvider(
  settings: AiSettings,
  apiKey: string,
  fetcher?: typeof fetch,
): LlmProvider {
  if (settings.provider === 'anthropic') {
    return new AnthropicProvider(apiKey, undefined, fetcher);
  }
  return new OpenAiCompatibleProvider(settings.baseUrl, apiKey, fetcher);
}
