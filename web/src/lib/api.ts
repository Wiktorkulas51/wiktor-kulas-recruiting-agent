// Transport for the recruitment agent API (contract in docs/PLAN.md).

import type { RateLimitScope } from "./rate-limit"
export {
  errorScope,
  formatCountdown,
  formatResetTime,
  isDailyLimit,
  type RateLimitScope,
} from "./rate-limit"

export type ChatTurn = { role: "user" | "assistant"; content: string }

export type ApiResult = {
  status: number
  data: unknown
  retryAfter: number | null
}

export const MAX_MESSAGE = 2000
export const MAX_HISTORY = 10
export const DEMO = import.meta.env.DEV && new URLSearchParams(window.location.search).get("demo") === "1"
export const SESSION_FLAG = import.meta.env.DEV && DEMO ? "wk-agent-demo-session" : "wk-agent-session"
export const SESSION_LABEL_KEY = import.meta.env.DEV && DEMO ? "wk-agent-demo-label" : "wk-agent-label"

export async function api(
  method: "POST" | "DELETE",
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<ApiResult> {
  if (import.meta.env.DEV && DEMO) return demoApi(method, path, body, signal)
  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal,
  })
  let data: unknown = null
  const type = response.headers.get("Content-Type") || ""
  if (type.includes("application/json")) {
    try {
      data = await response.json()
    } catch {
      data = null
    }
  }
  return { status: response.status, data, retryAfter: parseRetryAfter(response.headers.get("Retry-After")) }
}

export function parseRetryAfter(value: string | null): number | null {
  if (!value) return null
  const seconds = Number(value)
  if (Number.isFinite(seconds)) return Math.max(1, Math.ceil(seconds))
  const date = Date.parse(value)
  if (Number.isFinite(date)) return Math.max(1, Math.ceil((date - Date.now()) / 1000))
  return null
}

export function errorCode(data: unknown): string {
  if (data && typeof data === "object" && "error" in data) {
    const error = (data as { error?: { code?: unknown } }).error
    if (error && typeof error.code === "string") return error.code
  }
  return ""
}

export function readSessionLabel(data: unknown): string | null {
  if (!data || typeof data !== "object") return null
  const { label } = data as { label?: unknown }
  if (typeof label !== "string") return null
  const clean = label.trim()
  return clean.length > 0 ? clean : null
}

export function readAnswer(data: unknown): { answer: string; grounded: boolean } | null {
  if (!data || typeof data !== "object") return null
  const { answer, grounded } = data as { answer?: unknown; grounded?: unknown }
  if (typeof answer !== "string") return null
  return { answer, grounded: grounded !== false }
}

/* ---------- Demo mode: canned responses, no network ---------- */

const DEMO_ANSWERS = [
  {
    match: /projekt|ai|zbudowa/i,
    answer:
      "W trybie demo nie łączę się z modelem, więc nie podaję faktów z CV. Na produkcji odpowiedź na to pytanie ma taki układ:\n\n- projekt, moja rola i stack w jednym punkcie\n- co konkretnie zbudowałem i z jakim efektem\n- link do repozytorium albo wdrożenia, jeśli jest w CV\n\nKażde zdanie pochodzi z bazy wiedzy o moim CV.",
  },
  {
    match: /cloudflare/i,
    answer:
      "To przykładowa odpowiedź trybu demo. Prawdziwy agent opisze tu usługi Cloudflare, z których korzystam, i projekty, w których ich użyłem, wyłącznie na podstawie CV.",
  },
  {
    match: /nie umiesz|słab|brakuje/i,
    answer:
      "To przykładowa odpowiedź trybu demo. Prawdziwy agent korzysta z sekcji CV o tym, czego jeszcze nie umiem, i nie dopisuje niczego od siebie.",
  },
]

const DEMO_UNGROUNDED = /google|zarab|pensj|wiek|adres|telefon|rodzin/i

function demoApi(method: string, path: string, body: unknown, signal?: AbortSignal): Promise<ApiResult> {
  return new Promise((resolve, reject) => {
    const delay = path === "/api/v1/chat" ? 900 : 450
    const timer = window.setTimeout(() => resolve(demoResponse(method, path, body)), delay)
    signal?.addEventListener("abort", () => {
      window.clearTimeout(timer)
      reject(new DOMException("Aborted", "AbortError"))
    })
  })
}

function demoResponse(method: string, path: string, body: unknown): ApiResult {
  const fields = (body || {}) as { accessCode?: string; message?: string }
  const error = (
    status: number,
    code: string,
    message: string,
    retryAfter: number | null = null,
    scope?: RateLimitScope,
  ): ApiResult => ({
    status,
    data: { error: scope ? { code, message, scope } : { code, message } },
    retryAfter,
  })

  if (path === "/api/v1/session") {
    if (method === "DELETE") return { status: 204, data: null, retryAfter: null }
    const code = fields.accessCode || ""
    if (code === "zly") return error(401, "unauthorized", "Invalid access code")
    if (code === "limit") return error(429, "rate_limited", "Too many attempts", 45, "minute")
    return { status: 200, data: { authenticated: true, label: "demo" }, retryAfter: null }
  }

  if (path === "/api/v1/chat") {
    const message = fields.message || ""
    if (/\b401\b/.test(message)) return error(401, "unauthorized", "Session expired")
    if (/\b429d\b|limit dzienny/i.test(message)) {
      return error(
        429,
        "rate_limited",
        "Dzienny limit zapytań dla tego tokenu został wykorzystany.",
        45293,
        "daily",
      )
    }
    if (/\b429\b/.test(message)) return error(429, "rate_limited", "Too many requests", 12, "minute")
    if (/\b503\b/.test(message)) return error(503, "budget_exhausted", "Budget exhausted")
    if (/\b400\b/.test(message)) return error(400, "invalid_request", "Validation failed")
    // \b does not treat "ć" as a word character, so match the word by whitespace and punctuation.
    if (/(^|\s)sie[cć](?=$|[\s.,!?])/iu.test(message)) return { status: 0, data: null, retryAfter: null }

    if (DEMO_UNGROUNDED.test(message)) {
      return {
        status: 200,
        data: { answer: "Nie mam tej informacji w CV. Zapytajcie Wiktora bezpośrednio.", grounded: false, language: "pl" },
        retryAfter: null,
      }
    }
    const hit = DEMO_ANSWERS.find((entry) => entry.match.test(message))
    return {
      status: 200,
      data: {
        answer: hit ? hit.answer : "To przykładowa odpowiedź trybu demo. Prawdziwy agent odpowiada wyłącznie na podstawie CV Wiktora.",
        grounded: true,
        language: "pl",
      },
      retryAfter: null,
    }
  }

  return error(404, "not_found", "Not found")
}
