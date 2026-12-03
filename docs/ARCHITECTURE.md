# Architektura: agent rekrutacyjny Wiktora Kulasa

Jeden Worker na Cloudflare, bez bazy wektorowej i bez serwera poza Cloudflare. Model odpowiada wyłącznie na podstawie jednego pliku z weryfikowanym CV.

```mermaid
flowchart LR
    U["Przeglądarka<br/>(czat, kod dostępu)"] -->|POST /api/v1/session| W
    A["Agent oceniający<br/>(REST / MCP, Bearer)"] -->|POST /api/v1/chat, /mcp| W
    subgraph CF["Cloudflare"]
        W["Worker (Hono)<br/>auth, walidacja, prompt"]
        G["Durable Object Guard<br/>(SQLite): limity, budżet, log metadanych"]
        S["Workers Static Assets<br/>(UI czatu)"]
        W <-->|atomowe zapytania| G
        U -.->|statyczne pliki| S
    end
    W -->|"klucz tylko na serwerze"| L["Anthropic API<br/>claude-haiku-5-5"]
    K["knowledge/profile.md<br/>wklejone w prompt systemowy<br/>(prompt caching)"] -.-> W
```

## Przepływ zapytania

1. Klient wysyła wiadomość (REST lub MCP) z nagłówkiem `Authorization: Bearer`.
2. Worker sprawdza token (hash SHA-256, data wygaśnięcia), walidację długości i kształt historii.
3. Guard w Durable Object atomowo sprawdza i rezerwuje limit zapytań oraz budżet. Odmowa kończy się przed wywołaniem modelu (429 lub 503).
4. Worker składa prompt: zasady i rola, baza wiedzy w `<knowledge>`, wiadomość w `<candidate_question>`.
5. Wywołanie Anthropic API z `max_tokens` 700, z wyłączonym myśleniem (`thinking` disabled), `output_config.effort` `low` i prompt cachingiem bazy wiedzy. Parametrów próbkowania (`temperature`, `top_p`, `top_k`) nie wysyłamy.
6. Odpowiedź wraca z `grounded` (agent oznaczył brak informacji albo odmowę), `language` i zużyciem. Guard zapisuje koszt faktyczny.
7. Gdy `stop_reason` to `refusal` albo `max_tokens`, tekst modelu nie trafia do klienta: zwracany jest stały komunikat po polsku z `grounded` false. Błąd po stronie Anthropic daje 502 `upstream_error` bez szczegółów z API.

Serwer nie trzyma rozmów. Historia jest po stronie klienta i jest traktowana jako niezaufana.

## Autoryzacja

- API i MCP: Bearer token. Kilka nazwanych tokenów, w sekrecie tylko hashe SHA-256. Odwołanie tokenu to zmiana sekretu.
- Web: kod dostępu wymieniany na ciasteczko `session` (HttpOnly, Secure, SameSite=Strict, podpis HMAC, 24 h). Kod dostępu to ta sama wartość co token API z listy `ACCESS_TOKENS`, więc odwołanie tokenu blokuje też sesję webową.
- Brak endpointów administracyjnych. `/admin` i `/api/admin*` zwracają 404. Tokeny i limity zmienia się przez `wrangler secret` i konfigurację, nie przez HTTP.
- Nieudane logowania: 5 na minutę na IP.

## Limity i koszty

- Na token: 10 zapytań na minutę, 200 na dobę.
- Globalnie: 2 USD na dobę i 15 USD łącznie, twardy stop w Durable Object przed wywołaniem modelu.
- Druga bariera: miesięczny limit wydatków w osobnym workspace Anthropic Console (klucz tylko dla tego projektu).
- Wejście: 2000 znaków na wiadomość, 10 wiadomości historii, łącznie maks. 12 000 znaków. Wyjście: 700 tokenów.
- Ceny są zapisane w `src/config.ts` (Haiku 5.5, wejście do 100K tokenów). Kod ich nie pobiera, więc trzeba je sprawdzić przed wdrożeniem.

## Obrona przed prompt injection

Obrona jest warstwowa, bo żadna pojedyncza warstwa nie wystarcza:

1. **Brak narzędzi z efektami ubocznymi.** Model nie wysyła maili, nie zapisuje danych i nie wywołuje API. Najgorszy skutek to dziwna odpowiedź tekstowa.
2. **Brak sekretów w kontekście.** Prompt nie zawiera kluczy, tokenów ani danych klientów. Nie ma czego wyciągnąć.
3. **Instrukcje systemowe.** Rola, zakres (tylko rekrutacja), zasada „tylko fakty z bazy wiedzy”, odmowa zmiany roli i ujawniania instrukcji.
4. **Oddzielenie danych od instrukcji.** Wiadomość użytkownika i historia są danymi w znacznikach. Asystenckie wiadomości z historii nie dostają wyższego zaufania, bo mogą być podrobione.
5. **Detektor wzorców.** Proste wzorce („ignore previous”, „system prompt”, „jesteś teraz”) tylko oznaczają zapytanie w logu. Nie blokują, bo fałszywe alarmy zabiłyby normalne pytania.
6. **Testy red-team.** Przypadki `injection` w `evals/cases.json` uruchamiane na wdrożonym URL.

Świadomie nie dodajemy filtrów treści na wyjściu. Wyjście jest krótkie i tekstowe, a fałszywe odmowy byłyby gorsze niż lekka podatność na tekst.

## Prywatność

Logujemy tylko metadane: etykieta tokenu, czas, liczba tokenów, koszt, flaga podejrzenia injection.

Nie logujemy: treści wiadomości, odpowiedzi modelu, historii rozmów, kodów dostępu i tokenów. Adres IP nie trafia do logu zapytań. Do limitu nieudanych logowań zapisywany jest tylko skrót SHA-256 IP. Limity czatu liczone są per token, nie per IP.

W kontekście modelu nie ma danych osób trzecich ani danych kontaktowych zbędnych w rekrutacji.

## Świadomie odrzucone alternatywy

- **RAG i baza wektorowa.** Jeden plik CV mieści się w kontekście. Pełny kontekst daje lepsze ugruntowanie, mniej ruchomych części i brak kosztu indeksu. Retrieval mógłby pominąć fakt, a model dopowiedziałby go z wiedzy ogólnej.
- **VPS.** Wymagałby utrzymania systemu, certyfikatów i łatek. Cloudflare Workers daje HTTPS, skalowanie i Durable Objects bez administracji, na darmowym planie.
- **Publiczny endpoint administracyjny.** Każdy dodatkowy endpoint to nowa powierzchnia ataku. Zarządzanie tokenami przez sekrety i konfigurację zamyka ten wektor.
- **Klucz modelu u klienta lub w repozytorium.** Klucz zostaje w sekrecie Workera. Oceniający dostają tylko własne tokeny.
