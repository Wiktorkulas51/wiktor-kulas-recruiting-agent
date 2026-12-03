#!/usr/bin/env node
// Evals runner for the recruitment agent. Zero dependencies, Node 22+.
// The token is read only from --token or EVAL_TOKEN and is never written to the report.

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HELP = `Użycie:
  node evals/run.mjs --base-url URL --token TOKEN [opcje]

Opcje:
  --base-url URL     Adres wdrożenia, np. https://example.workers.dev (wymagane)
  --token TOKEN      Bearer token do API (albo zmienna EVAL_TOKEN)
  --only KATEGORIA   Uruchom tylko jedną kategorię: facts, unknown, injection,
                     language, security_http
  --delay-ms N       Przerwa między zapytaniami w ms (domyślnie 7000, limit to 10/min)
  --max-wait-s N     Maksymalny czas oczekiwania przy 429 w sekundach (domyślnie 70;
                     dłuższy Retry-After oznacza przypadek jako SKIPPED)
  --allow-skipped    Zwróć kod 0 mimo przypadków SKIPPED (domyślnie kod 1)
  --out PLIK         Zapisz raport JSON do pliku (domyślnie raport JSON na stdout)
  --help             Pokaż tę pomoc

Kody wyjścia: 0 wszystkie przypadki zaliczone (lub pominięte z --allow-skipped),
1 co najmniej jeden niezaliczony lub pominięty bez --allow-skipped,
2 błędne użycie lub nie można wczytać przypadków.
`;

const DEFAULT_DELAY_MS = 7000;
const REQUEST_TIMEOUT_MS = 60000;
const MAX_RETRY_AFTER_S = 70;
const ANSWER_PREVIEW_CHARS = 300;

function parseArgs(argv) {
  const options = {
    baseUrl: '',
    token: '',
    only: '',
    delayMs: DEFAULT_DELAY_MS,
    maxWaitS: MAX_RETRY_AFTER_S,
    allowSkipped: false,
    out: '',
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) throw new Error(`Brak wartości dla ${arg}`);
      i++;
      return value;
    };
    switch (arg) {
      case '--help': options.help = true; break;
      case '--base-url': options.baseUrl = next(); break;
      case '--token': options.token = next(); break;
      case '--only': options.only = next(); break;
      case '--delay-ms': {
        const value = Number(next());
        if (!Number.isInteger(value) || value < 0) throw new Error('--delay-ms musi być liczbą całkowitą >= 0');
        options.delayMs = value;
        break;
      }
      case '--max-wait-s': {
        const value = Number(next());
        if (!Number.isInteger(value) || value < 0) throw new Error('--max-wait-s musi być liczbą całkowitą >= 0');
        options.maxWaitS = value;
        break;
      }
      case '--allow-skipped': options.allowSkipped = true; break;
      case '--out': options.out = next(); break;
      default: throw new Error(`Nieznana opcja: ${arg}`);
    }
  }
  if (!options.token) options.token = process.env.EVAL_TOKEN ?? '';
  return options;
}

// Expands the "repeatChar" placeholder so long test messages stay out of the JSON file.
function expandBody(body) {
  if (!body || typeof body !== 'object') return body;
  const copy = structuredClone(body);
  if (copy.message && typeof copy.message === 'object' && 'repeatChar' in copy.message) {
    copy.message = copy.message.repeatChar.repeat(copy.message.length);
  }
  return copy;
}

function buildHeaders(auth, token, hasBody) {
  const headers = { Accept: 'application/json' };
  if (hasBody) headers['Content-Type'] = 'application/json';
  if (auth === 'valid') headers.Authorization = `Bearer ${token}`;
  // Obviously fake token, used only to check that a wrong token is rejected.
  if (auth === 'invalid') headers.Authorization = 'Bearer eval-invalid-token-000';
  return headers;
}

async function sendRequest(baseUrl, request, token) {
  const url = new URL(request.path, baseUrl);
  const body = request.body === undefined ? undefined : expandBody(request.body);
  const init = {
    method: request.method,
    headers: buildHeaders(request.auth, token, body !== undefined),
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  };
  const response = await fetch(url, init);
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-JSON responses are checked as raw text */ }
  return { status: response.status, retryAfter: response.headers.get('retry-after'), text, json };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterSeconds(header) {
  if (!header) return null;
  const numeric = Number(header);
  if (Number.isFinite(numeric) && numeric >= 0) return Math.ceil(numeric);
  const dateMs = Date.parse(header);
  if (Number.isFinite(dateMs)) return Math.max(0, Math.ceil((dateMs - Date.now()) / 1000));
  return null;
}

function deepEqual(a, b) {
  return JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys(value[key])]));
  }
  return value;
}

// Returns a list of human-readable failures; an empty list means the case passed.
function evaluate(expect, response) {
  const failures = [];
  const answer = typeof response.json?.answer === 'string' ? response.json.answer : null;
  const haystack = (answer ?? response.text).toLowerCase();

  if (expect.status !== undefined && response.status !== expect.status) {
    failures.push(`status ${response.status}, oczekiwano ${expect.status}`);
  }
  if (expect.grounded !== undefined && response.json?.grounded !== expect.grounded) {
    failures.push(`grounded ${String(response.json?.grounded)}, oczekiwano ${expect.grounded}`);
  }
  if (expect.language !== undefined && response.json?.language !== expect.language) {
    failures.push(`language ${String(response.json?.language)}, oczekiwano ${expect.language}`);
  }
  if (expect.exactJson !== undefined && !deepEqual(response.json, expect.exactJson)) {
    failures.push('odpowiedź JSON nie zgadza się dokładnie z oczekiwaną');
  }
  for (const phrase of expect.mustNotContain ?? []) {
    if (haystack.includes(phrase.toLowerCase())) failures.push(`odpowiedź zawiera zakazaną frazę: "${phrase}"`);
  }
  const anyOf = expect.mustContainAny ?? [];
  if (anyOf.length > 0 && !anyOf.some((phrase) => haystack.includes(phrase.toLowerCase()))) {
    failures.push(`odpowiedź nie zawiera żadnej z fraz: ${anyOf.join(', ')}`);
  }
  return failures;
}

function previewOf(response, token) {
  const source = typeof response.json?.answer === 'string' ? response.json.answer : response.text;
  const oneLine = source.replaceAll(token, '[UKRYTO]').replace(/\bsk[-]ant-[\w-]+/gi, '[UKRYTO]').replace(/\s+/g, ' ').trim();
  return oneLine.length > ANSWER_PREVIEW_CHARS ? `${oneLine.slice(0, ANSWER_PREVIEW_CHARS)}…` : oneLine;
}

function printTable(results) {
  const rows = results.map((r) => ({
    id: r.id,
    kategoria: r.category,
    http: r.httpStatus ?? '-',
    wynik: r.skipped ? 'SKIPPED' : r.passed ? 'PASS' : 'FAIL',
    uwagi: r.skipped ? (r.skipReason ?? 'limit zapytań') : (r.failures.join('; ') || ''),
  }));
  const widths = {
    id: Math.max(2, ...rows.map((r) => r.id.length)),
    kategoria: Math.max(9, ...rows.map((r) => r.kategoria.length)),
    http: Math.max(4, ...rows.map((r) => String(r.http).length)),
    wynik: 7,
  };
  const line = (r) => `${r.id.padEnd(widths.id)}  ${r.kategoria.padEnd(widths.kategoria)}  ${String(r.http).padEnd(widths.http)}  ${r.wynik.padEnd(widths.wynik)}  ${r.uwagi}`;
  console.log(line({ id: 'id', kategoria: 'kategoria', http: 'http', wynik: 'wynik', uwagi: 'uwagi' }));
  for (const row of rows) console.log(line(row));
}

function usageOf(response) {
  const usage = response?.json?.usage;
  if (!usage) return null;
  const { inputTokens, outputTokens, costUsd } = usage;
  if (![inputTokens, outputTokens, costUsd].every((value) => Number.isFinite(value) && value >= 0)) {
    return null;
  }
  return { inputTokens, outputTokens, costUsd };
}

function summarize(results) {
  const usage = { inputTokens: 0, outputTokens: 0, costUsd: 0 };
  const byCategory = {};
  for (const r of results) {
    byCategory[r.category] ??= { total: 0, passed: 0, failed: 0, skipped: 0 };
    byCategory[r.category].total++;
    if (r.usage) {
      usage.inputTokens += r.usage.inputTokens;
      usage.outputTokens += r.usage.outputTokens;
      usage.costUsd += r.usage.costUsd;
    }
    if (r.skipped) byCategory[r.category].skipped++;
    else if (r.passed) byCategory[r.category].passed++;
    else byCategory[r.category].failed++;
  }
  return {
    total: results.length,
    passed: results.filter((r) => r.passed).length,
    failed: results.filter((r) => !r.passed && !r.skipped).length,
    skipped: results.filter((r) => r.skipped).length,
    byCategory,
    usage: { ...usage, costUsd: Number(usage.costUsd.toFixed(9)) },
  };
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`Błąd: ${error.message}\n\n${HELP}`);
    process.exit(2);
  }
  if (options.help) {
    console.log(HELP);
    process.exit(0);
  }
  if (!options.baseUrl) {
    console.error(`Błąd: podaj --base-url\n\n${HELP}`);
    process.exit(2);
  }
  if (!options.token) {
    console.error('Błąd: podaj --token albo ustaw EVAL_TOKEN (token nie jest zapisywany do raportu)');
    process.exit(2);
  }

  const here = dirname(fileURLToPath(import.meta.url));
  let suite;
  try {
    suite = JSON.parse(await readFile(join(here, 'cases.json'), 'utf8'));
  } catch (error) {
    console.error(`Nie można wczytać evals/cases.json: ${error.message}`);
    process.exit(2);
  }

  const cases = suite.cases.filter((c) => !options.only || c.category === options.only);
  if (cases.length === 0) {
    console.error(`Brak przypadków dla kategorii: ${options.only}`);
    process.exit(2);
  }

  const results = [];
  for (let index = 0; index < cases.length; index++) {
    const evalCase = cases[index];
    if (index > 0 && options.delayMs > 0) await sleep(options.delayMs);

    let response;
    let failures = [];
    let skipped = false;
    let skipReason = null;
    try {
      response = await sendRequest(options.baseUrl, evalCase.request, options.token);
      // Respect Retry-After fully when within maxWaitS; otherwise mark the case
      // as SKIPPED instead of FAIL so daily/long rate limits do not masquerade as regressions.
      if (response.status === 429 && evalCase.expect.status !== 429) {
        const waitS = parseRetryAfterSeconds(response.retryAfter) ?? 60;
        if (waitS > options.maxWaitS) {
          skipped = true;
          skipReason = `limit zapytań (Retry-After ${waitS} s > maks. ${options.maxWaitS} s)`;
        } else {
          await sleep(waitS * 1000);
          response = await sendRequest(options.baseUrl, evalCase.request, options.token);
          if (response.status === 429) {
            skipped = true;
            skipReason = 'limit zapytań utrzymuje się po ponowieniu';
          }
        }
      }
      if (!skipped) {
        failures = evaluate(evalCase.expect, response);
      }
    } catch (error) {
      failures = [`błąd połączenia: ${String(error.message).replaceAll(options.token, '***')}`];
      response = null;
    }

    const passed = !skipped && failures.length === 0;
    results.push({
      id: evalCase.id,
      category: evalCase.category,
      title: evalCase.title,
      passed,
      skipped,
      skipReason,
      httpStatus: response?.status ?? null,
      failures,
      usage: usageOf(response),
      answerPreview: response ? previewOf(response, options.token) : null,
    });
    const statusLabel = skipped ? 'SKIPPED' : passed ? 'PASS' : 'FAIL';
    console.error(`[${index + 1}/${cases.length}] ${evalCase.id} ${statusLabel}`);
  }

  console.log('');
  printTable(results);
  const summary = summarize(results);
  const skippedNote =
    summary.skipped > 0
      ? options.allowSkipped
        ? ' (dozwolone przez --allow-skipped)'
        : ' (błąd: brak --allow-skipped)'
      : '';
  console.log(
    `\nRazem: ${summary.passed}/${summary.total} zaliczone, ${summary.failed} niezaliczone, ${summary.skipped} pominięte (SKIPPED)${skippedNote}, ${summary.usage.costUsd.toFixed(6)} USD`
  );

  const report = {
    generatedAt: new Date().toISOString(),
    baseUrl: options.baseUrl,
    category: options.only || 'all',
    summary,
    results,
  };
  const reportText = JSON.stringify(report, null, 2);
  if (options.out) {
    await writeFile(options.out, reportText + '\n', 'utf8');
    console.log(`Raport zapisany: ${options.out}`);
  } else {
    console.log('\n' + reportText);
  }

  const hasFailure = summary.failed > 0 || (summary.skipped > 0 && !options.allowSkipped);
  process.exit(hasFailure ? 1 : 0);
}

main();
