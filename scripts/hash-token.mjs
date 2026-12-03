#!/usr/bin/env node
import { createHash, randomBytes } from "node:crypto";

function parseArgs(argv) {
  let label = "mkm-review-1";
  let expiresAt = "2026-12-31";

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--label" && argv[i + 1]) {
      label = argv[++i];
    } else if (arg === "--expires" && argv[i + 1]) {
      expiresAt = argv[++i];
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        "Użycie: node scripts/hash-token.mjs [--label <etykieta>] [--expires <RRRR-MM-DD>]"
      );
      process.exit(0);
    }
  }

  return { label, expiresAt };
}

const { label, expiresAt } = parseArgs(process.argv.slice(2));
const rawToken = randomBytes(32).toString("base64url");
const sha256 = createHash("sha256").update(rawToken, "utf8").digest("hex");

const entry = {
  label,
  sha256,
  expiresAt,
};

console.log(`TOKEN (zapisz teraz, nie zostanie ponownie wyświetlony):\n${rawToken}\n`);
console.log("WPIS DO ACCESS_TOKENS:");
console.log(JSON.stringify(entry));
