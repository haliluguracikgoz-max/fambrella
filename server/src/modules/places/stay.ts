import type { LocPoint, Point } from '../../core/shapes.ts';
import { earlier, ms, plus, type Duration } from '../../core/time.ts';
import { metresBetween } from './geo.ts';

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
export type Fix = Pick<LocPoint, 'at' | 'lat' | 'lng' | 'accuracy' | 'speed' | 'motion' | 'mock'>;

/** How somebody moves, as far as it matters for the question whether they stay. */
export const PACES = ['still', 'on_foot', 'driving', 'unknown'] as const;
export type Pace = (typeof PACES)[number];

/** One time at a place, from the first sign inside. Closed when `leftAt` is set. */
export interface Stay {
  enteredAt: Date;
  /** Null as long as it could be somebody who only passes by. */
  confirmedAt: Date | null;
  leftAt: Date | null;
  /** The latest sign of being here. */
  insideAt: Date;
  pace: Pace;
  /** Where and since when they have hardly moved. */
  restAt: Date;
  restLat: number;
  restLng: number;
  /** The first sign of having left since `insideAt`, and what all of them weigh together. */
  outsideAt: Date | null;
  outsideWeight: number;
}

/** What one position says about a place. Null: nothing. */
export type Side = 'inside' | 'edge' | 'outside' | 'far';

/** Worse than this, a position comes from masts or old Wi-Fi data. */
const BELIEVABLE_M = 100;
/** Around the circle is a strip that is neither here nor gone. */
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

export function paceOf({ motion, speed }: Pick<Fix, 'motion' | 'speed'>): Pace {
  if (speed !== null && speed > FAST) return 'driving';
  switch (motion) {
    case 'still':
      return 'still';
    case 'walking':
      return 'on_foot';
    // Somebody who runs or cycles past has not arrived. They stop or walk when they have.
    case 'running':
    case 'cycling':
    case 'vehicle':
      return 'driving';
    case 'unknown':
      return 'unknown';
  }
}

/** Whoever comes on foot is there after a moment. A vehicle has to stand for longer than any bus stop or red light. */
const PATIENCE: Record<Pace, { since: 'enteredAt' | 'restAt'; for: Duration }> = {
  still: { since: 'restAt', for: '30s' },
  on_foot: { since: 'enteredAt', for: '45s' },
  unknown: { since: 'restAt', for: '90s' },
  driving: { since: 'restAt', for: '150s' },
};
/** Within this, somebody has not moved. */
const REST_M = 60;

/** From when on a stay that is not confirmed yet counts as an arrival. */
export function settlesAt(stay: Stay): Date {
  const patience = PATIENCE[stay.pace];
  return plus(stay[patience.since], patience.for);
}

function enter(at: Date, point: Point, pace: Pace): Stay {
  return {
    enteredAt: at,
    confirmedAt: null,
    leftAt: null,
    insideAt: at,
    pace,
    restAt: at,
    restLat: point.lat,
    restLng: point.lng,
    outsideAt: null,
    outsideWeight: 0,
  };
}

function remain(stay: Stay, fix: Fix): Stay {
  const pace = paceOf(fix);
  const distance = metresBetween({ lat: stay.restLat, lng: stay.restLng }, fix);
  const hasMoved = distance > (pace === 'driving' ? REST_M / 2 : Math.max(REST_M, fix.accuracy));
  const next: Stay = {
    ...stay,
    insideAt: fix.at,
    pace,
    ...(hasMoved && { restAt: fix.at, restLat: fix.lat, restLng: fix.lng }),
    outsideAt: null,
    outsideWeight: 0,
  };
  return next.confirmedAt || settlesAt(next) > fix.at ? next : { ...next, confirmedAt: fix.at };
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

/** The stay after one more position. The positions must come in order of time. */
export function follow(circle: Circle, stay: Stay | null, fix: Fix): Stay | null {
  const side = sideOf(circle, fix);
  if (side === null) return stay;
  if (!stay || stay.leftAt) return side === 'inside' ? enter(fix.at, fix, paceOf(fix)) : stay;
  if (side === 'inside') return remain(stay, fix);
  if (stay.confirmedAt) {
    return side === 'edge' ? { ...stay, outsideAt: null, outsideWeight: 0 } : depart(stay, fix, side);
  }
  // Not confirmed: at the edge it stays open but in doubt, beyond it they only passed by.
  return side === 'edge'
    ? { ...stay, outsideAt: fix.at, outsideWeight: 1 }
    : { ...stay, outsideAt: fix.at, leftAt: fix.at };
}

/**
 * The stay after a while in which nothing was heard. A phone that can be reached would have said that it moves on. One
 * that cannot be reached says nothing, but whoever came on foot is most likely inside, behind thick walls.
 */
export function settle(stay: Stay, now: Date, isConnected: boolean): Stay {
  if (stay.confirmedAt || stay.leftAt || stay.outsideAt || settlesAt(stay) > now) return stay;
  const cameOnFoot = stay.pace === 'still' || stay.pace === 'on_foot';
  return isConnected || cameOnFoot ? { ...stay, confirmedAt: now } : stay;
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
export function cross(circle: Circle, stay: Stay | null, { kind, at, point }: Crossing): Stay | null {
  const side = point && sideOf(circle, point);
  const isGone = side === 'outside' || side === 'far';
  const isOpen = stay !== null && stay.leftAt === null;

  if (kind === 'enter') {
    if (isGone || isOpen || (stay?.leftAt && stay.leftAt >= at)) return stay;
    return enter(at, point ?? circle, point ? paceOf(point) : 'unknown');
  }
  if (!isOpen) {
    // Remembered, because the "enter" that belongs to it may still be on its way.
    return stay?.leftAt && stay.leftAt >= at ? stay : { ...enter(at, circle, 'unknown'), leftAt: at };
  }
  if (side === 'inside' || at < stay.enteredAt || at < stay.insideAt) return stay;
  const outsideAt = earlier(stay.outsideAt ?? at, at);
  const outsideWeight = stay.outsideWeight + 2;
  const left = !stay.confirmedAt || isGone || outsideWeight >= ENOUGH;
  return { ...stay, outsideAt, outsideWeight, leftAt: left ? outsideAt : null };
}
