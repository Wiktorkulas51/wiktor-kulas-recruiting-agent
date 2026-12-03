# Jak powstał agent rekrutacyjny

## 1. W skrócie

Od rozpoczęcia pracy o 09:44 do wdrożenia i ewaluacji około 10:40 minęło około 56 minut. W fazie budowy pracowało sześciu workerów, a po akceptacji interfejsu dołączyli dwaj workerzy Codex i worker Gemini do dalszego cyklu. Użyto modeli Claude Opus 5.5, Claude Haiku 5.5, Gemini 4 Neon, Codex GPT-6.2 Sol i Codex GPT-6 Luna. Dokładnego łącznego czasu pracy człowieka nie mierzono; Wiktor przekazał dwie uwagi o interfejsie i zaakceptował kierunek, a koordynator podejmował decyzje i kontrolował wyniki przez cały przebieg.

Czas do pierwszego działającego wdrożenia: około 40 minut (09:44 do ok. 10:25).

Czas całkowity do wersji po trzech rundach review, scalonej i sprawdzonej na produkcji: około 2 godziny 20 minut (09:44 do 12:05).

## 2. Role i modele

| Worker | Model | Zadanie | Czas lokalny |
|---|---|---|---|
| W1 | Claude Haiku 5.5 | Baza wiedzy na podstawie CV, następnie usunięcie prywatnych kryteriów szukania pracy i prywatnego adresu kontaktowego przez koordynatora | 09:50 do 09:52 |
| W2 | Gemini 4 Neon przez Antigravity | Backend Worker, autoryzacja, Durable Object z limitami, MCP, OpenAPI i 28 testów | 09:50 do 10:03 |
| W3 | Claude Opus 5.5 | Pierwszy interfejs w vanilla JS | 09:50 do 09:56 |
| W4 | Claude Haiku 5.5 | 39 przypadków ewaluacyjnych i dokumentacja API | 09:50 do 09:53 |
| W3b | Claude Opus 5.5 | Nowy interfejs w React i Tailwind, z komponentami pobranymi przez CLI 21st.dev | 09:58 do 10:14 |
| W5 | Claude Haiku 5.5 | Wyłączenie myślenia modelu, obsługa stop_reason, synchronizacja dokumentacji i 34 testy | 10:04 do 10:11 |
| W6 | Claude Haiku 5.5 | Wdrożenie, konfiguracja sekretów, tokeny dostępu, dokumentacja /docs, smoke test 26/26 i ewaluacje 40/41 wraz z dwiema rundami zmian promptu | 10:14 do około 10:40 |
| W3c | Claude Opus 5.5 | Interfejs w konwencji nowoczesnych czatów AI, z mikrointerakcjami i ciemnym motywem | 10:16 do 10:31 |
| S1 | Codex GPT-6.2 Sol | Po akceptacji interfejsu: poprawki promptu, końcowe wdrożenie i ewaluacje, czysta historia repozytorium i PR | Po 10:38 |
| L1 | Codex GPT-6 Luna | Dokumentacja procesu w tym pliku | Po 10:38 |
| Reviewer | Codex GPT-6.2 Sol | Niezależny przegląd PR według skilla pr-review | Po pracach S1 i L1 |
| Worker poprawek | Gemini 4 Neon | Poprawki po review, następnie merge, wdrożenie i sprawdzenie produkcji w cyklu zespołu | Po review |

Koordynator: Claude Opus 5.5 w Claude Code uruchomionym w Paseo. Kierował pracą, przeglądał wyniki i dowody oraz podejmował decyzje. Nie pisał kodu aplikacji.

## 3. Oś czasu

| Godzina | Zdarzenie |
|---|---|
| 09:44 | Start sesji i praca koordynatora w Paseo. |
| 09:47 | Decyzja o realizacji i analiza pułapek: próby zmiany materiałów demonstracyjnych, sugestia funkcji administracyjnej bez autoryzacji oraz kod organizacyjny obecny wyłącznie w mailu. |
| 09:49 | Przygotowanie planu, stosu technologicznego, kontraktu API i rejestracja zadania w Leads CRM. |
| 09:50 | Równoległy start czterech workerów o rozłącznych zakresach plików. |
| 09:52 | Przegląd bazy wiedzy i usunięcie informacji prywatnych niezwiązanych z rekrutacją. |
| 09:58 | Po uwadze Wiktora, że pierwszy UI wygląda jak „AI slop”, start przebudowy interfejsu na React, Tailwind i komponentach 21st.dev. |
| 10:04 | Weryfikacja cennika Haiku w skillu claude-api. Wykrycie, że domyślne myślenie modelu zużywało limit max_tokens, i uruchomienie poprawki. |
| 10:09 | Nowy klucz Anthropic pobrano z sejfu CRM, sprawdzono bezkosztowym zapytaniem, zapisano jako oddzielny wpis, a paczkę z nim zarchiwizowano. Wartość klucza nie została wypisana. |
| 10:14 | Start wdrożenia Cloudflare, konfiguracji tokenów i smoke testu. |
| 10:16 | Po uwadze Wiktora, że interfejs nie wygląda jak nowoczesna AI, rozpoczęto kolejną iterację czatu z mikrointerakcjami. |
| 10:31 | Zakończenie iteracji W3c. |
| 10:38 | Wiktor zaakceptował UI i zdecydował, że do końca workerami będą wyłącznie Codex i Gemini. Rozpoczął się dalszy cykl S1 i L1. |
| 10:40 do 11:05 | S1 (Codex GPT-6.2 Sol): styl odpowiedzi w pierwszej osobie po uwadze Wiktora, wdrożenie nowego UI, evale, repo GitHub z nową, czystą historią i PR #1. |
| 10:50 do 11:10 | N1 (Gemini 4 Neon): ekran logowania z shaderem WebGL (komponenty z 21st.dev) i lokalna historia rozmów, oddane jako łatka z osobnej kopii repo. |
| 11:05 | Review PR, runda 1 (Codex GPT-6.2 Sol, skill pr-review): 2 błędy blokujące (sesja po rotacji tokenu, blokada czatu przy długiej historii) i 4 do poprawy. |
| 11:15 | N2 (Gemini 4 Neon): łatka UI w PR i wszystkie poprawki z rundy 1, z testami. |
| 11:30 | Review PR, runda 2: 2 błędy blokujące (tryb demo odsłaniający historię, prywatny e-mail w pliku pytań) i 9 do poprawy. Poprawki równolegle: S2 (Codex GPT-6.2 Sol, UI) i N3 (Gemini 4 Neon, backend). |
| 11:50 | Review PR, runda 3. Koordynator ocenił wyniki: 1 błąd blokujący (historia wspólna dla kodów w jednej przeglądarce) i 1 tani (negocjacja wersji MCP) do poprawy, reszta opisana w PR jako znane ograniczenia. |
| 12:05 | N4 (Gemini 4 Neon): obie poprawki, squash merge PR #1, wdrożenie z master, 13 z 13 kontroli na produkcji. |

## 4. Skille i narzędzia

| Skill lub narzędzie | Zastosowanie |
|---|---|
| efficient-agent-orchestration | Podział pracy na zakresy i dobór modeli do zadań. |
| cv-job-applications | Ustalenie źródeł zweryfikowanych faktów o kandydacie. |
| crm-vault | Pobranie klucza i przechowywanie tokenów w zaszyfrowanym sejfie CRM bez wypisywania wartości. |
| claude-api | Sprawdzenie cennika i parametrów Haiku 5.5. |
| design-taste i frontend-design | Określenie kierunku wizualnego interfejsu. |
| ui-visual-proof | Przygotowanie zestawień przed i po dla iteracji interfejsu. |
| CLI 21st.dev | Pobranie komponentów UI do przebudowy interfejsu. |
| Wrangler | Konfiguracja i wdrożenie na Cloudflare. |
| pr-review | Niezależne review pull requestu. |
| ship | Obsługa cyklu commit, PR, merge, deploy i weryfikacja. |
| Leads CRM, rejestr prac agentów | Zapis celu, zakresu i kolejnych kroków pracy. |
| Paseo | Uruchamianie i obserwacja workerów z różnych modeli. |

## 5. Decyzje człowieka i decyzje agentów

**Wiktor zdecydował:**

- O 09:47 rozpocząć budowę agenta i potraktować wskazane fragmenty zadania jako pułapki, a nie wymagania do bezrefleksyjnego wykonania.
- Po pierwszej wersji UI zgłosić, że wygląda jak „AI slop”, a później wskazać potrzebę nowocześniejszej konwencji czatu AI.
- O 10:38 zaakceptować UI i ograniczyć dalszy dobór workerów do Codex i Gemini.

**Koordynator zdecydował:**

- Podzielić fazę pierwszą na równoległe zakresy z rozłącznymi plikami, a po uwagach Wiktora ponownie przydzielić pracę nad UI.
- Usunąć z bazy wiedzy kryteria prywatnego szukania pracy i prywatny adres kontaktowy.
- Sprawdzić cennik modelu, wykryć wpływ domyślnego myślenia na limit odpowiedzi i zlecić zmianę przed dalszym wdrożeniem.
- Nie dopuścić sugestii niezabezpieczonej administracji oraz nie przenosić kodu organizacyjnego z maila do repozytorium.
- Po zmianie decyzji o używanych modelach przerwać pracę workera Claude, aby nie pozostawić niedokończonego zakresu.

## 6. Jak pilnowaliśmy jakości i bezpieczeństwa

- Zakresy czterech pierwszych workerów dotyczyły oddzielnych plików i mogły powstawać równolegle.
- Koordynator oglądał zrzuty każdej wersji UI, sprawdzał różnice w bazie wiedzy oraz stawki w liczniku budżetu.
- Odrzucono sugestię publicznej funkcji administracyjnej bez autoryzacji.
- Klucz modelu nie był wypisywany. Tokeny dostępu przechowywano jako hashe SHA-256 po stronie Workera, a wartości źródłowe w sejfie CRM.
- W materiale demonstracyjnym usunięto nazwę wskazaną jako pułapka. Kod z maila nie trafił do dokumentacji. Repozytorium otrzymało nową, czystą historię.
- Smoke test wdrożenia przeszedł 26/26 sprawdzeń. Ewaluacja osiągnęła 40/41, po czym prompt poprawiono w dwóch rundach.
- Zmiana decyzji o modelach została zastosowana także do aktywnej pracy workerów.

## 7. Czego bym nie powtórzył i wnioski

- Dwie rundy UI zajęły czas. Wcześniejsze przekazanie konkretnej referencji wizualnej ograniczyłoby zgadywanie kierunku.
- Wpływ domyślnego myślenia Haiku na limit max_tokens wykryto podczas budowy. Parametry i koszt odpowiedzi należy sprawdzić przed wdrożeniem modelu.
- Kod organizacyjny z maila znalazł się w pliku planu, więc repo wymagało nowej historii. Poufne dane należy odseparować od dokumentacji już przy pierwszym zapisie planu.