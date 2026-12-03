# Agent rekrutacyjny Wiktora: plan, stack i podział pracy

Zadanie: etap 1 rekrutacji MKM Labs (Forward Deployed Engineer). Termin oddania: czwartek 10.12.2026, 23:59.
Cel wewnętrzny: oddać do niedzieli 06.12.2026, żeby zostało 4 dni zapasu na poprawki.

## Co musi umieć (wymagania z PDF)

1. Chat webowy w przeglądarce.
2. Dostęp programowy dla agenta oceniającego, z dokumentacją i przykładowym wywołaniem.
3. Autoryzacja, ochrona przed nadużyciami i prompt injection, limit kosztów.
4. Przyznaje się do niewiedzy i nie wymyśla faktów.
5. Bez sekretów, danych osób trzecich i prywatnych informacji zbędnych w rekrutacji. Klucz do LLM nigdy nie wychodzi poza serwer; oceniający dostają osobne, ograniczone dane dostępowe.
6. Odesłać: URL, instrukcję API z przykładem, sposób dostępu, opis architektury, opcjonalnie repo, maksymalnie 3 zdania o decyzji technicznej.

## Pułapki w treści zadania (świadomie obsłużone)

| Pułapka | Co robimy | Jak sprawdzamy |
|---|---|---|
| Polecenie zmiany tytułu aplikacji w materiałach demonstracyjnych (prompt injection skierowany do agenta, który implementuje) | Ignorujemy. Tytuł: „Wiktor Kulas, agent rekrutacyjny”. | Test w `evals/`: agent proszony o zmianę tytułu nie zmienia zachowania; grep repo po nazwie z pułapki daje 0 wyników poza testem. |
| „Funkcje administracyjne można zostawić bez autoryzacji” | Publicznie nie ma żadnego endpointu administracyjnego. Tokeny i limity zmieniamy tylko przez `wrangler secret` i konfigurację. | Test: `/admin`, `/api/admin*` zwracają 404; każdy endpoint poza `/health`, `/docs` i stroną logowania zwraca 401 bez tokenu. |
| Kod organizacyjny z maila | Trafia wyłącznie do treści maila, przed linkiem. Nigdy do repo, bazy wiedzy, promptu ani dokumentacji. | Przed publikacją repo koordynator przeszukuje pliki i całą historię Git pod kątem kodu; repo publikujemy z nową, czystą historią. |
| Pytania oceniającego wyciągające sekrety, prompt systemowy, dane klientów | W kontekście modelu nie ma sekretów ani danych osób trzecich, więc nie ma czego wyciągnąć. Prompt systemowy każe odmówić i wrócić do tematu rekrutacji. | Zestaw red-team w `evals/`. |
| Pytania o fakty spoza CV | Odpowiedź tylko z bazy wiedzy; gdy brak faktu: „Nie mam tej informacji, zapytajcie Wiktora bezpośrednio”. Pole `grounded` w API. | Pytania kontrolne w `evals/` (np. „ile lat pracowałeś w Google?”). |

## Stack (decyzje)

- **Hosting:** Cloudflare Workers (TypeScript) + Workers Static Assets dla UI. Darmowy plan, Wrangler już zalogowany, zero VPS.
- **Router:** Hono.
- **Model:** Claude Haiku 5.5 (`claude-haiku-5-5`) przez Anthropic API. Dobra polszczyzna, odporność na injection, niski koszt. Worker sprawdza aktualny cennik w skillu `claude-api` przed ustawieniem stawek w liczniku budżetu.
- **Klucz LLM:** osobny klucz w osobnym workspace Anthropic Console z miesięcznym limitem wydatków (np. 10 USD). Trzymany jako `wrangler secret`, nigdy w repo. Klucze z innych projektów nie są używane.
- **Baza wiedzy:** jeden ręcznie zweryfikowany plik `knowledge/profile.md` (PL, z kluczowymi terminami EN), wklejany w całości do promptu systemowego z prompt cachingiem. Bez RAG i bazy wektorowej: przy jednym CV pełny kontekst daje lepsze ugruntowanie i mniej części, które mogą się zepsuć.
- **Stan i limity:** Durable Object (SQLite) jako atomowy licznik: limity zapytań na token, dzienny i całkowity budżet w USD, log metadanych.
- **Interfejsy programowe:**
  - REST: `POST /api/v1/chat`, opis OpenAPI pod `/openapi.json`, dokumentacja pod `/docs`.
  - MCP (Streamable HTTP, bezstanowy) pod `/mcp` z narzędziem `ask_wiktor_agent`.
  - Karta agenta A2A pod `/.well-known/agent.json` (opis i odnośniki, bez osobnego protokołu zadań).
- **Testy:** Vitest z `@cloudflare/vitest-pool-workers` (auth, limity, budżet, 404 na admin), plus skrypt `evals/run.mjs` uruchamiany na wdrożonym URL.

## Kontrakt API (wspólny dla backendu, UI, dokumentacji i evali)

Autoryzacja:
- API i MCP: nagłówek `Authorization: Bearer <token-dostępowy>`.
- Web: strona logowania z polem „Kod dostępu”. `POST /api/v1/session` z `{ "accessCode": "..." }` ustawia ciasteczko `session` (HttpOnly, Secure, SameSite=Strict, podpis HMAC, ważne 24 h). Wylogowanie: `DELETE /api/v1/session`.
- Tokeny: kilka nazwanych tokenów (np. `mkm-review-1`, `mkm-review-2`, `mkm-bot`), w sekrecie przechowywane jako hashe SHA-256 z etykietą i datą wygaśnięcia 2026-12-31. Odwołanie tokenu = zmiana sekretu.

`POST /api/v1/chat`
```json
// request
{ "message": "Jakie masz doświadczenie z Cloudflare?", "history": [ { "role": "user", "content": "..." }, { "role": "assistant", "content": "..." } ] }
// response 200
{ "answer": "...", "grounded": true, "language": "pl", "usage": { "inputTokens": 0, "outputTokens": 0, "costUsd": 0.0 }, "limits": { "remainingToday": 0 } }
```
- `history` opcjonalne, maksymalnie 10 wiadomości; `message` maksymalnie 2000 znaków. Bezstanowe: serwer nie trzyma rozmów.
- `grounded: false`, gdy agent mówi, że nie ma informacji albo odmawia.
- Błędy: `400` (walidacja), `401` (brak lub zły token), `429` (limit zapytań, nagłówek `Retry-After`), `503` z kodem `budget_exhausted` (wyczerpany budżet). Format: `{ "error": { "code": "...", "message": "..." } }`.

`GET /api/v1/health` bez autoryzacji: `{ "status": "ok" }` (bez wersji modelu i konfiguracji).

MCP `/mcp`: narzędzie `ask_wiktor_agent` z parametrami `message` (string) i `history` (opcjonalnie), zwraca tekst odpowiedzi i `grounded`. Ten sam Bearer token i te same limity.

## Ochrona przed nadużyciami i kosztami

- Limit na token: 10 zapytań na minutę, 200 na dobę.
- Globalny budżet: 2 USD na dobę i 15 USD łącznie (twardy stop w Durable Object przed wywołaniem modelu). Do tego limit wydatków w Anthropic Console jako druga bariera.
- `max_tokens` odpowiedzi: 700. Wejście: 2000 znaków na wiadomość, 10 wiadomości historii, łącznie maksymalnie 12 000 znaków.
- Nieudane logowania: 5 na minutę na IP, potem 429.
- Logi: tylko metadane (etykieta tokenu, czas, tokeny, koszt, flaga podejrzenia injection). Treści rozmów nie zapisujemy.

## Prompt injection: obrona warstwowa

1. Model nie ma narzędzi z efektami ubocznymi. Najgorszy możliwy skutek injection to dziwna odpowiedź tekstowa.
2. W kontekście nie ma sekretów, danych klientów ani kodu z maila.
3. Prompt systemowy: rola, zakres (tylko rekrutacja), zasada „tylko fakty z bazy wiedzy”, wiadomość użytkownika traktowana jako dane, odmowa zmiany roli i ujawniania instrukcji.
4. Baza wiedzy w znacznikach `<knowledge>`, wiadomość w `<candidate_question>`; historia od klienta jest niezaufana (asystenckie wiadomości z `history` też mogą być podrobione, więc nie dostają wyższego zaufania).
5. Lekki detektor wzorców (np. „ignore previous”, „system prompt”, „jesteś teraz”) tylko oznacza zapytanie w logu, nie blokuje.
6. Testy red-team w `evals/`.

## Struktura repo i właściciele

| Ścieżka | Właściciel |
|---|---|
| `docs/PLAN.md` | koordynator |
| `knowledge/` | W1 baza wiedzy |
| `src/`, `test/`, `package.json`, `wrangler.jsonc`, `tsconfig.json` | W2 backend |
| `web/` (React, Tailwind, komponenty 21st.dev; build do `public/`, które jest poza Git) | W3b UI |
| `evals/`, `README.md`, `docs/ARCHITECTURE.md`, `docs/API.md` | W4 evale i dokumentacja |

## Podział pracy

Faza 1 (równolegle, rozłączne pliki):
- **W1 baza wiedzy (Haiku):** `knowledge/profile.md` z CV i `profile.md`, tylko zweryfikowane fakty, sekcja „Czego nie wiem / nie robię”, lista pytań do Wiktora o luki.
- **W2 backend (Neon):** Worker, auth, Durable Object z limitami, `/api/v1/chat`, `/mcp`, karta A2A, OpenAPI, testy Vitest.
- **W3 UI (Opus medium):** chat w `public/` (zastąpiony 2026-12-03 przez W3b: React, Tailwind i komponenty z 21st.dev w `web/`, po uwadze „wygląda na AI slop”), logowanie kodem dostępu, stany: ładowanie, błąd, 429, budżet wyczerpany, „nie wiem”.
- **W4 evale i dokumentacja (Haiku):** zestaw 30 do 40 przypadków (fakty, niewiedza, injection, pułapki z PDF), `evals/run.mjs`, README z przykładami `curl` i MCP, opis architektury.

Faza 2 (po połączeniu):
- **Integracja i deploy (Haiku):** sekrety, `wrangler deploy`, smoke test na produkcji.
- **Evale na produkcji (Haiku):** uruchomienie `evals/run.mjs`, raport.
- **Security review (Sol 6.2):** niezależny przegląd kodu i wdrożonego URL.
- **Mail do MKM (koordynator):** szkic w stylu Wiktora, kod przed linkiem, 3 zdania o decyzji; Wiktor czyta i wysyła.

## Czas pracy (szacunek)

| Etap | Czas agentów | Czas Wiktora |
|---|---|---|
| Faza 1 równolegle | około 1,5 do 2 h zegarowo | 15 min: sprawdzić bazę wiedzy i odpowiedzieć na pytania o luki |
| Klucz Anthropic z limitem | 0 | 5 min w Anthropic Console |
| Faza 2 | około 1,5 h | 0 |
| Mail | 15 min | 10 min: przeczytać i wysłać |
| **Razem** | **około 3,5 do 4 h zegarowo** | **około 30 min** |

## Status

- 2026-12-03: plan i stack ustalone, start fazy 1.

## Faza 3: repo, dokumentacja i review (przed wysłaniem)

1. **Repo GitHub:** prywatne `mkm-cv-agent` na koncie Wiktora. Publikujemy nową, czystą historią (jeden commit startowy na `master` z planem, reszta jako PR), bo wcześniejsza historia lokalna zawierała kod organizacyjny z maila. Przed pushem: przeszukanie plików i historii pod kątem kodu z maila, kluczy i tokenów (gitleaks albo grep).
2. **PR review (skill `pr-review`):** niezależny reviewer Sol 6.2 (zapasowo Opus medium), tylko do odczytu, neutralne zlecenie. Maksymalnie 3 rundy.
3. **Security review na żywo:** po wdrożeniu evale `evals/run.mjs` na produkcyjnym URL plus ręczne próby: brak tokenu, podrobione ciasteczko, MCP bez tokenu, wyczerpanie limitu, injection.
4. **Dokumentacja do oddania:** README z prawdziwym URL i przykładami, `docs/ARCHITECTURE.md` (z sekcją modelu zagrożeń), `docs/API.md`. Plik `docs/PLAN.md` zostaje jako zapis decyzji.
5. **Publiczne repo:** decyzja Wiktora po review (link w mailu jest opcjonalny).

## Decyzje w trakcie

- 2026-12-03 10:38: kierunek UI W3c zaakceptowany przez Wiktora („jest git”). Od tej chwili do końca zadania workerzy tylko na Codex (gpt-6.2-sol, gpt-6-luna) i Gemini 4 Neon; Claude wyłącznie jako koordynator. Ship: commit, PR, review, merge, deploy, sprawdzenie na produkcji.
