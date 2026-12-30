import type { LocPoint, Point } from '../../core/shapes.ts';

/**
 * Turns what a phone recorded into what a day was: stays, the moves between them, and nothing where nothing is known.
 * Without a database and without a clock, so that every kind of day can be tried.
 *
 * Phones are wrong in many ways, and each has its answer here:
 * - They jump by themselves, for a moment or for an hour, because a Wi-Fi network moved house or only a phone mast is
 *   left. Steps nobody can make are dropped (`believable`), and somebody has left a place only when there is a sign
 *   of travelling (`isTrip`).
 * - They tremble and drift while they lie on a table. Everything around one spot is one stay (`gather`).
 * - They hear no satellites in a tunnel. The two ends are joined by a straight line, for as long as `PAUSE`.
 * - They are off, or nobody was allowed to look. Then the day has a gap: nobody is said to have been anywhere.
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

export interface Reading {
  /** What to show. Positions from a little before and after help to understand the edges and are not shown. */
  from: Date;
  to: Date;
  spots?: Spot[];
  /** When looking was interrupted. No stay and no move reaches across one of these moments. */
  breaks?: Date[];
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

/** Metres. Positions this close to each other are one spot. */
const AROUND = 120;
/** How far somebody has to go so that it is worth telling. */
const AWAY = 200;
/** Places are entered and left a little outside their circle. */
const EDGE = 50;
/** Whoever rests moves less than this during a visit. */
const REST = 50;
/** What a line may lose when it is thinned out. */
const THIN = 12;

/** Metres per second: the most a phone covers that says it moves like this, and what is usual. */
const PACE: Record<Motion, { most: number; usual: number }> = {
  still: { most: 3, usual: 1.3 },
  unknown: { most: 3, usual: 1.3 },
  walking: { most: 3, usual: 1.3 },
  running: { most: 7, usual: 2.7 },
  cycling: { most: 15, usual: 4.5 },
  vehicle: { most: 95, usual: 8 },
};
/** Faster than any train, and faster than anybody gets within minutes without a sign of a vehicle. */
const FASTEST = { ever: 95, unnoticed: 40 };
/** A phone at rest looks up only now and then, so a ride may go unnoticed. This is a fast one, door to door. */
const RIDE = { takes: 8 * MINUTE, pace: 20 };

/** A position this vague says nothing as long as there is a better one near it in time. */
const VAGUE = { accuracy: 250, near: 15 * MINUTE };
/** How many minutes of positions it takes to believe a step that nobody can make. */
const LEAP = 10;
const LOOK_BACK = { fixes: 150, clusters: 60 };

const seconds = (a: { at: Date }, b: { at: Date }) => (b.at.getTime() - a.at.getTime()) / 1000;

const radians = (degrees: number) => (degrees * Math.PI) / 180;
/** Straight over the ground. */
export function metresBetween(a: Point, b: Point): number {
  const half = (from: number, to: number) => Math.sin(radians(to - from) / 2) ** 2;
  const chord =
    half(a.lat, b.lat) + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * half(a.lng, b.lng);
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(chord)));
}

/** From `a` a share of the way to `b`, also across the date line. */
function onTheWay(a: Point, b: Point, share: number): Point {
  const east = ((b.lng - a.lng + 540) % 360) - 180;
  return { lat: a.lat + (b.lat - a.lat) * share, lng: ((a.lng + east * share + 540) % 360) - 180 };
}

export function readTrack(fixes: Fix[], { from, to, spots = [], breaks = [] }: Reading): Track {
  const track: Track = { line: [], stays: [], moves: [] };
  for (const stretch of stretches(believable(clear(inOrder(fixes))), breaks)) {
    for (const { stay, path } of partsOf(settle(gather(stretch, spots), spots))) {
      const shown = cut(path, from, to);
      const [first, last] = [shown[0], shown.at(-1)];
      if (!first || !last || first.at >= to || last.at < from) continue;
      if (stay) {
        const { lat, lng } = stay.centre;
        track.stays.push({ from: first.at, to: last.at, lat, lng, placeId: stay.spot?.id ?? null });
      } else if (shown.length > 1) {
        const distanceM = Math.round(lengthOf(shown));
        track.moves.push({ from: first.at, to: last.at, distanceM, motion: motionOf(shown) });
      } else continue;
      // Where a move begins or ends in a stay, the line already has this point.
      track.line.push(...shown.filter((fix) => fix.at.getTime() !== track.line.at(-1)?.at.getTime()));
    }
  }
  return track;
}

// ---- What can be believed

function inOrder(fixes: Fix[]): Fix[] {
  const sorted = [...fixes].sort((a, b) => a.at.getTime() - b.at.getTime() || a.accuracy - b.accuracy);
  return sorted.filter((fix, i) => fix.at.getTime() !== sorted[i - 1]?.at.getTime());
}

function clear(fixes: Fix[]): Fix[] {
  const good = fixes.filter((fix) => fix.accuracy <= VAGUE.accuracy);
  let next = 0;
  return fixes.filter((fix) => {
    if (fix.accuracy <= VAGUE.accuracy) return true;
    while (next < good.length && (good[next]?.at ?? fix.at) < fix.at) next += 1;
    return ![good[next - 1], good[next]].some((one) => one && Math.abs(seconds(one, fix)) < VAGUE.near);
  });
}

/** What somebody has moved for certain, whatever both positions are wrong by. */
const surely = (a: Fix, b: Fix) => Math.max(0, metresBetween(a, b) - a.accuracy - b.accuracy);
const rides = (fix: Fix) => fix.motion === 'vehicle' || (fix.speed ?? 0) > 8;

/** Whether anybody can get from one to the other in this time. After a long pause everything is possible. */
function isPossible(a: Fix, b: Fix): boolean {
  const took = seconds(a, b);
  if (took >= PAUSE) return true;
  const isSudden = took < 3 * MINUTE && !rides(a) && !rides(b);
  return surely(a, b) <= took * (isSudden ? FASTEST.unnoticed : FASTEST.ever);
}

/**
 * The best chain of positions in which every step is possible. A position counts for the time around it. To go on after
 * an impossible step costs `LEAP`, so a few wild positions are dropped, but not a phone that really is elsewhere.
 */
function believable(fixes: Fix[]): Fix[] {
  /** The worth of the best chain that ends here, the position before in it, and the best end so far. */
  const chain: { worth: number; before: number; bestEnd: number }[] = [];
  const worthOf = (i: number) => chain[i]?.worth ?? 0;
  const minutesTo = (a: Fix | undefined, b: Fix | undefined) =>
    a && b ? Math.min(5, seconds(a, b) / MINUTE) : 0;

  fixes.forEach((fix, i) => {
    const bestBefore = chain[i - 1]?.bestEnd ?? -1;
    let worth = Math.max(0, worthOf(bestBefore) - LEAP);
    let before = worth > 0 ? bestBefore : -1;
    for (let j = i - 1; j >= Math.max(0, i - LOOK_BACK.fixes); j -= 1) {
      if (worthOf(chain[j]?.bestEnd ?? j) <= worth) break;
      const other = fixes[j];
      if (other && worthOf(j) > worth && isPossible(other, fix)) [worth, before] = [worthOf(j), j];
    }
    worth += Math.max(0.05, (minutesTo(fixes[i - 1], fix) + minutesTo(fix, fixes[i + 1])) / 2);
    chain.push({ worth, before, bestEnd: worth >= worthOf(bestBefore) ? i : bestBefore });
  });

  const kept: Fix[] = [];
  for (let i = chain.at(-1)?.bestEnd ?? -1; i >= 0; i = chain[i]?.before ?? -1) {
    const fix = fixes[i];
    if (fix) kept.push(fix);
  }
  return kept.reverse();
}

/** Pieces of time about which something is known without interruption. */
function stretches(fixes: Fix[], breaks: Date[]): Fix[][] {
  const result: Fix[][] = [];
  let last: Fix | undefined;
  for (const fix of fixes) {
    const before = last;
    const goesOn =
      before && seconds(before, fix) < PAUSE && !breaks.some((at) => before.at < at && at <= fix.at);
    if (goesOn) result.at(-1)?.push(fix);
    else result.push([fix]);
    last = fix;
  }
  return result;
}

// ---- Stays

/** Positions around one spot. */
interface Cluster {
  centre: Point;
  weight: number;
  spot: Spot | null;
  first: Fix;
  last: Fix;
  fixes: Fix[];
}

function spotAt(point: Point, spots: Spot[]): Spot | null {
  const near = spots
    .map((spot) => ({ spot, off: metresBetween(spot, point) }))
    .filter(({ spot, off }) => off <= spot.radiusM)
    .sort((a, b) => a.off - b.off);
  return near[0]?.spot ?? null;
}

const clusterOf = (fix: Fix, spots: Spot[]): Cluster => {
  const cluster = { centre: fix, weight: 0, spot: null, first: fix, last: fix, fixes: [] };
  return grow(cluster, fix, spots);
};

/** Good positions pull the centre more than vague ones. */
function grow(cluster: Cluster, fix: Fix, spots: Spot[]): Cluster {
  const weight = 1 / Math.max(10, fix.accuracy) ** 2;
  cluster.weight += weight;
  cluster.centre = onTheWay(cluster.centre, fix, weight / cluster.weight);
  cluster.spot = spotAt(cluster.centre, spots);
  cluster.last = fix;
  cluster.fixes.push(fix);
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

/** Puts together what lies around one spot, also when the phone was elsewhere in between without anybody going there. */
function gather(fixes: Fix[], spots: Spot[]): Cluster[] {
  const clusters: Cluster[] = [];
  for (const fix of fixes) {
    const home = returnsTo(clusters, fix);
    if (home >= 0) clusters.length = home + 1;
    const last = clusters.at(-1);
    if (last && belongsTo(last, fix)) grow(last, fix, spots);
    else clusters.push(clusterOf(fix, spots));
  }
  return clusters;
}

/** The earlier cluster that this position belongs to again, or -1 when there is none or somebody had really left. */
function returnsTo(clusters: Cluster[], fix: Fix): number {
  for (let i = clusters.length - 2; i >= Math.max(0, clusters.length - LOOK_BACK.clusters); i -= 1) {
    const cluster = clusters[i];
    if (!cluster || !belongsTo(cluster, fix)) continue;
    const between = clusters.slice(i + 1).flatMap((other) => other.fixes);
    return isTrip(cluster, between, fix) ? -1 : i;
  }
  return -1;
}

/** The phone says that it moves, and not only that its position changes. */
const says = (fix: Fix) => !['still', 'unknown'].includes(fix.motion) || (fix.speed ?? 0) >= 1;

/** Whether somebody can have gone from one to the other, judging by what the phone noticed of it. */
function couldGo(a: Fix, b: Fix): boolean {
  const took = seconds(a, b);
  const pace = Math.max(
    PACE[a.motion].most,
    PACE[b.motion].most,
    2 * Math.max(a.speed ?? 0, b.speed ?? 0),
    took >= RIDE.takes ? RIDE.pace : 0,
  );
  return surely(a, b) <= took * pace;
}

const steps = (path: Fix[]) =>
  path.slice(1).flatMap((to, i) => {
    const from = path[i];
    return from ? [{ from, to }] : [];
  });

/** How many different spots there are, counted up to four. */
function spotsIn(fixes: Fix[]): number {
  const found: Fix[] = [];
  for (const fix of fixes) {
    if (found.length < 4 && found.every((other) => surely(other, fix) > AROUND)) found.push(fix);
  }
  return found.length;
}

/**
 * Whether somebody really was away between two positions at the same spot, or only the phone was wrong. A phone jumps
 * out and back at once; a person needs time, moves, and passes other spots on the way.
 */
function isTrip(base: Cluster, between: Fix[], back: Fix): boolean {
  const away = between.filter((fix) => isAwayFrom(base, fix));
  const [first, last] = [away[0], away.at(-1)];
  if (!first || !last) return false;
  const isLong = seconds(first, last) >= STAY;
  const spots = spotsIn(away);
  if (isLong && spots === 4) return true;

  const way = [base.last, ...between, back];
  const wentThere = steps(way.slice(0, way.indexOf(first) + 1)).every(({ from, to }) => couldGo(from, to));
  const cameBack = steps(way.slice(way.lastIndexOf(last))).every(({ from, to }) => couldGo(from, to));
  if (!wentThere && !cameBack) return false;
  if (isLong && away.length > 1) return true;
  const moving = steps(way).filter(({ from, to }) => away.includes(to) && says(to) && couldGo(from, to));
  return spots > 1 && moving.length > 1;
}

/** Whether the middle of the positions hardly moves for as long as a visit takes. Somebody passing by does not rest. */
function rests(fixes: Fix[]): boolean {
  const middle = (part: Fix[]) =>
    part.reduce<Point>((centre, fix, i) => onTheWay(centre, fix, 1 / (i + 1)), part[0] ?? { lat: 0, lng: 0 });
  let end = 0;
  for (const [start, first] of fixes.entries()) {
    while (end < fixes.length && seconds(first, fixes[end] ?? first) < VISIT) end += 1;
    if (end === fixes.length) return false;
    const visit = fixes.slice(start, end + 1);
    const half = Math.ceil(visit.length / 2);
    if (metresBetween(middle(visit.slice(0, half)), middle(visit.slice(-half))) <= REST) return true;
  }
  return false;
}

function isStay({ spot, first, last, fixes }: Cluster): boolean {
  if (spot) return rests(fixes);
  const isRiding = fixes.filter((fix) => fix.motion === 'vehicle').length > fixes.length / 2;
  return seconds(first, last) >= (isRiding ? JAM : STAY);
}

/** `ways[i]` leads to `stays[i]`. There is one more, which leads away from the last stay. */
interface Settled {
  stays: Cluster[];
  ways: Fix[][];
}

function settle(clusters: Cluster[], spots: Spot[]): Settled {
  const stays: Cluster[] = [];
  const ways: Fix[][] = [];
  let way: Fix[] = [];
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

  const [only] = clusters;
  if (stays.length === 0 && only && !way.some((fix) => isAwayFrom(only, fix))) {
    // Seen only for a moment, but somewhere.
    return { stays: [way.slice(1).reduce((cluster, fix) => grow(cluster, fix, spots), clusterOf(only.first, spots))], ways: [[], []] };
  }
  ways.push(way);

  // A phone that trembles before the first stay or after the last one has not gone anywhere either.
  const [start, end] = [stays[0], stays.at(-1)];
  const [lead] = ways;
  if (start && lead && !sets(start, [...lead].reverse())) {
    start.first = { ...start.first, at: lead[0]?.at ?? start.first.at };
    ways[0] = [];
  }
  if (end && !sets(end, way)) {
    end.last = { ...end.last, at: way.at(-1)?.at ?? end.last.at };
    ways[ways.length - 1] = [];
  }
  return { stays, ways };
}

const isSameSpot = (a: Cluster, b: Cluster) =>
  a.spot || b.spot ? a.spot === b.spot : metresBetween(a.centre, b.centre) <= AROUND;

/** Whether positions that lead away from a stay, in either direction of time, are the beginning of a way. */
function sets(stay: Cluster, way: Fix[]): boolean {
  const first = way.findIndex((fix) => isAwayFrom(stay, fix));
  if (first < 0) return false;
  const near = stay.fixes.at(way[0] && way[0].at < stay.first.at ? 0 : -1);
  const out = [...(near ? [near] : []), ...way.slice(0, first + 1)];
  const inTime = (a: Fix, b: Fix) => (a.at <= b.at ? couldGo(a, b) : couldGo(b, a));
  return (
    steps(out).every(({ from, to }) => inTime(from, to)) &&
    way.slice(first).some((fix, i) => i > 0 || says(fix))
  );
}

// ---- Moves

interface Part {
  stay: Cluster | null;
  path: Fix[];
}

function partsOf({ stays, ways }: Settled): Part[] {
  return ways.flatMap((way, i) => {
    const [before, stay] = [stays[i - 1], stays[i]];
    const path = [
      ...(before ? [{ ...before.last, ...before.centre, at: leftAt(before, way[0] ?? stay?.first) }] : []),
      ...withoutSpikes(way),
      ...(stay ? [{ ...stay.first, ...stay.centre }] : []),
    ];
    const next = ways[i + 1]?.[0] ?? stays[i + 1]?.first;
    return [
      ...pieces(path)
        .filter((piece) => piece.length > 1)
        .map((piece) => ({ stay: null, path: thin(piece) })),
      ...(stay
        ? [{ stay, path: [stay.first.at, leftAt(stay, next)].map((at) => ({ ...stay.last, ...stay.centre, at })) }]
        : []),
    ];
  });
}

/**
 * A phone at rest looks up only every quarter of an hour. So when somebody left is worked out backwards from the first
 * position on the way, if that is near enough to know.
 */
function leftAt({ centre, last }: Cluster, next: Fix | undefined): Date {
  if (!next) return last.at;
  const way = metresBetween(centre, next);
  const pace = Math.max(PACE[next.motion].usual, next.speed ?? 0);
  const left = next.at.getTime() - (way / pace) * 1000;
  return way > 1500 || left < last.at.getTime() ? last.at : new Date(left);
}

/** Without single positions that lie far off the way and come straight back. */
function withoutSpikes(path: Fix[]): Fix[] {
  const pace = (a: Fix, b: Fix) => metresBetween(a, b) / Math.max(1, seconds(a, b));
  const usual = steps(path)
    .map(({ from, to }) => pace(from, to))
    .sort((a, b) => a - b);
  const most = Math.max(4, 3 * (usual[Math.floor(usual.length / 2)] ?? 0));
  const kept: Fix[] = [];
  path.forEach((fix, i) => {
    const [before, next] = [kept.at(-1), path[i + 1]];
    const isSpike =
      before &&
      next &&
      pace(before, fix) > most &&
      pace(fix, next) > most &&
      metresBetween(before, next) < Math.min(metresBetween(before, fix), metresBetween(fix, next));
    if (!isSpike) kept.push(fix);
  });
  return kept;
}

/** Where the way has a step nobody can make, one half is not known. */
function pieces(path: Fix[]): Fix[][] {
  const result: Fix[][] = [path.slice(0, 1)];
  for (const { from, to } of steps(path)) {
    if (isPossible(from, to)) result.at(-1)?.push(to);
    else result.push([to]);
  }
  return result;
}

const lengthOf = (path: Fix[]) =>
  steps(path).reduce((sum, { from, to }) => sum + metresBetween(from, to), 0);

/** What the phone said for most of the way, unless the pace says otherwise. */
function motionOf(path: Fix[]): Motion {
  const covered = new Map<Motion, number>();
  for (const { from, to } of steps(path)) {
    const motion = [to, from].map((fix) => fix.motion).find((one) => one !== 'still') ?? 'unknown';
    covered.set(motion, (covered.get(motion) ?? 0) + metresBetween(from, to));
  }
  const said = [...covered].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'unknown';
  const [first, last] = [path[0], path.at(-1)];
  const pace = first && last ? lengthOf(path) / Math.max(1, seconds(first, last)) : 0;
  if (said === 'unknown') return pace > 5 ? 'vehicle' : pace < 2 ? 'walking' : 'unknown';
  return pace > PACE[said].most ? 'vehicle' : said;
}

/** Leaves out what a line does not need (Douglas and Peucker). */
function thin(path: Fix[]): Fix[] {
  const kept = new Set([0, path.length - 1]);
  const open: [number, number][] = [[0, path.length - 1]];
  for (let range = open.pop(); range; range = open.pop()) {
    const [start, end] = range;
    const [a, b] = [path[start], path[end]];
    let [furthest, most] = [-1, THIN];
    for (let i = start + 1; i < end; i += 1) {
      const fix = path[i];
      const off = a && b && fix ? offLine(fix, a, b) : 0;
      if (off > most) [furthest, most] = [i, off];
    }
    if (furthest < 0) continue;
    kept.add(furthest);
    open.push([start, furthest], [furthest, end]);
  }
  return path.filter((_, i) => kept.has(i));
}

/** Metres from a point to the line between two others. */
function offLine(point: Point, a: Point, b: Point): number {
  const flat = ({ lat, lng }: Point) => ({
    x: (((lng - a.lng + 540) % 360) - 180) * Math.cos(radians(a.lat)) * 111_195,
    y: (lat - a.lat) * 111_195,
  });
  const [p, end] = [flat(point), flat(b)];
  const length = end.x ** 2 + end.y ** 2;
  const share = length === 0 ? 0 : Math.max(0, Math.min(1, (p.x * end.x + p.y * end.y) / length));
  return Math.hypot(p.x - end.x * share, p.y - end.y * share);
}

/** What lies between two moments. Where the way is cut, the point is worked out. */
function cut(path: Fix[], from: Date, to: Date): Fix[] {
  const at = (moment: Date): Fix[] => {
    const next = path.findIndex((fix) => fix.at > moment);
    const [a, b] = [path[next - 1], path[next]];
    if (!a || !b || a.at.getTime() === moment.getTime()) return [];
    return [{ ...b, ...onTheWay(a, b, seconds(a, { at: moment }) / seconds(a, b)), at: moment }];
  };
  return [...at(from), ...path.filter((fix) => fix.at >= from && fix.at <= to), ...at(to)];
}
