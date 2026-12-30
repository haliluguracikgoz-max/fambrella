/**
 * Looks at a running map service from the outside, the way the app does:
 *
 *   node scripts/smoke.ts https://tiles.example.com
 *
 * Prints one line per check and fails if one of them does.
 */
import assert from "node:assert/strict";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { LANGUAGES } from "../src/languages.ts";
import { decodeTile } from "../src/mvt.ts";
import type { buildStyle } from "../src/style/index.ts";
import { THEMES } from "../src/style/palette.ts";

type Style = ReturnType<typeof buildStyle>;

const address = (process.argv[2] ?? "http://localhost:8080").replace(/\/+$/, "");

/** What must be on the tile at each place. */
const PLACES: [name: string, zoom: number, lat: number, lng: number, layers: string[]][] = [
  ["the world", 0, 0, 0, ["water", "boundaries"]],
  ["Türkiye", 5, 39, 35, ["water", "boundaries", "places"]],
  ["İstanbul", 11, 41.03, 28.99, ["water", "roads", "places"]],
  ["a street in İstanbul", 15, 41.0325, 28.9835, ["buildings", "roads", "pois"]],
  ["a village", 14, 39.625, 34.963, ["roads", "places"]],
  ["the line through Nicosia", 12, 35.178, 33.36, ["roads", "boundaries"]],
  ["a street in Nicosia", 15, 35.188, 33.363, ["buildings", "roads", "pois"]],
  ["a street in Berlin", 15, 52.5195, 13.4025, ["buildings", "roads", "pois"]],
  ["a street in Dublin", 15, 53.345, -6.262, ["buildings", "roads", "pois"]],
  ["Lapland", 14, 66.503, 25.729, ["roads", "water"]],
  ["London, enlarged", 14, 51.507, -0.12, ["roads", "water"]],
  ["Riyadh, enlarged", 12, 24.69, 46.7, ["roads"]],
  ["just outside the detail", 13, 35.28, 36.7, ["roads"]],
  ["just inside the detail", 13, 35.56, 36.7, ["roads"]],
];

/** Latin, Turkish and other extended Latin, Cyrillic, Arabic, and the joined forms of Arabic. */
const RANGES = ["0-255", "256-511", "1024-1279", "1536-1791", "65024-65279"];

/** Whose pages may load the map, as every answer says it. */
const readers = new Set<string | null>();

let failures = 0;
const started = performance.now();

await check("health", async () => {
  const response = await get("/health");
  const health = await response.json() as { ready: boolean; problem?: string };
  assert.equal(health.ready, true, "not ready");
  assert.equal(health.problem, undefined);
  return JSON.stringify(health);
});

const styles: Style[] = [];
await check(`${THEMES.length} styles in ${LANGUAGES.length} languages`, async () => {
  for (const theme of THEMES) {
    for (const lang of LANGUAGES) {
      // A CDN may still have the style of a few minutes ago. The extra part gets the current one.
      const response = await get(`/styles/${theme}.json?lang=${lang}&fresh=${Date.now()}`);
      const style = await response.json() as Style;
      assert.deepEqual(validateStyleMin(style).map(({ message }) => message), [], `${theme} ${lang}`);
      styles.push(style);
    }
  }
});

const [style] = styles;
if (!style) throw new Error("Without a style there is nothing more to look at");
const { tiles: [tileAddress], maxzoom } = style.sources.fambrella as { tiles: string[]; maxzoom: number };

await check("the styles point back to this address", async () => {
  for (const link of [tileAddress!, style.glyphs!, style.sprite as string]) assert.ok(link.startsWith(`${address}/`), link);
});

for (const [name, zoom, lat, lng, layers] of PLACES) {
  await check(name, async () => {
    const response = await get(tileAt(zoom, lat, lng));
    assert.match(response.headers.get("cache-control") ?? "", /immutable/, "the address does not carry the current version");
    assert.equal(response.headers.get("content-type"), "application/vnd.mapbox-vector-tile");
    const found = decodeTile(new Uint8Array(await response.arrayBuffer())).map((layer) => layer.name);
    for (const layer of layers) assert.ok(found.includes(layer), `${layer} is missing, there is only ${found.join(", ")}`);
    return found.join(", ");
  });
}

await check("fonts", async () => {
  const inLayouts = JSON.stringify(styles.flatMap(({ layers }) => layers).map(({ layout }) => layout?.["text-font" as never]));
  const stacks = new Set([...inLayouts.matchAll(/\["([^"\]]+)"\]/g)].map(([, name]) => name!));
  assert.ok(stacks.size > 0);
  for (const stack of stacks) {
    for (const range of RANGES) {
      const response = await get(style.glyphs!.replace("{fontstack}", encodeURIComponent(stack)).replace("{range}", range));
      assert.ok((await response.arrayBuffer()).byteLength > 2000, `${stack} ${range} is almost empty`);
    }
  }
  return [...stacks].join(", ");
});

await check("icons", async () => {
  for (const size of ["", "@2x"]) {
    const icons = await (await get(`${style.sprite}${size}.json`)).json() as object;
    assert.ok(Object.keys(icons).length > 10);
    assert.equal((await get(`${style.sprite}${size}.png`)).headers.get("content-type"), "image/png");
  }
});

await check("what does not exist is answered with 404", async () => {
  for (const path of [`/tiles/${maxzoom + 1}/0/0.mvt`, "/tiles/3/8/0.mvt", "/styles/blue.json", "/nothing"]) {
    assert.equal((await fetch(address + path)).status, 404, path);
  }
});

await check("whose web pages may load it", async () => {
  assert.equal(readers.size, 1, `not the same everywhere: ${[...readers].join(", ")}`);
  const [reader] = readers;
  assert.match(reader ?? "nobody", /^(\*|https?:\/\/[^/]+)$/);
  return reader === "*" ? "those of every website" : `only those of ${reader}`;
});

await check("how fast tiles come", async () => {
  const [zoom, x, y] = [14, 9508, 6139];
  const times: number[] = [];
  let bytes = 0;
  let hits = 0;
  for (let i = 0; i < 40; i++) {
    const before = performance.now();
    const response = await get(tileAddress!.replace("{z}/{x}/{y}", `${zoom}/${x + (i % 8)}/${y + (i >> 3)}`));
    await response.arrayBuffer();
    times.push(performance.now() - before);
    bytes += Number(response.headers.get("content-length") ?? 0);
    if (response.headers.get("x-cache") === "HIT") hits++;
  }
  times.sort((a, b) => a - b);
  const size = bytes ? `, ${(bytes / times.length / 1000).toFixed(1)} KB on average` : "";
  return `half within ${times[20]!.toFixed(0)} ms, 95 % within ${times[37]!.toFixed(0)} ms${size}, ${hits} of ${times.length} from a CDN`;
});

console.log(`${failures ? `${failures} failed` : "All good"} after ${((performance.now() - started) / 1000).toFixed(1)} s`);
process.exitCode = failures ? 1 : 0;

async function check(what: string, look: () => Promise<string | void>): Promise<void> {
  try {
    const note = await look();
    console.log(`ok    ${what}${note ? `: ${note}` : ""}`);
  } catch (error) {
    failures++;
    console.log(`FAIL  ${what}: ${error instanceof Error ? error.message : error}`);
  }
}

/** Every good answer names who may read it, and is compressed unless it is a picture. */
async function get(path: string): Promise<Response> {
  const response = await fetch(new URL(path, address));
  assert.equal(response.status, 200, `${path} answered ${response.status}`);
  readers.add(response.headers.get("access-control-allow-origin"));
  if (response.headers.get("content-type") !== "image/png") {
    assert.equal(response.headers.get("content-encoding"), "gzip", `${path} is not compressed`);
  }
  return response;
}

function tileAt(zoom: number, lat: number, lng: number): string {
  const size = 2 ** zoom;
  const x = Math.floor(((lng + 180) / 360) * size);
  const y = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * size);
  return tileAddress!.replace("{z}/{x}/{y}", `${zoom}/${x}/${y}`);
}
