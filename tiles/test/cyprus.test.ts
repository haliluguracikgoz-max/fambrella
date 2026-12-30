import assert from "node:assert/strict";
import { test } from "node:test";
import { markCyprus } from "../src/cyprus.ts";
import { type Path, readPaths, writePaths } from "../src/geometry.ts";
import { LINE, type Layer, valueOf } from "../src/mvt.ts";

type Attributes = Record<string, string | number | boolean>;

/** This tile shows the south of Türkiye and, below it, Cyprus. */
const [Z, X, Y] = [7, 75, 50];
const IN_TURKIYE = path([31.2, 36.4], [33, 36.5]);
const ON_CYPRUS = path([32.71, 35.183], [33.05, 35.166], [33.46, 35.107]);
const AT_SEA = path([32.709, 35.191], [32.671, 35.399]);

test("the line across Cyprus is marked, those between Turkish regions and out at sea are not", () => {
  const before = borders({ kind: "region", kind_detail: 3 }, [IN_TURKIYE, ON_CYPRUS, AT_SEA]);
  const [after] = markCyprus([before], Z, X, Y);
  assert.deepEqual(disputedPaths(after!), [ON_CYPRUS]);
  assert.deepEqual(after!.features.slice(0, -1), before.features);
});

test("of a line that comes from the sea only the part on land is marked", () => {
  const [after] = markCyprus([borders({ kind: "region", kind_detail: 3 }, [[...AT_SEA, ...ON_CYPRUS]])], Z, X, Y);
  assert.deepEqual(disputedPaths(after!), [ON_CYPRUS]);
});

test("the line is found also when the tile holds the same value twice", () => {
  const before = borders({ kind: "region", kind_detail: 3 }, [ON_CYPRUS]);
  const twice = { ...before, keys: ["kind_detail", ...before.keys], values: [3, ...before.values] };
  twice.features = before.features.map((feature) => ({ ...feature, tags: feature.tags.map((index) => index + 1) }));
  assert.deepEqual(disputedPaths(markCyprus([twice], Z, X, Y)[0]!), [ON_CYPRUS]);
});

test("other lines around Cyprus stay as they are", () => {
  const kinds: Attributes[] = [
    { kind: "country", kind_detail: 2 },
    { kind: "region", kind_detail: 4 },
    { kind: "region", kind_detail: 3, disputed: true },
  ];
  for (const attributes of kinds) {
    const before = borders(attributes, [ON_CYPRUS]);
    assert.deepEqual(markCyprus([before], Z, X, Y)[0]!.features, before.features, JSON.stringify(attributes));
  }
});

test("tiles elsewhere and other layers are not touched", () => {
  const layer = borders({ kind: "region", kind_detail: 3 }, [ON_CYPRUS]);
  assert.equal(markCyprus([layer], Z, X + 3, Y)[0], layer);
  assert.equal(markCyprus([layer], Z, X, Y - 1)[0], layer);
  const roads = { ...layer, name: "roads" };
  assert.equal(markCyprus([roads], Z, X, Y)[0], roads);
});

/** From longitudes and latitudes to places on the tile. */
function path(...corners: [longitude: number, latitude: number][]): Path {
  return corners.flatMap(([longitude, latitude]) => [
    (longitude + 180) / 360 * 2 ** Z - X,
    (1 - Math.asinh(Math.tan(latitude * Math.PI / 180)) / Math.PI) / 2 * 2 ** Z - Y,
  ].map((part) => Math.round(part * 4096)));
}

function borders(attributes: Attributes, paths: Path[]): Layer {
  const tags = Object.keys(attributes).flatMap((_, i) => [i, i]);
  return {
    name: "boundaries",
    extent: 4096,
    keys: Object.keys(attributes),
    values: Object.values(attributes),
    features: [{ type: LINE, tags, geometry: writePaths(paths, false) }],
  };
}

function disputedPaths(layer: Layer): Path[] {
  return layer.features.flatMap((feature) => (valueOf(layer, feature, "disputed") === true ? readPaths(feature.geometry) : []));
}
