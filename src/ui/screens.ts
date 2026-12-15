// First-run, download, help and family-settings screens.
import { APP_VERSION } from "../config";
import { isNative } from "../native";
import { formatItm, formatWgs84 } from "../itm";
import type { Locator } from "../location";
import { loadSettings, saveSettings, type TextSize } from "../settings";
import {
  checkSpace, deleteAllData, downloadData, fetchManifest, loadInstalled, mb, missingBytes,
  requestPersist, storageUse, type Manifest,
} from "../storage/data";
import { button, confirmDialog, h, ICONS, openScreen } from "./dom";

/** True once the service worker is active, i.e. the app opens offline.
 *  Waits up to `ms` for it. */
export async function appReadyOffline(ms: number): Promise<boolean> {
  if (import.meta.env.DEV) return true; // the dev server has no service worker
  if (isNative()) return true; // the Android app carries its own files
  if (!("serviceWorker" in navigator)) return false;
  const active = async () => !!(await navigator.serviceWorker.getRegistration())?.active;
  if (await active()) return true;
  if (ms <= 0) return false;
  const end = Date.now() + ms;
  while (Date.now() < end) {
    await retryInstall();
    await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(r, 15_000))]);
    if (await active()) return true;
  }
  return false;
}

/** If installing the offline copy failed (the connection dropped), try again. */
async function retryInstall(): Promise<void> {
  const base = import.meta.env.BASE_URL;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) await navigator.serviceWorker.register(`${base}sw.js`, { scope: base });
    else if (!reg.installing && !reg.waiting && !reg.active) await reg.update();
  } catch {
    // offline: the next round tries again
  }
}

/** Once only (8.10). */
export function showFirstRun(): Promise<void> {
  return new Promise((resolve) => {
    const el = h("section", { class: "screen screen-first" },
      h("header", { class: "screen-head" }, h("h1", {}, "לפני שיוצאים לדרך")),
      h("div", { class: "screen-body" },
        h("p", { class: "big" }, "המפה עוזרת, אבל בשטח הסימון על הסלעים הוא הקובע."),
        h("p", { class: "big" }, "המפה לא יודעת אילו אזורים סגורים (שטחי אש, שמורות בשעות סגירה, אזורים שהגישה אליהם אסורה). בדקו לפני היציאה."),
        h("p", { class: "big" }, "קחו הרבה מים, ספרו למישהו לאן אתם יוצאים, ואל תצאו לדרך כשמחשיך.")),
      h("footer", { class: "screen-foot" },
        button(ICONS.check, "הבנתי", () => {
          saveSettings({ firstRunDone: true });
          el.remove();
          resolve();
        }, "btn btn-primary")));
    document.body.append(el);
  });
}

/** Full-screen "download the map" step. Resolves once the map is on the phone. */
export function showDownload(manifest: Manifest | null, isUpdate = false): Promise<boolean> {
  return new Promise((resolve) => {
    const body = h("div", { class: "screen-body" });
    const foot = h("footer", { class: "screen-foot" });
    const el = h("section", { class: "screen screen-download" },
      h("header", { class: "screen-head" }, h("h1", {}, isUpdate ? "עדכון המפה" : "הורדת המפה לטלפון")),
      body, foot);
    document.body.append(el);

    if (!manifest) {
      body.append(
        h("p", { class: "big" }, "כדי להוריד את המפה צריך חיבור לאינטרנט, פעם אחת בלבד."),
        h("p", {}, "התחברו ל-WiFi ונסו שוב."));
      foot.append(button(ICONS.download, "נסה שוב", async () => {
        const m = await fetchManifest();
        el.remove();
        resolve(await showDownload(m, isUpdate));
      }, "btn btn-primary"));
      if (isUpdate) foot.append(button(ICONS.close, "סגור", () => { el.remove(); resolve(false); }, "btn"));
      return;
    }

    const need = missingBytes(manifest);
    const size = mb(need);
    body.append(
      h("p", { class: "big" }, "כדי שהמפה תעבוד בשטח בלי אינטרנט, צריך להוריד אותה לטלפון פעם אחת."),
      h("p", {}, isUpdate
        ? `העדכון שוקל ${size} מגה-בייט. מומלץ להוריד ב-WiFi.`
        : `המפה של ${manifest.region.name} שוקלת ${size} מגה-בייט. מומלץ להוריד ב-WiFi.`));
    const start = button(ICONS.download, `הורד את המפה (${size} מגה-בייט)`, () => void go(), "btn btn-primary");
    foot.append(start);
    if (isUpdate) foot.append(button(ICONS.close, "סגור", () => { el.remove(); resolve(false); }, "btn"));

    async function go() {
      const space = await checkSpace(need);
      if (!space.ok) {
        body.append(h("p", { class: "warn" },
          `אין מספיק מקום פנוי בטלפון. צריך ${size} מגה-בייט, ויש ${mb(space.freeBytes ?? 0)}. מחקו תמונות או אפליקציות ונסו שוב.`));
        return;
      }
      await requestPersist();
      foot.replaceChildren();
      const bar = h("div", { class: "progress" }, h("div", { class: "progress-fill" }));
      const status = h("p", { class: "big", "aria-live": "polite" }, "מתחיל להוריד...");
      const note = h("p", { class: "note" }, "");
      body.replaceChildren(status, bar, note,
        h("p", {}, "אפשר להשאיר את המסך פתוח. אם החיבור נקטע, ההורדה תמשיך מאותה נקודה."));
      const fill = bar.firstElementChild as HTMLElement;
      const dl = downloadData(manifest!, (e) => {
        if (e.type === "progress") {
          fill.style.width = `${(100 * e.done) / e.total}%`;
          status.textContent = `הורדו ${mb(e.done)} מתוך ${mb(e.total)} מגה-בייט`;
          note.textContent = "";
        } else if (e.type === "waiting") {
          note.textContent = e.message;
        } else if (e.type === "verifying") {
          note.textContent = "בודק שהקובץ הגיע שלם...";
        }
      });
      foot.append(button(ICONS.close, "הפסק", () => dl.cancel(), "btn"));
      try {
        await dl.done;
        // The app itself must also be ready offline before saying so.
        if (!(await appReadyOffline(0))) {
          status.textContent = "מכין את האפליקציה לעבודה בלי אינטרנט...";
          note.textContent = "השאירו את המסך פתוח עוד רגע.";
          fill.style.width = "100%";
          await appReadyOffline(180_000);
        }
        body.replaceChildren(h("p", { class: "big ok" }, await appReadyOffline(0)
          ? "✓ המפה שמורה בטלפון ועובדת בלי אינטרנט"
          : "✓ המפה שמורה בטלפון. פתחו את האפליקציה פעם נוספת כשיש אינטרנט, כדי לסיים את ההכנה לעבודה בלי אינטרנט."));
        foot.replaceChildren(button(ICONS.map, "פתח את המפה", () => { el.remove(); resolve(true); }, "btn btn-primary"));
      } catch (err) {
        const msg = err instanceof Error && err.message === "corrupt"
          ? "הקובץ הגיע פגום. צריך להוריד שוב."
          : err instanceof Error && err.message === "cancelled"
            ? "ההורדה הופסקה. מה שכבר ירד נשמר."
            : "ההורדה לא הצליחה. נסו שוב מאוחר יותר.";
        body.replaceChildren(h("p", { class: "big warn" }, msg));
        foot.replaceChildren(button(ICONS.download, "נסה שוב", () => void go(), "btn btn-primary"));
        if (isUpdate) foot.append(button(ICONS.close, "סגור", () => { el.remove(); resolve(false); }, "btn"));
      }
    }
  });
}

export function openHelp(loc: Locator, openFamily: () => void): void {
  openScreen("עזרה", [
    h("h2", {}, "המפה"),
    h("p", {}, "הצפון תמיד למעלה. כדי להתקרב או להתרחק, לחצו על הכפתורים \"קרוב\" ו\"רחוק\" בצד המפה. אפשר גם לגרור את המפה עם האצבע."),
    h("p", {}, "לחיצה על שביל צבעוני מראה את השם שלו ואת האורך שלו."),
    h("h2", {}, "הכפתורים"),
    h("p", {}, h("strong", {}, "איפה אני? "), "מראה את המקום שלך במפה, בנקודה כחולה."),
    h("p", {}, h("strong", {}, "כמה רחוק? "), "לוחצים עליו ואז על נקודה במפה, ורואים כמה רחוק היא ולאיזה כיוון."),
    h("p", {}, h("strong", {}, "המסלולים שלי: "), "מסלולים שבני המשפחה הכינו בשבילך. שם גם מתכננים מסלול חדש: בלחיצה על המפה, או בחיפוש מקום לפי שם (\"חפש מקום\")."),
    h("p", {}, h("strong", {}, "חירום: "), "הכפתור האדום. התקשרות למשטרה, למד״א ושליחת המיקום שלך למשפחה."),
    h("h2", {}, "בלי אינטרנט"),
    h("p", {}, "המפה שמורה בטלפון ועובדת גם בלי קליטה. את המיקום הטלפון מוצא מהלוויין, גם בלי אינטרנט."),
    h("p", {}, "בזמן ניווט המסך נשאר דולק, וזה מרוקן את הסוללה מהר יותר. בטיול ארוך כדאי לקחת סוללה ניידת."),
    h("h2", {}, "למשפחה"),
    button(ICONS.settings, "הגדרות למשפחה", async () => {
      if (await confirmDialog("זה מסך למשפחה. להמשיך?", "כן, להמשיך")) openFamily();
    }, "btn"),
    h("p", { class: "note" }, `גרסה ${APP_VERSION}. נתוני המפה: © OpenStreetMap contributors (רישיון ODbL), Protomaps. תיאורי מקומות: ויקיפדיה העברית (רישיון CC BY-SA 4.0).`),
    h("p", { class: "note" }, "נתוני גובה: Mapterhorn. מקורות: Copernicus GLO-30 (© DLR e.V. 2010-2014, Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA); ASTER GDEM courtesy of METI and NASA, processed by 4cast LTD."),
  ]);
  void loc;
}

export function openFamilySettings(loc: Locator, hooks: {
  onDataChanged: () => void;
  routesSection: () => HTMLElement;
  pointsSection: () => HTMLElement;
  assistantSection: () => HTMLElement;
}): void {
  const s = loadSettings();
  const inst = loadInstalled();

  // Map data
  const dataInfo = h("div", {});
  const renderData = async () => {
    const use = await storageUse();
    dataInfo.replaceChildren(
      h("p", {}, inst ? `נתוני המפה מתאריך ${inst.version} (${inst.region.name}), ${mb(inst.files.reduce((a, f) => a + f.bytes, 0))} מגה-בייט.` : "המפה עוד לא הורדה."),
      h("p", {}, `מקום תפוס על ידי האפליקציה: ${use.used != null ? mb(use.used) + " מגה-בייט" : "לא ידוע"}. מקום פנוי: ${use.free != null ? mb(use.free) + " מגה-בייט" : "לא ידוע"}.`),
    );
  };
  void renderData();
  const updateBtn = button(ICONS.download, "בדוק אם יש עדכון למפה", async () => {
    const m = await fetchManifest();
    if (!m) {
      updateBtn.querySelector(".label")!.textContent = "אין חיבור לאינטרנט. נסו שוב ב-WiFi.";
      return;
    }
    if (inst && m.version === inst.version) {
      updateBtn.querySelector(".label")!.textContent = "המפה מעודכנת.";
      return;
    }
    screen.close();
    if (await showDownload(m, true)) hooks.onDataChanged();
  }, "btn");
  const deleteBtn = button(ICONS.trash, "מחק את המפה מהטלפון", async () => {
    if (!(await confirmDialog("למחוק את המפה מהטלפון? בלי אינטרנט לא תהיה מפה עד שתורידו אותה שוב.", "כן, למחוק"))) return;
    await deleteAllData();
    location.reload();
  }, "btn");

  // Emergency contact (stored only on this phone)
  const name = h("input", { type: "text", value: s.contactName, autocomplete: "off", id: "contact-name" });
  const phone = h("input", { type: "tel", value: s.contactPhone, autocomplete: "off", dir: "ltr", id: "contact-phone" });

  // Grandpa's Claude project (stored only on this phone)
  const claudeProject = h("input", { type: "url", value: s.claudeProjectUrl, autocomplete: "off", dir: "ltr", id: "claude-project" });

  // Pace
  const pace = h("select", { id: "pace" },
    ...[2, 2.5, 3, 3.5, 4, 4.5, 5].map((v) =>
      h("option", { value: String(v), selected: v === s.paceKmh }, `${v} קמ״ש`)));

  // Text size
  const size = h("select", { id: "text-size" },
    h("option", { value: "xlarge", selected: s.textSize === "xlarge" }, "גדול מאוד"),
    h("option", { value: "large", selected: s.textSize === "large" }, "גדול"));

  // Off-route thresholds
  const offM = h("input", { type: "number", min: "20", max: "200", step: "5", value: String(s.offRouteMeters), id: "off-m", dir: "ltr" });
  const offS = h("input", { type: "number", min: "5", max: "120", step: "5", value: String(s.offRouteSeconds), id: "off-s", dir: "ltr" });

  const saved = h("p", { class: "ok", "aria-live": "polite" }, "");
  const save = button(ICONS.check, "שמור", () => {
    const project = claudeProject.value.trim();
    if (project && !project.startsWith("https://claude.ai/")) {
      saved.textContent = "הכתובת צריכה להתחיל ב-https://claude.ai/";
      return;
    }
    saveSettings({
      claudeProjectUrl: project,
      contactName: name.value.trim(),
      contactPhone: phone.value.trim(),
      paceKmh: Number(pace.value),
      textSize: size.value as TextSize,
      offRouteMeters: Math.max(20, Number(offM.value) || 40),
      offRouteSeconds: Math.max(5, Number(offS.value) || 20),
    });
    saved.textContent = "✓ נשמר";
  }, "btn btn-primary");

  // GPS test
  const gpsOut = h("p", { "aria-live": "polite" }, "");
  const gpsBtn = button(ICONS.gps, "בדוק את ה-GPS", async () => {
    gpsOut.textContent = "מחפש מיקום...";
    const r = await loc.start();
    if (r === "denied") {
      gpsOut.textContent = "אין הרשאה למיקום. בהגדרות הטלפון: אפליקציות ← Chrome ← הרשאות ← מיקום ← אפשר.";
      return;
    }
    const show = () => {
      const f = loc.fix;
      if (!f) return;
      gpsOut.textContent = `${formatWgs84(f.lon, f.lat)} · רשת ישראל ${formatItm(f.lon, f.lat)} · דיוק: בערך ${Math.round(f.accuracy)} מטר`;
    };
    show();
    loc.onFix(show);
  }, "btn");

  const field = (label: string, input: HTMLElement, help?: string) =>
    h("label", { class: "field" }, h("span", {}, label), input, help ? h("small", {}, help) : null);

  const screen = openScreen("הגדרות למשפחה", [
    h("h2", {}, "המפה בטלפון"), dataInfo, updateBtn, deleteBtn,
    h("h2", {}, "המסלולים"), hooks.routesSection(),
    h("h2", {}, "הנקודות שלי"), hooks.pointsSection(),
    h("h2", {}, "עוזר מסלולים (Claude)"), hooks.assistantSection(),
    h("h2", {}, "איש קשר לחירום"),
    h("p", { class: "note" }, "נשמר רק בטלפון הזה. לא נשלח לשום מקום."),
    field("שם", name), field("מספר טלפון", phone),
    h("h2", {}, "מסלול מ-Claude של סבא (בחינם)"),
    h("p", { class: "note" }, "פותחים את הפרויקט ב-claude.ai ומעתיקים את הכתובת מהדפדפן. נשמר רק בטלפון הזה."),
    field("הכתובת של הפרויקט ב-Claude של סבא", claudeProject),
    h("h2", {}, "הליכה ותצוגה"),
    field("קצב הליכה בשטח מישורי", pace, "משמש להערכת זמן ההליכה."),
    field("גודל הטקסט", size),
    field("\"יצאת מהמסלול\": אחרי כמה מטרים", offM),
    field("\"יצאת מהמסלול\": אחרי כמה שניות", offS),
    save, saved,
    h("h2", {}, "בדיקה"), gpsBtn, gpsOut,
    h("p", { class: "note" }, `גרסת האפליקציה: ${APP_VERSION}. גרסת הנתונים: ${inst?.version ?? "אין"}.`),
  ]);
}
