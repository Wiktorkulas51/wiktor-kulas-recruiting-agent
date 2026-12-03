export const APP_NAME = "Wiktor Kulas, agent rekrutacyjny";

export const MODEL = "claude-haiku-5-5";

// Source: https://docs.claude.com pricing for Claude Haiku 5.5 (prompts up to 100k tokens)
export const PRICING_USD_PER_MILLION = {
  input: 0.1,
  cacheWrite5m: 0.125,
  cacheRead: 0.01,
  output: 0.5,
} as const;

export const LIMITS = {
  maxMessageChars: 2000,
  maxHistoryItems: 10,
  maxTotalChars: 12000,
  maxOutputTokens: 700,
  tokenPerMinute: 10,
  tokenPerDay: 200,
  budgetDailyUsd: 2.0,
  budgetTotalUsd: 15.0,
  loginFailuresPerMinute: 5,
  sessionTtlSeconds: 24 * 60 * 60,
  maxSessionBodyBytes: 4 * 1024,
  maxChatBodyBytes: 32 * 1024,
  maxMcpBodyBytes: 32 * 1024,
} as const;

export interface AnthropicUsage {
  inputTokens: number;
  outputTokens: number;
  cacheCreationInputTokens: number;
  cacheReadInputTokens: number;
}

export function computeCostUsd(usage: AnthropicUsage): number {
  const inputCost = (usage.inputTokens / 1_000_000) * PRICING_USD_PER_MILLION.input;
  const cacheWriteCost =
    (usage.cacheCreationInputTokens / 1_000_000) * PRICING_USD_PER_MILLION.cacheWrite5m;
  const cacheReadCost =
    (usage.cacheReadInputTokens / 1_000_000) * PRICING_USD_PER_MILLION.cacheRead;
  const outputCost = (usage.outputTokens / 1_000_000) * PRICING_USD_PER_MILLION.output;
  return roundUsd(inputCost + cacheWriteCost + cacheReadCost + outputCost);
}

// Conservative upper-bound estimate used to reserve budget before calling Anthropic
export function estimateMaxRequestCostUsd(totalPromptChars: number): number {
  const estimatedInputTokens = Math.ceil((totalPromptChars + 4000) / 2.5);
  const maxInputCost =
    (estimatedInputTokens / 1_000_000) * PRICING_USD_PER_MILLION.cacheWrite5m;
  const maxOutputCost =
    (LIMITS.maxOutputTokens / 1_000_000) * PRICING_USD_PER_MILLION.output;
  return roundUsd(maxInputCost + maxOutputCost);
}

export function roundUsd(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}
