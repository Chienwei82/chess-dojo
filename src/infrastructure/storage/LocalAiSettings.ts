import { z } from 'zod';
import { DEFAULT_AI_SETTINGS } from '../../config/ai';
import type { AiSettings } from '../../domain/llm';

const STORAGE_KEY = 'chess-dojo:ai-settings:v2';
const schema = z.object({
  provider: z.enum(['openai-compatible', 'anthropic']),
  baseUrl: z.string(),
  model: z.string(),
  reviewModel: z.string(),
  modelPresets: z.array(z.string()),
  inputPricePerMillion: z.number().finite().nonnegative(),
  outputPricePerMillion: z.number().finite().nonnegative(),
  coachFrequency: z.enum(['always', 'mistakes', 'onDemand']),
  explanationDepth: z.enum(['beginner', 'intermediate', 'advanced']),
  language: z.enum(['es', 'en']),
  notation: z.enum(['es', 'en']),
});

export class LocalAiSettings {
  constructor(private readonly storage: Storage) {}

  load(): AiSettings {
    try {
      const raw: unknown = JSON.parse(this.storage.getItem(STORAGE_KEY) ?? 'null');
      const parsed = schema.safeParse(raw);
      return parsed.success ? parsed.data : { ...DEFAULT_AI_SETTINGS };
    } catch {
      return { ...DEFAULT_AI_SETTINGS };
    }
  }

  save(settings: AiSettings): void {
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(schema.parse(settings)));
    } catch {
      // Los ajustes válidos siguen aplicándose en memoria.
    }
  }

  clear(): void {
    try {
      this.storage.removeItem(STORAGE_KEY);
    } catch {
      // Sin datos que borrar si el almacenamiento está bloqueado.
    }
  }
}
