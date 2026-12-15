// "בקש מסלול במילים": Grandpa writes (or voice-types) what he wants, and the
// assistant puts a route on the map. Family settings hold the API key.
import { Assistant, errorMessage, getApiKey, setApiKey, testAssistantRequest, type Place, type TrailInfo } from "../assistant/agent";
import { listPoints } from "../points";
import { loadSettings } from "../settings";
import { button, h, ICONS, openScreen } from "./dom";
import type { MapScreen } from "./mapScreen";
import { showPlanned } from "./planUi";

let assistant: Assistant | null = null;
let placesCache: Promise<Place[]> | null = null;
const log: { who: "me" | "claude"; text: string }[] = [];

function getAssistant(ms: MapScreen): Assistant {
  if (assistant) return assistant;
  assistant = new Assistant({
    locator: ms.locator,
    router: ms.router,
    places: () => (placesCache ??= (async () => {
      const f = ms.files.get("places");
      return f ? (JSON.parse(await f.text()) as Place[]) : [];
    })()),
    trails: ms.trails as unknown as Map<number, TrailInfo>,
    points: listPoints,
    paceKmh: () => loadSettings().paceKmh,
    heights: ms.heights,
  }, (r) => {
    document.querySelectorAll(".screen").forEach((el) => el.remove());
    showPlanned(ms, r.coords, r.lengthM, r.byClass, r.snapM,
      { title: r.title, explanation: r.explanation, outAndBack: r.outAndBack, waypoints: r.waypoints, at: r.at });
  });
  return assistant;
}

export function openAssistant(ms: MapScreen): void {
  if (!getApiKey()) return;
  const a = getAssistant(ms);
  void ms.router?.load().catch(() => undefined);
  void ms.locator.start();
  const logEl = h("div", { class: "chat-log", "aria-live": "polite" });
  const renderLog = () => {
    logEl.replaceChildren(...log.map((m) => h("p", { class: `chat-${m.who}` }, m.text)));
    logEl.scrollTop = logEl.scrollHeight;
  };
  const input = h("textarea", { class: "chat-input", rows: "3", dir: "rtl", id: "assistant-input",
    placeholder: "למשל: מסלול של 5 ק״מ ליד הר תבור, עם תצפית" });
  const status = h("p", { class: "note", "aria-live": "polite" }, "");
  const send = button(ICONS.go, "שלח", () => void go(), "btn btn-primary");
  async function go() {
    const text = input.value.trim();
    if (!text) return;
    if (!navigator.onLine) {
      status.textContent = "צריך אינטרנט כדי לדבר עם העוזר. את המסלול אפשר לתכנן גם לבד: 'תכנן מסלול חדש'.";
      return;
    }
    log.push({ who: "me", text });
    input.value = "";
    renderLog();
    send.disabled = true;
    try {
      const answer = await a.send(text, (step) => { status.textContent = step; });
      log.push({ who: "claude", text: answer.text });
      // The chat closed when the route went on the map: show the reply on the
      // route card, so warnings reach Grandpa.
      const card = document.querySelector(".sheet");
      if (answer.shown && card) {
        card.querySelector("h2")?.after(h("p", { class: "claude-note" }, answer.text));
      }
    } catch (e) {
      log.push({ who: "claude", text: errorMessage(e) });
    } finally {
      send.disabled = false;
      status.textContent = "";
      renderLog();
    }
  }
  renderLog();
  openScreen("בקשת מסלול במילים", [
    h("p", {}, "כתוב מה תרצה, ואני אציע מסלול על המפה. אפשר גם ללחוץ על המיקרופון במקלדת ולדבר."),
    logEl, input, status, send,
    h("p", { class: "note" }, "העוזר צריך אינטרנט. המרחקים והזמנים מחושבים מהמפה עצמה."),
  ], { cls: "screen-assistant" });
  input.focus();
}

/** Family settings: the API key, kept only on this phone. */
export function assistantSection(): HTMLElement {
  const key = h("input", { type: "password", id: "api-key", autocomplete: "off", dir: "ltr",
    placeholder: getApiKey() ? "•••••• (שמור)" : "sk-ant-..." });
  const status = h("p", { "aria-live": "polite" }, getApiKey() ? "✓ יש מפתח שמור בטלפון." : "אין מפתח.");
  const save = button(ICONS.check, "שמור מפתח", () => {
    const v = key.value.trim();
    if (!v) return;
    setApiKey(v);
    key.value = "";
    assistant = null;
    status.textContent = "✓ המפתח נשמר בטלפון.";
  }, "btn");
  const test = button(ICONS.gps, "בדוק את המפתח", async () => {
    const k = getApiKey();
    if (!k) { status.textContent = "אין מפתח."; return; }
    status.textContent = "בודק (בקשה קטנה אחת, עולה סנטים בודדים)...";
    try {
      const problem = await testAssistantRequest(k);
      status.textContent = problem ? `העוזר לא עובד. הודעת השגיאה: ${problem}` : "✓ המפתח עובד, והעוזר מוכן.";
    } catch (e) {
      status.textContent = errorMessage(e);
    }
  }, "btn");
  const remove = button(ICONS.trash, "מחק מפתח", () => {
    setApiKey(null);
    assistant = null;
    status.textContent = "המפתח נמחק מהטלפון.";
  }, "btn btn-small");
  return h("div", { class: "col" },
    h("p", { class: "note" }, "מפתח API של Anthropic מאפשר לסבא לבקש מסלול במילים. המפתח נשמר רק בטלפון הזה. כל בקשה עולה כסף לפי שימוש, לכן כדאי להגדיר תקרת הוצאה חודשית בחשבון (console.anthropic.com ← Billing ← Limits). כשסבא שואל, המיקום שלו נשלח ל-Anthropic כדי לתכנן את המסלול. אם הטלפון אובד, מחקו את המפתח בחשבון. שימו לב: אתרים אחרים שתפרסמו בעתיד תחת hagarrum-hash.github.io יוכלו לקרוא את המפתח מהטלפון, ולכן תקרת ההוצאה חשובה."),
    h("label", { class: "field" }, h("span", {}, "מפתח API"), key),
    save, test, remove, status);
}
