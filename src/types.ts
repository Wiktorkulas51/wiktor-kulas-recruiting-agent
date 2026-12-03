import type { Guard } from "./guard";

export interface Env {
  ASSETS?: Fetcher;
  GUARD: DurableObjectNamespace<Guard>;
  ANTHROPIC_API_KEY: string;
  ACCESS_TOKENS: string;
  SESSION_SECRET: string;
}

export interface AccessTokenEntry {
  label: string;
  sha256: string;
  expiresAt: string;
}

export interface AuthResult {
  valid: boolean;
  label?: string;
  expiresAt?: string;
  tokenHash?: string;
}

export interface ChatHistoryItem {
  role: "user" | "assistant";
  content: string;
}

export interface ChatRequestBody {
  message: string;
  history?: ChatHistoryItem[];
}

export interface ChatUsage {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export interface ChatResponseBody {
  answer: string;
  grounded: boolean;
  language: string;
  usage: ChatUsage;
  limits: {
    remainingToday: number;
  };
}

export type RateLimitScope = "minute" | "daily";

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    scope?: RateLimitScope;
  };
}
