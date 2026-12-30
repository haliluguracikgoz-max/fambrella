import type { LocPoint, Point } from '../../../core/shapes.ts';

/**
 * Tracks as a phone would have recorded them. Somebody moves along a line, second by second, and the phone reports
 * like `packages/fb_location`: every 45 s or 75 m while it moves, once more when it has come to rest, then every
 * quarter of an hour. The error of the positions wanders slowly, as it does between houses.
 */

const EARTH_M = 6_371_000;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** The point that lies this many metres to the east and north. For distances within a city. */
export function moved({ lat, lng }: Point, east: number, north: number): Point {
  const perDegree = radians(1) * EARTH_M;
  return { lat: lat + north / perDegree, lng: lng + east / (perDegree * Math.cos(radians(lat))) };
}

type Motion = LocPoint['motion'];
/** Metres to the east and to the north of the start of the track. */
type Spot = [east: number, north: number];
export type Leg = { to: Spot; speed: number; motion: Motion } | { wait: number; motion: Motion };

export interface Recorder {
  start: Point;
  at: Date;
  seed?: number;
  /** Of the reported positions, in metres: two thirds of them lie within it. */
  accuracy?: number;
  /** Somebody watches the map: a position every few seconds, also at rest. */
  liveSec?: number;
  /** The phone does not know how it is being moved. */
  blind?: boolean;
  /** How long it takes to notice that it moves differently, or not at all. */
  noticeSec?: number;
}

/** Always the same numbers for the same seed. */
function dice(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

const EVERY_SEC = 45;
const EVERY_M = 75;
const AT_REST_SEC = 15 * 60;

export function record(legs: Leg[], recorder: Recorder): LocPoint[] {
  const { start, at, seed = 1, accuracy = 12, liveSec, blind = false, noticeSec = 30 } = recorder;
  const next = dice(seed);
  const normal = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  // The error is as large as it was a moment ago: it forgets half of itself in 40 seconds.
  const keep = 0.5 ** (1 / 40);
  const spread = accuracy / 1.5;
  const error = { east: normal() * spread, north: normal() * spread };

  const fixes: LocPoint[] = [];
  let here: Spot = [0, 0];
  let known: Motion = legs[0]?.motion ?? 'still';
  let changedAt = 0;
  let last: { sec: number; spot: Spot } | null = null;
  let reportedRest = false;
  let sec = 0;

  const report = (motion: Motion, speed: number) => {
    const point = moved(start, here[0] + error.east, here[1] + error.north);
    fixes.push({
      at: new Date(at.getTime() + sec * 1000),
      ...point,
      accuracy: Math.max(4, accuracy * (0.7 + 0.6 * next())),
      speed: blind ? null : Math.max(0, speed + normal() * 0.3),
      heading: null,
      altitude: null,
      motion: blind ? 'unknown' : motion,
      source: liveSec ? 'live' : motion === 'still' ? 'still' : 'moving',
      mock: false,
    });
    last = { sec, spot: [...here] };
  };

  const tick = (motion: Motion, speed: number) => {
    error.east = error.east * keep + normal() * spread * Math.sqrt(1 - keep ** 2);
    error.north = error.north * keep + normal() * spread * Math.sqrt(1 - keep ** 2);
    if (motion !== known && sec - changedAt >= noticeSec) known = motion;
    if (motion === known) changedAt = sec;
    const quiet = last ? sec - last.sec : Number.POSITIVE_INFINITY;
    const travelled = last ? Math.hypot(here[0] - last.spot[0], here[1] - last.spot[1]) : 0;
    if (liveSec) {
      if (quiet >= liveSec) report(known, speed);
    } else if (known === 'still') {
      if (!reportedRest || quiet >= AT_REST_SEC) report(known, speed);
      reportedRest = true;
    } else {
      if (quiet >= EVERY_SEC || travelled >= EVERY_M) report(known, speed);
      reportedRest = false;
    }
    sec += 1;
  };

  for (const leg of legs) {
    if ('wait' in leg) {
      for (let i = 0; i < leg.wait; i += 1) tick(leg.motion, 0);
      continue;
    }
    const from = here;
    const length = Math.hypot(leg.to[0] - from[0], leg.to[1] - from[1]);
    const steps = Math.max(1, Math.round(length / leg.speed));
    for (let i = 1; i <= steps; i += 1) {
      here = [from[0] + ((leg.to[0] - from[0]) * i) / steps, from[1] + ((leg.to[1] - from[1]) * i) / steps];
      tick(leg.motion, leg.speed);
    }
  }
  return fixes;
}

/** Seconds until somebody has come to the end of these legs. */
export function lasts(legs: Leg[]): number {
  let here: Spot = [0, 0];
  let sec = 0;
  for (const leg of legs) {
    if ('wait' in leg) sec += leg.wait;
    else {
      sec += Math.hypot(leg.to[0] - here[0], leg.to[1] - here[1]) / leg.speed;
      here = leg.to;
    }
  }
  return Math.round(sec);
}
