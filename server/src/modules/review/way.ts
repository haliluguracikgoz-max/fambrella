import { metresBetween } from '../../core/geo.ts';
import type { LocPoint, Point } from '../../core/shapes.ts';
import { addDays, localDay, momentOf, plus } from '../../core/time.ts';

/**
 * Where Tom lives his life: between a public library and a street corner in Dublin, five minutes apart on foot. The way
 * follows Pearse Street as OpenStreetMap has it.
 */

export const ZONE = 'Europe/Dublin';
export type Stop = 'home' | 'library';

const WAY: Point[] = [
  { lat: 53.344533, lng: -6.251423 },
  { lat: 53.344476, lng: -6.251131 },
  { lat: 53.344279, lng: -6.250126 },
  { lat: 53.344187, lng: -6.249625 },
  { lat: 53.344108, lng: -6.249276 },
  { lat: 53.344053, lng: -6.248982 },
  { lat: 53.343849, lng: -6.247942 },
  { lat: 53.343606, lng: -6.246696 },
  { lat: 53.343428, lng: -6.245784 },
  { lat: 53.343348, lng: -6.245394 },
];
const LEGS = WAY.slice(1).map((to, i) => ({
  from: WAY[i] ?? to,
  to,
  metres: metresBetween(WAY[i] ?? to, to),
}));
const LENGTH = LEGS.reduce((sum, leg) => sum + leg.metres, 0);

/** At this share of the way from home to the library. */
function spotAt(share: number): Point {
  let left = share * LENGTH;
  for (const { from, to, metres } of LEGS) {
    if (left <= metres) {
      const part = left / metres;
      return { lat: from.lat + (to.lat - from.lat) * part, lng: from.lng + (to.lng - from.lng) * part };
    }
    left -= metres;
  }
  return WAY.at(-1) ?? { lat: 0, lng: 0 };
}

export const SPOTS: Record<Stop, Point> = { home: spotAt(0), library: spotAt(1) };
export const otherThan = (stop: Stop): Stop => (stop === 'home' ? 'library' : 'home');
export const nearest = (point: Point): Stop =>
  metresBetween(point, SPOTS.home) <= metresBetween(point, SPOTS.library) ? 'home' : 'library';

export const WALK_SEC = 300;
const PACE = LENGTH / WALK_SEC;

const point = (at: Date, spot: Point, more: Pick<LocPoint, 'motion' | 'speed' | 'source'>): LocPoint => ({
  at,
  ...spot,
  accuracy: 12,
  heading: null,
  altitude: null,
  mock: false,
  ...more,
});

export const resting = (at: Date, stop: Stop, source: LocPoint['source'] = 'still'): LocPoint =>
  point(at, SPOTS[stop], { motion: 'still', speed: 0, source });

/** On the way to this stop, so many seconds after he set out. */
export const walking = (at: Date, to: Stop, seconds: number): LocPoint => {
  const share = Math.min(1, seconds / WALK_SEC);
  const spot = spotAt(to === 'library' ? share : 1 - share);
  return point(at, spot, { motion: 'walking', speed: PACE, source: 'moving' });
};

/** When he sets out on every day. */
const DAY = [
  { at: '08:50', to: 'library' },
  { at: '17:10', to: 'home' },
] as const;

/** The ways he has made until now, oldest first. One he would be on right now he has not begun. */
function waysUntil(now: Date): { start: Date; to: Stop }[] {
  const today = localDay(now, ZONE);
  return [-3, -2, -1, 0]
    .flatMap((ago) => DAY.map(({ at, to }) => ({ start: momentOf(addDays(today, ago), at, ZONE), to })))
    .filter(({ start }) => plus(start, `${WALK_SEC}s`) < now);
}

/** What his phone has recorded since `from`: at rest every quarter of an hour, on the way every 45 seconds. */
export function pastDays(from: Date, now: Date): LocPoint[] {
  const ways = waysUntil(now);
  const points: LocPoint[] = [];
  const restsAt = (at: Date): Stop => ways.findLast(({ start }) => start <= at)?.to ?? 'home';
  const rest = (since: Date, until: Date, stop: Stop) => {
    for (let at = since; at < until; at = plus(at, '15m')) points.push(resting(at, stop));
  };
  let at = from;
  for (const { start, to } of ways.filter((way) => way.start > from)) {
    rest(at, start, restsAt(at));
    for (let sec = 45; sec < WALK_SEC; sec += 45) points.push(walking(plus(start, `${sec}s`), to, sec));
    at = plus(start, `${WALK_SEC}s`);
  }
  rest(at, now, restsAt(at));
  points.push(resting(now, restsAt(now)));
  return points;
}
