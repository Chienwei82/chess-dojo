import type { AiSettings } from '../domain/llm';

export const DEFAULT_AI_SETTINGS: AiSettings = {
  provider: 'openai-compatible',
  baseUrl: 'https://api.openai.com/v1',
  model: '',
  reviewModel: '',
  modelPresets: [],
  inputPricePerMillion: 0,
  outputPricePerMillion: 0,
  coachFrequency: 'always',
  explanationDepth: 'intermediate',
  language: 'es',
  notation: 'es',
};
