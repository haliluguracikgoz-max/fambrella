import { describe, expect, test } from 'vitest';
import { lasts, moved, record, type Leg, type Recorder } from '../places/testing/tracks.ts';
import { advance, estimate, roadMetres, type Course } from './eta.ts';

const START = { lat: 40.98, lng: 29.02 };
const AT = new Date('2027-03-01T09:00:00Z');
const MINUTE = 60_000;
type Spot = [east: number, north: number];
type Way = {
  speed: number;
  motion: 'walking' | 'vehicle';
  block: number;
  stop?: { every: number; sec: number };
};

/** Along streets, which turn at every corner, so the way is longer than the line. */
function streets(from: Spot, to: Spot, { speed, motion, block, stop }: Way): Leg[] {
  const [east, north] = [to[0] - from[0], to[1] - from[1]];
  const corners = Math.max(1, Math.round(Math.hypot(east, north) / block));
  const legs: Leg[] = [];
  let since = 0;
  for (let i = 1; i <= corners; i += 1) {
    const [x, y] = [from[0] + (east * i) / corners, from[1] + (north * i) / corners];
    legs.push({ to: [x, y - north / corners], speed, motion }, { to: [x, y], speed, motion });
    since += (Math.abs(east) + Math.abs(north)) / corners;
    if (stop && since > stop.every) {
      legs.push({ wait: stop.sec, motion });
      since = 0;
    }
  }
  return legs;
}

const foot = (speed = 1.25): Way => ({ speed, motion: 'walking', block: 120 });
const city: Way = { speed: 8, motion: 'vehicle', block: 300, stop: { every: 600, sec: 25 } };
const bus: Way = { speed: 8.5, motion: 'vehicle', block: 400, stop: { every: 700, sec: 35 } };
const motorway = (speed: number): Way => ({ speed, motion: 'vehicle', block: 20_000 });

interface Trip {
  legs: Leg[];
  end: Spot;
}
const TRIPS: Record<string, Trip> = {
  'home on foot': { legs: streets([0, 0], [1000, 1000], foot()), end: [1000, 1000] },
  'a child on foot': { legs: streets([0, 0], [600, 500], foot(0.95)), end: [600, 500] },
  'the school bus': {
    legs: [
      ...streets([0, 0], [150, 60], foot()),
      { wait: 240, motion: 'still' },
      ...streets([150, 60], [5000, 3000], bus),
      ...streets([5000, 3000], [5100, 3100], foot()),
    ],
    end: [5100, 3100],
  },
  'by car across the city': {
    legs: [
      ...streets([0, 0], [2500, 1000], city),
      ...streets([2500, 1000], [13_000, 7000], motorway(20)),
      ...streets([13_000, 7000], [15_000, 9000], city),
    ],
    end: [15_000, 9000],
  },
  'to grandmother in the next city': {
    legs: [
      ...streets([0, 0], [4000, 2000], city),
      ...streets([4000, 2000], [90_000, 30_000], motorway(28)),
      ...streets([90_000, 30_000], [93_000, 32_000], city),
    ],
    end: [93_000, 32_000],
  },
  'with a stop at the baker': {
    legs: [
      ...streets([0, 0], [3000, 1500], city),
      { wait: 600, motion: 'still' },
      ...streets([3000, 1500], [6000, 3000], city),
    ],
    end: [6000, 3000],
  },
};
const PHONES: Record<string, Partial<Recorder>> = {
  'that is watched': { liveSec: 30 },
  'with an open map': { liveSec: 5 },
  'as usual': {},
  'that does not know how it moves': { liveSec: 30, blind: true },
  'between high houses': { liveSec: 30, accuracy: 35 },
};

interface Moment {
  minute: number;
  /** Minutes that are left, as shown and really. */
  shown: number;
  real: number;
  course: Course;
}

function follow({ legs, end }: Trip, phone: Partial<Recorder>, seed: number): Moment[] {
  const dest = moved(START, ...end);
  const fixes = record(legs, { start: START, at: AT, seed, ...phone });
  const arrival = AT.getTime() + lasts(legs) * 1000;
  let course: Course | null = null;
  let length: number | null = null;
  return fixes.flatMap((fix, i) => {
    const now = estimate(dest, fixes.slice(0, i + 1), length);
    if (!now) return [];
    length ??= now.remainingM;
    course = advance(course, now, fix.at);
    return {
      minute: (fix.at.getTime() - AT.getTime()) / MINUTE,
      shown: (course.etaAt.getTime() - fix.at.getTime()) / MINUTE,
      real: (arrival - fix.at.getTime()) / MINUTE,
      course,
    };
  });
}

describe('the expected time', () => {
  for (const [name, trip] of Object.entries(TRIPS)) {
    for (const [kind, phone] of Object.entries(PHONES)) {
      test(`${name}, a phone ${kind}`, () => {
        for (const seed of [1, 2, 3]) {
          const moments = follow(trip, phone, seed);
          for (const { minute, shown, real, course } of moments) {
            expect(course.etaAt.getTime() % (5 * MINUTE)).toBe(0);
            if (minute < 8 || real <= 0) continue;
            // Nobody can foresee a fast ring road or a stop at the baker. But near the end it is right.
            const allowed = real > 8 ? Math.max(8, 0.35 * real) : 5;
            expect(Math.abs(shown - real)).toBeLessThan(allowed);
          }
          // Nobody watches it tremble: it hardly ever changes, and then by little.
          const steps = moments.slice(1).flatMap(({ course, minute }, i) => {
            const before = moments[i]?.course ?? course;
            const minutes = Math.abs(course.etaAt.getTime() - before.etaAt.getTime()) / MINUTE;
            return minutes > 0 ? { minute, minutes } : [];
          });
          expect(steps.length).toBeLessThanOrEqual(3);
          for (const { minute, minutes } of steps) if (minute > 8) expect(minutes).toBeLessThanOrEqual(10);
        }
      });
    }
  }

  test('without a move yet: near by on foot, further away on wheels', () => {
    const here = record([{ wait: 60, motion: 'still' }], { start: START, at: AT, accuracy: 5 });
    const minutes = (metres: number) => {
      const found = estimate(moved(START, metres, 0), here, null);
      return ((found?.etaAt.getTime() ?? 0) - AT.getTime()) / MINUTE;
    };
    expect(minutes(500)).toBeGreaterThan(8);
    expect(minutes(500)).toBeLessThan(15);
    expect(minutes(10_000)).toBeGreaterThan(20);
    expect(minutes(10_000)).toBeLessThan(45);
    expect(minutes(300_000)).toBeGreaterThan(3 * 60);
    expect(minutes(300_000)).toBeLessThan(6 * 60);
  });

  test('moves on with the clock while somebody takes a break', () => {
    const legs: Leg[] = [
      ...streets([0, 0], [3000, 1500], city),
      { wait: 1800, motion: 'still' },
      ...streets([3000, 1500], [6000, 3000], city),
    ];
    const moments = follow({ legs, end: [6000, 3000] }, { liveSec: 30 }, 1);
    // A new time every now and then, always about as far away.
    const during = moments.filter(({ minute }) => minute > 18 && minute < 34).map(({ shown }) => shown);
    expect(Math.max(...during) - Math.min(...during)).toBeLessThan(8);
  });

  test('positions that are made up or worth nothing do not count', () => {
    const dest = moved(START, 5000, 0);
    const fix = { ...moved(START, 1000, 0), at: AT, accuracy: 10, motion: 'vehicle' as const, mock: false };
    expect(estimate(dest, [], null)).toBeNull();
    expect(estimate(dest, [{ ...fix, mock: true }], null)).toBeNull();
    expect(estimate(dest, [{ ...fix, accuracy: 900 }], null)).toBeNull();
    const good = estimate(dest, [fix], null);
    const later = { ...fix, ...dest, at: new Date(AT.getTime() + 30_000) };
    expect(estimate(dest, [fix, { ...later, mock: true }], null)).toEqual(good);
  });

  test('one position far off changes little', () => {
    const { legs, end } = TRIPS['the school bus'] ?? { legs: [], end: [0, 0] };
    const dest = moved(START, ...end);
    const fixes = record(legs, { start: START, at: AT, liveSec: 30 }).slice(0, 30);
    let course: Course | null = null;
    for (const [i, fix] of fixes.entries()) {
      const now = estimate(dest, fixes.slice(0, i + 1), null);
      if (now) course = advance(course, now, fix.at);
    }
    const last = fixes.at(-1);
    if (!course || !last) throw new Error('nothing recorded');
    const jump = {
      ...last,
      ...moved(last, -2500, 0),
      at: new Date(last.at.getTime() + 30_000),
      accuracy: 60,
    };
    const after = estimate(dest, [...fixes, jump], null);
    if (!after) throw new Error('no estimate');
    const next = advance(course, after, jump.at);
    expect(next.etaAt).toEqual(course.etaAt);
    expect(Math.abs(next.expectedAt.getTime() - course.expectedAt.getTime())).toBeLessThan(3 * MINUTE);
  });
});

test('roads are longer than the line, less so over long distances', () => {
  expect(roadMetres(500)).toBeCloseTo(700);
  expect(roadMetres(5000)).toBeCloseTo(6750);
  expect(roadMetres(100_000)).toBeGreaterThan(120_000);
  expect(roadMetres(100_000)).toBeLessThan(125_000);
});
