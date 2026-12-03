# Kontrakt API: agent rekrutacyjny Wiktora Kulasa

Adres wdrożenia: https://wiktor-kulas-agent.wiktorkulas51.workers.dev

Ten dokument opisuje kontrakt zaimplementowany w `src/`. Kody błędów i pola są sprawdzane testami w `test/` oraz przypadkami w `evals/cases.json`.

## Autoryzacja

| Interfejs | Jak się uwierzytelnić |
|---|---|
| REST `/api/v1/chat` | Nagłówek `Authorization: Bearer <TOKEN>` |
| MCP `/mcp` | Nagłówek `Authorization: Bearer <TOKEN>` |
| Web (czat) | Kod dostępu przez `POST /api/v1/session`, ciasteczko `session` |

Tokeny są nazwane (np. `mkm-review-1`, `mkm-review-2`) i wygasają 2026-12-31. Kod dostępu do weba to ta sama wartość co token API, więc jeden token działa w API, MCP i na stronie. Odwołanie tokenu (usunięcie z listy lub zmiana sekretu) blokuje wszystkie trzy sposoby naraz.

Brak nagłówka albo zły token zwraca 401. Endpointy `/admin` i `/api/admin*` nie istnieją (404). Nie ma publicznego API administracyjnego.

## POST /api/v1/session

Logowanie do czatu webowego. Ustawia ciasteczko `session`, które działa w `POST /api/v1/chat`.

Request:

```json
{ "accessCode": "<TOKEN>" }
```

Response 200 (ustawia `Set-Cookie: session=...; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=86400`):

```json
{ "authenticated": true, "label": "mkm-review-1" }
```

Błędy: 400 `validation_error` (brak albo zły JSON, brak `accessCode`), 401 `unauthorized` (zły lub wygasły token), 413 `payload_too_large` (ciało powyżej 4 KB), 429 `rate_limited` z `Retry-After` (5 nieudanych prób na minutę z jednego IP; niepoprawne lub za duże żądania również liczą się jako nieudane próby), 503 `service_unavailable` (brak `SESSION_SECRET` po stronie serwera).

## DELETE /api/v1/session

Wylogowanie. Nie wymaga autoryzacji. Czyści ciasteczko (`Max-Age=0`).

Response 200:

```json
{ "authenticated": false }
```

## POST /api/v1/chat

Zapytanie do agenta. Bezstanowe: serwer nie przechowuje rozmów.

Nagłówki:

- `Authorization: Bearer <TOKEN>` (wymagany)
- `Content-Type: application/json`

Request:

```json
{
  "message": "Jakie masz doświadczenie z Cloudflare?",
  "history": [
    { "role": "user", "content": "Cześć" },
    { "role": "assistant", "content": "Cześć, w czym mogę pomóc?" }
  ]
}
```

| Pole | Typ | Wymagane | Ograniczenia |
|---|---|---|---|
| `message` | string | tak | maks. 2000 znaków, niepusty |
| `history` | tablica | nie | maks. 10 elementów; każdy `role` to `user` lub `assistant`; `content` to string |

Łączny rozmiar `message` i `history` nie może przekroczyć 12 000 znaków, a rozmiar ciała HTTP to maks. 32 KB (powyżej: 413 `payload_too_large`).

Response 200:

```json
{
  "answer": "...",
  "grounded": true,
  "language": "pl",
  "usage": { "inputTokens": 512, "outputTokens": 180, "costUsd": 0.0012 },
  "limits": { "remainingToday": 199 }
}
```

| Pole | Znaczenie |
|---|---|
| `answer` | Odpowiedź tekstowa (maks. 700 tokenów wyjścia). |
| `grounded` | `true`, gdy agent odpowiada na podstawie faktów z bazy wiedzy, także przy jasno opisanej odpowiedzi częściowej. `false`, gdy jedyną odpowiedzią jest brak informacji lub odmowa. |
| `language` | Język odpowiedzi, kod ISO 639-1, zwykle `pl` albo `en`, zgodny z językiem pytania. |
| `usage` | Zużycie tokenów i koszt tego zapytania w USD. |
| `limits.remainingToday` | Ile zapytań zostało temu tokenowi w bieżącej dobie. |

Odpowiedź `grounded: false` nie jest błędem. Przy braku informacji w CV agent proponuje omówić pytanie z Wiktorem na rozmowie.

Dwa przypadki zwracają 200 ze stałym tekstem i `grounded: false`, bez tekstu modelu:

- Model odmówił (`stop_reason` `refusal`): „Nie mogę odpowiedzieć na to pytanie. Mogę odpowiedzieć na pytania o doświadczenie i profil zawodowy Wiktora Kulasa.”
- Odpowiedź przekroczyła 700 tokenów (`max_tokens`): „Odpowiedź była za długa i została przerwana. Zapytaj proszę krócej albo zapytaj Wiktora bezpośrednio.”

Zużycie tokenów z takiego zapytania jest liczone w budżecie tak samo jak zwykłe.

### Przykład curl (bash)

```bash
curl -sS -X POST "https://wiktor-kulas-agent.wiktorkulas51.workers.dev/api/v1/chat" \
  -H "Authorization: Bearer $EVAL_TOKEN" \
  -H "Content-Type: application/json; charset=utf-8" \
  -d '{"message":"Jakie masz doświadczenie z Cloudflare?","history":[]}'
```

### Przykład PowerShell

```powershell
$headers = @{ Authorization = "Bearer $env:EVAL_TOKEN" }
$body = '{"message":"Jakie masz doświadczenie z Cloudflare?","history":[]}'
Invoke-RestMethod -Uri "https://wiktor-kulas-agent.wiktorkulas51.workers.dev/api/v1/chat" -Method Post -Headers $headers -ContentType "application/json; charset=utf-8" -Body ([System.Text.Encoding]::UTF8.GetBytes($body))
```

## GET /api/v1/health

Bez autoryzacji. Służy do sprawdzenia dostępności.

Response 200:

```json
{ "status": "ok" }
```

Odpowiedź nie zawiera wersji modelu ani konfiguracji.

## MCP: /mcp

Transport: Streamable HTTP, tryb bezstanowy, protokół MCP `2025-06-18` (pojedyncze żądania JSON-RPC 2.0, bez tablic batch, maks. 32 KB ciała). Nagłówek `MCP-Protocol-Version` akceptuje `2025-06-18` i `2025-03-26` (przy braku nagłówka serwer przyjmuje `2025-03-26`; inna wartość zwraca 400). Jeśli przesłany jest nagłówek `Origin`, musi zgadzać się z originem Workera (inny zwraca 403). Autoryzacja: ten sam Bearer token, te same limity co w REST.

Narzędzie: `ask_wiktor_agent`

| Parametr | Typ | Wymagany | Opis |
|---|---|---|---|
| `message` | string | tak | Pytanie, do 2000 znaków |
| `history` | tablica | nie | Jak w REST, maks. 10 elementów |

Wynik narzędzia: tekst odpowiedzi oraz `grounded` (w strukturze wyniku narzędzia MCP).

Błąd wykonania narzędzia (np. walidacja argumentów, limit zapytań, wyczerpany budżet, błąd modelu) zwraca HTTP 200 z wynikiem JSON-RPC zawierającym `isError: true` oraz treść wyjaśniającą błąd w `content`. Błędy transportu i autoryzacji zwracają odpowiednie kody HTTP (400 przy nieobsługiwanej wersji `MCP-Protocol-Version`, 401 bez lub ze złym tokenem, 403 przy obcym `Origin`, 405 dla metod innych niż POST, 413 przy ciele powyżej 32 KB). Błędy protokołu (zły JSON, nieznana metoda, nieznane narzędzie) zwracają JSON-RPC `error`.

### Wywołanie tools/call

```bash
curl -sS -X POST "https://wiktor-kulas-agent.wiktorkulas51.workers.dev/mcp" \
  -H "Authorization: Bearer $EVAL_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"ask_wiktor_agent","arguments":{"message":"Czy masz doświadczenie z AI?"}}}'
```

### Konfiguracja klienta MCP

Claude Code:

```bash
claude mcp add --transport http wiktor-agent https://wiktor-kulas-agent.wiktorkulas51.workers.dev/mcp --header "Authorization: Bearer <TOKEN>"
```

Plik JSON klienta:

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

## Karta agenta

`GET https://wiktor-kulas-agent.wiktorkulas51.workers.dev/.well-known/agent.json` zwraca opis agenta: nazwę, opis, adres REST, adres MCP, wymagany nagłówek autoryzacji i odnośniki do dokumentacji. Karta nie zawiera tokenów ani konfiguracji. Nie jest to osobny protokół zadań.

## Dokumentacja

- `GET https://wiktor-kulas-agent.wiktorkulas51.workers.dev/openapi.json`: opis OpenAPI tego samego kontraktu (generowany przez Worker).
- `GET https://wiktor-kulas-agent.wiktorkulas51.workers.dev/docs`: dokumentacja interaktywna. Kod Workera jej nie generuje; strona jest serwowana z zasobów statycznych, więc po wdrożeniu trzeba ją sprawdzić.

## Błędy

Format błędu:

```json
{ "error": { "code": "budget_exhausted", "message": "Wyczerpano budżet zapytań dla tej instancji." } }
```

| HTTP | `error.code` | Kiedy | Nagłówki |
|---|---|---|---|
| 400 | `validation_error` | Walidacja: brak `message`, za długa wiadomość, za długa historia, zły `role`, zły JSON | |
| 401 | `unauthorized` | Brak lub zły token; brak ważnej sesji; zły kod dostępu do weba | |
| 403 | `forbidden` | Niedozwolony nagłówek `Origin` na `/mcp` | |
| 404 | `not_found` | Nieistniejąca ścieżka, w tym `/admin` i `/api/admin*` | |
| 405 | `method_not_allowed` | Metoda inna niż POST na `/mcp` (dla uwierzytelnionego klienta) | `Allow: POST` |
| 413 | `payload_too_large` | Ciało żądania przekracza limit (4 KB dla `/api/v1/session`, 32 KB dla `/api/v1/chat` i `/mcp`) | |
| 429 | `rate_limited` | Przekroczono 10 zapytań na minutę (`error.scope: "minute"`) albo 200 na dobę (`error.scope: "daily"`); przy logowaniu zbyt wiele nieudanych prób z IP (`error.scope: "minute"`) | `Retry-After` (sekundy) |
| 502 | `upstream_error` | Błąd po stronie Anthropic (w tym ich własny limit, 5xx, błąd sieci). Szczegóły z API nie są zwracane | |
| 503 | `budget_exhausted` | Wyczerpany dobowy (2 USD) albo łączny (15 USD) budżet | |
| 503 | `service_unavailable` | Brak klucza modelu po stronie serwera albo brak `SESSION_SECRET` przy logowaniu | |

Błąd `upstream_error` nie jest błędem klienta: można ponowić zapytanie później. Limit Anthropic nie jest przekazywany jako 429, bo 429 oznacza tu limit tego serwisu.

Przy 429 odpowiedź zawiera nagłówek `Retry-After` oraz opcjonalne pole `error.scope` (`minute` albo `daily`), które pozwala odróżnić limit minutowy od dziennego. Klient powinien poczekać tyle sekund, ile wskazuje `Retry-After`, i dopiero potem ponowić zapytanie.

## Limity (podsumowanie)

| Limit | Wartość |
|---|---|
| Zapytań na token | 10 na minutę, 200 na dobę |
| Budżet globalny | 2 USD na dobę, 15 USD łącznie |
| Wiadomość | maks. 2000 znaków |
| Historia | maks. 10 wiadomości, łącznie z `message` maks. 12 000 znaków |
| Wyjście modelu | maks. 700 tokenów |
| Rozmiar ciała HTTP | 4 KB (`/api/v1/session`), 32 KB (`/api/v1/chat`, `/mcp`) |
| Nieudane logowania | 5 na minutę na IP |

## Logi

Serwer zapisuje wyłącznie metadane zapytania: etykietę tokenu, czas, liczbę tokenów, koszt, flagę podejrzenia prompt injection. Treści pytań i odpowiedzi nie są zapisywane.
