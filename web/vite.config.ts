import { fileURLToPath, URL } from "node:url"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  build: {
    outDir: "../public",
    emptyOutDir: true,
    // Production CSP is default-src 'self': no data: URIs for fonts or images,
    // and no inline module preload polyfill.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
  },
})
