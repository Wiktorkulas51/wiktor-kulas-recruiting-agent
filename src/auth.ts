import { LIMITS } from "./config";
import type { AccessTokenEntry, AuthResult, Env } from "./types";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const SESSION_COOKIE_NAME = "session";

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i]!.toString(16).padStart(2, "0");
  }
  return hex;
}

// Constant-time byte comparison to prevent timing side channels on token hashes
export function constantTimeEqualHex(a: string, b: string): boolean {
  const aLower = a.toLowerCase();
  const bLower = b.toLowerCase();
  const maxLen = Math.max(aLower.length, bLower.length);
  let diff = aLower.length ^ bLower.length;
  for (let i = 0; i < maxLen; i++) {
    const ca = i < aLower.length ? aLower.charCodeAt(i) : 0;
    const cb = i < bLower.length ? bLower.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

export function parseAccessTokens(raw: string | undefined): AccessTokenEntry[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is AccessTokenEntry =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as AccessTokenEntry).label === "string" &&
        typeof (item as AccessTokenEntry).sha256 === "string" &&
        typeof (item as AccessTokenEntry).expiresAt === "string"
    );
  } catch {
    return [];
  }
}

function isTokenExpired(expiresAt: string, nowMs: number): boolean {
  // Date-only values like "2026-12-31" are treated as valid through the end of that UTC day
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(expiresAt)
    ? `${expiresAt}T23:59:59.999Z`
    : expiresAt;
  const expMs = Date.parse(iso);
  if (Number.isNaN(expMs)) return true;
  return nowMs > expMs;
}

export async function verifyAccessToken(
  token: string,
  env: Env,
  nowMs: number = Date.now()
): Promise<AuthResult> {
  if (!token || token.length > 512) {
    return { valid: false };
  }
  const entries = parseAccessTokens(env.ACCESS_TOKENS);
  if (entries.length === 0) {
    return { valid: false };
  }
  const presentedHash = await sha256Hex(token);

  // Iterate all entries without early return to avoid leaking which entry matched
  let matched: AccessTokenEntry | null = null;
  for (const entry of entries) {
    if (constantTimeEqualHex(presentedHash, entry.sha256)) {
      matched = entry;
    }
  }

  if (!matched || isTokenExpired(matched.expiresAt, nowMs)) {
    return { valid: false };
  }

  return {
    valid: true,
    label: matched.label,
    expiresAt: matched.expiresAt,
    tokenHash: matched.sha256.toLowerCase(),
  };
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value: string): Uint8Array | null {
  try {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/");
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + "=".repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function importSessionKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

// Derive a non-reversible tag from the token hash so rotating a token under the
// same label invalidates existing sessions without exposing the raw hash in cookies.
async function deriveSessionTokenTag(tokenSha256: string): Promise<string> {
  const digest = await sha256Hex(`session-token:${tokenSha256.toLowerCase()}`);
  return digest.slice(0, 16);
}

interface SessionPayload {
  label: string;
  tokenTag: string;
  exp: number;
}

export async function createSessionCookieValue(
  label: string,
  tokenSha256: string,
  tokenExpiresAt: string,
  secret: string,
  nowMs: number = Date.now()
): Promise<string> {
  const tokenIso = /^\d{4}-\d{2}-\d{2}$/.test(tokenExpiresAt)
    ? `${tokenExpiresAt}T23:59:59.999Z`
    : tokenExpiresAt;
  const tokenExpSec = Math.floor(Date.parse(tokenIso) / 1000);
  const maxSessionExpSec = Math.floor(nowMs / 1000) + LIMITS.sessionTtlSeconds;
  const exp = Number.isNaN(tokenExpSec)
    ? maxSessionExpSec
    : Math.min(maxSessionExpSec, tokenExpSec);

  const tokenTag = await deriveSessionTokenTag(tokenSha256);
  const payload: SessionPayload = { label, tokenTag, exp };
  const payloadB64 = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await importSessionKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payloadB64));
  const sigB64 = toBase64Url(new Uint8Array(sig));
  return `${payloadB64}.${sigB64}`;
}

export async function verifySessionCookieValue(
  cookieValue: string,
  env: Env,
  nowMs: number = Date.now()
): Promise<AuthResult> {
  if (!cookieValue || !env.SESSION_SECRET) {
    return { valid: false };
  }
  const parts = cookieValue.split(".");
  if (parts.length !== 2) {
    return { valid: false };
  }
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) {
    return { valid: false };
  }

  const sigBytes = fromBase64Url(sigB64);
  if (!sigBytes) {
    return { valid: false };
  }

  const key = await importSessionKey(env.SESSION_SECRET);
  const sigOk = await crypto.subtle.verify(
    "HMAC",
    key,
    sigBytes,
    encoder.encode(payloadB64)
  );
  if (!sigOk) {
    return { valid: false };
  }

  const payloadBytes = fromBase64Url(payloadB64);
  if (!payloadBytes) {
    return { valid: false };
  }

  let payload: SessionPayload;
  try {
    payload = JSON.parse(decoder.decode(payloadBytes)) as SessionPayload;
  } catch {
    return { valid: false };
  }

  if (
    typeof payload.label !== "string" ||
    typeof payload.tokenTag !== "string" ||
    typeof payload.exp !== "number" ||
    Math.floor(nowMs / 1000) > payload.exp
  ) {
    return { valid: false };
  }

  // Ensure the exact token entry (not just its label) is still present and unexpired
  const entries = parseAccessTokens(env.ACCESS_TOKENS);
  let matchingEntry: AccessTokenEntry | null = null;
  for (const entry of entries) {
    if (entry.label !== payload.label || isTokenExpired(entry.expiresAt, nowMs)) {
      continue;
    }
    const expectedTag = await deriveSessionTokenTag(entry.sha256);
    if (constantTimeEqualHex(expectedTag, payload.tokenTag)) {
      matchingEntry = entry;
    }
  }
  if (!matchingEntry) {
    return { valid: false };
  }

  return {
    valid: true,
    label: matchingEntry.label,
    expiresAt: matchingEntry.expiresAt,
    tokenHash: matchingEntry.sha256.toLowerCase(),
  };
}

export function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authorizationHeader.trim());
  return match?.[1] ?? null;
}

export function extractCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      return pair.slice(idx + 1).trim();
    }
  }
  return null;
}

export function buildSessionSetCookieHeader(value: string): string {
  return `${SESSION_COOKIE_NAME}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${LIMITS.sessionTtlSeconds}`;
}

export function buildClearSessionCookieHeader(): string {
  return `${SESSION_COOKIE_NAME}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;
}
