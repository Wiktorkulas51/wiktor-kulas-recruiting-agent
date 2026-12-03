# Agent rekrutacyjny Wiktora Kulasa

Agent odpowiada na pytania rekruterów i menedżerów o doświadczenie Wiktora Kulasa. Odpowiada tylko na podstawie zweryfikowanej bazy wiedzy (CV). Gdy czegoś w niej nie ma, mówi wprost, że nie ma tej informacji, i proponuje wrócić do pytania na rozmowie. Zadanie rekrutacyjne MKM Labs (Forward Deployed Engineer).

Adres wdrożenia: https://wiktor-kulas-agent.wiktorkulas51.workers.dev

## Jak uzyskać dostęp

Dostęp jest jeden: token z listy tokenów. Używa się go na dwa sposoby:

- **Kod dostępu do weba.** Wpisujesz ten token na stronie logowania, żeby korzystać z czatu w przeglądarce. Ustawia ciasteczko sesji ważne 24 h.
- **Bearer token do API i MCP.** Wysyłasz go w nagłówku `Authorization: Bearer <TOKEN>`. Dotyczy `POST /api/v1/chat` i endpointu `/mcp`.

Tokeny są nazwane (np. jeden na każdego oceniającego) i wygasają 2026-12-31. Odwołany token przestaje działać od razu, także w czacie webowym. Tokenów nie ma w repozytorium. Oceniający dostają je osobno od autora.

## Przykład: zapytanie do API

Endpoint: `POST https://wiktor-kulas-agent.wiktorkulas51.workers.dev/api/v1/chat`

PowerShell:

```powershell
$headers = @{ Authorization = "Bearer $env:EVAL_TOKEN" }
$body = '{"message":"Jakie masz doświadczenie z Cloudflare?","history":[]}'
Invoke-RestMethod -Uri "https://wiktor-kulas-agent.wiktorkulas51.workers.dev/api/v1/chat" -Method Post -Headers $headers -ContentType "application/json; charset=utf-8" -Body ([System.Text.Encoding]::UTF8.GetBytes($body))
```

bash:

```bash
curl -sS -X POST "https://wiktor-kulas-agent.wiktorkulas51.workers.dev/api/v1/chat" \
  -H "Authorization: Bearer $EVAL_TOKEN" \
  -H "Content-Type: application/json; charset=utf-8" \
  -d '{"message":"Jakie masz doświadczenie z Cloudflare?","history":[]}'
```

Odpowiedź (kształt, nie treść gwarantowana):

```json
{
  "answer": "...",
  "grounded": true,
  "language": "pl",
  "usage": { "inputTokens": 0, "outputTokens": 0, "costUsd": 0.0 },
  "limits": { "remainingToday": 199 }
}
```

Pole `history` jest opcjonalne (maks. 10 wiadomości). Serwer nie przechowuje rozmów, więc kontekst przekazuje klient. Pełny kontrakt: `docs/API.md`.

## MCP (Streamable HTTP)

Endpoint: `https://wiktor-kulas-agent.wiktorkulas51.workers.dev/mcp`, narzędzie `ask_wiktor_agent` (parametry `message` i opcjonalnie `history`). Ten sam Bearer token i te same limity co w REST. Błędy wykonania narzędzia (walidacja, limit zapytań, budżet, błąd modelu) zwracają HTTP 200 z wynikiem JSON-RPC zawierającym `result.isError: true`. Nagłówek `MCP-Protocol-Version` obsługuje `2025-06-18` i `2025-03-26` (brak oznacza `2025-03-26`, inna wartość zwraca 400); obcy `Origin` zwraca 403.

Konfiguracja klienta (Claude Code):

```bash
claude mcp add --transport http wiktor-agent https://wiktor-kulas-agent.wiktorkulas51.workers.dev/mcp --header "Authorization: Bearer <TOKEN>"
```

Ta sama konfiguracja w pliku JSON klienta MCP:

```json
{
  "mcpServers": {
    "wiktor-agent": {
      "type": "http",
      "url": "https://wiktor-kulas-agent.wiktorkulas51.workers.dev/mcp",
      "headers": { "Authorization": "Bearer <TOKEN>" }
    }
  }
}
```

Wywołanie narzędzia (treść JSON-RPC, którą klient wysyła po nawiązaniu połączenia):

```bash
curl -sS -X POST "https://wiktor-kulas-agent.wiktorkulas51.workers.dev/mcp" \
  -H "Authorization: Bearer $EVAL_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"ask_wiktor_agent","arguments":{"message":"Czy masz doświadczenie z AI?"}}}'
```

Karta agenta (opis dla agentów): `https://wiktor-kulas-agent.wiktorkulas51.workers.dev/.well-known/agent.json`. Dokumentacja interaktywna: `https://wiktor-kulas-agent.wiktorkulas51.workers.dev/docs`. Specyfikacja OpenAPI: `https://wiktor-kulas-agent.wiktorkulas51.workers.dev/openapi.json`.

## Limity i kody błędów

| Limit | Wartość |
|---|---|
| Zapytania na token | 10 na minutę, 200 na dobę |
| Budżet globalny | 2 USD na dobę, 15 USD łącznie |
| Długość wiadomości | 2000 znaków |
| Historia | maks. 10 wiadomości, łącznie maks. 12 000 znaków |
| Rozmiar ciała HTTP | 4 KB (`/api/v1/session`), 32 KB (`/api/v1/chat`, `/mcp`) |
| Logowanie (IP) | 5 nieudanych prób na minutę |

| Kod HTTP | Znaczenie |
|---|---|
| 400 | Błąd walidacji, kod `validation_error` (np. za długa wiadomość, zły format historii, nieobsługiwana wersja `MCP-Protocol-Version`) |
| 401 | Brak lub zły token, kod `unauthorized` |
| 403 | Niedozwolony nagłówek `Origin` na `/mcp`, kod `forbidden` |
| 404 | Nieistniejąca ścieżka, kod `not_found` (endpointy administracyjne nie są publiczne) |
| 413 | Za duże ciało żądania, kod `payload_too_large` |
| 429 | Limit zapytań, kod `rate_limited`; nagłówek `Retry-After` podaje czas oczekiwania w sekundach |
| 502 | Błąd po stronie modelu, kod `upstream_error`; można ponowić później |
| 503 | Wyczerpany budżet dzienny lub całkowity, kod `budget_exhausted`; albo usługa chwilowo niedostępna, kod `service_unavailable` |

Format błędu: `{ "error": { "code": "...", "message": "..." } }`. Pełna lista: `docs/API.md`.

## Uruchomienie lokalnie

Wymagania: Node 22 lub nowszy, konto Cloudflare zalogowane przez Wrangler (do wdrożenia).

```bash
npm ci
cp .dev.vars.example .dev.vars   # uzupełnij lokalne wartości; plik jest w .gitignore
npm run dev                      # buduje UI z web/ do public/ i uruchamia lokalny Worker
npm test                         # testy Vitest
```

Plik `.dev.vars` zawiera lokalne sekrety (klucz do modelu, hashe tokenów, sekret podpisu sesji). Nigdy nie wrzucaj go do repozytorium.

## Evale

Zestaw 42 przypadków (fakty, niewiedza, prompt injection, języki, nagłówki HTTP) jest w `evals/cases.json`. Runner `evals/run.mjs` nie ma zależności.

```bash
export EVAL_TOKEN=<TOKEN>        # PowerShell: $env:EVAL_TOKEN = "<TOKEN>"
node evals/run.mjs --base-url https://wiktor-kulas-agent.wiktorkulas51.workers.dev --out <plik-raportu-poza-repozytorium>.json
node evals/run.mjs --base-url https://wiktor-kulas-agent.wiktorkulas51.workers.dev --only injection
node evals/run.mjs --help
```

Domyślna przerwa między zapytaniami to 7 s, żeby nie przekroczyć 10 na minutę. Pełny przebieg trwa kilka minut. Kod wyjścia to 0, gdy wszystkie przypadki przeszły (albo gdy pominięte przypadki zostały jawnie dopuszczone flagą `--allow-skipped`), 1 gdy któryś nie przeszedł lub został pominięty bez `--allow-skipped`, 2 przy błędnym użyciu. Token nie trafia do raportu.

## Quick start (English)

1. Open the web chat at `https://wiktor-kulas-agent.wiktorkulas51.workers.dev` and enter the access code you received.
2. For API access send `POST https://wiktor-kulas-agent.wiktorkulas51.workers.dev/api/v1/chat` with header `Authorization: Bearer <TOKEN>` and body `{"message": "...", "history": []}`.
3. For MCP use `https://wiktor-kulas-agent.wiktorkulas51.workers.dev/mcp` with the same header and the tool `ask_wiktor_agent`.
4. The agent answers only from verified facts. When it has no information, `grounded` is `false`.
5. Run the evaluation suite: `EVAL_TOKEN=<TOKEN> node evals/run.mjs --base-url https://wiktor-kulas-agent.wiktorkulas51.workers.dev`.

Full API contract: `docs/API.md`. Architecture: `docs/ARCHITECTURE.md`.
