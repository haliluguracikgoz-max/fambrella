import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createExpression, featureFilter, type LayerSpecification, validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { LANGUAGES, type Language } from "../src/languages.ts";
import { WAYS } from "../src/recipe.ts";
import { ATTRIBUTION } from "../src/style/index.ts";
import { placeName, readableName, streetName } from "../src/style/names.ts";
import { PALETTES } from "../src/style/palette.ts";
import { ADDRESSES, allStyles } from "./support/styles.ts";

const SPEC = JSON.parse(readFileSync(new URL("../node_modules/@maplibre/maplibre-gl-style-spec/dist/latest.json", import.meta.url), "utf8"));

test("both styles are valid in all languages", () => {
  for (const { label, style } of allStyles()) {
    assert.deepEqual(validateStyleMin(style).map(({ message }) => message), [], label);
  }
});

test("every address is absolute and on our own host", () => {
  for (const { style } of allStyles()) {
    const { tiles, attribution } = style.sources.fambrella as { tiles: string[]; attribution: string };
    assert.equal(attribution, ATTRIBUTION);
    const addresses = JSON.stringify(style).replaceAll(JSON.stringify(ATTRIBUTION), "").match(/https?:\/\/[^/"]+/g);
    assert.deepEqual([...new Set(addresses)], [ADDRESSES.publicUrl]);
    assert.match(tiles[0]!, /\/tiles\/\{z\}\/\{x\}\/\{y\}\.mvt\?v=/);
    assert.match(style.glyphs!, /\/fonts\/\{fontstack\}\/\{range\}\.pbf\?v=/);
  }
});

test("both sources are credited", () => {
  assert.match(ATTRIBUTION, /© OpenStreetMap/);
  assert.match(ATTRIBUTION, /Protomaps/);
});

test("the two themes differ in nothing but colour", () => {
  const shape = (theme: string, language: Language) => {
    const { layers } = allStyles().find((each) => each.theme === theme && each.language === language)!.style;
    return JSON.stringify(layers).replaceAll(/#[0-9A-F]{6}/g, "colour");
  };
  assert.equal(shape("dark", "tr"), shape("light", "tr"));
});

/** docs/DESIGN.md asks for at least 4.5:1. */
test("labels can be read on every ground they may lie on", () => {
  for (const [theme, color] of Object.entries(PALETTES)) {
    const grounds = [color.land, color.built, color.green, color.campus, color.sand, color.building, color.road, color.halo];
    for (const ground of grounds) {
      for (const text of [color.text, color.textSoft]) assert.ok(contrast(text, ground) >= 4.5, `${theme}: ${text} on ${ground}`);
    }
    assert.ok(contrast(color.textWater, color.water) >= 4.5, `${theme}: names of waters`);
  }
});

/** The app draws with MapLibre Native, which learns new things later than the version for browsers. */
const NATIVE = { android: "13.5.0", ios: "6.28.0" };

test("the app's MapLibre can draw everything the styles use", () => {
  const expressions = SPEC.expression_name.values;
  const check = (what: string, since: Record<string, string> | undefined) => {
    for (const [platform, ours] of Object.entries(NATIVE)) {
      const theirs = since?.[platform] ?? "";
      assert.ok(/^\d/.test(theirs) && compareVersions(theirs, ours) <= 0, `${what} on ${platform}: ${theirs || "never"}`);
    }
  };
  for (const { style } of allStyles()) {
    for (const layer of style.layers) {
      for (const group of ["layout", "paint"] as const) {
        for (const [name, value] of Object.entries(layer[group] ?? {})) {
          const support = SPEC[`${group}_${layer.type}`][name]["sdk-support"];
          check(name, support["basic functionality"]);
          if (/\["(get|has)"/.test(JSON.stringify(value))) check(`${name} by attribute`, support["data-driven styling"]);
        }
      }
      for (const [, name] of JSON.stringify(layer).matchAll(/\["([^"]+)",/g)) {
        if (name! in expressions) check(name!, expressions[name!]["sdk-support"]["basic functionality"]);
      }
    }
  }
});

test("no zoom shows a street in the colour of the land", () => {
  const { style } = allStyles()[0]!;
  const at = (id: string, property: string, zoom: number) => {
    const layer = style.layers.find((each) => each.id === id)! as LayerSpecification & { minzoom?: number; maxzoom?: number };
    if (zoom < (layer.minzoom ?? 0) || zoom >= (layer.maxzoom ?? 24)) return undefined;
    return evaluate((layer.paint as Record<string, unknown>)[property], "line", property, { kind: "highway", kind_detail: "motorway" }, zoom);
  };
  for (let zoom = 6; zoom <= 16; zoom += 0.25) {
    const line = zoom < 12 ? "street-far" : "street-edge";
    const width = at(line, "line-width", zoom) as number;
    assert.ok(width > (at("street", "line-width", zoom) as number ?? 0) + 0.6, `an edge remains at ${zoom}`);
    assert.ok(contrast(hex(at(line, "line-color", zoom)), PALETTES.light.land) > 1.12, `the edge is visible at ${zoom}`);
  }
});

test("a road that a tile leaves out would have been thinner than half a pixel", () => {
  const { style } = allStyles()[0]!;
  const ways: [first: number, attributes: Record<string, string | boolean>][] = [
    [WAYS.secondary, { kind: "major_road", kind_detail: "secondary" }],
    [WAYS.tertiary, { kind: "major_road", kind_detail: "tertiary" }],
    [WAYS.link, { kind: "highway", kind_detail: "motorway_link", is_link: true }],
    [WAYS.street, { kind: "minor_road", kind_detail: "residential" }],
    [WAYS.lane, { kind: "minor_road", kind_detail: "service" }],
    [WAYS.path, { kind: "path", kind_detail: "footway" }],
    [WAYS.rail, { kind: "rail", kind_detail: "rail" }],
    [WAYS.tram, { kind: "rail", kind_detail: "tram" }],
    [WAYS.runway, { kind: "aeroway", kind_detail: "runway" }],
    [WAYS.ferry, { kind: "ferry" }],
  ];
  for (const [first, attributes] of ways) {
    const width = (zoom: number) => Math.max(0, ...style.layers.flatMap((layer) => {
      if (layer.type !== "line" || layer["source-layer"] !== "roads") return [];
      if (zoom < (layer.minzoom ?? 0) || zoom >= (layer.maxzoom ?? 24)) return [];
      const isDrawn = featureFilter(layer.filter, "filter").filter({ zoom: Math.floor(zoom) }, { type: "LineString", properties: attributes });
      return isDrawn ? [evaluate(layer.paint!["line-width"], "line", "line-width", attributes, zoom) as number] : [];
    }));
    assert.ok(width(first - 0.01) < 0.5, `${JSON.stringify(attributes)} is ${width(first - 0.01)} wide just before zoom ${first}`);
    assert.ok(width(first + 0.99) > 0.3, `${JSON.stringify(attributes)} is sent from zoom ${first} on but hardly drawn`);
  }
});

const ATHENS = { name: "Αθήνα", script: "Greek", "name:tr": "Atina", "name:en": "Athens" };
const NAMES: [string, Language, Record<string, string>, string][] = [
  ["the reader's language comes first", "tr", ATHENS, "Atina"],
  ["a Latin local name serves every reader of Latin script", "fr", { name: "Kadıköy" }, "Kadıköy"],
  ["a local name in another script gives way to the English one", "de", ATHENS, "Athens"],
  ["... unless there is none", "de", { name: "Αθήνα", script: "Greek" }, "Αθήνα"],
  ["of a name in two scripts the readable part is taken", "tr", { name: "Λευκωσία", script: "Greek", name2: "Lefkoşa" }, "Lefkoşa"],
  ["Arabic readers get the Arabic local name", "ar", { name: "الرياض", script: "Arabic", "name:en": "Riyadh" }, "الرياض"],
  ["... and the Latin one where there is no Arabic", "ar", { name: "Kadıköy", "name:en": "Kadikoy" }, "Kadıköy"],
];
for (const [title, language, attributes, expected] of NAMES) {
  test(title, () => assert.equal(String(evaluate(readableName(language), "symbol", "text-field", attributes)), expected));
}

test("a place in another script shows the local name below, a place in the same script does not", () => {
  const label = (language: Language, attributes: Record<string, string>) =>
    String(evaluate(placeName(language, "#000000"), "symbol", "text-field", attributes));
  assert.equal(label("tr", ATHENS), "Atina\nΑθήνα");
  assert.equal(label("de", { name: "Αθήνα", script: "Greek" }), "Αθήνα");
  assert.equal(label("en", { name: "München", "name:en": "Munich" }), "Munich");
  assert.equal(label("ar", { name: "Ankara", "name:ar": "أنقرة" }), "أنقرة\nAnkara");
  assert.equal(label("ar", { name: "الرياض", script: "Arabic", "name:ar": "الرياض" }), "الرياض");
});

test("a street without a name shows its first number", () => {
  const label = (attributes: Record<string, string>) => evaluate(streetName("tr"), "symbol", "text-field", attributes);
  assert.equal(String(label({ name: "Bağdat Caddesi", ref: "D 100" })), "Bağdat Caddesi");
  assert.equal(String(label({ ref: "B 1;B 5" })), "B 1");
  assert.equal(String(label({ ref: "O-4" })), "O-4");
  assert.equal(String(label({})), "");
});

test("all seven languages have their own style", () => {
  assert.equal(new Set(allStyles().map(({ style }) => JSON.stringify(style))).size, 2 * LANGUAGES.length);
});

/** What MapLibre makes of a style value for one feature. */
function evaluate(value: unknown, type: string, property: string, attributes: Record<string, string | boolean>, zoom = 14): unknown {
  const parsed = createExpression(value, property, SPEC[`paint_${type}`][property] ?? SPEC[`layout_${type}`][property]);
  if (parsed.result === "error") throw new Error(parsed.value.map(({ message }) => message).join(", "));
  return parsed.value.evaluate({ zoom }, { type: "Point", properties: attributes });
}

function compareVersions(one: string, other: string): number {
  return one.localeCompare(other, "en", { numeric: true });
}

function hex(color: unknown): string {
  const { r, g, b } = color as { r: number; g: number; b: number };
  return `#${[r, g, b].map((part) => Math.round(part * 255).toString(16).padStart(2, "0")).join("")}`;
}

function contrast(one: string, other: string): number {
  const [light, dark] = [one, other].map((color) => {
    const [r, g, b] = [1, 3, 5].map((at) => {
      const part = Number.parseInt(color.slice(at, at + 2), 16) / 255;
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  }).sort((a, b) => b - a);
  return (light! + 0.05) / (dark! + 0.05);
}
