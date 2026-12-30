import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyRings, VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { enlarge } from "../src/enlarge.ts";
import { encodeTile, type Layer, POINT } from "../src/mvt.ts";
import { seededRandom } from "./support/random.ts";
import {
  area, distanceTo, doubleArea, EXTENT, isInside, lines, type Path, pathsIn, type Point, points, scaled,
} from "./support/shapes.ts";

const BUFFER = 64;
const LOW = -BUFFER;
const HIGH = EXTENT + BUFFER;
const FULL: Path = [[LOW, LOW], [HIGH, LOW], [HIGH, HIGH], [LOW, HIGH]];

test("a point is in exactly one piece, also when it lies on the edge between them", () => {
  const steps = [0, 1, 1023, 1024, 1025, 2048, 3072, 4095];
  const places = steps.flatMap((x) => steps.map((y): Point => [x, y]));
  const found = pieces(2).flatMap(([column, row]) =>
    pathsIn(enlarge(points(...places), 2, column, row)).flat().map(([x, y]): Point => {
      assert.ok(x >= 0 && x < EXTENT && y >= 0 && y < EXTENT);
      return [(x + column * EXTENT) / 4, (y + row * EXTENT) / 4];
    }),
  );
  assert.deepEqual(found.sort(byPlace), places.sort(byPlace));
});

test("a point outside its tile is left to the neighbour, where it is as well", () => {
  const outside = points([-1, 5], [EXTENT, 5], [5, -64], [5, EXTENT + 3]);
  for (const [column, row] of pieces(1)) assert.deepEqual(enlarge(outside, 1, column, row), []);
});

test("every piece shows the areas of its parent, up to the buffer, so that neighbours meet", () => {
  const random = seededRandom(1);
  let compared = 0;
  for (let round = 0; round < 300; round++) {
    const rings = randomArea(random);
    const { levels, column, row } = pieceNear(rings, random);
    const expected = scaled(rings, levels, column, row);
    const actual = pathsIn(enlarge(area(...rings), levels, column, row));
    assertWithinBuffer(actual);
    for (let sample = 0; sample < 40; sample++) {
      const place: Point = [random(LOW, HIGH), random(LOW, HIGH)];
      if (distanceTo(expected, true, place) < 1) continue;
      assert.equal(isInside(actual, place), isInside(expected, place), `round ${round} at ${place}`);
      compared++;
    }
  }
  assert.ok(compared > 10_000);
});

test("every piece shows the lines of its parent, up to the buffer, so that neighbours meet", () => {
  const random = seededRandom(2);
  let compared = 0;
  for (let round = 0; round < 300; round++) {
    const paths = [randomLine(random), randomLine(random)];
    const { levels, column, row } = pieceNear(paths, random);
    const expected = scaled(paths, levels, column, row);
    const actual = pathsIn(enlarge(lines(...paths), levels, column, row));
    assertWithinBuffer(actual);
    for (const point of actual.flat()) assert.ok(distanceTo(expected, false, point) < 1, `round ${round}: ${point}`);
    for (const place of placesAlong(expected).filter(isWithinBuffer)) {
      assert.ok(distanceTo(actual, false, place) < 1, `round ${round}: nothing at ${place}`);
      compared++;
    }
  }
  assert.ok(compared > 10_000);
});

test("a hole stays a hole in every piece it is cut into", () => {
  const around: Path = [[1000, 1000], [3000, 1000], [3000, 3000], [1000, 3000]];
  const hole: Path = [[1500, 1500], [1500, 2500], [2500, 2500], [2500, 1500]];
  for (const [column, row] of pieces(1)) {
    const [polygon, ...others] = polygonsIn(enlarge(area(around, hole), 1, column, row));
    assert.equal(others.length, 0);
    assert.equal(polygon!.length, 2);
    assert.deepEqual(polygon!.map((ring) => Math.sign(doubleArea(ring))), [1, -1]);
  }
});

test("a line that leaves the tile and comes back becomes several lines", () => {
  const zigzag = lines([[0, 100], [3000, 100], [3000, 200], [0, 200], [0, 300], [3000, 300]]);
  assert.deepEqual(pathsIn(enlarge(zigzag, 1, 0, 0)), [
    [[0, 200], [HIGH, 200]],
    [[HIGH, 400], [0, 400], [0, 600], [HIGH, 600]],
  ]);
});

test("a line along the edge of the buffer is kept, one unit further it is not", () => {
  const edge = (EXTENT + BUFFER) / 2;
  assert.deepEqual(pathsIn(enlarge(lines([[edge, 0], [edge, 9]]), 1, 0, 0)), [[[HIGH, 0], [HIGH, 18]]]);
  assert.deepEqual(enlarge(lines([[edge + 1, 0], [edge + 1, 9]]), 1, 0, 0), []);
});

test("an area or line that only touches the edge of the buffer leaves nothing behind", () => {
  const edge = (EXTENT + BUFFER) / 2;
  const touching = [
    area([[edge, 0], [4000, 0], [4000, 2000], [edge, 2000]]),
    area([[edge, edge], [4000, edge], [4000, 4000]]),
    area([[edge, 500], [4000, 0], [4000, 1000]]),
    lines([[edge, 500], [4000, 0]]),
    lines([[edge - 10, edge + 10], [edge + 10, edge - 10]]),
  ];
  for (const layers of touching) assert.deepEqual(enlarge(layers, 1, 0, 0), []);
});

test("an area that reaches over the edges of its tile fills every piece up to the buffer", () => {
  const everywhere: Path = [[LOW, LOW], [HIGH, LOW], [HIGH, HIGH], [LOW, HIGH]];
  for (const levels of [1, 3, 5]) {
    for (const [column, row] of [[0, 0], [2 ** levels - 1, 0], [2 ** (levels - 1), 2 ** levels - 1]] as const) {
      const [ring, ...others] = pathsIn(enlarge(area(everywhere), levels, column, row));
      assert.equal(others.length, 0);
      assert.deepEqual(ring!.sort(byPlace), [...FULL].sort(byPlace));
    }
  }
});

test("the parts of a shape stay together in one feature", () => {
  const squares = [100, 500, 900].map((at): Path => [[at, at], [at + 90, at], [at + 90, at + 90], [at, at + 90]]);
  for (const layers of [area(...squares), lines(...squares)]) {
    const [piece] = enlarge(layers, 1, 0, 0);
    assert.equal(piece!.features.length, 1);
    assert.deepEqual(pathsIn([piece!]), scaled(squares, 1, 0, 0));
  }
});

test("a thin area that turns over while it is rounded does not take others with it", () => {
  const sliver: Path = [[1442, 3341], [4005, 3537], [2292, 3406]];
  const square: Path = [[2200, 3700], [2200, 3900], [2400, 3900], [2400, 3700]];
  assert.equal(polygonsIn(area(sliver, square)).length, 2);
  const outlines = polygonsIn(enlarge(area(sliver, square), 2, 2, 3)).map(([outline]) => Math.abs(doubleArea(outline!)) / 2);
  assert.ok(outlines.includes(800 * 800), `the square is gone, the outlines left cover ${outlines}`);
});

test("a piece carries the names it needs and no others", () => {
  const at = (x: number, y: number) => points([x, y])[0]!.features[0]!.geometry;
  const parent: Layer = {
    name: "places",
    extent: EXTENT,
    keys: ["kind", "name", "name:tr"],
    values: ["city", "Ankara", "Lefkoşa", "Nicosia"],
    features: [
      { type: POINT, tags: [0, 0, 1, 1], geometry: at(10, 10) },
      { type: POINT, tags: [0, 0, 1, 3, 2, 2], geometry: at(3000, 3000) },
    ],
  };
  const empty: Layer = { ...parent, name: "roads", features: [] };
  const [piece, ...others] = enlarge([empty, parent], 1, 1, 1);
  assert.equal(others.length, 0);
  assert.deepEqual([...piece!.values].sort(), ["Lefkoşa", "Nicosia", "city"]);
  const { places } = new VectorTile(new PbfReader(encodeTile([piece!]))).layers;
  assert.equal(places!.length, 1);
  assert.deepEqual({ ...places!.feature(0).properties }, { kind: "city", name: "Nicosia", "name:tr": "Lefkoşa" });
  assert.equal(parent.features.length, 2, "the parent is used again for the neighbours");
});

test("a layer with a finer grid keeps it", () => {
  const [layer] = points([5000, 8191]);
  const [piece] = enlarge([{ ...layer!, extent: 8192 }], 1, 1, 1);
  assert.equal(piece!.extent, 8192);
  assert.deepEqual(pathsIn([piece!]), [[[1808, 8190]]]);
});

/** Column and row of every piece. */
function pieces(levels: number): [column: number, row: number][] {
  const steps = Array.from({ length: 2 ** levels }, (_, index) => index);
  return steps.flatMap((column) => steps.map((row): [number, number] => [column, row]));
}

function polygonsIn(layers: readonly Layer[]): Point[][][] {
  const feature = new VectorTile(new PbfReader(encodeTile(layers))).layers.shapes!.feature(0);
  return classifyRings(feature.loadGeometry()).map((rings) => rings.map((ring) => ring.map(({ x, y }): Point => [x, y])));
}

type Random = ReturnType<typeof seededRandom>;

/** An outline with a hole somewhere in or around the tile. */
function randomArea(random: Random): Path[] {
  const [middleX, middleY, size] = [random(0, EXTENT), random(0, EXTENT), random(50, 3000)];
  const angles = Array.from({ length: Math.round(random(4, 12)) }, () => random(0, 2 * Math.PI)).sort((a, b) => a - b);
  const ring = (inner: number, outer: number) => angles.map((angle): Point => {
    const radius = random(inner, outer) * size;
    return [Math.round(middleX + radius * Math.cos(angle)), Math.round(middleY + radius * Math.sin(angle))];
  });
  return [ring(0.5, 1), ring(0.1, 0.3).reverse()];
}

function randomLine(random: Random): Path {
  let [x, y] = [random(-200, EXTENT + 200), random(-200, EXTENT + 200)];
  return Array.from({ length: Math.round(random(2, 12)) }, (): Point => {
    x += random(-900, 900);
    y += random(-900, 900);
    return [Math.round(x), Math.round(y)];
  });
}

/** One of the deeper tiles that the shape runs through, or its neighbour. */
function pieceNear(paths: readonly Path[], random: Random): { levels: number; column: number; row: number } {
  const levels = Math.round(random(1, 5));
  const corners = paths.flat();
  const [x, y] = corners[Math.floor(random(0, corners.length))]!;
  const index = (at: number) => {
    const near = Math.floor((at * 2 ** levels + random(-99, 99)) / EXTENT);
    return Math.max(0, Math.min(2 ** levels - 1, near));
  };
  return { levels, column: index(x), row: index(y) };
}

function placesAlong(paths: readonly Path[]): Point[] {
  return paths.flatMap((path) => path.slice(1).flatMap(([x2, y2], index) => {
    const [x1, y1] = path[index]!;
    const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 100);
    const [dx, dy] = [(x2 - x1) / steps, (y2 - y1) / steps];
    return Array.from({ length: steps }, (_, step): Point => [x1 + step * dx, y1 + step * dy]);
  }));
}

function isWithinBuffer([x, y]: Point): boolean {
  return x >= LOW && x <= HIGH && y >= LOW && y <= HIGH;
}

function assertWithinBuffer(paths: readonly Path[]): void {
  for (const point of paths.flat()) assert.ok(isWithinBuffer(point), `${point} is outside the buffer`);
}

function byPlace([ax, ay]: Point, [bx, by]: Point): number {
  return ax - bx || ay - by;
}
