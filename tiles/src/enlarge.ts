/**
 * Cuts a small tile out of a larger one, for the zooms the world data does not reach.
 *
 * MapLibre on phones draws a missing tile as an empty one, it does not look for a parent. So the
 * server hands out the matching piece of the deepest tile it has, scaled up.
 */
import { type Path, readPaths, writePaths, writePoints } from "./geometry.ts";
import { LINE, POINT, type Layer } from "./mvt.ts";

/** How far lines and areas reach past the tile, so that strokes join up across its edge. */
const BUFFER = 64;

/** The piece of `layers` that lies `levels` zooms deeper at column `column` and row `row`. */
export function enlarge(layers: readonly Layer[], levels: number, column: number, row: number): Layer[] {
  const scale = 2 ** levels;
  const pieces: Layer[] = [];
  for (const layer of layers) {
    const left = column * layer.extent;
    const top = row * layer.extent;
    const features = layer.features.flatMap((feature) => {
      const paths = readPaths(feature.geometry);
      for (const path of paths) {
        for (let i = 0; i < path.length; i += 2) {
          path[i] = path[i]! * scale - left;
          path[i + 1] = path[i + 1]! * scale - top;
        }
      }
      const geometry = clip(feature.type, paths, layer.extent);
      return geometry.length > 0 ? [{ ...feature, geometry }] : [];
    });
    if (features.length > 0) pieces.push(withoutUnusedTags({ ...layer, features }));
  }
  return pieces;
}

function clip(type: number, paths: Path[], extent: number): number[] {
  if (type === POINT) {
    // A point belongs to exactly one tile, or its label would show twice.
    return writePoints(paths.filter(([x, y]) => x! >= 0 && x! < extent && y! >= 0 && y! < extent));
  }
  const low = -BUFFER;
  const high = extent + BUFFER;
  if (type === LINE) return writePaths(paths.flatMap((path) => clipLine(path, low, high)), false);
  return writePaths(paths.map((path) => clipRing(path, low, high)), true);
}

/** Liang-Barsky, segment by segment. A line that leaves and returns becomes several lines. */
function clipLine(path: Path, low: number, high: number): Path[] {
  const lines: Path[] = [];
  let line: Path = [];
  for (let i = 2; i < path.length; i += 2) {
    const x1 = path[i - 2]!;
    const y1 = path[i - 1]!;
    const dx = path[i]! - x1;
    const dy = path[i + 1]! - y1;
    let enter = 0;
    let leave = 1;
    for (const [slope, room] of [[-dx, x1 - low], [dx, high - x1], [-dy, y1 - low], [dy, high - y1]] as const) {
      if (slope === 0) {
        if (room < 0) enter = Infinity;
      } else if (slope < 0) enter = Math.max(enter, room / slope);
      else leave = Math.min(leave, room / slope);
    }
    if (enter > leave) continue;
    if (line.length === 0) line.push(x1 + enter * dx, y1 + enter * dy);
    line.push(x1 + leave * dx, y1 + leave * dy);
    if (leave < 1) {
      lines.push(line);
      line = [];
    }
  }
  if (line.length > 0) lines.push(line);
  return lines;
}

/** Sutherland-Hodgman against the four sides. Keeps the direction of the ring, so holes stay holes. */
function clipRing(ring: Path, low: number, high: number): Path {
  let result = ring;
  for (const axis of [0, 1] as const) {
    for (const [limit, sign] of [[low, 1], [high, -1]] as const) {
      const input = result;
      result = [];
      for (let i = 0; i < input.length; i += 2) {
        const previous = (i === 0 ? input.length : i) - 2;
        const from = (input[previous + axis]! - limit) * sign;
        const to = (input[i + axis]! - limit) * sign;
        if (from < 0 !== to < 0) {
          const t = from / (from - to);
          const crossing: [number, number] = [
            input[previous]! + t * (input[i]! - input[previous]!),
            input[previous + 1]! + t * (input[i + 1]! - input[previous + 1]!),
          ];
          crossing[axis] = limit;
          result.push(...crossing);
        }
        if (to >= 0) result.push(input[i]!, input[i + 1]!);
      }
    }
  }
  return result;
}

/** A small piece needs few of the names in its parent: write only those. */
export function withoutUnusedTags(layer: Layer): Layer {
  const keys: string[] = [];
  const values: Layer["values"] = [];
  const newKey = new Map<number, number>();
  const newValue = new Map<number, number>();
  const features = layer.features.map((feature) => {
    const tags: number[] = [];
    for (let i = 0; i < feature.tags.length; i += 2) {
      tags.push(
        renumber(newKey, feature.tags[i]!, keys, layer.keys),
        renumber(newValue, feature.tags[i + 1]!, values, layer.values),
      );
    }
    return { ...feature, tags };
  });
  return { ...layer, keys, values, features };
}

function renumber<T>(numbers: Map<number, number>, old: number, target: T[], source: readonly T[]): number {
  let number = numbers.get(old);
  if (number === undefined) {
    number = target.push(source[old]!) - 1;
    numbers.set(old, number);
  }
  return number;
}
