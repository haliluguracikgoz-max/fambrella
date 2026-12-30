import assert from "node:assert/strict";
import { test } from "node:test";
import {
  boxShape, type Cells, countCells, countryShapes, coveringCells, describeCells, hasCell, splitCells, toRegion,
} from "../src/coverage.ts";

const TURKIYE_AND_CYPRUS = countryShapes(["TR", "CY"]);

const INSIDE: Record<string, [longitude: number, latitude: number]> = {
  "Istanbul": [28.98, 41.01],
  "Ankara": [32.85, 39.93],
  "Hakkari": [43.74, 37.57],
  "Edirne": [26.56, 41.68],
  "Iğdır": [44.04, 39.92],
  "Gökçeada": [25.9, 40.19],
  "Nicosia": [33.36, 35.17],
  "Kyrenia, Northern Cyprus": [33.32, 35.34],
  "Rizokarpaso, Northern Cyprus": [34.38, 35.6],
  "Paphos": [32.43, 34.77],
};
const OUTSIDE: Record<string, [longitude: number, latitude: number]> = {
  "Berlin": [13.4, 52.52],
  "Riyadh": [46.7, 24.69],
  "Sofia": [23.32, 42.7],
  "Athens": [23.73, 37.98],
  "Beirut": [35.5, 33.9],
  "the sea off Libya": [20, 33],
};

test("Türkiye and all of Cyprus are covered, also without a margin", () => {
  const cells = coveringCells(TURKIYE_AND_CYPRUS, 10, 0);
  for (const [name, place] of Object.entries(INSIDE)) assert.ok(hasCell(cells, ...cellAt(place, 10)), name);
});

test("other countries are not covered, also with the margin", () => {
  const cells = coveringCells(TURKIYE_AND_CYPRUS, 10, 1);
  for (const [name, place] of Object.entries(OUTSIDE)) assert.ok(!hasCell(cells, ...cellAt(place, 10)), name);
});

test("a small box covers the cells it touches", () => {
  const box = (west: number, north: number, east: number, south: number) => {
    const [[longitude1, latitude1], [longitude2, latitude2]] = [placeAt([west, north], 10), placeAt([east, south], 10)];
    return listOf(coveringCells([boxShape([longitude1, latitude2, longitude2, latitude1])], 10, 0));
  };
  assert.deepEqual(box(600.4, 380.4, 600.6, 380.6), ["600/380"]);
  assert.deepEqual(box(600.9, 380.9, 601.1, 381.1), ["600/380", "600/381", "601/380", "601/381"]);
  assert.equal(box(600.5, 380.5, 610.5, 385.5).length, 11 * 6);
});

test("the margin adds whole cells on every side", () => {
  const shape = shapeInCells([[600.2, 380.2], [600.8, 380.2], [600.5, 380.8]]);
  for (const margin of [0, 1, 3]) {
    const cells = coveringCells([shape], 10, margin);
    assert.equal(countCells(cells), (2 * margin + 1) ** 2);
    assert.ok(hasCell(cells, 600 - margin, 380 - margin) && hasCell(cells, 600 + margin, 380 + margin));
  }
});

test("a hole in a country is left out", () => {
  const outline = [[600.5, 380.5], [610.5, 380.5], [610.5, 390.5], [600.5, 390.5]] as const;
  const hole = [[603.5, 383.5], [607.5, 383.5], [607.5, 387.5], [603.5, 387.5]] as const;
  const cells = coveringCells([shapeInCells(outline, hole)], 10, 0);
  assert.equal(countCells(cells), 11 * 11 - 3 * 3);
  assert.ok(hasCell(cells, 603, 383), "the edge of the hole still belongs to the country");
  assert.ok(!hasCell(cells, 604, 384) && !hasCell(cells, 606, 386));
});

test("every cell that the border runs through is covered, also when it only cuts a corner", () => {
  const triangle = shapeInCells([[600.5, 380.45], [601.55, 381.5], [600.5, 381.5]]);
  assert.deepEqual(listOf(coveringCells([triangle], 10, 0)), ["600/380", "600/381", "601/380", "601/381"]);
});

test("the margin goes on at the other side of the date line, but not beyond the poles", () => {
  const eastEnd = coveringCells([boxShape([179.9, -17, 180, -16.9])], 10, 1);
  assert.deepEqual([...eastEnd.rows.values()][0], new Set([1022, 1023, 0]));
  const westEnd = coveringCells([boxShape([-180, -17, -179.9, -16.9])], 10, 1);
  assert.deepEqual([...westEnd.rows.values()][0], new Set([1023, 0, 1]));
  const north = coveringCells([boxShape([10, 84.9, 10.1, 85])], 10, 2);
  assert.equal(Math.min(...north.rows.keys()), 0);

  const rectangles = toRegion(eastEnd).coordinates.map(([ring]) => ring!.map(([longitude]) => longitude!));
  assert.equal(rectangles.length, 2 * eastEnd.rows.size, "one on each side of the date line");
  for (const longitudes of rectangles) assert.ok(Math.min(...longitudes) > -180 && Math.max(...longitudes) < 180);
});

test("the region for the copying tool touches the covered cells and nothing next door, at every zoom", () => {
  const cells = coveringCells(TURKIYE_AND_CYPRUS, 10, 1);
  const region = toRegion(cells);
  assert.equal(region.type, "MultiPolygon");
  for (const zoom of [10, 11, 15]) {
    const tilesPerCell = 2 ** (zoom - 10);
    const touched: string[] = [];
    for (const [ring] of region.coordinates) {
      const corners = ring!.map((corner) => cellAt(corner as [number, number], zoom));
      const [xs, ys] = [corners.map(([x]) => x), corners.map(([, y]) => y)];
      const [west, east, north, south] = [Math.min(...xs), Math.max(...xs) + 1, Math.min(...ys), Math.max(...ys) + 1];
      for (const edge of [west, east, north, south]) assert.equal(edge % tilesPerCell, 0, `not a whole cell at z${zoom}`);
      for (let y = north / tilesPerCell; y < south / tilesPerCell; y++) {
        for (let x = west / tilesPerCell; x < east / tilesPerCell; x++) touched.push(`${x}/${y}`);
      }
    }
    assert.deepEqual(touched.sort(), listOf(cells));
  }
});

test("in blocks every cell is there once, within the tile that the block is named after", () => {
  const cells = coveringCells(TURKIYE_AND_CYPRUS, 10, 1);
  const blocks = splitCells(cells, 5);
  assert.equal([...blocks.values()].reduce((sum, block) => sum + countCells(block), 0), countCells(cells));
  for (const [name, block] of blocks) {
    for (const [y, row] of block.rows) {
      for (const x of row) assert.ok(name === `${x >> 5}/${y >> 5}` && hasCell(cells, x, y), `${name} has ${x}/${y}`);
    }
  }
});

test("the same cells are described in the same way, whatever the order they were found in", () => {
  const cells = cellsOf(10, { 380: [600, 601], 381: [9, 10, 600] });
  const rows = [...cells.rows].reverse().map(([y, row]) => [y, new Set([...row].reverse())] as const);
  const reversed: Cells = { zoom: 10, rows: new Map(rows) };
  assert.notDeepEqual([...reversed.rows.keys()], [...cells.rows.keys()]);
  assert.equal(describeCells(reversed), describeCells(cells));
});

test("other cells, or the same at another zoom, are described in another way", () => {
  const all = [
    cellsOf(10, { 1: [2, 3] }), cellsOf(11, { 1: [2, 3] }), cellsOf(10, { 1: [2] }), cellsOf(10, { 1: [2, 3, 4] }),
    cellsOf(10, { 1: [23] }), cellsOf(10, { 2: [2, 3] }), cellsOf(10, { 1: [2], 2: [3] }), cellsOf(10, { 1: [2], 3: [2] }),
    cellsOf(1, { 1: [2, 3] }), cellsOf(10, { 11: [2, 3] }), cellsOf(10, {}),
  ];
  assert.equal(new Set(all.map(describeCells)).size, all.length);
});

/** Cells by row. */
function cellsOf(zoom: number, rows: Record<number, number[]>): Cells {
  return { zoom, rows: new Map(Object.entries(rows).map(([y, row]) => [Number(y), new Set(row)])) };
}

function listOf(cells: Cells): string[] {
  return [...cells.rows].flatMap(([y, row]) => [...row].map((x) => `${x}/${y}`)).sort();
}

/** The cell that a place is in. */
function cellAt([longitude, latitude]: readonly [number, number], zoom: number): [x: number, y: number] {
  const radians = (latitude * Math.PI) / 180;
  const y = (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2;
  return [Math.floor(((longitude + 180) / 360) * 2 ** zoom), Math.floor(y * 2 ** zoom)];
}

/** The place at a position in cells. */
function placeAt([x, y]: readonly [number, number], zoom: number): [longitude: number, latitude: number] {
  const latitude = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** zoom)));
  return [(x / 2 ** zoom) * 360 - 180, (latitude * 180) / Math.PI];
}

/** A country with its corners given in cells of zoom 10. */
function shapeInCells(...rings: (readonly (readonly [number, number])[])[]): number[][] {
  return rings.map((ring) => [...ring, ring[0]!].flatMap((corner) => placeAt(corner, 10)));
}
