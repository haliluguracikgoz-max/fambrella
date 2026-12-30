import { metresBetween } from '../../core/geo.ts';
import type { Point } from '../../core/shapes.ts';
import type { Fix, Motion } from './track.ts';

/**
 * What a phone would have recorded on a made-up day, for tests. The same seed always gives the same phone.
 *
 * The error of a real phone does not jump around the truth: it wanders slowly, stays wrong in the same direction for
 * minutes, and the phone does not know how wrong it is.
 */
export interface Recording {
  readonly fixes: Fix[];
  readonly now: Date;
  /** Stays. At rest a phone records every quarter of an hour, and every few seconds while somebody watches. */
  rest(minutes: number, how?: { every?: number; error?: number; says?: Motion }): Recording;
  /** Goes to a point, or along several. */
  go(to: Point | Point[], how: Ride): Recording;
  /** Time passes without a word, also when the person comes to `to` meanwhile: tunnel, flight mode, empty battery. */
  silent(minutes: number, to?: Point): Recording;
  /** One position that is simply wrong. */
  wild(at: Point, accuracy?: number): Recording;
}

export interface Ride {
  kmh: number;
  /** What the phone believes it is doing, and whether it knows its speed. */
  says?: Motion;
  knowsSpeed?: boolean;
  /** Seconds between two positions. */
  every?: number;
  /** Metres, as for `rest`. */
  error?: number;
  /** A bus stops every so many metres for so many seconds. */
  stops?: { every: number; seconds: number };
}

const DEGREE_M = 111_195;

/** So many metres east and north of a point. */
export const beside = (at: Point, east: number, north: number): Point => ({
  lat: at.lat + north / DEGREE_M,
  lng: at.lng + east / (DEGREE_M * Math.cos((at.lat * Math.PI) / 180)),
});

export function recording(start: string, home: Point, seed = 1): Recording {
  let state = Math.imul(seed, 2_654_435_761) >>> 0;
  /** Between 0 and 1 (mulberry32). */
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const bell = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

  const fixes: Fix[] = [];
  let now = new Date(start).getTime();
  let here = home;
  let off = { east: 0, north: 0, at: 0 };

  const record = (error: number, motion: Motion, speed: number | null) => {
    const keeps = Math.exp(-(now - off.at) / 120_000);
    const push = (Math.sqrt(1 - keeps ** 2) * error) / 1.5;
    off = { east: off.east * keeps + push * bell(), north: off.north * keeps + push * bell(), at: now };
    const accuracy = error * Math.exp(0.3 * bell());
    fixes.push({ at: new Date(now), ...beside(here, off.east, off.north), accuracy, speed, motion });
  };

  const phone: Recording = {
    fixes,
    get now() {
      return new Date(now);
    },
    rest(minutes, { every = 15 * 60, error = 20, says = 'still' } = {}) {
      const end = now + minutes * 60_000;
      while (now < end) {
        record(error, says, null);
        now = Math.min(end, now + every * 1000 * (0.9 + 0.2 * random()));
      }
      return phone;
    },
    go(to, { kmh, says = 'vehicle', knowsSpeed = true, every = 45, error = 8, stops }) {
      let wait = every * random();
      let sinceStop = 0;
      let standing = 0;
      for (const goal of [to].flat()) {
        const from = here;
        const length = metresBetween(from, goal);
        for (let done = 0; done < length;) {
          const pace = standing > 0 ? 0 : (kmh / 3.6) * (0.7 + 0.6 * random());
          standing = Math.max(0, standing - 1);
          done += pace;
          sinceStop += pace;
          if (stops && sinceStop > stops.every) {
            sinceStop = 0;
            standing = stops.seconds;
          }
          const share = Math.min(1, done / length);
          here = {
            lat: from.lat + (goal.lat - from.lat) * share,
            lng: from.lng + (goal.lng - from.lng) * share,
          };
          now += 1000;
          wait -= 1;
          if (wait > 0) continue;
          wait = every;
          record(error, says, knowsSpeed ? pace : null);
        }
      }
      return phone;
    },
    silent(minutes, to = here) {
      now += minutes * 60_000;
      here = to;
      return phone;
    },
    wild(at, accuracy = 30) {
      fixes.push({ at: new Date(now), ...at, accuracy, speed: null, motion: 'unknown' });
      now += 1000;
      return phone;
    },
  };
  return phone;
}
