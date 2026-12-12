// "הנקודות שלי": points the family adds for Grandpa (next version,
// DECISIONS.md). Kept only on the phone, in IndexedDB.
import { tx } from "./routes";

export interface MyPoint {
  id: string;
  name: string;
  lon: number;
  lat: number;
  created: number;
}

export async function listPoints(): Promise<MyPoint[]> {
  const all = await tx<MyPoint[]>("readonly", (s) => s.getAll() as IDBRequest<MyPoint[]>, "points");
  return all.sort((a, b) => a.name.localeCompare(b.name, "he"));
}

export async function addPoint(p: Omit<MyPoint, "id" | "created">): Promise<MyPoint> {
  const point: MyPoint = { ...p, id: crypto.randomUUID(), created: Date.now() };
  await tx("readwrite", (s) => s.put(point), "points");
  window.dispatchEvent(new CustomEvent("saba-points-changed"));
  return point;
}

export async function deletePoint(id: string): Promise<void> {
  await tx("readwrite", (s) => s.delete(id), "points");
  window.dispatchEvent(new CustomEvent("saba-points-changed"));
}
