# Komponenty UI z 21st.dev

Komponenty pobrane przez oficjalne CLI 21st.dev (`@21st-dev/cli` 1.18.1, komenda `21st search` i `21st get <id> --json`), a następnie dopasowane do tokenów z `src/index.css`. `21st add` uruchamia pod spodem `npx shadcn add`, co na Windows kończy się błędem `spawn npx ENOENT`, dlatego kod z `21st get` został zapisany do `src/components/ui/` tym samym układem plików co rejestr shadcn.

| Komponent | Plik | 21st.dev | Co zmieniono |
|---|---|---|---|
| Prompt Input (ibelick, prompt-kit), id 1740 | `src/components/ui/prompt-input.tsx` | https://21st.dev/@ibelick/components/prompt-input | Bez Radix Tooltip, Enter nie wysyła podczas kompozycji IME, ramka w kształcie pigułki z cieniem z tokenów, automatyczny wzrost do 200 px. |
| Textarea (zależność Prompt Input) | `src/components/ui/textarea.tsx` | https://21st.dev/@ibelick/components/prompt-input | Promień i tło z tokenów. |
| Button (zależność Prompt Input, shadcn) | `src/components/ui/button.tsx` | https://21st.dev/@ibelick/components/prompt-input | Promień 10 px, kursor, stany disabled, wariant link i rozmiar `inline`. |
| Message Thread (mohammadshehadeh, Hirael), id 31661 | `src/components/ui/message-thread.tsx` | https://21st.dev/@mohammadshehadeh/components/message-thread | Zostały tylko `MessageThread`, `MessageThreadScrollButton`, `Message`, `MessageBody`, `MessageContent`; bez lucide-react (własna ikona), kolumna 720 px, wygaszenie tekstu przy krawędziach, okrągły przycisk „Przewiń w dół” z animacją wejścia w slocie `overlay`, `shrink-0` na treści, żeby autoprzewijanie widziało wzrost. |
| Text Shimmer (ibelick, motion-primitives), id 1641 | `src/components/ui/text-shimmer.tsx` | https://21st.dev/@ibelick/components/text-shimmer | `motion/react` zamiast `framer-motion`, kolory z tokenów, statyczny tekst przy `prefers-reduced-motion`. |
| Input (originui), id 167 | `src/components/ui/input.tsx` | https://21st.dev/@originui/components/input | Wysokość 44 px, focus i stan `aria-invalid` z tokenów. |
| Background Gradient Shader (nikolas-sapa), id 33298 | `src/components/ui/background-gradient-shader.tsx` | https://21st.dev/@nikolas-sapa/components/background-gradient-shader | Paleta czytana z tokenów `--color-canvas`, `--color-surface`, `--color-brand-wash`, `--color-brand` w trybie jasnym i ciemnym (`prefers-color-scheme`), DPR ograniczony do 1.5, pauza przy ukrytej karcie, statyczna klatka dla `prefers-reduced-motion`, statyczny gradient CSS jako fallback bez WebGL, brak inline stylów (zgodne ze ścisłym CSP). |
| Login Card i InputGroup (mohammadshehadeh, Hirael), id 28353 | `src/components/ui/input-group.tsx`, `src/components/login-panel.tsx` | https://21st.dev/@mohammadshehadeh/components/login-01 | Układ karty z monogramem WK, nagłówkiem i polem hasła z przełącznikiem podglądu; bez lucide-react (własne ikony w `icons.tsx`), zaokrąglenia i cienie z tokenów zamiast twardego cienia, komunikaty 401 i 429 z odliczaniem na żywo. |

Własne komponenty (bez odpowiednika w 21st.dev, napisane pod ten projekt):

| Komponent | Plik | Rola |
|---|---|---|
| ChatSidebar | `src/components/chat-sidebar.tsx` | Składany panel boczny z lokalną historią rozmów (`localStorage`, limit 20 rozmów), usuwaniem pojedynczej rozmowy i czyszczeniem całej historii z potwierdzeniem. |
| Tooltip i IconButton | `src/components/ui/tooltip.tsx` | Podpowiedź tylko z CSS (hover z opóźnieniem, natychmiast przy fokusie klawiatury), bez portalu i stylów inline, więc działa pod ścisłym CSP. |
| Toaster | `src/components/ui/toast.tsx` | Toasty błędów (429, 503, sieć, 400, 502) pod belką, region `aria-live`, akcja ponowienia. |
| Spinner | `src/components/spinner.tsx` | Wskaźnik ładowania na przycisku logowania, bez animacji przy ograniczonym ruchu. |

Ikony i znak WK w `src/components/icons.tsx` są rysowane pod ten projekt (jedna grubość kreski), bez biblioteki ikon. Krój: Hanken Grotesk Variable z lokalnych plików woff2 (`@fontsource-variable`).

## CSP

Build działa z `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'` bez poluzowania: jeden zewnętrzny plik JS i CSS, fonty jako pliki woff2 z `assets/` (`assetsInlineLimit: 0`), bez polyfillu modulepreload. Style ustawiane przez React i motion idą przez CSSOM, więc nie wymagają `style-src 'unsafe-inline'`.

Pułapka: `AnimatePresence mode="popLayout"` z motion wstrzykuje element `<style>`, który `style-src 'self'` blokuje. Zamiana ikon w przyciskach używa zwykłego `AnimatePresence` i pozycjonowania klasami.
