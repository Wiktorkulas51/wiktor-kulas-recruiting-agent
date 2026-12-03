export type RateLimitScope = "minute" | "daily"

export function errorScope(data: unknown): RateLimitScope | null {
  if (data && typeof data === "object" && "error" in data) {
    const error = (data as { error?: { scope?: unknown } }).error
    if (error?.scope === "minute" || error?.scope === "daily") return error.scope
  }
  return null
}

/** Daily limit is signaled by backend scope or any Retry-After longer than 5 minutes. */
export function isDailyLimit(scope: RateLimitScope | null, retryAfterSeconds: number): boolean {
  return scope === "daily" || retryAfterSeconds > 300
}

export function formatCountdown(totalSeconds: number): string {
  const seconds = Math.max(0, Math.ceil(totalSeconds))
  if (seconds <= 60) return `${seconds} s`
  if (seconds <= 3600) return `${Math.ceil(seconds / 60)} min`
  const totalMinutes = Math.ceil(seconds / 60)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return `${hours} h ${minutes} min`
}

export function formatResetTime(targetMs: number): string {
  const date = new Date(targetMs)
  const hours = String(date.getHours()).padStart(2, "0")
  const minutes = String(date.getMinutes()).padStart(2, "0")
  return `${hours}:${minutes}`
}
