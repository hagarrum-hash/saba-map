// TEST (spike): can a link tapped inside another app (Grandpa's Claude app)
// open "מפה"? The link goes to public/open.html, whose button sends
// sabamap://open?... to Android, which opens this app. Here we only show that
// the link arrived, with what it carried. Planning a route from the link comes
// later, if the test works on Grandpa's phone.
import { isNative } from "./native";
import { toast } from "./ui/dom";

function show(url: string): void {
  let detail = "";
  try {
    const u = new URL(url);
    detail = [...u.searchParams].map(([k, v]) => `${k}: ${v}`).join(" · ");
  } catch { /* not a URL we know; show nothing more */ }
  toast(`הבדיקה הצליחה: המפה נפתחה מהקישור.${detail ? ` (${detail})` : ""}`, 20000);
}

/** Android app only: listens for sabamap:// links, also the one that started the app. */
export async function listenForLinks(): Promise<void> {
  if (!isNative()) return;
  const { App } = await import("@capacitor/app");
  await App.addListener("appUrlOpen", (e) => show(e.url));
  const launch = await App.getLaunchUrl();
  if (launch?.url) show(launch.url);
}
