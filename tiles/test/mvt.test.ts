import assert from "node:assert/strict";
import { test } from "node:test";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader, PbfWriter } from "pbf";
import { decodeTile, encodeTile, type Layer, LINE, POINT, POLYGON, type Value } from "../src/mvt.ts";

const VALUES: Value[] = [
  "", "café", "İstanbul’un Avrupa yakası", "إسطنبول", "東京", "🏖️", "x".repeat(20_000),
  0, 1, 127, 128, 2 ** 31, 2 ** 32, Number.MAX_SAFE_INTEGER, 2 ** 60, 1e300,
  -1, -64, -65, -(2 ** 31), -(2 ** 32) - 1, -(2 ** 51), -(2 ** 51) - 1, -(2 ** 52) - 1, Number.MIN_SAFE_INTEGER, -(2 ** 60),
  0.5, -0.1, 1 / 3, Infinity, true, false,
];

test("every kind of value comes back as it was written, also with another decoder", () => {
  const layer = layerWith(VALUES);
  const bytes = encodeTile([layer]);
  assert.deepEqual(decodeTile(bytes), [layer]);
  const other = new VectorTile(new PbfReader(bytes)).layers.places!;
  assert.deepEqual(VALUES.map((_, index) => other.feature(index).properties.value), VALUES);
});

test("shapes and layers come back as they were written, also with another decoder", () => {
  const roads: Layer = {
    name: "roads",
    extent: 8192,
    keys: ["kind", "ref"],
    values: ["highway", "D 100"],
    features: [
      { type: LINE, tags: [0, 0, 1, 1], geometry: [9, 4, 4, 18, 0, 16, 16, 0] },
      { type: LINE, tags: [], geometry: [9, 99_999, 100_000, 10, 1, 2] },
    ],
  };
  const water: Layer = {
    name: "water",
    extent: 4096,
    keys: [],
    values: [],
    features: [{ type: POLYGON, tags: [], geometry: [9, 6, 12, 18, 10, 12, 24, 44, 15] }],
  };
  const bytes = encodeTile([roads, water]);
  assert.deepEqual(decodeTile(bytes), [roads, water]);

  const { layers } = new VectorTile(new PbfReader(bytes));
  assert.deepEqual(Object.values(layers).map(({ name, extent, version }) => [name, extent, version]), [
    ["roads", 8192, 2],
    ["water", 4096, 2],
  ]);
  assert.deepEqual({ ...layers.roads!.feature(0).properties }, { kind: "highway", ref: "D 100" });
  assert.deepEqual(layers.roads!.feature(0).loadGeometry().flat().map(({ x, y }) => [x, y]), [[2, 2], [2, 10], [10, 10]]);
  const outline = layers.water!.feature(0).loadGeometry().flat().map(({ x, y }) => [x, y]);
  assert.deepEqual(outline, [[3, 6], [8, 12], [20, 34], [3, 6]]);
});

test("a tile from another encoder is understood, whatever the order of its fields and the kind of its numbers", () => {
  const pbf = new PbfWriter();
  pbf.writeStringField(99, "a field from the future");
  pbf.writeMessage(3, (_, layer) => {
    layer.writeVarintField(15, 2);
    layer.writeMessage(2, (_, feature) => {
      feature.writeVarintField(1, 4711);
      feature.writePackedVarint(4, [9, 2, 2]);
      feature.writeVarintField(3, POINT);
      feature.writePackedVarint(2, [0, 0]);
    }, null);
    layer.writeStringField(3, "height");
    layer.writeMessage(4, (_, value) => value.writeFloatField(2, 0.25), null);
    layer.writeMessage(4, (_, value) => value.writeDoubleField(3, 0.1), null);
    layer.writeMessage(4, (_, value) => value.writeVarintField(4, -5), null);
    layer.writeMessage(4, (_, value) => value.writeVarintField(5, 5), null);
    layer.writeMessage(4, (_, value) => value.writeSVarintField(6, -6), null);
    layer.writeStringField(1, "peaks");
  }, null);
  assert.deepEqual(decodeTile(pbf.finish()), [{
    name: "peaks",
    extent: 4096,
    keys: ["height"],
    values: [0.25, 0.1, -5, 5, -6],
    features: [{ type: POINT, tags: [0, 0], geometry: [9, 2, 2] }],
  }]);
});

test("only the wanted layers are read", () => {
  const layers = ["roads", "", "water", "roads_casing"].map((name) => ({ ...layerWith([1]), name }));
  const asked: string[] = [];
  const found = decodeTile(encodeTile(layers), (name) => asked.push(name) > 0 && name === "water");
  assert.deepEqual(asked, ["roads", "", "water", "roads_casing"]);
  assert.deepEqual(found, [layers[2]]);
});

test("a tile without content has no layers, and a layer without features is not written", () => {
  assert.deepEqual(decodeTile(new Uint8Array()), []);
  assert.equal(encodeTile([]).length, 0);
  assert.equal(encodeTile([{ ...layerWith(["left over"]), features: [] }]).length, 0);
});

/** One point for each value. */
function layerWith(values: Value[]): Layer {
  const features = values.map((_, index) => ({ type: POINT, tags: [0, index], geometry: [9, 2 * index, 1] }));
  return { name: "places", extent: 4096, keys: ["value"], values, features };
}
