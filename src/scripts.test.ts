import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The build scripts run only in GitHub Actions: a syntax error there broke
// the Android build once (15 Dec 2026). Check them here.
describe("build scripts", () => {
  it("are valid JavaScript", () => {
    const dir = fileURLToPath(new URL("../scripts/", import.meta.url));
    const files = readdirSync(dir).filter((f) => f.endsWith(".mjs"));
    expect(files).toContain("patch-android.mjs");
    for (const f of files) execFileSync(process.execPath, ["--check", dir + f]);
  });
});
