import { DurableObject } from "cloudflare:workers";
import { LIMITS, roundUsd } from "./config";
import type { Env, RateLimitScope } from "./types";

const STALE_RESERVATION_MS = 5 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;

export type ReserveResult =
  | {
      allowed: true;
      reservationId: string;
      remainingToday: number;
    }
  | {
      allowed: false;
      reason: "rate_limit";
      scope: RateLimitScope;
      retryAfterSeconds: number;
    }
  | {
      allowed: false;
      reason: "budget_exhausted";
    };

export interface SettleParams {
  reservationId: string;
  label: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  injectionFlag: boolean;
  failed?: boolean;
  nowMs?: number;
}

export type LoginReserveResult =
  | {
      allowed: true;
      attemptId: number;
    }
  | {
      allowed: false;
      retryAfterSeconds: number;
    };

function utcDayString(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function secondsUntilNextUtcDay(nowMs: number): number {
  const now = new Date(nowMs);
  const nextMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
    0
  );
  return Math.max(1, Math.ceil((nextMidnight - nowMs) / 1000));
}

export class Guard extends DurableObject<Env> {
  private readonly sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.initSchema();
  }

  private initSchema(): void {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS token_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        label TEXT NOT NULL,
        ts_ms INTEGER NOT NULL,
        day TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_token_requests_label_ts
        ON token_requests (label, ts_ms);
      CREATE INDEX IF NOT EXISTS idx_token_requests_label_day
        ON token_requests (label, day);

      CREATE TABLE IF NOT EXISTS budget_reservations (
        id TEXT PRIMARY KEY,
        day TEXT NOT NULL,
        reserved_usd REAL NOT NULL,
        settled_usd REAL,
        status TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_budget_reservations_day
        ON budget_reservations (day);

      CREATE TABLE IF NOT EXISTS login_failures (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ip_hash TEXT NOT NULL,
        ts_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_login_failures_ip_ts
        ON login_failures (ip_hash, ts_ms);

      CREATE TABLE IF NOT EXISTS request_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        label TEXT NOT NULL,
        ts_ms INTEGER NOT NULL,
        input_tokens INTEGER NOT NULL,
        output_tokens INTEGER NOT NULL,
        cost_usd REAL NOT NULL,
        injection_flag INTEGER NOT NULL
      );
    `);
  }

  // Atomically checks per-token rate limits and global budget before calling the model
  checkAndReserve(params: {
    label: string;
    estimatedCostUsd: number;
    nowMs?: number;
  }): ReserveResult {
    const nowMs = params.nowMs ?? Date.now();
    const day = utcDayString(nowMs);
    const minuteCutoff = nowMs - MINUTE_MS;

    return this.ctx.storage.transactionSync(() => {
      // Prune old request rows and expire abandoned reservations from crashed workers
      this.sql.exec("DELETE FROM token_requests WHERE ts_ms < ?", nowMs - TWO_DAYS_MS);
      this.sql.exec(
        "UPDATE budget_reservations SET status = 'expired', settled_usd = 0 WHERE status = 'reserved' AND created_at_ms < ?",
        nowMs - STALE_RESERVATION_MS
      );

      const minuteRow = this.sql
        .exec<{ cnt: number; oldest_ts: number | null }>(
          "SELECT COUNT(*) AS cnt, MIN(ts_ms) AS oldest_ts FROM token_requests WHERE label = ? AND ts_ms > ?",
          params.label,
          minuteCutoff
        )
        .one();

      if (minuteRow.cnt >= LIMITS.tokenPerMinute) {
        const oldestTs = minuteRow.oldest_ts ?? nowMs;
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((oldestTs + MINUTE_MS - nowMs) / 1000)
        );
        return {
          allowed: false,
          reason: "rate_limit",
          scope: "minute",
          retryAfterSeconds,
        };
      }

      const dayRow = this.sql
        .exec<{ cnt: number }>(
          "SELECT COUNT(*) AS cnt FROM token_requests WHERE label = ? AND day = ?",
          params.label,
          day
        )
        .one();

      if (dayRow.cnt >= LIMITS.tokenPerDay) {
        return {
          allowed: false,
          reason: "rate_limit",
          scope: "daily",
          retryAfterSeconds: secondsUntilNextUtcDay(nowMs),
        };
      }

      const spendDailyRow = this.sql
        .exec<{ total: number }>(
          `SELECT COALESCE(SUM(
            CASE
              WHEN status = 'settled' THEN settled_usd
              WHEN status = 'reserved' THEN reserved_usd
              ELSE 0
            END
          ), 0) AS total FROM budget_reservations WHERE day = ?`,
          day
        )
        .one();

      const spendTotalRow = this.sql
        .exec<{ total: number }>(
          `SELECT COALESCE(SUM(
            CASE
              WHEN status = 'settled' THEN settled_usd
              WHEN status = 'reserved' THEN reserved_usd
              ELSE 0
            END
          ), 0) AS total FROM budget_reservations`
        )
        .one();

      const estimated = Math.max(0, params.estimatedCostUsd);
      if (
        spendDailyRow.total + estimated > LIMITS.budgetDailyUsd ||
        spendTotalRow.total + estimated > LIMITS.budgetTotalUsd
      ) {
        return {
          allowed: false,
          reason: "budget_exhausted",
        };
      }

      const reservationId = crypto.randomUUID();
      this.sql.exec(
        "INSERT INTO token_requests (label, ts_ms, day) VALUES (?, ?, ?)",
        params.label,
        nowMs,
        day
      );
      this.sql.exec(
        "INSERT INTO budget_reservations (id, day, reserved_usd, settled_usd, status, created_at_ms) VALUES (?, ?, ?, NULL, 'reserved', ?)",
        reservationId,
        day,
        roundUsd(estimated),
        nowMs
      );

      return {
        allowed: true,
        reservationId,
        remainingToday: Math.max(0, LIMITS.tokenPerDay - (dayRow.cnt + 1)),
      };
    });
  }

  // Settles the budget reservation with real usage and stores metadata-only log (no message content)
  settle(params: SettleParams): void {
    const nowMs = params.nowMs ?? Date.now();
    const finalCost = params.failed ? 0 : roundUsd(Math.max(0, params.costUsd));

    this.ctx.storage.transactionSync(() => {
      this.sql.exec(
        "UPDATE budget_reservations SET status = 'settled', settled_usd = ? WHERE id = ?",
        finalCost,
        params.reservationId
      );
      this.sql.exec(
        "INSERT INTO request_logs (label, ts_ms, input_tokens, output_tokens, cost_usd, injection_flag) VALUES (?, ?, ?, ?, ?, ?)",
        params.label,
        nowMs,
        params.failed ? 0 : params.inputTokens,
        params.failed ? 0 : params.outputTokens,
        finalCost,
        params.injectionFlag ? 1 : 0
      );
    });
  }

  // Atomically checks and reserves a login failure slot so parallel brute-force attempts cannot race past the limit.
  reserveLoginAttempt(ipHash: string, nowMs: number = Date.now()): LoginReserveResult {
    const minuteCutoff = nowMs - MINUTE_MS;

    return this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM login_failures WHERE ts_ms < ?", nowMs - 2 * MINUTE_MS);

      const row = this.sql
        .exec<{ cnt: number; oldest_ts: number | null }>(
          "SELECT COUNT(*) AS cnt, MIN(ts_ms) AS oldest_ts FROM login_failures WHERE ip_hash = ? AND ts_ms > ?",
          ipHash,
          minuteCutoff
        )
        .one();

      if (row.cnt >= LIMITS.loginFailuresPerMinute) {
        const oldestTs = row.oldest_ts ?? nowMs;
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((oldestTs + MINUTE_MS - nowMs) / 1000)
        );
        return { allowed: false, retryAfterSeconds };
      }

      const inserted = this.sql
        .exec<{ id: number }>(
          "INSERT INTO login_failures (ip_hash, ts_ms) VALUES (?, ?) RETURNING id",
          ipHash,
          nowMs
        )
        .one();

      return { allowed: true, attemptId: inserted.id };
    });
  }

  // Releases a reserved login slot once credentials are verified as valid.
  releaseLoginAttempt(attemptId: number): void {
    this.sql.exec("DELETE FROM login_failures WHERE id = ?", attemptId);
  }
}
