import type { LocPoint, Point } from '../../core/shapes.ts';
import { metresBetween } from '../../core/geo.ts';

/**
 * How far it still is and when somebody will be there. No map service is asked, because then somebody outside would
 * know who in a family goes where. It works without: roads are longer than the straight line by a factor that hardly
 * changes, and everybody is slow where they start and where they arrive and faster in between. How this person gets
 * along today corrects the rest.
 */

export type Fix = Pick<LocPoint, 'at' | 'lat' | 'lng' | 'accuracy' | 'motion' | 'mock'>;

export interface Estimate {
  remainingM: number;
  etaAt: Date;
}

/** What is known between two estimates. */
export interface Course extends Estimate {
  /** When the estimate was made. */
  at: Date;
  /** The expected time before it is held still for the reader, and before rounding. */
  expectedAt: Date;
}

type Curve = readonly (readonly [x: number, y: number])[];

function read(curve: Curve, x: number): number {
  let [fromX, fromY] = curve[0] ?? [0, 0];
  if (x <= fromX) return fromY;
  for (const [toX, toY] of curve) {
    if (x < toX) return fromY + ((x - fromX) / (toX - fromX)) * (toY - fromY);
    [fromX, fromY] = [toX, toY];
  }
  return fromY;
}

/** By how much a way is longer than the straight line, by the length of the line in metres. */
const DETOUR: Curve = [
  [500, 1.4],
  [5_000, 1.35],
  [30_000, 1.25],
  [200_000, 1.2],
];
export const roadMetres = (straight: number): number => straight * read(DETOUR, straight);

/** Metres per second on wheels, stops included, by the distance to the nearer end of the way. */
const RIDE: Curve = [
  [0, 4],
  [2_000, 7],
  [5_000, 10.5],
  [15_000, 20],
  [40_000, 28],
  [100_000, 29],
];
const WALK_SPEED = 1.3;
/** On foot and this far away, somebody is on the way to a bus or a car. */
const TOO_FAR: Curve = [
  [2_000, 0],
  [4_000, 1],
];
/** Whoever has not moved yet, how likely do they take a car or a bus? */
const LIKELY_RIDES: Curve = [
  [1_000, 0],
  [2_500, 1],
];
const WAIT_FOR_BUS_SEC = 5 * 60;
const GET_OUT_SEC = 60;
const GET_READY_SEC = 2 * 60;

/** Faster than this nobody walks, whatever the phone believes. In metres per second. */
const FAST = 3.5;
/** And slower than this they stand. */
const SLOW = 0.5;
/** A position that only trembles has not moved further than this after a minute, however wrong it says it is. */
const TREMBLES_M = 50;
const LOOK_BACK_SEC = 60;
/** Whoever has just been that fast still sits in the same bus when it crawls. For phones that cannot tell. */
const STILL_RIDES_SEC = 120;
const BELIEVABLE_M = 100;
/** Closer together, positions differ more by their error than by the way. */
const APART_SEC = 25;
/** A red light and a bus stop are part of the way. Whoever stands for longer takes a break, which says nothing. */
const BREAK_SEC = 120;
/** What we assume counts as much as this many seconds of what we see, and what we saw fades. */
const ASSUMED_SEC = { ride: 300, walk: 120 };
const FADES_SEC = 4 * 60;
const WAY_FADES_SEC = 2 * 60;
/** A traffic jam here says little about the road this many metres ahead. */
const AHEAD_M = 5_000;

export const isBelievable = (fix: Pick<Fix, 'accuracy' | 'mock'>): boolean =>
  !fix.mock && fix.accuracy <= BELIEVABLE_M;

interface Habit {
  /** Seconds it took, and seconds it usually takes. */
  took: number;
  usual: number;
}

/** `fixes` are the positions since they set off, in order. `lengthM` is how far it was then. */
export function estimate(dest: Point, fixes: Fix[], lengthM: number | null): Estimate | null {
  const good = apart(fixes.filter(isBelievable));
  const here = good.at(-1);
  if (!here) return null;
  const remainingM = roadMetres(metresBetween(here, dest));
  const total = Math.max(lengthM ?? 0, remainingM);
  const usualRide = (togo: number) => read(RIDE, Math.max(0, Math.min(togo, total - togo)));

  const ride: Habit = { took: 0, usual: 0 };
  const walk: Habit = { took: 0, usual: 0 };
  const lately = { ride: 0, walk: 0 };
  let way: 'ride' | 'walk' | null = null;
  let stoodSec = 0;
  let fast: Fix | null = null;
  for (const [i, fix] of good.entries()) {
    const before = good[i - 1];
    if (!before) continue;
    const seconds = secondsFrom(before, fix);
    const metres = metresBetween(before, fix);
    const isFast = metres / seconds > FAST;
    if (isFast) fast = fix;
    const stands = isStanding(good, i);
    if (!stands) {
      const stillRides = fix.motion === 'unknown' && fast && secondsFrom(fast, fix) < STILL_RIDES_SEC;
      way = fix.motion === 'vehicle' || isFast || stillRides ? 'ride' : 'walk';
      stoodSec = 0;
    }
    if (!way) continue;
    const stood = stands ? seconds : Math.max(0, seconds - metres / SLOW);
    const counted = seconds - stood + Math.min(stood, Math.max(0, BREAK_SEC - stoodSec));
    stoodSec += stood;
    const age = secondsFrom(fix, here);
    const weight = 0.5 ** (age / FADES_SEC);
    const togo = roadMetres(metresBetween(fix, dest));
    const habit = way === 'ride' ? ride : walk;
    habit.took += weight * counted;
    habit.usual += (weight * (stands ? 0 : metres)) / (way === 'ride' ? usualRide(togo) : WALK_SPEED);
    lately[way] += counted * 0.5 ** (age / WAY_FADES_SEC);
  }

  const rideSec = (slowness: number) => {
    const step = Math.max(50, remainingM / 60);
    let sec = GET_OUT_SEC;
    for (let ahead = 0; ahead < remainingM; ahead += step) {
      const length = Math.min(step, remainingM - ahead);
      const holds = 0.5 ** (ahead / AHEAD_M);
      sec += (length / usualRide(remainingM - ahead - length / 2)) * (1 + (slowness - 1) * holds);
    }
    return sec;
  };
  const far = read(TOO_FAR, remainingM);
  const walkSec =
    (1 - far) * (remainingM / WALK_SPEED) * slowness(walk, ASSUMED_SEC.walk) +
    far * (WAIT_FOR_BUS_SEC + rideSec(1));
  const moved = lately.ride + lately.walk;
  const rides = moved > 0 ? lately.ride / moved : read(LIKELY_RIDES, remainingM);
  const sec =
    rides * rideSec(slowness(ride, ASSUMED_SEC.ride)) +
    (1 - rides) * walkSec +
    (moved > 0 ? 0 : GET_READY_SEC);
  return { remainingM: Math.round(remainingM), etaAt: new Date(here.at.getTime() + sec * 1000) };
}

const slowness = ({ took, usual }: Habit, assumed: number): number => (took + assumed) / (usual + assumed);
const secondsFrom = (a: Fix, b: Fix): number => (b.at.getTime() - a.at.getTime()) / 1000;

/** Hardly any further than a minute ago. From one position to the next nobody could tell, because every one is wrong. */
function isStanding(fixes: Fix[], index: number): boolean {
  const fix = fixes[index];
  if (!fix || fix.motion === 'still') return true;
  const before = fixes.slice(0, index);
  const base = before.findLast((one) => secondsFrom(one, fix) >= LOOK_BACK_SEC) ?? before[0];
  if (!base) return true;
  const doubt = Math.min(2 * fix.accuracy, TREMBLES_M);
  return metresBetween(base, fix) < Math.max(SLOW * secondsFrom(base, fix), doubt);
}

function apart(fixes: Fix[]): Fix[] {
  const kept: Fix[] = [];
  for (const fix of fixes.toReversed()) {
    const next = kept.at(-1);
    if (!next || next.at.getTime() - fix.at.getTime() >= APART_SEC * 1000) kept.push(fix);
  }
  return kept.toReversed();
}

const SETTLES_SEC = 45;
/** Nobody knows it to the minute, so every time a reader sees is a multiple of this. */
const STEP_MS = 5 * 60_000;
/** The reader sees a new time only when the old one is this far off: seconds, or a share of the time that is left. */
const OFF_SEC = 4 * 60;
const OFF_SHARE = 0.12;

export const roundedTime = (at: Date): Date => new Date(Math.round(at.getTime() / STEP_MS) * STEP_MS);

/** The next estimate, without the reader seeing it tremble. */
export function advance(last: Course | null, { remainingM, etaAt }: Estimate, at: Date): Course {
  if (!last || last.at > at) return { remainingM, etaAt: roundedTime(etaAt), expectedAt: etaAt, at };
  const passed = (at.getTime() - last.at.getTime()) / 1000;
  const gap = etaAt.getTime() - last.expectedAt.getTime();
  const expectedAt = new Date(last.expectedAt.getTime() + gap * (1 - 0.5 ** (passed / SETTLES_SEC)));
  const left = Math.max(0, expectedAt.getTime() - at.getTime()) / 1000;
  const off = Math.abs(expectedAt.getTime() - last.etaAt.getTime()) / 1000;
  const isOff = off > Math.max(OFF_SEC, OFF_SHARE * left);
  return { remainingM, etaAt: isOff ? roundedTime(expectedAt) : last.etaAt, expectedAt, at };
}
