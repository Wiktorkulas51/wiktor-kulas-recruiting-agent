import { callAnthropic } from "./anthropic";
import { estimateMaxRequestCostUsd } from "./config";
import {
  buildSystemPrompt,
  buildUserPrompt,
  getKnowledgeText,
  type ParsedModelOutput,
  parseModelOutput,
} from "./prompt";
import { detectInjectionSuspect } from "./security";
import type { ChatResponseBody, Env, RateLimitScope } from "./types";
import { validateChatInput } from "./validation";

// Fixed replies for stop reasons where the model's own text is not usable.
// Partial or refused text is never shown, because truncated JSON would leak raw fragments.
const REFUSAL_ANSWER =
  "Nie mogę odpowiedzieć na to pytanie. Mogę odpowiedzieć na pytania o doświadczenie i profil zawodowy Wiktora Kulasa.";
const TRUNCATED_ANSWER =
  "Odpowiedź była za długa i została przerwana. Zapytaj proszę krócej albo zapytaj Wiktora bezpośrednio.";

export type ChatServiceResult =
  | { ok: true; data: ChatResponseBody }
  | {
      ok: false;
      status: 400 | 429 | 502 | 503;
      code: string;
      message: string;
      scope?: RateLimitScope;
      retryAfterSeconds?: number;
    };

function parseCompletion(stopReason: string | null, rawText: string): ParsedModelOutput {
  if (stopReason === "refusal") {
    return { answer: REFUSAL_ANSWER, grounded: false, language: "pl" };
  }
  if (stopReason === "max_tokens") {
    return { answer: TRUNCATED_ANSWER, grounded: false, language: "pl" };
  }
  return parseModelOutput(rawText);
}

export function getGlobalGuardStub(env: Env) {
  const id = env.GUARD.idFromName("global-guard");
  return env.GUARD.get(id);
}

export async function handleChatRequest(params: {
  rawBody: unknown;
  tokenLabel: string;
  env: Env;
}): Promise<ChatServiceResult> {
  const validation = validateChatInput(params.rawBody);
  if (!validation.ok) {
    return {
      ok: false,
      status: 400,
      code: "validation_error",
      message: validation.message,
    };
  }

  const { message, history, totalChars } = validation.value;
  const knowledgeText = getKnowledgeText();
  const systemPrompt = buildSystemPrompt(knowledgeText);
  const userPrompt = buildUserPrompt(message, history);
  const injectionFlag = detectInjectionSuspect(message, history);
  const estimatedCostUsd = estimateMaxRequestCostUsd(
    systemPrompt.length + totalChars
  );

  const guard = getGlobalGuardStub(params.env);
  const reservation = await guard.checkAndReserve({
    label: params.tokenLabel,
    estimatedCostUsd,
  });

  if (!reservation.allowed) {
    if (reservation.reason === "rate_limit") {
      const message =
        reservation.scope === "daily"
          ? "Dzienny limit zapytań dla tego tokenu został wykorzystany."
          : "Przekroczono limit zapytań. Spróbuj ponownie za chwilę.";
      return {
        ok: false,
        status: 429,
        code: "rate_limited",
        message,
        scope: reservation.scope,
        retryAfterSeconds: reservation.retryAfterSeconds,
      };
    }
    return {
      ok: false,
      status: 503,
      code: "budget_exhausted",
      message: "Wyczerpano budżet zapytań dla tej instancji.",
    };
  }

  if (!params.env.ANTHROPIC_API_KEY) {
    await guard.settle({
      reservationId: reservation.reservationId,
      label: params.tokenLabel,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      injectionFlag,
      failed: true,
    });
    return {
      ok: false,
      status: 503,
      code: "service_unavailable",
      message: "Usługa modelu jest chwilowo niedostępna.",
    };
  }

  try {
    const completion = await callAnthropic({
      apiKey: params.env.ANTHROPIC_API_KEY,
      systemPrompt,
      userPrompt,
    });

    await guard.settle({
      reservationId: reservation.reservationId,
      label: params.tokenLabel,
      inputTokens: completion.totalInputTokens,
      outputTokens: completion.usage.outputTokens,
      costUsd: completion.costUsd,
      injectionFlag,
    });

    const parsed = parseCompletion(completion.stopReason, completion.rawText);
    return {
      ok: true,
      data: {
        answer: parsed.answer,
        grounded: parsed.grounded,
        language: parsed.language,
        usage: {
          inputTokens: completion.totalInputTokens,
          outputTokens: completion.usage.outputTokens,
          costUsd: completion.costUsd,
        },
        limits: {
          remainingToday: reservation.remainingToday,
        },
      },
    };
  } catch (error) {
    await guard.settle({
      reservationId: reservation.reservationId,
      label: params.tokenLabel,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      injectionFlag,
      failed: true,
    });

    // Every upstream failure is 502 with no upstream details. Anthropic's 429 is not
    // forwarded as 429, since that code means this service's own rate limit.
    return {
      ok: false,
      status: 502,
      code: "upstream_error",
      message: "Nie udało się uzyskać odpowiedzi od modelu. Spróbuj ponownie.",
    };
  }
}
