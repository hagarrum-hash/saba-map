// Android app only (stage 4): background location and notifications. In the
// web app these are never called (isNative() is false).
import { Capacitor, registerPlugin } from "@capacitor/core";
import type { BackgroundGeolocationPlugin } from "@capacitor-community/background-geolocation";

export const isNative = (): boolean => Capacitor.isNativePlatform();

export const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>("BackgroundGeolocation");

/** Android 13+ needs permission to show the tracking notification and alerts. */
export async function ensureNotifications(): Promise<boolean> {
  const { LocalNotifications } = await import("@capacitor/local-notifications");
  let p = await LocalNotifications.checkPermissions();
  if (p.display === "prompt" || p.display === "prompt-with-rationale") p = await LocalNotifications.requestPermissions();
  return p.display === "granted";
}

let nextId = 1;
/** A notification with sound and vibration, for alerts while the screen is off. */
export async function notify(title: string, body: string): Promise<void> {
  const { LocalNotifications } = await import("@capacitor/local-notifications");
  await LocalNotifications.schedule({ notifications: [{ id: nextId++, title, body }] });
}
