import "maplibre-gl/dist/maplibre-gl.css";
import "@fontsource-variable/heebo";
import "./styles.css";
import { applyTextSize, loadSettings } from "./settings";
import { fetchManifest, loadInstalled, openInstalled } from "./storage/data";
import { setupUpdates } from "./swUpdate";
import { isNative } from "./native";
import { h } from "./ui/dom";
import { createMapScreen, type MapScreen } from "./ui/mapScreen";
import { isNavigating, openRoutes, routesSection } from "./ui/routesUi";
import { openFamilySettings, openHelp, showDownload, showFirstRun } from "./ui/screens";
import { mountPointsLayer, pointsSection } from "./ui/pointsUi";
import { mountPoiCards } from "./ui/poiCard";
import { listenForLinks } from "./linkOpen";

async function start(): Promise<void> {
  const settings = loadSettings();
  applyTextSize(settings.textSize);
  // The Android app is updated by installing a new APK; no service worker.
  if (!isNative()) setupUpdates(isNavigating);

  if (!settings.firstRunDone) await showFirstRun();

  let inst = loadInstalled();
  let files = inst ? await openInstalled(inst) : null;
  while (!inst || !files) {
    const ok = await showDownload(await fetchManifest());
    if (!ok) continue;
    inst = loadInstalled();
    files = inst ? await openInstalled(inst) : null;
  }

  let ms: MapScreen | null = null;
  const open = async () => {
    ms = await createMapScreen(inst!, files!, {
      openRoutes: () => void openRoutes(ms!),
      openHelp: () => openHelp(ms!.locator, () => openFamilySettings(ms!.locator, {
        onDataChanged: () => location.reload(),
        routesSection,
        pointsSection: () => pointsSection(ms!, () => document.querySelectorAll(".screen").forEach((el) => el.remove())),
        assistantSection: () => {
          // Loaded on demand: the SDK is only needed by the assistant.
          const holder = document.createElement("div");
          void import("./ui/assistantUi").then((m) => holder.replaceChildren(m.assistantSection()));
          return holder;
        },
      })),
    });
    mountPointsLayer(ms);
    mountPoiCards(ms);
    (window as unknown as { __map: unknown }).__map = ms.map;
  };
  await open();
  void listenForLinks(ms!).catch((e) => console.warn("links", e));
}

start().catch((e) => {
  console.error(e);
  document.getElementById("app")!.replaceChildren(
    h("div", { class: "fatal" },
      h("p", { class: "big" }, "משהו השתבש בפתיחת המפה."),
      h("p", {}, "סגרו את האפליקציה ופתחו אותה שוב. אם זה חוזר, בקשו עזרה מבן משפחה."),
      h("button", { type: "button", class: "btn btn-primary", onclick: () => location.reload() },
        h("span", { class: "label" }, "נסה שוב"))));
});
