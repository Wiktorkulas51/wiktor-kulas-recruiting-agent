import { Hono, type Context } from "hono";
import { buildAgentCard } from "./agent-card";
import {
  buildClearSessionCookieHeader,
  buildSessionSetCookieHeader,
  createSessionCookieValue,
  extractBearerToken,
  extractCookie,
  SESSION_COOKIE_NAME,
  sha256Hex,
  verifyAccessToken,
  verifySessionCookieValue,
} from "./auth";
import { getGlobalGuardStub, handleChatRequest } from "./chat-service";
import { LIMITS } from "./config";
import { readJsonBodyWithLimit } from "./http";
import { handleMcpPost, SUPPORTED_MCP_PROTOCOL_VERSIONS } from "./mcp";
import { buildOpenApiSpec } from "./openapi";
import { securityHeadersMiddleware } from "./security";
import type { ApiErrorBody, AuthResult, Env, RateLimitScope } from "./types";

export { Guard } from "./guard";

const app = new Hono<{ Bindings: Env }>();

app.use("*", securityHeadersMiddleware);

function apiError(
  c: Context<{ Bindings: Env }>,
  status: 400 | 401 | 403 | 404 | 405 | 413 | 429 | 502 | 503,
  code: string,
  message: string,
  scope?: RateLimitScope
) {
  const body: ApiErrorBody = scope
    ? { error: { code, message, scope } }
    : { error: { code, message } };
  return c.json(body, status);
}

function getClientIp(c: Context<{ Bindings: Env }>): string {
  const cfIp = c.req.header("CF-Connecting-IP");
  if (cfIp && cfIp.trim().length > 0) {
    return cfIp.trim();
  }
  const forwarded = c.req.header("X-Forwarded-For");
  if (forwarded && forwarded.trim().length > 0) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return "unknown";
}

async function authenticateBearer(c: Context<{ Bindings: Env }>): Promise<AuthResult> {
  const bearer = extractBearerToken(c.req.header("Authorization"));
  if (!bearer) return { valid: false };
  return verifyAccessToken(bearer, c.env);
}

async function authenticateChat(c: Context<{ Bindings: Env }>): Promise<AuthResult> {
  const bearerResult = await authenticateBearer(c);
  if (bearerResult.valid) {
    return bearerResult;
  }
  const cookieVal = extractCookie(c.req.header("Cookie"), SESSION_COOKIE_NAME);
  if (!cookieVal) {
    return { valid: false };
  }
  return verifySessionCookieValue(cookieVal, c.env);
}

// Health check returns strictly {"status":"ok"} with no extra configuration or model metadata
app.get("/api/v1/health", (c) => {
  return c.json({ status: "ok" }, 200);
});

app.post("/api/v1/session", async (c) => {
  const ipHash = await sha256Hex(getClientIp(c));
  const guard = getGlobalGuardStub(c.env);
  const loginAttempt = await guard.reserveLoginAttempt(ipHash);

  if (!loginAttempt.allowed) {
    c.header("Retry-After", String(loginAttempt.retryAfterSeconds));
    return apiError(
      c,
      429,
      "rate_limited",
      "Zbyt wiele nieudanych prób logowania. Spróbuj ponownie za minutę.",
      "minute"
    );
  }

  // Malformed, oversized, or invalid login requests intentionally keep the reserved failure slot.
  const parsed = await readJsonBodyWithLimit(c.req.raw, LIMITS.maxSessionBodyBytes);
  if (!parsed.ok) {
    if (parsed.reason === "too_large") {
      return apiError(
        c,
        413,
        "payload_too_large",
        "Treść żądania przekracza dozwolony rozmiar."
      );
    }
    return apiError(c, 400, "validation_error", "Nieprawidłowy format JSON.");
  }

  const body = parsed.data as { accessCode?: unknown } | null;
  if (typeof body?.accessCode !== "string" || body.accessCode.trim().length === 0) {
    return apiError(c, 400, "validation_error", "Pole accessCode jest wymagane.");
  }

  const auth = await verifyAccessToken(body.accessCode.trim(), c.env);
  if (!auth.valid || !auth.label || !auth.expiresAt || !auth.tokenHash) {
    return apiError(c, 401, "unauthorized", "Nieprawidłowy lub wygasły kod dostępu.");
  }

  await guard.releaseLoginAttempt(loginAttempt.attemptId);

  if (!c.env.SESSION_SECRET) {
    return apiError(c, 503, "service_unavailable", "Sesje webowe są chwilowo niedostępne.");
  }

  const cookieValue = await createSessionCookieValue(
    auth.label,
    auth.tokenHash,
    auth.expiresAt,
    c.env.SESSION_SECRET
  );
  c.header("Set-Cookie", buildSessionSetCookieHeader(cookieValue));
  return c.json({ authenticated: true, label: auth.label }, 200);
});

app.delete("/api/v1/session", (c) => {
  c.header("Set-Cookie", buildClearSessionCookieHeader());
  return c.json({ authenticated: false }, 200);
});

app.post("/api/v1/chat", async (c) => {
  const auth = await authenticateChat(c);
  if (!auth.valid || !auth.label) {
    return apiError(c, 401, "unauthorized", "Wymagana autoryzacja ważnym tokenem lub sesją.");
  }

  const parsed = await readJsonBodyWithLimit(c.req.raw, LIMITS.maxChatBodyBytes);
  if (!parsed.ok) {
    if (parsed.reason === "too_large") {
      return apiError(
        c,
        413,
        "payload_too_large",
        "Treść żądania przekracza dozwolony rozmiar."
      );
    }
    return apiError(c, 400, "validation_error", "Nieprawidłowy format JSON.");
  }

  const result = await handleChatRequest({
    rawBody: parsed.data,
    tokenLabel: auth.label,
    env: c.env,
  });

  if (!result.ok) {
    if (result.status === 429 && result.retryAfterSeconds !== undefined) {
      c.header("Retry-After", String(result.retryAfterSeconds));
    }
    return apiError(c, result.status, result.code, result.message, result.scope);
  }

  return c.json(result.data, 200);
});

app.get("/openapi.json", (c) => {
  const origin = new URL(c.req.url).origin;
  return c.json(buildOpenApiSpec(origin), 200);
});

app.get("/.well-known/agent.json", (c) => {
  const origin = new URL(c.req.url).origin;
  return c.json(buildAgentCard(origin), 200);
});

app.all("/mcp", async (c) => {
  // Per MCP Streamable HTTP 2025-06-18, reject foreign Origin headers to prevent DNS rebinding / CSRF.
  const originHeader = c.req.header("Origin");
  if (originHeader !== undefined) {
    const expectedOrigin = new URL(c.req.url).origin;
    if (originHeader.trim() !== expectedOrigin) {
      return apiError(c, 403, "forbidden", "Niedozwolony nagłówek Origin dla endpointu MCP.");
    }
  }

  const auth = await authenticateBearer(c);
  if (!auth.valid || !auth.label) {
    return apiError(c, 401, "unauthorized", "Wymagany ważny token Bearer.");
  }
  if (c.req.method !== "POST") {
    c.header("Allow", "POST");
    return apiError(c, 405, "method_not_allowed", "Endpoint MCP obsługuje wyłącznie metodę POST.");
  }

  // Per MCP 2025-06-18, absent MCP-Protocol-Version defaults to 2025-03-26; unsupported values return 400.
  const protocolVersionHeader = c.req.header("MCP-Protocol-Version");
  if (
    protocolVersionHeader !== undefined &&
    !SUPPORTED_MCP_PROTOCOL_VERSIONS.has(protocolVersionHeader.trim())
  ) {
    return apiError(
      c,
      400,
      "validation_error",
      "Nieobsługiwana wersja protokołu w nagłówku MCP-Protocol-Version."
    );
  }

  return handleMcpPost(c, auth.label);
});

// Explicitly block any admin path so it always returns 404 JSON
app.all("/admin", (c) => apiError(c, 404, "not_found", "Nie znaleziono zasobu."));
app.all("/admin/*", (c) => apiError(c, 404, "not_found", "Nie znaleziono zasobu."));

// Everything else under /api returns 404 JSON
app.all("/api/*", (c) => apiError(c, 404, "not_found", "Nie znaleziono zasobu."));

// Fall through to Workers Static Assets for UI and /docs
app.all("*", async (c) => {
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return apiError(c, 404, "not_found", "Nie znaleziono zasobu.");
});

export default app;
