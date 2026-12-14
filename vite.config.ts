import { defineConfig } from "vitest/config";
import { VitePWA } from "vite-plugin-pwa";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf-8")) as { version: string };
const base = process.env.BASE_PATH ?? "/saba-map/";
const version = `${pkg.version} (${new Date().toISOString().slice(0, 10)})`;

// Unicode blocks of 256 code points, as MapLibre requests glyphs.
const GLYPH_RANGES = [
  0, 256, 512, 768, 1024, 1280, 1536, 1792, // Latin .. Hebrew, Arabic
  8192, 8448, 8704, 9472, 9728, 11776, // punctuation, letterlike, arrows, shapes
  64256, 64512, 64768, 65024, 65280, // Hebrew/Arabic presentation forms, halfwidth
].map((s) => `${s}-${s + 255}`);

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: { target: "es2022", chunkSizeWarningLimit: 3000 },
  worker: { format: "es" },
  server: { port: 5173 },
  plugins: [
    VitePWA({
      // Updates are applied by sw-update.ts, never during navigation (8.7).
      registerType: "prompt",
      injectRegister: false,
      manifest: {
        name: "מפה",
        short_name: "מפה",
        description: "מפת טיולים פשוטה שעובדת בלי אינטרנט",
        lang: "he",
        dir: "rtl",
        display: "standalone",
        orientation: "portrait",
        start_url: base,
        scope: base,
        id: base,
        theme_color: "#0B3D2E",
        background_color: "#FFFFFF",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // App code, fonts, glyphs and sprite are cached for offline use.
        // The big map files (data/**) are NOT: they live in OPFS (CLAUDE.md 7).
        // Only the glyph ranges Israel's labels use are precached (Latin,
        // Greek, Cyrillic, Hebrew, Arabic, punctuation, symbols); the other
        // ranges stay online. 512 files took minutes to install on Pages.
        globPatterns: [
          "**/*.{js,mjs,css,html,svg,png,woff2,json,webmanifest}",
          `fonts/*/{${GLYPH_RANGES.join(",")}}.pbf`,
        ],
        globIgnores: ["data/**"],
        maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
        navigateFallback: "index.html",
        // open.html is its own page (a link from Claude), not the app.
        navigateFallbackDenylist: [/\/data\//, /\/open\.html/],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
