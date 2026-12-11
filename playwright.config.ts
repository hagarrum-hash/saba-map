import { defineConfig, devices } from "@playwright/test";

// Android phone emulation (CLAUDE.md 11). The production build is served by
// `vite preview` (with the service worker); the trail-style test also needs
// the dev server, to load the style builder module directly.
export default defineConfig({
  testDir: "e2e",
  timeout: 180_000,
  expect: { timeout: 30_000 },
  workers: 1,
  reporter: "list",
  use: {
    ...devices["Pixel 7"],
    locale: "he-IL",
    permissions: ["geolocation"],
    geolocation: { latitude: 32.6870, longitude: 35.3900, accuracy: 12 },
    serviceWorkers: "allow",
  },
  webServer: [
    {
      command: "npx vite preview --port 4173 --strictPort",
      url: "http://localhost:4173/saba-map/",
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: "npx vite --port 5173 --strictPort",
      url: "http://localhost:5173/saba-map/",
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
});
