import { defineConfig } from "vitest/config";
import { VitePWA } from "vite-plugin-pwa";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf-8")) as { version: string };
const base = process.env.BASE_PATH ?? "/saba-map/";
const version = `${pkg.version} (${new Date().toISOString().slice(0, 10)})`;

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
        globPatterns: ["**/*.{js,mjs,css,html,svg,png,woff2,pbf,json,webmanifest}"],
        globIgnores: ["data/**"],
        maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
        navigateFallback: "index.html",
        navigateFallbackDenylist: [/\/data\//],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
