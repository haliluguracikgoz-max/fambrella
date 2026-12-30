/** Geometry as lists of points, so that tests need not know how a tile stores it. */
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { encodeTile, type Layer, LINE, POINT, POLYGON } from "../../src/mvt.ts";

export type Point = readonly [x: number, y: number];
export type Path = readonly Point[];

export const EXTENT = 4096;

/** Layers with one feature. The first point of a ring is not repeated at its end. */
export const points = (...places: Point[]): Layer[] => layersOf(POINT, places.map((place) => [place]));
export const lines = (...paths: Path[]): Layer[] => layersOf(LINE, paths);
export const area = (...rings: Path[]): Layer[] => layersOf(POLYGON, rings);

/** All paths in a tile as an independent decoder finds them. */
export function pathsIn(layers: readonly Layer[]): Point[][] {
  const tile = new VectorTile(new PbfReader(encodeTile(layers)));
  return Object.values(tile.layers).flatMap((layer) =>
    Array.from({ length: layer.length }, (_, index) => layer.feature(index)).flatMap((feature) =>
      feature.loadGeometry().map((path) => {
        const open = feature.type === POLYGON ? path.slice(0, -1) : path;
        return open.map(({ x, y }): Point => [x, y]);
      }),
    ),
  );
}

/** The same shape in the coordinates of a tile `levels` zooms deeper. */
export function scaled(paths: readonly Path[], levels: number, column: number, row: number): Point[][] {
  const scale = 2 ** levels;
  return paths.map((path) => path.map(([x, y]): Point => [x * scale - column * EXTENT, y * scale - row * EXTENT]));
}

/** Twice the area. The sign tells the direction. */
export function doubleArea(ring: Path): number {
  return ring.reduce((sum, [x, y], index) => {
    const [nextX, nextY] = ring[(index + 1) % ring.length]!;
    return sum + x * nextY - nextX * y;
  }, 0);
}

export function isInside(rings: readonly Path[], [x, y]: Point): boolean {
  let inside = false;
  for (const [[x1, y1], [x2, y2]] of rings.flatMap((ring) => sides(ring, true))) {
    if (y1 > y !== y2 > y && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)) inside = !inside;
  }
  return inside;
}

/** How far the point is from the nearest line. */
export function distanceTo(paths: readonly Path[], closed: boolean, [x, y]: Point): number {
  const distances = paths.flatMap((path) => sides(path, closed)).map(([[x1, y1], [x2, y2]]) => {
    const [dx, dy] = [x2 - x1, y2 - y1];
    const t = dx === 0 && dy === 0 ? 0 : ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy);
    const near = Math.max(0, Math.min(1, t));
    return Math.hypot(x - x1 - near * dx, y - y1 - near * dy);
  });
  return Math.min(Infinity, ...distances);
}

function sides(path: Path, closed: boolean): [Point, Point][] {
  const ends = closed ? [...path.slice(1), path[0]!] : path.slice(1);
  return ends.map((end, index) => [path[index]!, end]);
}

function layersOf(type: number, paths: readonly Path[]): Layer[] {
  const feature = { type, tags: [], geometry: geometryOf(type, paths) };
  return [{ name: "shapes", extent: EXTENT, keys: [], values: [], features: [feature] }];
}

function geometryOf(type: number, paths: readonly Path[]): number[] {
  let [lastX, lastY] = [0, 0];
  const deltas = (path: Path) => path.flatMap(([x, y]) => {
    const pair = [zigzag(x - lastX), zigzag(y - lastY)];
    [lastX, lastY] = [x, y];
    return pair;
  });
  const command = (id: number, count: number) => id + 8 * count;
  if (type === POINT) return [command(1, paths.length), ...deltas(paths.flat())];
  return paths.flatMap((path) => [
    command(1, 1), ...deltas(path.slice(0, 1)), command(2, path.length - 1), ...deltas(path.slice(1)),
    ...(type === POLYGON ? [command(7, 1)] : []),
  ]);
}

function zigzag(value: number): number {
  return value < 0 ? -2 * value - 1 : 2 * value;
}
