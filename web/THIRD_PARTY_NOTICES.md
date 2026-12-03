# Third-Party Notices

This directory contains third-party UI components (adapted from 21st.dev and shadcn/ui) and fonts bundled with the web application and `/docs`.

## Fonts

### Hanken Grotesk Variable

- **License:** SIL Open Font License 1.1 (OFL-1.1)
- **Files:** `web/public/docs/fonts/hanken-grotesk-latin.woff2`, `web/public/docs/fonts/hanken-grotesk-latin-ext.woff2`, and `@fontsource-variable/hanken-grotesk`
- **Full license text:** `web/public/licenses/OFL-hanken-grotesk.txt`

## Copied and Adapted UI Components (MIT License)

The following components in `web/src/components/` were fetched via the 21st.dev CLI and adapted to this project's design tokens (see `web/COMPONENTS.md` for details of modifications):

| Component | Author / Source | Local File(s) | License |
|---|---|---|---|
| Message Thread (Hirael, id 31661) | MohammadShehadeh (https://21st.dev/@mohammadshehadeh/components/message-thread) | `web/src/components/ui/message-thread.tsx` | MIT |
| Login Card & InputGroup (Hirael, id 28353) | MohammadShehadeh (https://21st.dev/@mohammadshehadeh/components/login-01) | `web/src/components/ui/input-group.tsx`, `web/src/components/login-panel.tsx` | MIT |
| Prompt Input & Textarea (prompt-kit, id 1740) | Julien Thibeaut / ibelick (https://21st.dev/@ibelick/components/prompt-input) | `web/src/components/ui/prompt-input.tsx`, `web/src/components/ui/textarea.tsx` | MIT |
| Text Shimmer (motion-primitives, id 1641) | Julien Thibeaut / ibelick (https://21st.dev/@ibelick/components/text-shimmer) | `web/src/components/ui/text-shimmer.tsx` | MIT |
| Button (shadcn/ui) | shadcn (https://ui.shadcn.com) | `web/src/components/ui/button.tsx` | MIT |
| Input (Origin UI, id 167) | Origin UI (https://21st.dev/@originui/components/input) | `web/src/components/ui/input.tsx` | MIT |
| Background Gradient Shader (id 33298) | nikolas-sapa (https://21st.dev/@nikolas-sapa/components/background-gradient-shader) | `web/src/components/ui/background-gradient-shader.tsx` | MIT |

### MIT License Text

```text
MIT License

Copyright (c) respective component authors listed above (MohammadShehadeh, Julien Thibeaut / ibelick, shadcn, Origin UI, nikolas-sapa)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
