import type { TokenUsage } from './ports/LlmProvider';

export type Language = 'es' | 'en';
export type Notation = 'es' | 'en';
export type ProviderKind = 'openai-compatible' | 'anthropic';
export type CoachFrequency = 'always' | 'mistakes' | 'onDemand';
export type ExplanationDepth = 'beginner' | 'intermediate' | 'advanced';
export type Mood = 'neutral' | 'happy' | 'worried' | 'confident' | 'surprised';

export interface AiSettings {
  provider: ProviderKind;
  baseUrl: string;
  model: string;
  reviewModel: string;
  modelPresets: string[];
  inputPricePerMillion: number;
  outputPricePerMillion: number;
  coachFrequency: CoachFrequency;
  explanationDepth: ExplanationDepth;
  language: Language;
  notation: Notation;
}

export interface UsageTotals extends TokenUsage {
  estimatedCost: number;
}

export function costForUsage(usage: TokenUsage, settings: AiSettings): number {
  return (
    (usage.inputTokens * settings.inputPricePerMillion +
      usage.outputTokens * settings.outputPricePerMillion) /
    1_000_000
  );
}

export function emptyUsage(): UsageTotals {
  return { inputTokens: 0, outputTokens: 0, estimatedCost: 0 };
}

export function addUsage(
  totals: UsageTotals,
  usage: TokenUsage,
  settings: AiSettings,
): UsageTotals {
  return {
    inputTokens: totals.inputTokens + usage.inputTokens,
    outputTokens: totals.outputTokens + usage.outputTokens,
    estimatedCost: totals.estimatedCost + costForUsage(usage, settings),
  };
}
