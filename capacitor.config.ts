// Android app (CLAUDE.md 10, stage 4): the same web app in a native shell, so
// navigation keeps tracking with the screen off (background location with a
// notification). Built in GitHub Actions (.github/workflows/build-apk.yml).
import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "io.github.hagarrumhash.sabamap",
  appName: "מפה",
  webDir: "dist",
  android: {
    // Keeps location updates coming after 5 minutes in the background
    // (background-geolocation README).
    useLegacyBridge: true,
  },
  plugins: {
    // Alerts ("יצאת מהמסלול") while the screen is off: white map icon.
    LocalNotifications: { smallIcon: "ic_tracking", iconColor: "#0B3D2E" },
  },
};

export default config;
