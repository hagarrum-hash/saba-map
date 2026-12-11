// Emergency screen (CLAUDE.md 8.8): huge buttons, coordinates in two formats.
import { formatItm, formatWgs84 } from "../itm";
import type { Locator } from "../location";
import { loadSettings } from "../settings";
import { ICONS, h, openScreen, svg } from "./dom";

export function emergencyMessage(lon: number, lat: number): string {
  const wgs = formatWgs84(lon, lat);
  const itm = formatItm(lon, lat);
  const link = `https://www.openstreetmap.org/?mlat=${lat.toFixed(5)}&mlon=${lon.toFixed(5)}#map=16/${lat.toFixed(5)}/${lon.toFixed(5)}`;
  return `אני צריך עזרה. המיקום שלי: ${wgs} (רשת ישראל: ${itm}) ${link}`;
}

/** Android form: sms:NUMBER?body=TEXT */
export function smsHref(phone: string, body: string): string {
  return `sms:${phone.replace(/[^\d+]/g, "")}?body=${encodeURIComponent(body)}`;
}

function bigLink(href: string, icon: string, label: string, cls: string): HTMLAnchorElement {
  return h("a", { href, class: `btn btn-huge ${cls}` }, svg(icon), h("span", { class: "label" }, label));
}

export function openEmergency(loc: Locator): void {
  const s = loadSettings();
  const coordsBox = h("div", { class: "coords", "aria-live": "polite" });
  const smsHolder = h("div", {});

  const render = () => {
    const f = loc.fix;
    coordsBox.replaceChildren();
    smsHolder.replaceChildren();
    if (!f) {
      coordsBox.append(h("p", { class: "big" }, "מחפש את המיקום שלך... עמוד רגע במקום פתוח."));
    } else {
      coordsBox.append(
        h("p", { class: "note" }, "אם המוקדן שואל, הקרא לו את המספרים האלה:"),
        h("div", { class: "coord-line" },
          h("span", { class: "coord-title" }, "קו רוחב, קו אורך:"),
          h("span", { class: "coord-num", dir: "ltr" }, formatWgs84(f.lon, f.lat))),
        h("div", { class: "coord-line" },
          h("span", { class: "coord-title" }, "רשת ישראל (מזרח / צפון):"),
          h("span", { class: "coord-num", dir: "ltr" }, formatItm(f.lon, f.lat))),
      );
      if (f.accuracy > 50) {
        coordsBox.append(h("p", { class: "warn" }, `המיקום לא מדויק כרגע (בערך ${Math.round(f.accuracy)} מטר).`));
      }
    }
    if (s.contactPhone) {
      const name = s.contactName || "המשפחה";
      if (f) {
        smsHolder.append(bigLink(smsHref(s.contactPhone, emergencyMessage(f.lon, f.lat)),
          ICONS.sms, `שלח את המיקום שלי ל${name}`, "btn-sms"));
      } else {
        smsHolder.append(h("p", { class: "note" }, `כשהמיקום יימצא, יופיע כאן כפתור לשליחת המיקום ל${name}.`));
      }
    }
  };

  const off = loc.onFix(render);
  void loc.start();
  render();

  openScreen("חירום", [
    bigLink("tel:100", ICONS.phone, "התקשר 100, משטרה וחילוץ", "btn-danger"),
    h("p", { class: "note" }, "אם הלכת לאיבוד, בקש מהמוקד להזעיק יחידת חילוץ."),
    bigLink("tel:101", ICONS.phone, "התקשר 101, מד״א", "btn-danger"),
    smsHolder,
    coordsBox,
    h("p", { class: "tip" }, "אין קליטה? נסה לעלות בזהירות למקום גבוה יותר ולהתקשר שוב."),
  ], { cls: "screen-emergency", onClose: off });
}
