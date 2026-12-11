// Israeli Transverse Mercator (רשת ישראל, EPSG:2039), CLAUDE.md 8.8.
// Definition copied from https://epsg.io/2039.proj4 (10 Dec 2026) and checked
// against pyproj (PROJ 9) in itm.test.ts.
import proj4 from "proj4";

export const EPSG_2039 =
  "+proj=tmerc +lat_0=31.7343936111111 +lon_0=35.2045169444444 +k=1.0000067 " +
  "+x_0=219529.584 +y_0=626907.39 +ellps=GRS80 " +
  "+towgs84=23.772,17.49,17.859,-0.3132,-1.85274,1.67299,-5.4262 +units=m +no_defs +type=crs";

const toItm = proj4("EPSG:4326", EPSG_2039);

/** WGS84 lon/lat to Israel grid [east, north] in whole metres. */
export function wgs84ToItm(lon: number, lat: number): [number, number] {
  const [x, y] = toItm.forward([lon, lat]);
  return [Math.round(x), Math.round(y)];
}

/** "32.12345, 35.12345": latitude first, the way rescue services read it. */
export function formatWgs84(lon: number, lat: number): string {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}

/** "212345 / 712345": east / north. */
export function formatItm(lon: number, lat: number): string {
  const [e, n] = wgs84ToItm(lon, lat);
  return `${e} / ${n}`;
}
