/**
 * Writes assets/countries.json from Natural Earth's 1:50m countries (public domain).
 *
 *   node scripts/countries.ts <ne_50m_admin_0_countries.geojson>
 *
 * The shapes only decide which map tiles get full detail, so they are simplified to about two
 * kilometres. They are never drawn.
 */
import { readFileSync, writeFileSync } from "node:fs";

type Ring = [number, number][];
interface Feature {
  properties: Record<string, string>;
  geometry: { type: "Polygon"; coordinates: Ring[] } | { type: "MultiPolygon"; coordinates: Ring[][] };
}

/** Areas Natural Earth lists apart, filed under the country code a reader would look for. */
const FILED_UNDER: Record<string, string> = { CYN: "CY", SOL: "SO", KOS: "XK" };
const TOLERANCE = 0.02;

const input = process.argv[2];
if (!input) throw new Error("usage: node scripts/countries.ts <ne_50m_admin_0_countries.geojson>");
const { features } = JSON.parse(readFileSync(input, "utf8")) as { features: Feature[] };

const countries: Record<string, number[][][]> = {};
for (const { properties, geometry } of features) {
  const code = FILED_UNDER[properties.ADM0_A3!] ?? properties.ISO_A2_EH!;
  if (!/^[A-Z]{2}$/.test(code)) continue;
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  for (const rings of polygons) {
    (countries[code] ??= []).push(rings.map((ring) => simplify(ring).flatMap(([lon, lat]) => [round(lon), round(lat)])));
  }
}

const sorted = Object.fromEntries(Object.entries(countries).sort(([a], [b]) => a.localeCompare(b)));
const lines = Object.entries(sorted).map(([code, shape]) => `${JSON.stringify(code)}:${JSON.stringify(shape)}`);
writeFileSync(new URL("../assets/countries.json", import.meta.url), `{\n${lines.join(",\n")}\n}\n`);
console.log(`${lines.length} countries`);

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Douglas-Peucker on a closed ring; rings that would collapse keep their original points. */
function simplify(ring: Ring): Ring {
  const middle = Math.floor(ring.length / 2);
  const simplified = [...reduce(ring.slice(0, middle + 1)).slice(0, -1), ...reduce(ring.slice(middle))];
  return simplified.length < 4 ? ring : simplified;
}

function reduce(line: Ring): Ring {
  const first = line[0]!;
  const last = line[line.length - 1]!;
  let farthest = 0;
  let index = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const distance = distanceToSegment(line[i]!, first, last);
    if (distance > farthest) [farthest, index] = [distance, i];
  }
  if (farthest <= TOLERANCE) return [first, last];
  return [...reduce(line.slice(0, index + 1)).slice(0, -1), ...reduce(line.slice(index))];
}

function distanceToSegment([x, y]: [number, number], [x1, y1]: [number, number], [x2, y2]: [number, number]): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / length));
  return Math.hypot(x - x1 - t * dx, y - y1 - t * dy);
}
