/** The recipe throws away what the styles do not draw. These tests keep the two in step. */
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { type Path, readPaths, writePaths } from "../src/geometry.ts";
import { type Feature, type Layer, LINE, POINT, POLYGON, type Value } from "../src/mvt.ts";
import { POIS, RECIPE, type Shown, thin, WORSHIP } from "../src/recipe.ts";
import { allStyles } from "./support/styles.ts";

test("styles only read layers and attributes that the tiles still carry", () => {
  for (const { label, style } of allStyles()) {
    for (const layer of style.layers) {
      if (layer.type === "background") continue;
      assert.ok("source-layer" in layer && layer["source-layer"], `${label}: ${layer.id} has no source layer`);
      const rule = RECIPE[layer["source-layer"]];
      assert.ok(rule, `${label}: ${layer.id} draws ${layer["source-layer"]}, which is thrown away`);
      for (const key of attributesIn([layer.filter, layer.layout, layer.paint])) {
        assert.ok(rule.keep.includes(key), `${label}: ${layer.id} asks for "${key}", which is thrown away`);
      }
    }
  }
});

test("tiles carry no attribute that no style reads", () => {
  const read = new Map<string, Set<string>>();
  for (const { style } of allStyles()) {
    for (const layer of style.layers) {
      if (!("source-layer" in layer) || !layer["source-layer"]) continue;
      const keys = read.get(layer["source-layer"]) ?? new Set();
      read.set(layer["source-layer"], keys);
      for (const key of attributesIn([layer.filter, layer.layout, layer.paint])) keys.add(key);
    }
  }
  for (const [layer, rule] of Object.entries(RECIPE)) {
    assert.deepEqual(rule.keep.filter((key) => !read.get(layer)?.has(key)), [], layer);
  }
});

test("every icon exists, and every icon is used", () => {
  const files = readdirSync(new URL("../assets/icons/", import.meta.url)).map((file) => file.replace(".svg", ""));
  const used = new Set([...Object.values(POIS).map(([, icon]) => icon), ...Object.values(WORSHIP)]);
  assert.deepEqual([...used].sort(), files.sort());
});

test("shops and unnamed places are left out, hospitals stay", () => {
  const kept = kindsAfter("pois", 14, [
    [POINT, { kind: "hospital", name: "Devlet Hastanesi", min_zoom: 13 }],
    [POINT, { kind: "hospital", min_zoom: 13 }],
    [POINT, { kind: "clothes", name: "Terzi", min_zoom: 14 }],
  ]);
  assert.deepEqual(kept, ["hospital"]);
});

test("a tile carries only the places that get their label while it is shown", () => {
  const school: [number, Record<string, Value>] = [POINT, { kind: "school", name: "İlkokul", min_zoom: 13 }];
  assert.deepEqual(kindsAfter("pois", 14, [school]), []);
  assert.deepEqual(kindsAfter("pois", 15, [school]), ["school"]);
  assert.deepEqual(kindsAfter("pois", 14, [school], Infinity), ["school"], "when no deeper tile follows");
});

test("each kind of road comes with the zoom that draws it", () => {
  const roads: [number, Record<string, Value>][] = [
    [LINE, { kind: "highway", kind_detail: "motorway" }],
    [LINE, { kind: "highway", kind_detail: "motorway_link", is_link: true }],
    [LINE, { kind: "major_road", kind_detail: "secondary" }],
    [LINE, { kind: "major_road", kind_detail: "tertiary" }],
    [LINE, { kind: "minor_road", kind_detail: "residential" }],
    [LINE, { kind: "minor_road", kind_detail: "service" }],
    [LINE, { kind: "path", kind_detail: "footway" }],
    [LINE, { kind: "path", kind_detail: "sidewalk" }],
    [LINE, { kind: "aerialway", kind_detail: "cable_car" }],
  ];
  const kept = (zoom: number, to?: number) => attributeAfter("kind_detail", "roads", zoom, roads, to);
  assert.deepEqual(kept(8), ["motorway"]);
  assert.deepEqual(kept(9), ["motorway", "secondary"]);
  assert.deepEqual(kept(11), ["motorway", "secondary", "tertiary"]);
  assert.deepEqual(kept(12), ["motorway", "motorway_link", "secondary", "tertiary", "residential"]);
  assert.deepEqual(kept(13), [...kept(12), "service"]);
  assert.deepEqual(kept(15), [...kept(13), "footway"]);
  assert.deepEqual(kept(10, Infinity), kept(15), "when no deeper tile follows");
});

test("specks of green are left out, but not where they go on in the next tile or no deeper tile follows", () => {
  const square = (x: number, size: number): Path => [x, 100, x + size, 100, x + size, 100 + size, x, 100 + size];
  const [speck, park, cut] = [square(1000, 50), square(2000, 60), square(-20, 50)];
  const green = { ...layerOf("landuse", [[POLYGON, { kind: "park" }]]) };
  green.features[0]!.geometry = writePaths([speck, park, cut], true);
  const left = (shown: Shown) => readPaths(thin([green], shown)[0]!.features[0]!.geometry);
  assert.deepEqual(left({ from: 11, to: 12 }), [park, cut]);
  assert.deepEqual(left({ from: 11, to: Infinity }), [speck, park, cut]);
});

test("a sliver that would turn over when it gets simpler does not swallow the patch after it", () => {
  const sliver = [
    4118, 852, 4083, 854, 4061, 855, 4047, 856, 4033, 852, 4008, 852, 3973, 839,
    3973, 837, 4009, 850, 4033, 850, 4047, 854, 4061, 853, 4083, 852, 4118, 850,
  ];
  const patch = [1000, 1000, 3000, 1000, 3000, 3000, 1000, 3000];
  const [layer] = [layerOf("landuse", [[POLYGON, { kind: "grass" }]])];
  layer.features[0]!.geometry = writePaths([sliver, patch], true);
  const [first] = readPaths(thin([layer], { from: 13, to: 14 })[0]!.features[0]!.geometry);
  assert.deepEqual(first, patch);
});

test("borders of countries and provinces stay, those of districts do not", () => {
  const kept = kindsAfter("boundaries", 8, [
    [LINE, { kind: "country", kind_detail: 2 }],
    [LINE, { kind: "unrecognized_country", kind_detail: 3 }],
    [LINE, { kind: "region", kind_detail: 3 }],
    [LINE, { kind: "region", kind_detail: 3, disputed: true }],
    [LINE, { kind: "region", kind_detail: 4 }],
    [LINE, { kind: "county", kind_detail: 6 }],
  ]);
  assert.deepEqual(kept, ["country", "unrecognized_country", "region", "region"]);
});

test("names stay in the seven languages, other attributes and names go", () => {
  const [layer] = thin([layerOf("places", [[POINT, {
    kind: "locality", name: "İzmir", "name:ar": "إزمير", "name:ja": "イズミル", wikidata: "Q35997", population_rank: 12,
  }]])], { from: 8, to: 9 });
  assert.deepEqual(layer!.keys.sort(), ["kind", "name", "name:ar", "population_rank"]);
  assert.ok(!layer!.values.includes("Q35997") && !layer!.values.includes("イズミル"));
});

test("the outline of a lake is not sent on top of its area", () => {
  const kept = thin([layerOf("water", [
    [POLYGON, { kind: "lake" }], [LINE, { kind: "lake" }], [LINE, { kind: "river" }], [POLYGON, { kind: "swimming_pool" }],
  ])], { from: 12, to: 13 });
  assert.deepEqual(kept[0]!.features.map(({ type }) => type), [POLYGON, LINE]);
});

test("the icon sheet lists the icons at both sizes", { skip: !existsSync(new URL("../assets/sprites/", import.meta.url)) }, async () => {
  for (const file of ["icons.json", "icons@2x.json"]) {
    const { default: sheet } = await import(`../assets/sprites/${file}`, { with: { type: "json" } });
    for (const [, icon] of Object.values(POIS)) assert.equal(sheet[icon]?.sdf, true, `${icon} in ${file}`);
  }
});

/** The attributes an expression reads with `get` or `has`. */
function attributesIn(value: unknown): Set<string> {
  const found = new Set<string>();
  const walk = (part: unknown): void => {
    if (Array.isArray(part)) {
      if ((part[0] === "get" || part[0] === "has") && typeof part[1] === "string") found.add(part[1]);
      if (part[0] !== "literal") part.forEach(walk);
    } else if (part && typeof part === "object") Object.values(part).forEach(walk);
  };
  walk(value);
  return found;
}

function kindsAfter(name: string, zoom: number, features: [number, Record<string, Value>][], to?: number): Value[] {
  return attributeAfter("kind", name, zoom, features, to);
}

/** What `key` says on the features that are left. */
function attributeAfter(
  key: string, name: string, zoom: number, features: [number, Record<string, Value>][], to = zoom === 15 ? Infinity : zoom + 1,
): Value[] {
  const [layer] = thin([layerOf(name, features)], { from: zoom, to });
  return layer?.features.map(({ tags }) => {
    const at = tags.findIndex((index, i) => i % 2 === 0 && layer.keys[index] === key);
    return layer.values[tags[at + 1]!]!;
  }) ?? [];
}

function layerOf(name: string, features: [type: number, attributes: Record<string, Value>][]): Layer {
  const layer: Layer = { name, extent: 4096, keys: [], values: [], features: [] };
  for (const [type, attributes] of features) {
    const tags = Object.entries(attributes).flatMap(([key, value]) => [layer.keys.push(key) - 1, layer.values.push(value) - 1]);
    layer.features.push({ type, tags, geometry: [9, 0, 0] } satisfies Feature);
  }
  return layer;
}
