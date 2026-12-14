import { expect, it } from "vitest";
import { placesCsv } from "./placesCsv";

it("keeps walk places with a Hebrew name, as name,kind,lat,lon,other_name", () => {
  const csv = placesCsv([
    ["עין דבורה", "spring", 35.380561, 32.7, "Ein Devora"],
    ["7up", "attraction", 34.47, 31.51, ""],          // shop: dropped
    ["Ein X", "spring", 35.1, 32.1, ""],               // no Hebrew name: dropped
    ["חניון \"הר\", צפון", "parking", 35.39, 32.68, ""], // quotes and comma
  ]);
  expect(csv.split("\n")).toEqual([
    "name,kind,lat,lon,other_name",
    "עין דבורה,מעיין,32.70000,35.38056,Ein Devora",
    "\"חניון \"\"הר\"\", צפון\",חניה,32.68000,35.39000,",
  ]);
});
