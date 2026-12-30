import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
import { gunzipSync } from "node:zlib";
import type { StyleSpecification } from "@maplibre/maplibre-gl-style-spec";
import type { Archive } from "../src/archive.ts";
import { Assets } from "../src/assets.ts";
import type { DataStatus, Dataset } from "../src/data.ts";
import { LANGUAGES } from "../src/languages.ts";
import { createTileServer } from "../src/server.ts";
import { openInMemory } from "./support/archives.ts";
import { type Ask, listen } from "./support/http.ts";
import { lake, lakesIn } from "./support/lakes.ts";

const PUBLIC_URL = "https://tiles.example.com";
const FOR_GOOD = "public, max-age=31536000, immutable";
const ASSETS = fileURLToPath(new URL("../assets", import.meta.url));
const FONT = encodeURI(readdirSync(`${ASSETS}/fonts`, { withFileTypes: true }).find((entry) => entry.isDirectory())!.name);
const LETTERS = `/fonts/${FONT}/0-255.pbf`;
const TILE = "/tiles/2/1/1.mvt";
const PAGES = [TILE, "/styles/light.json", LETTERS, "/health", "/", "/preview/preview.css"];

const assets = new Assets(ASSETS);
const world = await openInMemory({ minZoom: 0, maxZoom: 2, tiles: { "0/0/0": lake("world"), "2/1/1": lake("Türkiye") } });
const detail = await openInMemory({ minZoom: 3, maxZoom: 4, tiles: { "4/5/6": lake("İstanbul") } });
const broken: Archive = { ...world, tile: () => Promise.reject(new Error("EIO: i/o error, read")) };

const COMPLETE: Dataset = { build: "20261229", id: "a1b2c3d4", world, detail };
const WORLD_ONLY: Dataset = { ...COMPLETE, detail: undefined };
const UNREADABLE: Dataset = { ...COMPLETE, world: broken, detail: undefined };

test("the addresses in a style lead to tiles and fonts that may be kept for good", async (t) => {
  const ask = await serve(t, COMPLETE);
  const style = await readStyle(ask, "/styles/dark.json");
  const stacks = style.layers.flatMap((layer) => (layer.type === "symbol" ? [layer.layout?.["text-font"]] : []));
  const fonts = new Set(stacks.filter(Array.isArray).map((stack) => stack.join()));
  assert.ok(fonts.size > 0);

  const addresses = [
    sourceOf(style).tiles![0]!.replace("{z}", "4").replace("{x}", "5").replace("{y}", "6"),
    ...[...fonts].map((font) => style.glyphs!.replace("{fontstack}", encodeURI(font)).replace("{range}", "1536-1791")),
  ];
  for (const address of addresses) {
    assert.ok(address.startsWith(`${PUBLIC_URL}/`), address);
    const { status, headers } = await ask(address.slice(PUBLIC_URL.length));
    assert.equal(status, 200, address);
    assert.equal(headers["cache-control"], FOR_GOOD, address);
  }
});

test("a tile or font under an old address may be kept for a day only", async (t) => {
  const ask = await serve(t, COMPLETE);
  for (const path of [TILE, LETTERS]) {
    for (const version of ["", "?v=", "?v=20261201-a1b2c3d4-000000"]) {
      const { status, headers } = await ask(path + version);
      assert.equal(status, 200);
      assert.match(headers["cache-control"]!, /^public, max-age=86400,/);
    }
  }
});

test("a tile that stands in for one that cannot be read may be kept for a minute only", async (t) => {
  t.mock.method(console, "error", () => {});
  const ask = await serve(t, { ...COMPLETE, detail: { ...detail, tile: () => Promise.reject(new Error("timeout")) } });
  const address = sourceOf(await readStyle(ask, "/styles/dark.json")).tiles![0]!.slice(PUBLIC_URL.length);
  const { status, headers, body } = await ask(address.replace("{z}", "4").replace("{x}", "5").replace("{y}", "6"));
  assert.deepEqual([status, headers["cache-control"], lakesIn(body)], [200, "public, max-age=60", ["Türkiye"]]);
});

test("a coarse tile under the address of a map with detail may be kept for a minute only", async (t) => {
  const old = sourceOf(await readStyle(await serve(t, COMPLETE), "/styles/dark.json")).tiles![0]!;
  const ask = await serve(t, { ...WORLD_ONLY, id: "0000" });
  const { status, headers, body } = await ask(old.slice(PUBLIC_URL.length).replace("{z}", "4").replace("{x}", "5").replace("{y}", "6"));
  assert.deepEqual([status, headers["cache-control"], lakesIn(body)], [200, "public, max-age=60", ["Türkiye"]]);
});

test("every kind of file has its type", async (t) => {
  const ask = await serve(t, COMPLETE);
  const types = await Promise.all(PAGES.map(async (path) => (await ask(path)).headers["content-type"]));
  assert.deepEqual(types, [
    "application/vnd.mapbox-vector-tile",
    "application/json; charset=utf-8",
    "application/x-protobuf",
    "application/json; charset=utf-8",
    "text/html; charset=utf-8",
    "text/css; charset=utf-8",
  ]);
});

test("a tile is compressed for those who can unpack it", async (t) => {
  const ask = await serve(t, COMPLETE);
  const plain = await ask(TILE);
  const packed = await ask(TILE, { "accept-encoding": "br, gzip;q=0.8" });
  assert.deepEqual(lakesIn(plain.body), ["Türkiye"]);
  assert.deepEqual(gunzipSync(packed.body), plain.body);
  assert.equal(plain.headers["content-encoding"], undefined);
  assert.equal(packed.headers["content-encoding"], "gzip");
  for (const { headers, body } of [plain, packed]) {
    assert.equal(headers.vary, "Accept-Encoding");
    assert.equal(headers["content-length"], String(body.length));
  }
  assert.equal((await ask(TILE, { "accept-encoding": "gzip;q=0" })).headers["content-encoding"], undefined);
});

test("a copy that is still current is not sent again", async (t) => {
  const ask = await serve(t, COMPLETE);
  for (const path of [TILE, "/styles/light.json", LETTERS, "/"]) {
    const etag = (await ask(path)).headers.etag!;
    for (const known of [etag, `W/${etag}`, `"something-else", ${etag}`]) {
      const { status, headers, body } = await ask(path, { "if-none-match": known });
      assert.equal(status, 304, path);
      assert.equal(headers.etag, etag);
      assert.equal(headers.vary, "Accept-Encoding");
      assert.equal(body.length, 0);
    }
    assert.equal((await ask(path, { "if-none-match": '"something-else"' })).status, 200);
  }
  assert.notEqual((await ask(TILE)).headers.etag, (await ask("/tiles/4/5/6.mvt")).headers.etag);
});

test("HEAD gives the headers of GET and no content", async (t) => {
  const ask = await serve(t, COMPLETE);
  for (const path of [...PAGES, "/nothing"]) {
    const get = await ask(path, { "accept-encoding": "gzip" });
    const head = await ask(path, { "accept-encoding": "gzip" }, "HEAD");
    assert.equal(head.status, get.status, path);
    assert.deepEqual({ ...head.headers, date: "" }, { ...get.headers, date: "" });
    assert.equal(head.body.length, 0);
  }
});

test("nothing can be changed", async (t) => {
  const ask = await serve(t, COMPLETE);
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    const { status, headers } = await ask(TILE, {}, method);
    assert.equal(status, 405, method);
    assert.equal(headers.allow, "GET, HEAD, OPTIONS");
  }
});

test("a tile outside the world, or written in another way, is not found", async (t) => {
  const ask = await serve(t, COMPLETE);
  const places = [
    "2/4/1.mvt", "2/1/4.mvt", "5/0/0.mvt", "99/0/0.mvt", "-1/0/0.mvt", "2/1.5/1.mvt", "2/0x1/1.mvt", "2/1/100000.mvt",
    "2/1/1", "2/1/1.pbf", "2/1/1.mvt/", "2/1", "2/1/1/1.mvt", "%zz/1/1.mvt", "2%2F1/1.mvt", "2/1%2F1.mvt", "", "//",
  ];
  for (const place of places) await assertNotFound(ask, `/tiles/${place}`);
});

test("no other file can be reached", async (t) => {
  const ask = await serve(t, COMPLETE);
  const paths = [
    "/package.json", "/src/main.ts", "/../package.json", "/%2e%2e/package.json", "/..%2fpackage.json", "/\\..\\package.json",
    "/fonts/../../package.json/0-255.pbf", `/fonts/${FONT}/..%2f..%2f..%2fpackage.json`, `/fonts/${FONT}`, `/fonts/${FONT}/`,
    `/fonts%2F${FONT}%2F0-255.pbf`, `/fonts/${FONT}/1-256.pbf`, `/fonts/${FONT}/0-256.pbf`, `/fonts/${FONT}/65536-65791.pbf`,
    `/fonts/${FONT}/%zz`, "/preview/", "/preview/..%2f..%2fpackage.json", "/preview/..%5c..%5cpackage.json",
    "/preview/%2e%2e%2fcountries.json", "/styles/blue.json", "/styles/light", "/styles/..%2flight.json", "/health/data",
    "/%zz", "/%", "/%E0%A4%A",
  ];
  for (const path of paths) await assertNotFound(ask, path);
});

test("a font that does not exist is replaced by one that does, whatever its name looks like", async (t) => {
  const ask = await serve(t, COMPLETE);
  assert.deepEqual((await ask(`/fonts/Comic%20Sans,${FONT}/0-255.pbf`)).body, (await ask(LETTERS)).body);
  for (const name of ["Comic%20Sans", "%2e%2e%2f%2e%2e", "..%2f..%2fpackage.json", "%00", "%zz"]) {
    const { status, headers } = await ask(`/fonts/${name}/0-255.pbf`);
    assert.equal(status, 200, name);
    assert.equal(headers["content-type"], "application/x-protobuf", name);
  }
});

test("while there is no map data, tiles and styles ask for patience and the rest works", async (t) => {
  const ask = await serve(t, undefined);
  for (const path of [TILE, "/styles/light.json"]) {
    const { status, headers } = await ask(path);
    assert.equal(status, 503, path);
    assert.equal(headers["retry-after"], "30");
    assert.equal(headers["cache-control"], "no-store");
  }
  await assertNotFound(ask, "/tiles/2/4/1.mvt");
  assert.equal((await ask(LETTERS)).status, 200);
  assert.equal((await ask("/")).status, 200);

  const health = await ask("/health");
  assert.equal(health.status, 200);
  assert.equal(health.headers["cache-control"], "no-store");
  assert.equal((JSON.parse(health.body.toString()) as DataStatus).ready, false);
});

test("the files decide how deep the map goes, also while the settings ask for something else", async (t) => {
  const files = [[COMPLETE, 4, "4/5/6"], [WORLD_ONLY, 2, "2/1/1"]] as const;
  for (const [current, deepest, place] of files) {
    for (const setting of [deepest - 1, deepest, deepest + 1]) {
      const ask = await serve(t, current, setting);
      assert.equal(sourceOf(await readStyle(ask, "/styles/light.json")).maxzoom, deepest);
      assert.equal((await ask(`/tiles/${place}.mvt`)).status, 200, `${place} with DETAIL_MAXZOOM=${setting}`);
    }
  }
});

test("every language has its own style, and anything else is English", async (t) => {
  const ask = await serve(t, COMPLETE);
  const styleFor = async (query: string) => JSON.stringify(await readStyle(ask, `/styles/light.json${query}`));
  const styles = new Map<string, string>();
  for (const language of LANGUAGES) styles.set(language, await styleFor(`?lang=${language}`));
  assert.equal(new Set(styles.values()).size, 7);

  assert.equal(await styleFor("?lang=TR"), styles.get("tr"));
  assert.equal(await styleFor("?lang=pt-BR"), styles.get("pt"));
  assert.equal(await styleFor("?lang=ar_SA"), styles.get("ar"));
  for (const nonsense of ["", "?lang", "?lang=", "?lang=xx", "?lang=turkish", "?lang=__proto__", "?lang=%zz", "?LANG=tr"]) {
    assert.equal(await styleFor(nonsense), styles.get("en"), nonsense);
  }
});

test("web pages from anywhere may read every answer, also the errors", async (t) => {
  t.mock.method(console, "error", () => {});
  const ask = await serve(t, UNREADABLE);
  const askTooEarly = await serve(t, undefined);
  const answers = [
    await ask(TILE, {}, "OPTIONS"),
    await ask("/"),
    await ask("/", { "if-none-match": (await ask("/")).headers.etag! }),
    await ask("/nothing"),
    await ask("/", {}, "POST"),
    await ask(TILE),
    await askTooEarly(TILE),
  ];
  assert.deepEqual(answers.map(({ status }) => status), [204, 200, 304, 404, 405, 500, 503]);
  for (const { status, headers } of answers) {
    assert.equal(headers["access-control-allow-origin"], "*", `status ${status}`);
    assert.equal(headers["access-control-allow-headers"], "*", `status ${status}`);
  }
});

test("a chosen website is named in every answer, whoever asks", async (t) => {
  const website = "https://www.example.com";
  const ask = await serve(t, COMPLETE, 4, website);
  for (const path of [...PAGES, "/nothing"]) {
    for (const origin of [undefined, website, "https://elsewhere.example", "http://localhost:3000"]) {
      const { headers } = await ask(path, origin ? { origin } : {});
      assert.equal(headers["access-control-allow-origin"], website, `${path} for ${origin}`);
    }
  }
});

test("a tile that cannot be read is an error that nobody keeps", async (t) => {
  t.mock.method(console, "error", () => {});
  const ask = await serve(t, UNREADABLE);
  const { status, headers, body } = await ask(TILE);
  assert.equal(status, 500);
  assert.equal(headers["cache-control"], "no-store");
  assert.deepEqual(JSON.parse(body.toString()), { error: "Something went wrong" });
});

test("nobody can learn from the logs which places were looked at", async (t) => {
  const errors = t.mock.method(console, "error", () => {});
  const output = [process.stdout, process.stderr].map((stream) => t.mock.method(stream, "write"));
  for (const current of [COMPLETE, UNREADABLE, undefined]) {
    const ask = await serve(t, current);
    for (const path of ["/tiles/4/5/6.mvt", "/tiles/9/5/6.mvt", "/tiles/%zz/5/6.mvt", "/elsewhere/5/6"]) await ask(path);
  }
  const logged = errors.mock.calls.map((call) => inspect(call.arguments)).join();
  const written = output.flatMap((write) => write.mock.calls.map((call) => String(call.arguments[0]))).join();
  assert.match(logged, /EIO/, "the reason of the failure is logged");
  assert.doesNotMatch(logged + written, /5\/6/);
});

test("an address that cannot be read is the mistake of the sender, and is not logged either", async (t) => {
  const errors = t.mock.method(console, "error", () => {});
  const ask = await serve(t, COMPLETE);
  const answers = await Promise.all([ask("//"), ask("http://[/tiles/4/5/6.mvt")]);
  assert.deepEqual(errors.mock.calls.map((call) => inspect(call.arguments)), []);
  for (const { status } of answers) assert.ok(status >= 400 && status < 500, `status ${status}`);
});

function serve(t: TestContext, current: Dataset | undefined, detailMaxZoom = 4, allowedOrigin?: string): Promise<Ask> {
  const status = { ready: current !== undefined } as DataStatus;
  const data = { current, status };
  return listen(t, createTileServer({ publicUrl: PUBLIC_URL, allowedOrigin, detailMaxZoom, data, assets }));
}

async function readStyle(ask: Ask, path: string): Promise<StyleSpecification> {
  const { status, body } = await ask(path);
  assert.equal(status, 200, path);
  return JSON.parse(body.toString()) as StyleSpecification;
}

function sourceOf(style: StyleSpecification) {
  const [source, ...others] = Object.values(style.sources);
  assert.ok(source?.type === "vector" && others.length === 0);
  return source;
}

async function assertNotFound(ask: Ask, path: string): Promise<void> {
  const { status, headers, body } = await ask(path);
  assert.equal(status, 404, path);
  assert.equal(headers["cache-control"], "no-store", path);
  assert.ok("error" in JSON.parse(body.toString()), path);
}
