// Adjusts the Android project that `npx cap add android` generates (stage 4).
// Runs in GitHub Actions before `npx cap sync android`:
//  - icons and the white notification icon from native/android-res
//  - notification texts for background location (Hebrew)
//  - sabamap:// links open the app
//  - vibration (navigation's off-route alert, lifting the route line)
//  - versionCode from the build number, so each APK installs over the last
import { cp, readFile, writeFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const res = `${root}android/app/src/main/res/`;

await cp(`${root}native/android-res/`, res, { recursive: true });

// Adaptive icon: our foreground on the app's dark green.
await writeFile(`${res}values/ic_launcher_background.xml`,
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0B3D2E</color>\n</resources>\n`);
// The template's vector foreground would cover ours.
for (const f of ["drawable-v24/ic_launcher_foreground.xml", "drawable/ic_launcher_background.xml"]) {
  if (existsSync(res + f)) await rm(res + f);
}

const stringsPath = `${res}values/strings.xml`;
let strings = await readFile(stringsPath, "utf-8");
const extra = {
  capacitor_background_geolocation_notification_channel_name: "ניווט",
  capacitor_background_geolocation_notification_icon: "drawable/ic_tracking",
  capacitor_background_geolocation_notification_color: "#0B3D2E",
};
for (const [k, v] of Object.entries(extra)) {
  if (!strings.includes(`name="${k}"`)) strings = strings.replace("</resources>", `    <string name="${k}">${v}</string>\n</resources>`);
}
await writeFile(stringsPath, strings);

// Links sabamap://... open the app (test of "Grandpa asks Claude, a link opens
// the route": public/open.html sends them, src/linkOpen.ts receives them).
const manifestPath = `${root}android/app/src/main/AndroidManifest.xml`;
let manifest = await readFile(manifestPath, "utf-8");
if (!manifest.includes('android:scheme="sabamap"')) {
  const filter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="sabamap" />
            </intent-filter>
`;
  const at = manifest.indexOf("</activity>");
  if (at < 0) throw new Error("AndroidManifest.xml: no </activity> to add the link filter to");
  manifest = manifest.slice(0, at) + filter + "        " + manifest.slice(at);
  await writeFile(manifestPath, manifest);
}

// navigator.vibrate does nothing in the app without this permission: the
// off-route alert would be silent on a phone in the pocket.
manifest = await readFile(manifestPath, "utf-8");
if (!manifest.includes("android.permission.VIBRATE")) {
  const at = manifest.indexOf("<application");
  if (at < 0) throw new Error("AndroidManifest.xml: no <application> to put the vibrate permission before");
  manifest = manifest.slice(0, at) + '<uses-permission android:name="android.permission.VIBRATE" />\n    ' + manifest.slice(at);
  await writeFile(manifestPath, manifest);
}

const gradlePath = `${root}android/app/build.gradle`;
let gradle = await readFile(gradlePath, "utf-8");
const run = Number(process.env.GITHUB_RUN_NUMBER || "1");
const pkg = JSON.parse(await readFile(`${root}package.json`, "utf-8"));
gradle = gradle.replace(/versionCode \d+/, `versionCode ${run}`)
  .replace(/versionName "[^"]*"/, `versionName "${pkg.version}.${run}"`);
await writeFile(gradlePath, gradle);

console.log(`android project patched: versionCode ${run}`);
