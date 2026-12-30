import { metresBetween } from '../../core/geo.ts';
import type { LocPoint, Point } from '../../core/shapes.ts';
import { earlier, later, ms, plus, type Duration } from '../../core/time.ts';
import type { Pace } from '../../db/schema/places.ts';

/**
 * Whether somebody is at a place. Without a database and a clock, so that every case can be tried with a track.
 *
 * A phone that moves reports about every 45 s or 75 m, says once more where it came to rest and is then quiet for a
 * quarter of an hour. Every position is wrong by its accuracy and now and then by far more. So:
 *
 * - **Arriving is being inside and staying.** A bus that drives past the school is inside as well.
 * - **Leaving is a clear distance, or two signs in a row.** "Left home" at three in the morning, because a phone on a
 *   night table took its position from a mast, is worse than a departure that is told a minute later.
 */

export interface Circle extends Point {
  radiusM: number;
}
export type Fix = Pick<LocPoint, 'at' | 'lat' | 'lng' | 'accuracy' | 'speed' | 'motion' | 'source' | 'mock'>;

/** One time at a place, from the first sign inside. Closed when `leftAt` is set. */
export interface Stay {
  enteredAt: Date;
  /** Null as long as it could be somebody who only passes by. */
  confirmedAt: Date | null;
  leftAt: Date | null;
  /** When they were last seen elsewhere before. Null: they were already here when we looked, which is no arrival. */
  awayAt: Date | null;
  /** The latest sign of being here. */
  insideAt: Date;
  pace: Pace;
  /** Since when they have hardly moved. */
  restAt: Date;
  /** The first sign of having left since `insideAt`, and what all of them weigh together. */
  outsideAt: Date | null;
  outsideWeight: number;
}

/** What one position says about a place. Null: nothing. */
export type Side = 'inside' | 'edge' | 'outside' | 'far';

/** Worse than this, a position comes from masts or old Wi-Fi data. */
const BELIEVABLE_M = 100;
/** Around the circle is a strip where whoever was here still is, and whoever was not is not yet. */
const EDGE_M = 25;
/** Beyond the circle by this much, one position is enough. */
const FAR_M = 100;

export function sideOf(circle: Circle, fix: Fix): Side | null {
  if (fix.mock) return null;
  const beyond = metresBetween(circle, fix) - circle.radiusM;
  const error = fix.accuracy;
  if (error > BELIEVABLE_M) {
    if (beyond + error <= 0) return 'inside';
    return beyond > 5 * error ? 'outside' : null;
  }
  if (beyond <= 0) return 'inside';
  if (beyond <= Math.max(EDGE_M, error)) return 'edge';
  return beyond > Math.max(FAR_M, 2 * error) ? 'far' : 'outside';
}

/** Nobody walks this fast, whatever the phone believes. In metres per second. */
const FAST = 3.5;

/** A phone that lies still may lie in a bus at a red light: it depends on how it came. */
function paceOf({ motion, speed }: Fix, before: Pace | null): Pace {
  if (motion === 'vehicle' || (speed !== null && speed > FAST)) return 'driving';
  if (motion === 'still') return before === 'driving' || before === 'parked' ? 'parked' : 'still';
  return motion === 'unknown' ? 'unknown' : 'on_foot';
}

/** How long somebody has to be at the same spot. In a vehicle longer than a bus stop or a red light lasts. */
const PATIENCE: Record<Pace, Duration> = {
  still: '60s',
  on_foot: '100s',
  unknown: '100s',
  parked: '120s',
  driving: '120s',
};
/** The same spot is this large. */
const SPOT_M = 60;
/** On its way, a phone says `still` once it has been at one spot for this long. It measures more than it tells. */
const STANDS = '75s';

/** Since when somebody has been at the spot where they are now. */
function restsSince(fix: Fix, before: Fix[]): Date {
  let since = fix.motion === 'still' && fix.source === 'moving' ? plus(fix.at, `-${STANDS}`) : fix.at;
  for (const other of before.toReversed()) {
    if (other.mock || other.accuracy > BELIEVABLE_M) continue;
    if (metresBetween(other, fix) > Math.max(SPOT_M, fix.accuracy)) break;
    since = earlier(since, other.at);
  }
  return since;
}

/** Metres per second. Whoever needs longer to cross is not crossing: children who run about have arrived as well. */
const SLOWEST = 1;

/** Since when they have been here for longer than somebody who passes by. */
function stayedAt(circle: Circle, stay: Stay): Date {
  const across = 2 * (circle.radiusM + 2 * EDGE_M);
  const crossed = new Date(stay.enteredAt.getTime() + (across / SLOWEST) * 1000);
  return earlier(plus(stay.restAt, PATIENCE[stay.pace]), crossed);
}

/**
 * After this long without a word nobody is moving any more. A phone that has just said that it stands goes on measuring
 * every 15 s: 50 s are three more looks and a moment for the message. With two, whoever waits for 100 s at a red light
 * beside their home would often be told to have come home, and a trip that leads there would be over.
 */
function silenceAfter({ pace, restAt, insideAt }: Stay): Duration {
  const lies = pace === 'still' || pace === 'parked';
  return lies && plus(restAt, STANDS) <= insideAt ? '50s' : '60s';
}

/**
 * When a stay that is not confirmed yet counts as an arrival, if nothing more is heard. With `now`, when that was heard
 * only now: the clock of a phone may run behind, and its message may have taken a while.
 */
export const settlesAt = (circle: Circle, stay: Stay, now = stay.insideAt): Date =>
  later(stayedAt(circle, stay), plus(later(stay.insideAt, now), silenceAfter(stay)));

/** Older than this, a position says nothing about how somebody came here. */
const JUST_NOW = ms('5m');

function enter(circle: Circle, last: Stay | null, sign: Fix | Pick<Fix, 'at'>, before: Fix[]): Stay {
  const fix = 'lat' in sign ? sign : null;
  const previous = before.at(-1);
  const cameBy =
    previous && sign.at.getTime() - previous.at.getTime() < JUST_NOW ? paceOf(previous, null) : null;
  // A stay that was ended without a sign of being elsewhere, because nobody could see them any more, says nothing. Nor
  // does one that ended only after this sign.
  const left = last?.outsideAt && last.leftAt && last.leftAt <= sign.at ? last.leftAt : null;
  const away = lastAway(circle, before);
  return {
    enteredAt: sign.at,
    confirmedAt: null,
    leftAt: null,
    awayAt: left && away ? later(left, away) : (left ?? away),
    insideAt: sign.at,
    pace: fix ? paceOf(fix, cameBy) : 'unknown',
    restAt: fix ? restsSince(fix, before) : sign.at,
    outsideAt: null,
    outsideWeight: 0,
  };
}

/** When somebody was last seen elsewhere, if they were not seen here since. */
export function lastAway(circle: Circle, before: Fix[]): Date | null {
  for (const fix of before.toReversed()) {
    const side = sideOf(circle, fix);
    if (side === 'inside') return null;
    if (side === 'outside' || side === 'far') return fix.at;
  }
  return null;
}

function remain(circle: Circle, stay: Stay, fix: Fix, before: Fix[]): Stay {
  const next: Stay = { ...stay, insideAt: fix.at, outsideAt: null, outsideWeight: 0 };
  if (stay.confirmedAt) return next;
  next.pace = paceOf(fix, stay.pace);
  next.restAt = restsSince(fix, before);
  if (stayedAt(circle, next) <= fix.at) next.confirmedAt = fix.at;
  return next;
}

/** After this long without a word anything can have happened, also to a phone that lies still now. */
const OUT_OF_TOUCH = ms('40m');
/** Two positions within a few seconds share the same error. */
const IN_A_ROW = ms('20s');
const ENOUGH = 3;

function depart(stay: Stay, fix: Fix, side: 'outside' | 'far'): Stay {
  // A phone that has not moved cannot have left, only its position can have jumped. It takes three of those.
  const lies = fix.motion === 'still' && fix.at.getTime() - stay.insideAt.getTime() < OUT_OF_TOUCH;
  const outsideAt = stay.outsideAt ?? fix.at;
  const outsideWeight = stay.outsideWeight + (lies ? 1 : 2);
  const inARow = outsideWeight >= ENOUGH && fix.at.getTime() - outsideAt.getTime() >= IN_A_ROW;
  const left = inARow || (side === 'far' && !lies);
  return { ...stay, outsideAt, outsideWeight, leftAt: left ? outsideAt : null };
}

/** Only while somebody comes in, `follow` has to know the positions before. */
export const isComing = (circle: Circle, stay: Stay | null, fix: Fix): boolean =>
  !stay || stay.leftAt ? sideOf(circle, fix) === 'inside' : !stay.confirmedAt;

/** The stay after one more position. They must come in order of time; `before` holds the earlier ones, in order too. */
export function follow(circle: Circle, stay: Stay | null, fix: Fix, before: Fix[]): Stay | null {
  const side = sideOf(circle, fix);
  // From the time of a stay that is over: it came late and says nothing new.
  if (stay?.leftAt && stay.enteredAt <= fix.at && fix.at <= stay.leftAt) return stay;
  if (!stay || stay.leftAt) return side === 'inside' ? enter(circle, stay, fix, before) : stay;
  const now = settle(circle, stay, fix.at, false);
  if (side === null) return now;
  if (side === 'inside' || side === 'edge') return remain(circle, now, fix, before);
  // Not confirmed: then they only passed by.
  return now.confirmedAt ? depart(now, fix, side) : { ...now, outsideAt: fix.at, leftAt: fix.at };
}

/**
 * The stay after a while in which nothing was heard. A phone says where it came to rest and is then quiet, and whoever
 * walks in and is not heard any more is behind thick walls. But somebody who drives may just be in a tunnel.
 */
export function settle(circle: Circle, stay: Stay, now: Date, isConnected: boolean): Stay {
  const at = settlesAt(circle, stay);
  if (stay.confirmedAt || stay.leftAt || stay.outsideAt || at > now) return stay;
  const isQuietHere = stay.pace === 'unknown' ? isConnected : stay.pace !== 'driving';
  return isQuietHere ? { ...stay, confirmedAt: at } : stay;
}

/** The phone's own system saw somebody cross the circle, with a fresh position if it had one. */
export interface Crossing {
  kind: 'enter' | 'exit';
  at: Date;
  point: Fix | null;
}

/**
 * The stay after such a message. They come late, twice and in the wrong order, and they can be wrong, so they are one
 * sign among others: they open a stay that still has to be confirmed, and end one only together with a position.
 */
export function cross(circle: Circle, stay: Stay | null, crossing: Crossing, before: Fix[]): Stay | null {
  const { kind, at, point } = crossing;
  const side = point && sideOf(circle, point);
  const isGone = side === 'outside' || side === 'far';
  const isOpen = stay !== null && stay.leftAt === null;

  if (kind === 'enter') {
    if (isGone || isOpen || (stay?.leftAt && stay.leftAt >= at)) return stay;
    return enter(circle, stay, point ? { ...point, at } : { at }, before);
  }
  if (!isOpen) {
    // Remembered, because the "enter" that belongs to it may still be on its way.
    if (stay?.leftAt && stay.leftAt >= at) return stay;
    return { ...enter(circle, stay, { at }, before), outsideAt: at, leftAt: at };
  }
  if (side === 'inside' || at < stay.insideAt) return stay;
  const outsideAt = stay.outsideAt ? earlier(stay.outsideAt, at) : at;
  const outsideWeight = stay.outsideWeight + 2;
  const left = isGone || (stay.confirmedAt !== null && outsideWeight >= ENOUGH);
  return { ...stay, outsideAt, outsideWeight, leftAt: left ? outsideAt : null };
}

/** The earlier positions that `follow` needs when only a few new ones are looked at. */
const RECENT = 10;

/**
 * Whether somebody is at a place that did not exist when these positions came in. Their stay is not an arrival, because
 * nobody could have asked to hear of it.
 */
export function lookBack(circle: Circle, fixes: Fix[]): Stay | null {
  let stay: Stay | null = null;
  for (const [i, fix] of fixes.entries())
    stay = follow(circle, stay, fix, fixes.slice(Math.max(0, i - RECENT), i));
  return stay && !stay.leftAt ? { ...stay, awayAt: null } : null;
}

/** The first stay that was more than passing by, or else one that may still become it. */
export function firstStay(circle: Circle, fixes: Fix[]): Stay | null {
  let stay: Stay | null = null;
  for (const [i, fix] of fixes.entries()) {
    stay = follow(circle, stay, fix, fixes.slice(Math.max(0, i - RECENT), i));
    if (stay?.confirmedAt) return stay;
  }
  return stay && !stay.leftAt ? stay : null;
}
