/**
 * Turns outlines into signed distance fields. That is the picture format MapLibre reads for letters
 * and for icons it may colour: every pixel says how far away the edge is, so that one small picture
 * stays sharp at any size.
 */

/** x1, y1, x2, y2, with y pointing up. One unit is one pixel of the finished field. */
export type Segment = readonly [number, number, number, number];

export interface Field {
  /** Size without the border around it. */
  width: number;
  height: number;
  /** Where the left and the upper side lie. */
  left: number;
  top: number;
  pixels: Uint8Array;
}

/** Collects closed outlines as straight pieces. Curves are cut finely enough to look round. */
export class Pen {
  readonly segments: Segment[] = [];
  readonly #scale: number;
  #start: [number, number] = [0, 0];
  #at: [number, number] = [0, 0];

  constructor(scale: number) {
    this.#scale = scale;
  }

  moveTo(x: number, y: number): void {
    this.close();
    this.#start = this.#at = [x, y];
  }

  lineTo(x: number, y: number): void {
    const [fromX, fromY] = this.#at;
    if (fromX !== x || fromY !== y) {
      this.segments.push([fromX * this.#scale, fromY * this.#scale, x * this.#scale, y * this.#scale]);
    }
    this.#at = [x, y];
  }

  quadraticTo(x1: number, y1: number, x: number, y: number): void {
    const [x0, y0] = this.#at;
    this.cubicTo(x0 + (2 / 3) * (x1 - x0), y0 + (2 / 3) * (y1 - y0), x + (2 / 3) * (x1 - x), y + (2 / 3) * (y1 - y), x, y);
  }

  cubicTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number): void {
    const [x0, y0] = this.#at;
    const steps = 8;
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const [a, b, c, d] = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t ** 2, t ** 3];
      this.lineTo(a * x0 + b * x1 + c * x2 + d * x, a * y0 + b * y1 + c * y2 + d * y);
    }
  }

  /** An arc as SVG describes it, for circles (one radius, no rotation). */
  arcTo(radius: number, large: boolean, sweep: boolean, x: number, y: number): void {
    const [x0, y0] = this.#at;
    const half = Math.hypot(x - x0, y - y0) / 2;
    if (half === 0) return;
    const r = Math.max(radius, half);
    const toCentre = Math.sqrt(r * r - half * half) * (large === sweep ? -1 : 1);
    const cx = (x0 + x) / 2 - ((y - y0) / (2 * half)) * toCentre;
    const cy = (y0 + y) / 2 + ((x - x0) / (2 * half)) * toCentre;
    const from = Math.atan2(y0 - cy, x0 - cx);
    let turn = Math.atan2(y - cy, x - cx) - from;
    if (sweep && turn < 0) turn += 2 * Math.PI;
    if (!sweep && turn > 0) turn -= 2 * Math.PI;
    const steps = Math.ceil(Math.abs(turn) / (Math.PI / 16));
    for (let step = 1; step < steps; step++) {
      const angle = from + (turn * step) / steps;
      this.lineTo(cx + r * Math.cos(angle), cy + r * Math.sin(angle));
    }
    this.lineTo(x, y);
  }

  close(): void {
    this.lineTo(...this.#start);
  }
}

/**
 * `border` is the room around the shape and `radius` the distance over which the values fall, both
 * in pixels. MapLibre expects 3 and 8 for letters, and the edge at three quarters.
 */
export function distanceField(outline: readonly Segment[], border = 3, radius = 8): Field | undefined {
  if (outline.length === 0) return undefined;
  const xs = outline.flatMap(([x1, , x2]) => [x1, x2]);
  const ys = outline.flatMap(([, y1, , y2]) => [y1, y2]);
  const left = Math.round(Math.min(...xs));
  const top = Math.round(Math.max(...ys));
  const width = Math.round(Math.max(...xs)) - left;
  const height = top - Math.round(Math.min(...ys));
  if (width === 0 || height === 0) return undefined;

  const edges = withoutInnerEdges(outline);
  const pixels = new Uint8Array((width + 2 * border) * (height + 2 * border));
  let index = 0;
  for (let row = -border; row < height + border; row++) {
    for (let column = -border; column < width + border; column++) {
      const x = left + column + 0.5;
      const y = top - row - 0.5;
      const distance = Math.sqrt(edges.reduce((least, edge) => Math.min(least, squaredDistance(edge, x, y)), Infinity));
      const outward = isInside(outline, x, y) ? -distance : distance;
      pixels[index++] = Math.max(0, Math.min(255, Math.round(255 * (0.75 - outward / radius))));
    }
  }
  return { width, height, left, top, pixels };
}

/**
 * Letters are often put together from parts that overlap, such as the c and the hook of a "ç". The
 * edges that run through the inside are not edges of the letter and would show up as thin cracks.
 */
function withoutInnerEdges(outline: readonly Segment[]): Segment[] {
  const pieces = outline.flatMap((segment): Segment[] => {
    const cuts = outline.map((other) => crossing(segment, other)).filter((t) => t !== undefined);
    if (cuts.length === 0) return [segment];
    const [x1, y1, x2, y2] = segment;
    const stops = [0, ...cuts.sort((a, b) => a - b), 1];
    return stops.slice(1).map((end, i) => {
      const start = stops[i]!;
      return [x1 + (x2 - x1) * start, y1 + (y2 - y1) * start, x1 + (x2 - x1) * end, y1 + (y2 - y1) * end];
    });
  });
  return pieces.filter(([x1, y1, x2, y2]) => {
    const length = Math.hypot(x2 - x1, y2 - y1);
    if (length < 1e-9) return false;
    const [x, y] = [(x1 + x2) / 2, (y1 + y2) / 2];
    const [dx, dy] = [((y1 - y2) / length) * 1e-3, ((x2 - x1) / length) * 1e-3];
    return !(isInside(outline, x + dx, y + dy) && isInside(outline, x - dx, y - dy));
  });
}

/** Where on the first segment, from 0 to 1, the second one crosses it. */
function crossing([x1, y1, x2, y2]: Segment, [x3, y3, x4, y4]: Segment): number | undefined {
  const slope = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
  if (Math.abs(slope) < 1e-12) return undefined;
  const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / slope;
  const u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / slope;
  return t > 1e-6 && t < 1 - 1e-6 && u >= 0 && u <= 1 ? t : undefined;
}

/** Counts how often the outline winds around the point. */
function isInside(outline: readonly Segment[], x: number, y: number): boolean {
  let turns = 0;
  for (const [x1, y1, x2, y2] of outline) {
    if (y1 <= y === y2 <= y) continue;
    if (x1 + ((y - y1) / (y2 - y1)) * (x2 - x1) > x) turns += y2 > y1 ? 1 : -1;
  }
  return turns !== 0;
}

function squaredDistance([x1, y1, x2, y2]: Segment, x: number, y: number): number {
  const [dx, dy] = [x2 - x1, y2 - y1];
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
  return (x1 + t * dx - x) ** 2 + (y1 + t * dy - y) ** 2;
}
