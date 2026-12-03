import "server-only";
import fs from "node:fs";
import path from "node:path";

/** Server-side SVG paths for the small Overview map: an equirectangular projection of public/geo/region.json. */

type Ring = number[][];
type Feature = { properties: { code: string | null; name: string }; geometry: { type: "Polygon" | "MultiPolygon"; coordinates: Ring[] | Ring[][] } };
export type MapShape = { code: string | null; name: string; d: string; cx: number; cy: number };

const BOX = { lon0: -18, lon1: 62, lat0: -2, lat1: 52 };
const KX = Math.cos((25 * Math.PI) / 180);
export const MAP_W = 600;
const S = MAP_W / ((BOX.lon1 - BOX.lon0) * KX);
export const MAP_H = Math.round((BOX.lat1 - BOX.lat0) * S);

const px = (lon: number, lat: number) => [(lon - BOX.lon0) * KX * S, (BOX.lat1 - lat) * S] as const;

let cache: MapShape[] | null = null;

export function arabWorldShapes(): MapShape[] {
  if (cache) return cache;
  const file = path.join(process.cwd(), "public", "geo", "region.json");
  const geo = JSON.parse(fs.readFileSync(file, "utf8")) as { features: Feature[] };
  const out: MapShape[] = [];
  for (const f of geo.features) {
    const polys = (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates) as Ring[][];
    let d = "";
    let best = { n: 0, x: 0, y: 0 };
    let inside = false;
    for (const poly of polys) {
      for (const ring of poly) {
        let last: readonly [number, number] | null = null;
        let seg = "";
        let sx = 0, sy = 0, n = 0;
        for (const [lon, lat] of ring) {
          const p = px(lon, lat);
          if (p[0] > -40 && p[0] < MAP_W + 40 && p[1] > -40 && p[1] < MAP_H + 40) inside = true;
          if (last && Math.abs(p[0] - last[0]) + Math.abs(p[1] - last[1]) < 0.9) continue;
          seg += `${seg ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`;
          sx += p[0]; sy += p[1]; n++;
          last = p;
        }
        if (n >= 3) {
          d += seg + "Z";
          if (n > best.n) best = { n, x: sx / n, y: sy / n };
        }
      }
    }
    if (inside && d) out.push({ code: f.properties.code, name: f.properties.name, d, cx: best.x, cy: best.y });
  }
  cache = out;
  return out;
}
