/** What a feature looks like: commands and zigzag steps in the tile, lists of coordinates here. */

/** Flat list of x, y, x, y, ... */
export type Path = number[];

const MOVE = 1;
const DRAW = 2;
const CLOSE = 7;

export function readPaths(geometry: readonly number[]): Path[] {
  const paths: Path[] = [];
  let path: Path = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < geometry.length; ) {
    const command = geometry[i]! & 7;
    const count = geometry[i++]! >> 3;
    if (command === CLOSE) continue;
    for (let n = 0; n < count; n++) {
      x += unzigzag(geometry[i++]!);
      y += unzigzag(geometry[i++]!);
      if (command === MOVE) paths.push((path = []));
      path.push(x, y);
    }
  }
  return paths;
}

/** Each path is one point. */
export function writePoints(paths: readonly Path[]): number[] {
  if (paths.length === 0) return [];
  const geometry = [(paths.length << 3) | MOVE];
  let lastX = 0;
  let lastY = 0;
  for (const [x, y] of paths) {
    geometry.push(zigzag(x! - lastX), zigzag(y! - lastY));
    [lastX, lastY] = [x!, y!];
  }
  return geometry;
}

/**
 * Lines, or closed rings. What shrinks to nothing when rounded is left out, and so is a sliver that
 * turns over: the direction of a ring says whether it is an area or a hole in the one before.
 */
export function writePaths(paths: readonly Path[], closed: boolean): number[] {
  const geometry: number[] = [];
  let lastX = 0;
  let lastY = 0;
  for (const path of paths) {
    const points = rounded(path, closed);
    const count = points.length / 2;
    if (count < (closed ? 3 : 2) || (closed && area(points) * area(path) <= 0)) continue;
    geometry.push((1 << 3) | MOVE);
    for (let i = 0; i < points.length; i += 2) {
      if (i === 2) geometry.push(((count - 1) << 3) | DRAW);
      const x = points[i]!;
      const y = points[i + 1]!;
      geometry.push(zigzag(x - lastX), zigzag(y - lastY));
      [lastX, lastY] = [x, y];
    }
    if (closed) geometry.push((1 << 3) | CLOSE);
  }
  return geometry;
}

/** Fewer corners, none of them further than `tolerance` from the line that is left (Douglas-Peucker). */
export function simplify(path: Path, tolerance: number): Path {
  const last = path.length - 2;
  const kept = new Set([0, last]);
  const spans: [start: number, end: number][] = [[0, last]];
  for (let span = spans.pop(); span; span = spans.pop()) {
    const [start, end] = span;
    let furthest = tolerance;
    let corner = -1;
    for (let i = start + 2; i < end; i += 2) {
      const distance = distanceToLine(path, i, start, end);
      if (distance > furthest) [furthest, corner] = [distance, i];
    }
    if (corner < 0) continue;
    kept.add(corner);
    spans.push([start, corner], [corner, end]);
  }
  return [...kept].sort((a, b) => a - b).flatMap((i) => [path[i]!, path[i + 1]!]);
}

function distanceToLine(path: Path, point: number, start: number, end: number): number {
  const [x, y] = [path[point]! - path[start]!, path[point + 1]! - path[start + 1]!];
  const [dx, dy] = [path[end]! - path[start]!, path[end + 1]! - path[start + 1]!];
  const length = dx * dx + dy * dy;
  const along = length === 0 ? 0 : Math.min(1, Math.max(0, (x * dx + y * dy) / length));
  return Math.hypot(x - along * dx, y - along * dy);
}

/** Whole coordinates without repeated neighbours. */
function rounded(path: Path, closed: boolean): Path {
  const points: Path = [];
  for (let i = 0; i < path.length; i += 2) {
    const x = Math.round(path[i]!);
    const y = Math.round(path[i + 1]!);
    if (points.length === 0 || x !== points.at(-2) || y !== points.at(-1)) points.push(x, y);
  }
  if (closed && points.length > 2 && points[0] === points.at(-2) && points[1] === points.at(-1)) points.length -= 2;
  return points;
}

/** Twice the area of a ring. The sign tells its direction. */
export function area(points: Path): number {
  let sum = 0;
  for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
    sum += (points[j]! - points[i]!) * (points[i + 1]! + points[j + 1]!);
  }
  return sum;
}

function zigzag(value: number): number {
  return value < 0 ? -value * 2 - 1 : value * 2;
}

function unzigzag(value: number): number {
  return value % 2 === 1 ? -(value + 1) / 2 : value / 2;
}
