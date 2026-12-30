import assert from "node:assert/strict";
import { test } from "node:test";
import { detailCells, readConfig } from "../src/config.ts";
import { countCells } from "../src/coverage.ts";

test("without any setting it is the map of Türkiye and Cyprus on this computer", () => {
  assert.deepEqual(readConfig({}), {
    port: 8080,
    publicUrl: "http://localhost:8080",
    allowedOrigin: undefined,
    dataDir: "/data",
    build: undefined,
    planetUrl: "https://build.protomaps.com/{build}.pmtiles",
    buildsUrl: "https://build-metadata.protomaps.dev/builds.json",
    worldMaxZoom: 10,
    detailMaxZoom: 15,
    countries: ["CY", "TR"],
    boxes: [],
    margin: 1,
    maxGigabytes: 10,
    bucket: undefined,
    pmtiles: "pmtiles",
  });
});

test("an empty setting counts as none", () => {
  const names = [
    "PORT", "PUBLIC_URL", "ALLOWED_ORIGIN", "DATA_DIR", "DATA_BUILD", "PLANET_URL", "BUILDS_URL", "WORLD_MAXZOOM", "PMTILES_BIN",
  ];
  assert.deepEqual(readConfig(Object.fromEntries(names.map((name) => [name, ""]))), readConfig({}));
  assert.equal(readConfig({ WORLD_MAXZOOM: " " }).worldMaxZoom, 10, "a space is not the number zero");
});

test("the public address is PUBLIC_URL, else Railway's domain, else this computer", () => {
  const RAILWAY_PUBLIC_DOMAIN = "tiles.up.railway.app";
  const publicUrl = (environment: Record<string, string>) => readConfig(environment).publicUrl;
  assert.equal(publicUrl({ PUBLIC_URL: "https://tiles.example.com", RAILWAY_PUBLIC_DOMAIN }), "https://tiles.example.com");
  assert.equal(publicUrl({ PUBLIC_URL: "", RAILWAY_PUBLIC_DOMAIN }), "https://tiles.up.railway.app");
  assert.equal(publicUrl({ PORT: "3000" }), "http://localhost:3000");
});

test("the public address has no slash at its end", () => {
  assert.equal(readConfig({ PUBLIC_URL: "https://example.com/" }).publicUrl, "https://example.com");
  assert.equal(readConfig({ PUBLIC_URL: "https://example.com/map//" }).publicUrl, "https://example.com/map");
});

test("spaces around the public address are dropped", () => {
  assert.equal(readConfig({ PUBLIC_URL: " https://example.com/ " }).publicUrl, "https://example.com");
});

test("a public address that phones could not open is refused", () => {
  for (const PUBLIC_URL of ["tiles.example.com", "ftp://example.com", "https://", "/tiles"]) {
    assert.throws(() => readConfig({ PUBLIC_URL }), /PUBLIC_URL is not an address/, PUBLIC_URL);
  }
});

test("the allowed website is written the way browsers name it", () => {
  assert.equal(readConfig({ ALLOWED_ORIGIN: " https://www.example.com/ " }).allowedOrigin, "https://www.example.com");
  assert.equal(readConfig({ ALLOWED_ORIGIN: "http://localhost:3000" }).allowedOrigin, "http://localhost:3000");
  const wrong = ["www.example.com", "https://www.example.com/map", "https://Example.com", "https://example.com:443", "*", "null"];
  for (const ALLOWED_ORIGIN of [...wrong, "https://a.example.com,https://b.example.com"]) {
    assert.throws(() => readConfig({ ALLOWED_ORIGIN }), /ALLOWED_ORIGIN must be like/, ALLOWED_ORIGIN);
  }
});

test("a number that is none, or out of range, is refused by name", () => {
  const wrong = {
    PORT: ["0", "65536", "80.5", "-1", "http", "8080x"],
    WORLD_MAXZOOM: ["-1", "16", "ten"],
    DETAIL_MAXZOOM: ["16", "NaN"],
    DETAIL_MARGIN: ["-1", "11", "0.5"],
    MAX_GIGABYTES: ["0", "1001", "Infinity"],
  };
  for (const [name, values] of Object.entries(wrong)) {
    for (const value of values) {
      const message = new RegExp(`^${name} must be a whole number from \\d+ to \\d+, not "${value}"$`);
      assert.throws(() => readConfig({ [name]: value }), { message }, `${name}=${value}`);
    }
  }
  const { port, worldMaxZoom, margin } = readConfig({ PORT: "65535", WORLD_MAXZOOM: "0", DETAIL_MARGIN: "0" });
  assert.deepEqual([port, worldMaxZoom, margin], [65535, 0, 0]);
});

test("DATA_BUILD is a day in eight digits", () => {
  assert.equal(readConfig({ DATA_BUILD: "20261229" }).build, "20261229");
  for (const DATA_BUILD of ["latest", "2026-12-29", "2026122", "202612290", "20261229.pmtiles", "../20261229"]) {
    assert.throws(() => readConfig({ DATA_BUILD }), /DATA_BUILD must be a day such as 20261229/, DATA_BUILD);
  }
});

test("countries can be written in any order and case", () => {
  assert.deepEqual(readConfig({ DETAIL_COUNTRIES: " tr , Cy,," }).countries, ["CY", "TR"]);
  const cells = (DETAIL_COUNTRIES: string) => detailCells(readConfig({ DETAIL_COUNTRIES }));
  assert.deepEqual(cells("CY,TR"), cells("TR,CY"));
});

test("one word stands for the European Union, and one for everything", () => {
  const cells = (DETAIL_COUNTRIES: string) => detailCells(readConfig({ DETAIL_COUNTRIES }))!;
  const europe = "AT,AX,BE,BG,CH,CY,CZ,DE,DK,EE,ES,FI,FR,GR,HR,HU,IE,IT,LT,LU,LV,MT,NL,PL,PT,RO,SE,SI,SK,TR";
  assert.deepEqual(cells("eu,CH,TR"), cells(europe));
  assert.equal(countCells(cells("WORLD")), 1024 * 1024);
});

test("the bucket is described by the same settings as that of the main server", () => {
  const S3 = { S3_ENDPOINT: "https://storage.example.com", S3_BUCKET: "map-1", S3_ACCESS_KEY_ID: "id", S3_SECRET_ACCESS_KEY: "key" };
  assert.deepEqual(readConfig(S3).bucket, { url: "https://map-1.storage.example.com", region: "auto", keyId: "id", secret: "key" });
  assert.equal(readConfig({ ...S3, S3_REGION: "eu-1" }).bucket!.region, "eu-1");
  assert.throws(() => readConfig({ ...S3, S3_BUCKET: " ", S3_SECRET_ACCESS_KEY: "" }), /needs S3_BUCKET, S3_SECRET_ACCESS_KEY$/);
  assert.throws(() => readConfig({ ...S3, S3_ENDPOINT: "storage" }), /S3_ENDPOINT is not an address/);
});

test("an unknown country is refused before anything is copied", () => {
  assert.throws(() => detailCells(readConfig({ DETAIL_COUNTRIES: "TR,UK" })), /No shape for country code "UK"/);
});

test("DETAIL_BOXES takes boxes in degrees, separated by semicolons", () => {
  const { boxes } = readConfig({ DETAIL_BOXES: "13.1,52.3,13.8,52.7; -74.3, 40.4, -73.6, 41 ;" });
  assert.deepEqual(boxes, [[13.1, 52.3, 13.8, 52.7], [-74.3, 40.4, -73.6, 41]]);
});

test("a box that makes no sense is refused", () => {
  const wrong = [
    "13,52,14", "13,52,14,53,9", "berlin", "13,52,14,north", "14,52,13,53", "13,53,14,52", "13,52,13,53",
    "-181,52,14,53", "13,52,181,53", "13,-86,14,53", "13,52,14,86", "13,52,14,53;1", "26,,45,42", ",36,45,42", "26, ,45,42",
  ];
  for (const DETAIL_BOXES of wrong) assert.throws(() => readConfig({ DETAIL_BOXES }), /DETAIL_BOXES needs/, DETAIL_BOXES);
});

test("detail is optional", () => {
  assert.equal(detailCells(readConfig({ DETAIL_COUNTRIES: "" })), undefined);
  assert.equal(detailCells(readConfig({ DETAIL_MAXZOOM: "10" })), undefined);
  assert.equal(detailCells(readConfig({ DETAIL_MAXZOOM: "9" })), undefined);
  assert.ok(detailCells(readConfig({ DETAIL_COUNTRIES: "", DETAIL_BOXES: "13.1,52.3,13.8,52.7" })));
});
