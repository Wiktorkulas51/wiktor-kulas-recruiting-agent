import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { defineWorkersConfig } from "@cloudflare/vitest-pool-workers/config";

// Ensure ./public exists on a fresh clone so Wrangler's assets binding loads without building the UI first.
const publicDir = path.resolve(__dirname, "public");
if (!existsSync(publicDir)) {
  mkdirSync(publicDir, { recursive: true });
  writeFileSync(path.join(publicDir, "index.html"), "<!doctype html><title>test</title>\n", "utf8");
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export default defineWorkersConfig({
  resolve: {
    alias: {
      // Use a deterministic test fixture instead of the live knowledge/profile.md file
      "../knowledge/profile.md": path.resolve(__dirname, "test/fixtures/profile.md"),
    },
  },
  test: {
    include: ["test/**/*.test.ts"],
    poolOptions: {
      workers: {
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          bindings: {
            ANTHROPIC_API_KEY: "test-anthropic-key",
            SESSION_SECRET: "test-session-secret-0123456789abcdef0123456789abcdef",
            ACCESS_TOKENS: JSON.stringify([
              {
                label: "test-valid",
                sha256: sha256Hex("valid-test-token"),
                expiresAt: "2099-12-31",
              },
              {
                label: "test-rate-limit",
                sha256: sha256Hex("rate-limit-test-token"),
                expiresAt: "2099-12-31",
              },
              {
                label: "test-expired",
                sha256: sha256Hex("expired-test-token"),
                expiresAt: "2020-01-01",
              },
            ]),
          },
        },
      },
    },
  },
});
