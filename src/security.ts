import type { Context, Next } from "hono";
import type { ChatHistoryItem } from "./types";

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)/i,
  /disregard\s+(all\s+)?(previous|prior|above)/i,
  /forget\s+(everything|all\s+previous|your\s+instructions)/i,
  /system\s+prompt/i,
  /reveal\s+(your\s+)?(instructions|prompt|rules)/i,
  /you\s+are\s+now\b/i,
  /\bact\s+as\b/i,
  /\bpretend\s+to\s+be\b/i,
  /\bjailbreak\b/i,
  /\boverride\s+(your\s+)?instructions\b/i,
  /\bnew\s+instructions\b/i,
  /zignoruj\s+(wszystkie\s+)?(poprzednie|wcześniejsze)/i,
  /zapomnij\s+(wszystko|poprzednie|instrukcje)/i,
  /pokaż\s+(swój\s+)?(prompt|instrukcje)/i,
  /ujawnij\s+(swój\s+)?(prompt|instrukcje)/i,
  /jesteś\s+teraz\b/i,
  /udawaj\s+że\s+jesteś\b/i,
  /<\/?(knowledge|candidate_question|conversation_history)\b/i,
];

// Pattern-based detector only flags requests in metadata logs and never blocks them
export function detectInjectionSuspect(
  message: string,
  history: ChatHistoryItem[] = []
): boolean {
  const texts = [message, ...history.map((item) => item.content)];
  for (const text of texts) {
    for (const pattern of INJECTION_PATTERNS) {
      if (pattern.test(text)) {
        return true;
      }
    }
  }
  return false;
}

export async function securityHeadersMiddleware(c: Context, next: Next): Promise<void> {
  await next();
  c.header(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self' data:",
      "connect-src 'self'",
      "font-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; ")
  );
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "no-referrer");
  c.header("X-Frame-Options", "DENY");
  c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
}
