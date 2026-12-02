// Builds public/geo/region.json: Natural Earth 1:50m country shapes (world-atlas) around the Arab world,
// tagged with ISO-2 codes for Sahra's 22 markets. Run once: node scripts/build-geo.mjs
import fs from "node:fs";
import { createRequire } from "node:module";
import { feature } from "topojson-client";
const require = createRequire(import.meta.url);
const topo = require("world-atlas/countries-50m.json");

const ARAB = { "012": "DZ", "048": "BH", "174": "KM", "262": "DJ", "818": "EG", "368": "IQ", "400": "JO", "414": "KW",
  "422": "LB", "434": "LY", "478": "MR", "504": "MA", "512": "OM", "275": "PS", "634": "QA", "682": "SA", "706": "SO",
  "729": "SD", "760": "SY", "788": "TN", "784": "AE", "887": "YE" };
const BOX = [-26, -14, 66, 46]; // lon/lat window

const round = (c) => (typeof c[0] === "number" ? [Math.round(c[0] * 100) / 100, Math.round(c[1] * 100) / 100] : c.map(round));
const bbox = (geom) => {
  let [x0, y0, x1, y1] = [180, 90, -180, -90];
  const walk = (c) => (typeof c[0] === "number" ? ((x0 = Math.min(x0, c[0])), (y0 = Math.min(y0, c[1])), (x1 = Math.max(x1, c[0])), (y1 = Math.max(y1, c[1]))) : c.forEach(walk));
  walk(geom.coordinates);
  return [x0, y0, x1, y1];
};
const fc = feature(topo, topo.objects.countries);
const out = { type: "FeatureCollection", features: [] };
for (const f of fc.features) {
  if (!f.geometry) continue;
  const [x0, y0, x1, y1] = bbox(f.geometry);
  if (x1 < BOX[0] || x0 > BOX[2] || y1 < BOX[1] || y0 > BOX[3]) continue;
  if (x1 - x0 > 120) continue; // Russia etc. would sprawl across the view
  const code = ARAB[f.id] ?? null;
  out.features.push({ type: "Feature", properties: { code, name: f.properties.name }, geometry: { type: f.geometry.type, coordinates: round(f.geometry.coordinates) } });
}
fs.writeFileSync("public/geo/region.json", JSON.stringify(out));
const found = out.features.filter((f) => f.properties.code).map((f) => f.properties.code);
console.log(out.features.length, "features;", found.length, "Arab:", found.sort().join(" "));
console.log("missing:", Object.values(ARAB).filter((c) => !found.includes(c)).join(" ") || "none");
