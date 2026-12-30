/**
 * Decides which part of the world gets full detail.
 *
 * The area is always a set of whole tiles ("cells") at the zoom where the world data ends. Inside
 * such a cell every deeper tile exists, outside it none does, so detailed and enlarged tiles only
 * ever meet at the edge of a cell and never overlap.
 */
import { readFileSync } from "node:fs";

/** West, south, east, north in degrees. */
export type Box = readonly [number, number, number, number];
/** One ring as a flat list of longitude, latitude, longitude, latitude, ... */
type Ring = readonly number[];
type Polygon = readonly Ring[];

export interface Cells {
  zoom: number;
  /** Rows by y, each holding the x values that are covered. */
  rows: Map<number, Set<number>>;
}

const countriesFile = new URL("../assets/countries.json", import.meta.url);

/** The 27 countries of the European Union. Åland has a shape of its own, Cyprus is the whole island. */
const EU = "AT AX BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK".split(" ");
const WORLD = boxShape([-180, -85.05, 180, 85.05]);

/** Takes two-letter country codes, and also `EU` and `WORLD`. */
export function countryShapes(codes: readonly string[]): Polygon[] {
  if (codes.length === 0) return [];
  if (codes.includes("WORLD")) return [WORLD];
  const all = JSON.parse(readFileSync(countriesFile, "utf8")) as Record<string, Polygon[]>;
  return codes.flatMap((code) => (code === "EU" ? EU : code)).map((code) => {
    const shape = all[code];
    if (!shape) throw new Error(`No shape for country code "${code}" in assets/countries.json`);
    return shape;
  }).flat();
}

export function boxShape([west, south, east, north]: Box): Polygon {
  return [[west, south, east, south, east, north, west, north, west, south]];
}

/** All cells that touch the shapes, grown by `margin` cells in every direction. */
export function coveringCells(shapes: readonly Polygon[], zoom: number, margin: number): Cells {
  const touched: Cells = { zoom, rows: new Map() };
  const size = 2 ** zoom;
  for (const polygon of shapes) {
    const rings = polygon.map((ring) => project(ring, size));
    for (const ring of rings) markOutline(touched, ring);
    markInside(touched, rings);
  }
  const grown: Cells = { zoom, rows: new Map() };
  for (const [y, row] of touched.rows) {
    for (const x of row) {
      for (let dy = -margin; dy <= margin; dy++) {
        for (let dx = -margin; dx <= margin; dx++) {
          if (y + dy >= 0 && y + dy < size) add(grown, (x + dx + size) % size, y + dy);
        }
      }
    }
  }
  return grown;
}

export function countCells(cells: Cells): number {
  let count = 0;
  for (const row of cells.rows.values()) count += row.size;
  return count;
}

export function hasCell(cells: Cells, x: number, y: number): boolean {
  return cells.rows.get(y)?.has(x) ?? false;
}

/** Splits an area along the tiles of a lower zoom. The names are the addresses of those tiles, such as "16/10". */
export function splitCells(cells: Cells, zoom: number): Map<string, Cells> {
  const blocks = new Map<string, Cells>();
  const levels = cells.zoom - zoom;
  for (const [y, row] of cells.rows) {
    for (const x of row) {
      const name = `${x >> levels}/${y >> levels}`;
      let block = blocks.get(name);
      if (!block) blocks.set(name, (block = { zoom: cells.zoom, rows: new Map() }));
      add(block, x, y);
    }
  }
  return blocks;
}

/** The same text for the same cells. Unlike coordinates it does not depend on how a computer rounds. */
export function describeCells(cells: Cells): string {
  const rows = [...cells.rows].sort(([a], [b]) => a - b);
  return `z${cells.zoom} ${rows.map(([y, row]) => `${y}:${[...row].sort((a, b) => a - b)}`).join(" ")}`;
}

/**
 * The cells as a GeoJSON MultiPolygon for `pmtiles extract --region`: one rectangle per run of
 * neighbours in a row, drawn slightly inside the cells so that no tile next door is touched.
 */
export function toRegion(cells: Cells): { type: "MultiPolygon"; coordinates: number[][][][] } {
  const size = 2 ** cells.zoom;
  const inset = 1e-4;
  const coordinates: number[][][][] = [];
  for (const [y, row] of [...cells.rows].sort(([a], [b]) => a - b)) {
    const xs = [...row].sort((a, b) => a - b);
    for (let start = 0; start < xs.length; ) {
      let end = start;
      while (xs[end + 1] === xs[end]! + 1) end++;
      const west = longitude((xs[start]! + inset) / size);
      const east = longitude((xs[end]! + 1 - inset) / size);
      const north = latitude((y + inset) / size);
      const south = latitude((y + 1 - inset) / size);
      coordinates.push([[[west, south], [east, south], [east, north], [west, north], [west, south]]]);
      start = end + 1;
    }
  }
  return { type: "MultiPolygon", coordinates };
}

function add(cells: Cells, x: number, y: number): void {
  let row = cells.rows.get(y);
  if (!row) cells.rows.set(y, (row = new Set()));
  row.add(x);
}

function project(ring: Ring, size: number): [number, number][] {
  const points: [number, number][] = [];
  for (let i = 0; i < ring.length; i += 2) {
    const sin = Math.sin((Math.max(-85.05, Math.min(85.05, ring[i + 1]!)) * Math.PI) / 180);
    const x = Math.min(Math.max((ring[i]! + 180) / 360, 0), 1 - 1e-9);
    points.push([x * size, (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size]);
  }
  return points;
}

/** Walks along the outline from one crossing with the grid to the next. In between it stays in one cell. */
function markOutline(cells: Cells, ring: [number, number][]): void {
  for (let i = 1; i < ring.length; i++) {
    const [x1, y1] = ring[i - 1]!;
    const [x2, y2] = ring[i]!;
    const crossings = [0, ...crossingsWithGrid(x1, x2), ...crossingsWithGrid(y1, y2), 1].sort((a, b) => a - b);
    for (let n = 1; n < crossings.length; n++) {
      const between = (crossings[n - 1]! + crossings[n]!) / 2;
      add(cells, Math.floor(x1 + (x2 - x1) * between), Math.floor(y1 + (y2 - y1) * between));
    }
  }
}

/** Where on the way from one number to the other, from 0 to 1, the whole numbers lie. */
function crossingsWithGrid(from: number, to: number): number[] {
  const crossings: number[] = [];
  for (let line = Math.ceil(Math.min(from, to)); line < Math.max(from, to); line++) crossings.push((line - from) / (to - from));
  return crossings;
}

function markInside(cells: Cells, rings: [number, number][][]): void {
  const ys = rings.flatMap((ring) => ring.map(([, y]) => y));
  const top = Math.floor(ys.reduce((a, b) => Math.min(a, b), Infinity));
  const bottom = Math.floor(ys.reduce((a, b) => Math.max(a, b), -Infinity));
  for (let y = top; y <= bottom; y++) {
    const line = y + 0.5;
    const crossings: number[] = [];
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const [x1, y1] = ring[i - 1]!;
        const [x2, y2] = ring[i]!;
        if (y1 <= line !== y2 <= line) crossings.push(x1 + ((line - y1) / (y2 - y1)) * (x2 - x1));
      }
    }
    crossings.sort((a, b) => a - b);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      for (let x = Math.floor(crossings[i]!); x <= Math.floor(crossings[i + 1]!); x++) add(cells, x, y);
    }
  }
}

function longitude(x: number): number {
  return x * 360 - 180;
}

function latitude(y: number): number {
  return (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
}
