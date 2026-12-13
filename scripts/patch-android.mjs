// Adjusts the Android project that `npx cap add android` generates (stage 4).
// Runs in GitHub Actions before `npx cap sync android`:
//  - icons and the white notification icon from native/android-res
//  - notification texts for background location (Hebrew)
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

const gradlePath = `${root}android/app/build.gradle`;
let gradle = await readFile(gradlePath, "utf-8");
const run = Number(process.env.GITHUB_RUN_NUMBER || "1");
const pkg = JSON.parse(await readFile(`${root}package.json`, "utf-8"));
gradle = gradle.replace(/versionCode \d+/, `versionCode ${run}`)
  .replace(/versionName "[^"]*"/, `versionName "${pkg.version}.${run}"`);
await writeFile(gradlePath, gradle);

console.log(`android project patched: versionCode ${run}`);
