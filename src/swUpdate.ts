// App updates (CLAUDE.md 8.7): a new version is installed in the background
// and applied only when the app is hidden and Grandpa is not navigating.
// He never sees an "update" question.
import { registerSW } from "virtual:pwa-register";

export function setupUpdates(isNavigating: () => boolean): void {
  if (!("serviceWorker" in navigator)) return;
  let waiting = false;
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      waiting = true;
    },
    onRegisteredSW(_url, reg) {
      // Look for a new version every few hours while the app is open.
      if (reg) setInterval(() => void reg.update().catch(() => undefined), 4 * 60 * 60 * 1000);
    },
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && waiting && !isNavigating()) {
      void updateSW(true);
    }
  });
}
