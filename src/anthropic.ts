import {
  computeCostUsd,
  LIMITS,
  MODEL,
  type AnthropicUsage,
} from "./config";

const ANTHROPIC_API_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";

interface AnthropicMessageResponse {
  content?: Array<{ type: string; text?: string }>;
  stop_reason?: string | null;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_creation_input_tokens?: number;
    cache_read_input_tokens?: number;
  };
}

// Claude Haiku 5.5 enables adaptive thinking by default and counts thinking tokens
// against max_tokens, so the visible answer could be cut or empty. Thinking is off and
// effort is low, leaving the whole output budget for the answer.
// Do not send temperature, top_p or top_k: from API version 2026-10-21 they return 400.
// Version 2023-06-01 is kept because this repo has not migrated to 2026-10-21 yet.
const THINKING_CONFIG = { type: "disabled" } as const;
const OUTPUT_CONFIG = { effort: "low" } as const;

export interface CallAnthropicResult {
  rawText: string;
  stopReason: string | null;
  usage: AnthropicUsage;
  totalInputTokens: number;
  costUsd: number;
}

export class AnthropicApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "AnthropicApiError";
    this.status = status;
  }
}

export async function callAnthropic(params: {
  apiKey: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<CallAnthropicResult> {
  const response = await fetch(ANTHROPIC_API_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": params.apiKey,
      "anthropic-version": ANTHROPIC_VERSION,
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: LIMITS.maxOutputTokens,
      thinking: THINKING_CONFIG,
      output_config: OUTPUT_CONFIG,
      system: [
        {
          type: "text",
          text: params.systemPrompt,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: [
        {
          role: "user",
          content: params.userPrompt,
        },
      ],
    }),
  });

  if (!response.ok) {
    throw new AnthropicApiError(
      response.status,
      `Anthropic API returned HTTP ${response.status}`
    );
  }

  const data = (await response.json()) as AnthropicMessageResponse;
  const rawText = (data.content ?? [])
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text ?? "")
    .join("\n")
    .trim();

  const usage: AnthropicUsage = {
    inputTokens: data.usage?.input_tokens ?? 0,
    outputTokens: data.usage?.output_tokens ?? 0,
    cacheCreationInputTokens: data.usage?.cache_creation_input_tokens ?? 0,
    cacheReadInputTokens: data.usage?.cache_read_input_tokens ?? 0,
  };

  const totalInputTokens =
    usage.inputTokens + usage.cacheCreationInputTokens + usage.cacheReadInputTokens;
  const costUsd = computeCostUsd(usage);

  return {
    rawText,
    stopReason: data.stop_reason ?? null,
    usage,
    totalInputTokens,
    costUsd,
  };
}
