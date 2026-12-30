import { metresBetween } from '../../core/geo.ts';
import type { LocPoint, Point } from '../../core/shapes.ts';

/**
 * Turns what a phone recorded into what a day was: stays, the moves between them, and nothing where nothing is known.
 * Without a database and without a clock, so that every kind of day can be tried.
 *
 * Phones are wrong in many ways, and each has its answer here:
 * - They jump by themselves, for a moment or for an hour, because a Wi-Fi network moved house or only a phone mast is
 *   left. Steps nobody can make are dropped (`believable`), and somebody was away only when the phone noticed the way
 *   (`isTrip`).
 * - They tremble and drift while they lie on a table. Everything around one spot is one stay (`gather`).
 * - They hear no satellites in a tunnel. The two ends are joined by a straight line, for as long as `PAUSE`.
 * - They are off, or not everybody may look. Then the day has a gap: nobody is said to have been anywhere. A gap looks
 *   the same whatever its reason, and a silence too short for one is bridged whatever its reason. Otherwise somebody
 *   could read from it that sharing was off for ten minutes, or that there was an SOS they were not told of.
 */

export type Fix = Pick<LocPoint, 'at' | 'lat' | 'lng' | 'accuracy' | 'speed' | 'motion'>;
export type Motion = Fix['motion'];

/** A place the family has named. */
export interface Spot extends Point {
  id: string;
  radiusM: number;
}

export interface Stay extends Point {
  from: Date;
  to: Date;
  placeId: string | null;
}
export interface Move {
  from: Date;
  to: Date;
  distanceM: number;
  motion: Motion;
}
export interface Track {
  /** What is drawn: without tremble, thinned out, and at rest during a stay. */
  line: Fix[];
  stays: Stay[];
  moves: Move[];
}

/** Seconds, like every length of time in this file. */
const MINUTE = 60;
/** After so long without a word nothing is known any more. A phone counts as unreachable after the same time. */
const PAUSE = 45 * MINUTE;
const STAY = 10 * MINUTE;
/** At a place with a name a short stop counts too: a child is brought to school in five minutes. */
const VISIT = 5 * MINUTE;
/** Whoever stands in traffic is not staying there, unless it takes very long. */
const JAM = 25 * MINUTE;
/** How long somebody has to be elsewhere so that we believe it although the phone noticed nothing of the way. */
const UNNOTICED = 60 * MINUTE;

/** Metres. Positions this close to each other are one spot. */
const AROUND = 120;
/** How far somebody has to go so that it is worth telling. */
const AWAY = 200;
/** Places are entered and left a little outside their circle. */
const EDGE = 50;
/** So near to the middle of a spot somebody is there, and how long it takes at most to walk in from its edge. */
const DOOR = { near: 40, within: 4 * MINUTE };
/** Whoever rests moves less than this between the two halves of a visit. */
const REST = 80;
/** What a line may lose when it is thinned out. */
const THIN = 12;

/** Metres per second: the most somebody covers, and what is usual from door to door. Nobody walks as fast as `least`. */
const ON_FOOT = { most: 3, usual: 1.3 };
const BY_VEHICLE = { least: 5, most: 95, usual: 8 };
/** A ride is worth telling however short it is, but this is only a phone that was wrong. */
const RIDE = MINUTE;
/** Faster than anybody gets within a few minutes when the phone noticed no vehicle. */
const SUDDEN = { most: 40, within: 3 * MINUTE };
/** At rest a phone looks up only now and then. This is how much of a way it can miss: a fast ride, door to door. */
const MISSED = { after: 8 * MINUTE, pace: 20 };

/** A position this vague says nothing as long as there is a better one near it in time. */
const VAGUE = { accuracy: 250, near: 15 * MINUTE };
/** How many minutes of positions it takes to believe a step that nobody can make. */
const LEAP = 10;
/** How far to look back for a step that is possible, and for a spot somebody comes back to. */
const LOOK_BACK = { fixes: 150, clusters: 60 };

/**
 * Reads the time between `from` and `to`. Positions from a little before and after help to understand the edges; they
 * are not shown.
 */
export function readTrack(fixes: Fix[], { from, to, spots }: { from: Date; to: Date; spots: Spot[] }): Track {
  const track: Track = { line: [], stays: [], moves: [] };
  for (const stretch of stretches(believable(withoutVague(inOrder(fixes))))) {
    for (const { stay, motion, path } of partsOf(fromDoorToDoor(settle(gather(stretch, spots), spots)))) {
      const shown = cut(path, from, to);
      const [first, last] = [shown[0], shown.at(-1)];
      if (!first || !last) continue;
      if (stay) {
        const { lat, lng } = stay.centre;
        track.stays.push({ from: first.at, to: last.at, lat, lng, placeId: stay.spot?.id ?? null });
      } else {
        const distanceM = Math.round(lengthOf(shown));
        track.moves.push({ from: first.at, to: last.at, distanceM, motion });
      }
      track.line.push(...shown);
    }
  }
  // A move begins and ends where the stays around it do.
  track.line = track.line.filter((fix, i) => fix.at.getTime() !== track.line[i - 1]?.at.getTime());
  return track;
}

// ---- Time and space

const seconds = (a: { at: Date }, b: { at: Date }) => (b.at.getTime() - a.at.getTime()) / 1000;

const DEGREE = 111_195;
const radians = (degrees: number) => (degrees * Math.PI) / 180;
/** Degrees to go east, the short way around, also across the date line. */
const eastward = (a: Point, b: Point) => ((((b.lng - a.lng + 180) % 360) + 360) % 360) - 180;

/** From `a` a share of the way to `b`. */
const onTheWay = (a: Point, b: Point, share: number): Point => ({
  lat: a.lat + (b.lat - a.lat) * share,
  lng: ((a.lng + eastward(a, b) * share + 540) % 360) - 180,
});

/** What somebody has moved for certain, whatever both positions are wrong by. */
const surely = (a: Fix, b: Fix) => Math.max(0, metresBetween(a, b) - a.accuracy - b.accuracy);

const steps = (path: Fix[]) =>
  path.slice(1).flatMap((to, i) => {
    const from = path[i];
    return from ? [{ from, to }] : [];
  });

const lengthOf = (path: Fix[]) => steps(path).reduce((sum, { from, to }) => sum + metresBetween(from, to), 0);

// ---- What can be believed

/** A position and how many minutes it speaks for. At rest a phone looks up four times an hour, on the way every minute. */
type Seen = Fix & { minutes: number };

function inOrder(fixes: Fix[]): Fix[] {
  const sorted = fixes.toSorted((a, b) => a.at.getTime() - b.at.getTime() || a.accuracy - b.accuracy);
  return sorted.filter((fix, i) => fix.at.getTime() !== sorted[i - 1]?.at.getTime());
}

/** The vague ones stay only where there is nothing better. */
function withoutVague(fixes: Fix[]): Fix[] {
  const good = fixes.filter((fix) => fix.accuracy <= VAGUE.accuracy);
  let next = 0;
  return fixes.filter((fix) => {
    if (fix.accuracy <= VAGUE.accuracy) return true;
    while ((good[next]?.at ?? fix.at) < fix.at) next += 1;
    return ![good[next - 1], good[next]].some((one) => one && Math.abs(seconds(one, fix)) < VAGUE.near);
  });
}

/** Half of the time to the positions before and after it. */
function weighed(fixes: Fix[]): Seen[] {
  const apart = (a: Fix | undefined, b: Fix | undefined) =>
    a && b ? Math.min(5, seconds(a, b) / MINUTE) : 0;
  return fixes.map((fix, i) => ({
    ...fix,
    minutes: Math.max(0.05, (apart(fixes[i - 1], fix) + apart(fix, fixes[i + 1])) / 2),
  }));
}

/** Whether anybody can get from one to the other in this time. After a long pause everything is possible. */
function isPossible(a: Fix, b: Fix): boolean {
  const took = seconds(a, b);
  if (took >= PAUSE) return true;
  const rides = [a, b].some(({ motion, speed }) => motion === 'vehicle' || (speed ?? 0) > BY_VEHICLE.usual);
  return surely(a, b) <= took * (rides || took > SUDDEN.within ? BY_VEHICLE.most : SUDDEN.most);
}

/**
 * The best chain of positions in which every step is possible. To go on after an impossible step costs `LEAP`, so a few
 * wild positions are dropped, but not a phone that really is elsewhere, for example another one than before.
 */
function believable(all: Fix[]): Seen[] {
  const fixes = weighed(all);
  /** The worth of the best chain that ends here, the position before in it, and the best end so far. */
  const chain: { worth: number; before: number; bestEnd: number }[] = [];
  const worthOf = (i: number) => chain[i]?.worth ?? 0;
  for (const [i, fix] of fixes.entries()) {
    const best = chain[i - 1]?.bestEnd ?? -1;
    let [worth, before] = worthOf(best) > LEAP ? [worthOf(best) - LEAP, best] : [0, -1];
    for (let j = i - 1; j >= Math.max(0, i - LOOK_BACK.fixes); j -= 1) {
      const other = fixes[j];
      if (!other || worthOf(chain[j]?.bestEnd ?? j) < worth) break;
      if (worthOf(j) >= worth && isPossible(other, fix)) [worth, before] = [worthOf(j), j];
    }
    worth += fix.minutes;
    chain.push({ worth, before, bestEnd: worth >= worthOf(best) ? i : best });
  }

  const kept: Fix[] = [];
  for (let i = chain.at(-1)?.bestEnd ?? -1; i >= 0; i = chain[i]?.before ?? -1) {
    const fix = fixes[i];
    if (fix) kept.push(fix);
  }
  return weighed(kept.toReversed());
}

/** Pieces of time about which something is known without a longer silence. */
function stretches(fixes: Seen[]): Seen[][] {
  const result: Seen[][] = [];
  for (const [i, fix] of fixes.entries()) {
    const before = fixes[i - 1];
    if (before && seconds(before, fix) < PAUSE) result.at(-1)?.push(fix);
    else result.push([fix]);
  }
  return result;
}

// ---- Stays

/** Positions around one spot. */
interface Cluster {
  centre: Point;
  weight: number;
  spot: Spot | null;
  first: Seen;
  last: Seen;
  fixes: Seen[];
  /** How many of them say that they are in a vehicle. */
  riding: number;
}

function spotAt(point: Point, spots: Spot[]): Spot | null {
  const near = spots
    .map((spot) => ({ spot, off: metresBetween(spot, point) }))
    .filter(({ spot, off }) => off <= spot.radiusM)
    .toSorted((a, b) => a.off - b.off);
  return near[0]?.spot ?? null;
}

/** One cluster of all these positions, or none if there are none. */
function clusterOf(fixes: Seen[], spots: Spot[]): Cluster[] {
  const [first] = fixes;
  if (!first) return [];
  const cluster: Cluster = { centre: first, weight: 0, spot: null, first, last: first, fixes: [], riding: 0 };
  return [fixes.reduce((all, fix) => grow(all, fix, spots), cluster)];
}

/** A position pulls the centre by how long it holds and how good it is. */
function grow(cluster: Cluster, fix: Seen, spots: Spot[]): Cluster {
  const weight = fix.minutes / Math.max(10, fix.accuracy) ** 2;
  cluster.weight += weight;
  cluster.centre = onTheWay(cluster.centre, fix, weight / cluster.weight);
  cluster.spot = spotAt(cluster.centre, spots);
  cluster.last = fix;
  cluster.fixes.push(fix);
  if (fix.motion === 'vehicle') cluster.riding += 1;
  return cluster;
}

const belongsTo = ({ centre, spot }: Cluster, fix: Fix) =>
  metresBetween(centre, fix) <= Math.max(AROUND, fix.accuracy) ||
  (spot !== null && metresBetween(spot, fix) <= spot.radiusM + EDGE);

/** Beyond any doubt. */
const isAwayFrom = ({ centre, spot }: Cluster, fix: Fix) =>
  spot
    ? metresBetween(spot, fix) - fix.accuracy > Math.max(AWAY, spot.radiusM + EDGE)
    : metresBetween(centre, fix) - fix.accuracy > AWAY;

const isSameSpot = (a: Cluster, b: Cluster) =>
  a.spot || b.spot ? a.spot === b.spot : metresBetween(a.centre, b.centre) <= AWAY;

/** For long enough to come back to. On the way home everybody passes the same corners again. */
const wasThere = (base: Cluster, back: Fix) =>
  isStay(base) || seconds(base.first, base.last) > seconds(base.last, back);

/** Puts together what lies around one spot, also when only the phone was elsewhere in between. */
function gather(fixes: Seen[], spots: Spot[]): Cluster[] {
  const clusters: Cluster[] = [];
  /** Where to begin to look. What lies before belongs to the time before somebody really went away. */
  let since = 0;
  for (const fix of fixes) {
    for (let i = clusters.length - 2; i >= Math.max(since, clusters.length - LOOK_BACK.clusters); i -= 1) {
      const base = clusters[i];
      if (!base || !belongsTo(base, fix) || !wasThere(base, fix)) continue;
      const between = clusters.slice(i + 1).flatMap((cluster) => cluster.fixes);
      if (isTrip(base, between, fix)) since = i + 1;
      else clusters.length = i + 1;
      break;
    }
    const last = clusters.at(-1);
    if (last && belongsTo(last, fix)) {
      grow(last, fix, spots);
      continue;
    }
    // Whoever arrives walks out of the spot before, so the latest positions may already belong to the new one.
    const before = last?.fixes ?? [];
    const arrived = before.splice(before.findLastIndex((one) => metresBetween(one, fix) > AROUND / 2) + 1);
    if (arrived.length > 0) clusters.splice(-1, 1, ...clusterOf(before, spots));
    clusters.push(...clusterOf([...arrived, fix], spots));
  }
  return clusters;
}

/** The phone itself says that it moves, and not only that its position changes. */
const isMoving = ({ motion, speed }: Fix) =>
  motion === 'walking' || motion === 'vehicle' || (speed ?? 0) >= 1;

/** Whether somebody can have gone this way, judging by what the phone noticed of it. */
const couldGo = (path: Fix[]) =>
  steps(path).every(({ from, to }) => {
    const took = seconds(from, to);
    const rides = [from, to].some((fix) => fix.motion === 'vehicle');
    const pace = Math.max(
      rides ? BY_VEHICLE.most : ON_FOOT.most,
      2 * Math.max(from.speed ?? 0, to.speed ?? 0),
      took >= MISSED.after ? MISSED.pace : 0,
    );
    return surely(from, to) <= took * pace;
  });

/** Whether they lie at `count` spots or more. */
function areSpots(fixes: Fix[], count: number): boolean {
  const found: Fix[] = [];
  for (const fix of fixes) {
    if (found.every((other) => surely(other, fix) > AROUND)) found.push(fix);
    if (found.length === count) return true;
  }
  return false;
}

/**
 * Whether somebody really was away between two positions at the same spot, or only the phone was wrong. A phone jumps out
 * and back at once and thinks nothing of it. A person needs time, and the phone notices the way.
 */
function isTrip(base: Cluster, between: Fix[], back: Fix): boolean {
  const away = between.filter((fix) => isAwayFrom(base, fix));
  const [first, last] = [away[0], away.at(-1)];
  if (!first || !last) return false;
  const lasted = seconds(first, last);
  if (lasted >= STAY && areSpots(away, 3)) return true;
  const wentOut = couldGo([base.last, ...between.slice(0, between.indexOf(first) + 1)]);
  const cameBack = couldGo([...between.slice(between.lastIndexOf(last)), back]);
  if (!wentOut && !cameBack) return false;
  if (away.filter(isMoving).length > 1) return lasted >= STAY || areSpots(away, 2);
  return lasted >= UNNOTICED;
}

const isStay = ({ spot, first, last, fixes, riding }: Cluster): boolean =>
  seconds(first, last) >= (riding > fixes.length / 2 ? JAM : STAY) || (spot !== null && rests(fixes));

/** Whether there is a visit in it. Somebody who only passes by is elsewhere in the second half of these minutes. */
function rests(fixes: Seen[]): boolean {
  const middle = (part: Fix[]) =>
    part.reduce<Point>((centre, fix, i) => onTheWay(centre, fix, 1 / (i + 1)), part[0] ?? { lat: 0, lng: 0 });
  return fixes.some((first, start) => {
    const length = fixes.slice(start).findIndex((fix) => seconds(first, fix) >= VISIT) + 1;
    const half = Math.ceil(length / 2);
    const visit = fixes.slice(start, start + length);
    return length > 0 && metresBetween(middle(visit.slice(0, half)), middle(visit.slice(-half))) <= REST;
  });
}

/** `ways[i]` leads to `stays[i]`. There is one more way, which leads away from the last stay. */
interface Settled {
  stays: Cluster[];
  ways: Seen[][];
}

function settle(clusters: Cluster[], spots: Spot[]): Settled {
  const stays: Cluster[] = [];
  const ways: Seen[][] = [];
  let way: Seen[] = [];
  for (const cluster of clusters) {
    const before = stays.at(-1);
    if (!isStay(cluster)) way.push(...cluster.fixes);
    else if (before && isSameSpot(before, cluster) && !isTrip(before, way, cluster.first)) {
      for (const fix of cluster.fixes) grow(before, fix, spots);
      way = [];
    } else {
      stays.push(cluster);
      ways.push(way);
      way = [];
    }
  }
  ways.push(way);

  const [lead, start, end, tail] = [ways[0], stays[0], stays.at(-1), ways.at(-1)];
  if (!start || !end) {
    // Seen only for a moment, but somewhere.
    const [moment] = clusterOf(way, spots);
    if (!moment || way.some((fix) => isAwayFrom(moment, fix))) return { stays, ways };
    return { stays: [moment], ways: [[], []] };
  }
  // Trembling before the first stay or after the last one is no way either.
  if (lead?.[0] && !leaves(start, lead.toReversed())) {
    start.first = { ...start.first, at: lead[0].at };
    ways[0] = [];
  }
  const latest = tail?.at(-1);
  if (latest && !leaves(end, tail ?? [])) {
    end.last = { ...end.last, at: latest.at };
    ways[ways.length - 1] = [];
  }
  return { stays, ways };
}

/** Whether these positions, the nearest to the stay first, are the beginning of a way or only a phone that is wrong. */
function leaves(stay: Cluster, way: Fix[]): boolean {
  const away = way.filter((fix) => isAwayFrom(stay, fix));
  const [first, ...more] = away;
  if (!first || (more.length === 0 && !isMoving(first))) return false;
  const out = way.slice(0, way.indexOf(first) + 1);
  return first.at > stay.last.at ? couldGo([stay.last, ...out]) : couldGo([...out.toReversed(), stay.first]);
}

// ---- Moves

/** A stay, or a move when `stay` is null. */
interface Part {
  stay: Cluster | null;
  motion: Motion;
  path: Fix[];
}

/** The last steps to the middle of a spot and the first ones out of it belong to the way, not to the stay. */
function fromDoorToDoor({ stays, ways }: Settled): Settled {
  for (const [i, stay] of stays.entries()) {
    const { centre, fixes } = stay;
    const isThere = (fix: Fix) => metresBetween(centre, fix) <= Math.max(DOOR.near, fix.accuracy);
    const [came, left] = [fixes.findIndex(isThere), fixes.findLastIndex(isThere)];
    const [first, last] = [fixes[came], fixes[left]];
    const [way, next] = [ways[i], ways[i + 1]];
    if (!first || !last || !way || !next) continue;
    const isReached = way.length > 0 || i > 0;
    if (isReached && seconds(stay.first, first) <= DOOR.within) {
      way.push(...fixes.slice(0, came));
      stay.first = first;
    }
    const isLeft = next.length > 0 || i < stays.length - 1;
    if (isLeft && seconds(last, stay.last) <= DOOR.within) {
      next.unshift(...fixes.slice(left + 1));
      stay.last = last;
    }
  }
  return { stays, ways };
}

function partsOf({ stays, ways }: Settled): Part[] {
  return ways.flatMap((way, i) => {
    const [before, stay] = [stays[i - 1], stays[i]];
    const path = [
      ...(before ? [{ ...before.last, ...before.centre, at: leftAt(before, way[0] ?? stay?.first) }] : []),
      ...withoutSpikes(way),
      ...(stay ? [{ ...stay.first, ...stay.centre }] : []),
    ];
    const parts: Part[] = pieces(path)
      .filter((piece) => piece.length > 1)
      .flatMap(legsOf)
      .map(({ motion, path: leg }) => ({ stay: null, motion, path: thin(leg) }));
    if (!stay) return parts;
    const end = leftAt(stay, ways[i + 1]?.[0] ?? stays[i + 1]?.first);
    const rest = [stay.first.at, end].map((at) => ({ ...stay.last, ...stay.centre, at }));
    return [...parts, { stay, motion: 'still', path: rest }];
  });
}

/**
 * A phone at rest looks up only every quarter of an hour. So the moment somebody left is worked out backwards from the
 * first position on the way, if that one is near enough to know.
 */
function leftAt({ centre, last }: { centre: Point; last: Fix }, next: Fix | undefined): Date {
  const way = next ? metresBetween(centre, next) : Infinity;
  if (!next || way > 1500) return last.at;
  const pace = Math.max((next.motion === 'vehicle' ? BY_VEHICLE : ON_FOOT).usual, next.speed ?? 0);
  return new Date(Math.max(last.at.getTime(), next.at.getTime() - (way / pace) * 1000));
}

/** Without single positions that lie far off the way and come straight back. */
function withoutSpikes(path: Fix[]): Fix[] {
  const pace = (a: Fix, b: Fix) => metresBetween(a, b) / Math.max(1, seconds(a, b));
  const paces = steps(path)
    .map(({ from, to }) => pace(from, to))
    .toSorted((a, b) => a - b);
  const most = Math.max(4, 3 * (paces[Math.floor(paces.length / 2)] ?? 0));
  const kept: Fix[] = [];
  for (const [i, fix] of path.entries()) {
    const [before, next] = [kept.at(-1), path[i + 1]];
    const isSpike =
      before &&
      next &&
      Math.min(pace(before, fix), pace(fix, next)) > most &&
      metresBetween(before, next) < Math.min(metresBetween(before, fix), metresBetween(fix, next));
    if (!isSpike) kept.push(fix);
  }
  return kept;
}

/** Where the way has a step nobody can make, something is missing. */
function pieces(path: Fix[]): Fix[][] {
  const result: Fix[][] = [path.slice(0, 1)];
  for (const { from, to } of steps(path)) {
    if (isPossible(from, to)) result.at(-1)?.push(to);
    else result.push([to]);
  }
  return result;
}

/** A part of a way, on foot or in a vehicle. The next one begins where it ends. */
interface Leg {
  motion: Motion;
  path: Fix[];
}

/**
 * A way falls apart where somebody changes between walking and riding, but only when both are worth telling. Every ride
 * begins with some steps to it and ends with some from it, and those belong to the ride.
 */
function legsOf(path: Fix[]): Leg[] {
  const legs: Leg[] = [];
  for (const { from, to } of steps(path)) {
    const motion = motionBetween(from, to);
    const leg = legs.at(-1);
    if (leg?.motion === 'unknown') leg.motion = motion;
    if (leg && (motion === leg.motion || motion === 'unknown')) {
      leg.path.push(to);
      continue;
    }
    // Whoever waits for the bus still belongs to the walk.
    const start = { ...from, at: leg ? leftAt({ centre: from, last: from }, to) : from.at };
    if (start.at > from.at) leg?.path.push(start);
    legs.push({ motion, path: [start, to] });
  }
  while (legs.length > 1) {
    const [least] = legs.filter(isBrief).toSorted((a, b) => lasted(a) - lasted(b));
    if (!least) break;
    const at = Math.max(0, legs.indexOf(least) - 1);
    const together = legs.slice(at, legs.indexOf(least) + 2);
    legs.splice(at, together.length, {
      motion: least.motion === 'vehicle' ? 'walking' : 'vehicle',
      path: together.flatMap((leg, i) => (i === 0 ? leg.path : leg.path.slice(1))),
    });
  }
  return legs.map((leg) => (leg.motion === 'unknown' ? { ...leg, motion: motionByPace(leg) } : leg));
}

const lasted = ({ path }: Leg) => steps(path).reduce((sum, { from, to }) => sum + seconds(from, to), 0);

function isBrief(leg: Leg): boolean {
  const [first] = leg.path;
  const isFar = leg.path.some((fix) => first && metresBetween(first, fix) >= AWAY);
  return !isFar || lasted(leg) < (leg.motion === 'vehicle' ? RIDE : VISIT);
}

/** What the phone said about a step, unless the pace knows better. A phone notices a change only after a while. */
function motionBetween(from: Fix, to: Fix): Motion {
  const took = seconds(from, to);
  if (surely(from, to) > took * BY_VEHICLE.least) return 'vehicle';
  const [said, other] = [to.motion, from.motion].filter((one) => one === 'walking' || one === 'vehicle');
  if (!said || !other || said === other) return said ?? 'unknown';
  return metresBetween(from, to) > took * ON_FOOT.most ? 'vehicle' : 'walking';
}

/** For a way about which the phone said nothing. */
function motionByPace(leg: Leg): Motion {
  const pace = lengthOf(thin(leg.path)) / Math.max(1, lasted(leg));
  return pace > BY_VEHICLE.least ? 'vehicle' : pace < 2 ? 'walking' : 'unknown';
}

/** Leaves out what a line does not need (Douglas and Peucker). A corner smaller than the error of the phone is none. */
function thin(path: Fix[]): Fix[] {
  const kept = new Set([0, path.length - 1]);
  const open: [number, number][] = [[0, path.length - 1]];
  for (let range = open.pop(); range; range = open.pop()) {
    const [start, end] = range;
    const [a, b] = [path[start], path[end]];
    let [corner, most] = [-1, 1];
    for (let i = start + 1; i < end; i += 1) {
      const fix = path[i];
      const off = a && b && fix ? offLine(fix, a, b) / Math.max(THIN, fix.accuracy) : 0;
      if (off > most) [corner, most] = [i, off];
    }
    if (corner < 0) continue;
    kept.add(corner);
    open.push([start, corner], [corner, end]);
  }
  return path.filter((_, i) => kept.has(i));
}

/** Metres from a point to the line between two others. */
function offLine(point: Point, a: Point, b: Point): number {
  const flat = (one: Point) => ({
    x: eastward(a, one) * Math.cos(radians(a.lat)) * DEGREE,
    y: (one.lat - a.lat) * DEGREE,
  });
  const [p, end] = [flat(point), flat(b)];
  const length = end.x ** 2 + end.y ** 2;
  const share = length === 0 ? 0 : Math.max(0, Math.min(1, (p.x * end.x + p.y * end.y) / length));
  return Math.hypot(p.x - end.x * share, p.y - end.y * share);
}

/** What lies between two moments. Where the way is cut, the point is worked out. */
function cut(path: Fix[], from: Date, to: Date): Fix[] {
  const [first, last] = [path[0], path.at(-1)];
  if (!first || !last || first.at >= to || (first.at < from && last.at <= from)) return [];
  const at = (moment: Date): Fix[] => {
    const next = path.findIndex((fix) => fix.at > moment);
    const [a, b] = [path[next - 1], path[next]];
    if (!a || !b || a.at.getTime() === moment.getTime()) return [];
    return [{ ...b, ...onTheWay(a, b, seconds(a, { at: moment }) / seconds(a, b)), at: moment }];
  };
  return [...at(from), ...path.filter((fix) => fix.at >= from && fix.at <= to), ...at(to)];
}
