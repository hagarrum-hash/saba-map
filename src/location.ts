// Grandpa's position and the direction he faces (CLAUDE.md 8.2, 8.7).
// Direction: from the compass while standing, from GPS movement while walking
// (speed above about 1 m/s).
import { Marker, type GeoJSONSource, type Map as MlMap } from "maplibre-gl";
import { circle } from "@turf/circle";
import { NS } from "./config";
import { ME } from "./legend";
import { BackgroundGeolocation, isNative } from "./native";

export interface Fix {
  lon: number;
  lat: number;
  accuracy: number;
  speed: number | null;
  gpsHeading: number | null;
  time: number;
}

type Listener = (fix: Fix) => void;
export type StartResult = "ok" | "denied" | "unavailable";

const WALKING_SPEED = 1; // m/s

export class Locator {
  fix: Fix | null = null;
  private compass: number | null = null;
  private compassTime = 0;
  private watchId: number | null = null;
  private listeners = new Set<Listener>();
  private headingListeners = new Set<() => void>();
  private simulated = false;

  onFix(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  onHeading(l: () => void): void {
    this.headingListeners.add(l);
  }

  get watching(): boolean {
    return this.watchId !== null || this.simulated || this.bgId !== null;
  }

  /** Direction Grandpa faces, degrees from north, or null if unknown. */
  get heading(): number | null {
    const f = this.fix;
    if (f && f.speed != null && f.speed > WALKING_SPEED && f.gpsHeading != null && !Number.isNaN(f.gpsHeading)) {
      return f.gpsHeading;
    }
    if (this.compass != null && performance.now() - this.compassTime < 5000) return this.compass;
    return null;
  }

  start(): Promise<StartResult> {
    if (this.watching) return Promise.resolve("ok");
    if (!("geolocation" in navigator)) return Promise.resolve("unavailable");
    this.startCompass();
    return new Promise((resolve) => {
      let settled = false;
      this.watchId = navigator.geolocation.watchPosition(
        (p) => {
          this.push({
            lon: p.coords.longitude,
            lat: p.coords.latitude,
            accuracy: p.coords.accuracy,
            speed: p.coords.speed,
            gpsHeading: p.coords.heading,
            time: p.timestamp,
          });
          if (!settled) {
            settled = true;
            resolve("ok");
          }
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            this.stop();
            if (!settled) {
              settled = true;
              resolve("denied");
            }
          } else if (!settled) {
            // Keep watching: the first fix outdoors can take a while.
            settled = true;
            resolve("unavailable");
          }
        },
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 30_000 },
      );
    });
  }

  stop(): void {
    if (this.watchId !== null) navigator.geolocation.clearWatch(this.watchId);
    this.watchId = null;
  }

  private bgId: string | null = null;

  /** Android app: location that keeps coming with the screen off, shown as a
   *  notification while it runs (stage 4). Returns false in the web app. */
  async startBackground(): Promise<boolean> {
    if (!isNative()) return false;
    if (this.bgId) return true;
    const wasWatching = this.watchId !== null;
    this.stop(); // one source of positions at a time
    try {
      this.bgId = await BackgroundGeolocation.addWatcher({
        backgroundTitle: "מפה: ניווט פעיל",
        backgroundMessage: "המפה ממשיכה לעקוב אחרי המסלול גם כשהמסך כבוי.",
        requestPermissions: true,
        stale: false,
        distanceFilter: 3,
      }, (loc, err) => {
        if (err) {
          if (err.code === "NOT_AUTHORIZED") window.dispatchEvent(new CustomEvent("saba-location-denied"));
          return;
        }
        if (!loc) return;
        this.push({
          lon: loc.longitude, lat: loc.latitude, accuracy: loc.accuracy,
          speed: loc.speed, gpsHeading: loc.bearing, time: loc.time ?? Date.now(),
        });
      });
      return true;
    } catch {
      if (wasWatching) void this.start();
      return false;
    }
  }

  async stopBackground(): Promise<void> {
    if (!this.bgId) return;
    const id = this.bgId;
    this.bgId = null;
    await BackgroundGeolocation.removeWatcher({ id }).catch(() => undefined);
    void this.start(); // back to the normal (screen-on) position
  }

  /** Debug mode: positions from a simulated walk instead of the GPS. */
  simulate(fix: Fix): void {
    this.simulated = true;
    this.stop();
    this.push(fix);
  }

  endSimulation(): void {
    this.simulated = false;
  }

  private push(fix: Fix): void {
    this.fix = fix;
    for (const l of this.listeners) l(fix);
  }

  private compassStarted = false;
  private startCompass(): void {
    if (this.compassStarted) return;
    this.compassStarted = true;
    const handler = (e: DeviceOrientationEvent) => {
      if (e.alpha == null || !e.absolute) return;
      const screenAngle = screen.orientation?.angle ?? 0;
      this.compass = (360 - e.alpha + screenAngle) % 360;
      this.compassTime = performance.now();
      for (const l of this.headingListeners) l();
    };
    window.addEventListener("deviceorientationabsolute", handler as EventListener);
    // If the compass gives nothing, say once how to calibrate it (8.7).
    setTimeout(() => {
      if (this.compass == null && !localStorage.getItem(`${NS}:compass-tip`)) {
        localStorage.setItem(`${NS}:compass-tip`, "1");
        window.dispatchEvent(new CustomEvent("saba-compass-tip"));
      }
    }, 8000);
  }
}

/** Blue dot with a direction arrow, and a light circle for the accuracy. */
export class MeMarker {
  private marker: Marker;
  private arrow: HTMLElement;
  private added = false;

  constructor(private map: MlMap) {
    const el = document.createElement("div");
    el.className = "me";
    el.innerHTML = `
      <div class="me-arrow"><svg viewBox="0 0 40 40" width="64" height="64">
        <path d="M20 0 L29 15 L11 15 Z" fill="${ME.hex}" stroke="#fff" stroke-width="2"/></svg></div>
      <div class="me-dot" style="background:${ME.hex}"></div>`;
    this.arrow = el.querySelector(".me-arrow") as HTMLElement;
    this.marker = new Marker({ element: el, anchor: "center" });
    const addSource = () => {
      if (this.map.getSource("me-accuracy")) return;
      this.map.addSource("me-accuracy", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      this.map.addLayer({
        id: "me-accuracy-fill", type: "fill", source: "me-accuracy",
        paint: { "fill-color": ME.accuracyFill },
      });
      this.map.addLayer({
        id: "me-accuracy-line", type: "line", source: "me-accuracy",
        paint: { "line-color": ME.hex, "line-width": 1.5, "line-opacity": 0.6 },
      });
    };
    if (this.map.isStyleLoaded()) addSource();
    else this.map.once("load", addSource);
  }

  update(fix: Fix, heading: number | null): void {
    this.marker.setLngLat([fix.lon, fix.lat]);
    if (!this.added) {
      this.marker.addTo(this.map);
      this.added = true;
    }
    this.setHeading(heading);
    const src = this.map.getSource("me-accuracy") as GeoJSONSource | undefined;
    src?.setData(circle([fix.lon, fix.lat], Math.max(fix.accuracy, 1), { steps: 48, units: "meters" }));
  }

  setHeading(heading: number | null): void {
    this.arrow.style.display = heading == null ? "none" : "block";
    if (heading != null) this.arrow.style.transform = `rotate(${heading}deg)`;
  }
}
