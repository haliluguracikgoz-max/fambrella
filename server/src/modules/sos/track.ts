import { and, desc, eq, lt } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { metresBetween } from '../../core/geo.ts';
import type { LocPoint } from '../../core/shapes.ts';
import { plus } from '../../core/time.ts';
import { sosTrack } from '../../db/schema/index.ts';

type Spot = Pick<LocPoint, 'at' | 'lat' | 'lng' | 'accuracy'>;

/** Further than a phone that lies still seems to jump about. */
export const hasMoved = (from: Spot, to: Spot) => metresBetween(from, to) > Math.max(15, to.accuracy / 2);

/** Whether `next` tells more about where the person is now than the position everybody already sees. */
export function isNews(shown: Spot | null, next: Spot): boolean {
  if (!shown) return true;
  if (next.at <= shown.at) return false;
  const isRough = next.accuracy > 200 && next.accuracy > shown.accuracy * 4;
  if (isRough && next.at < plus(shown.at, '2m')) return false;
  return hasMoved(shown, next) || next.accuracy < shown.accuracy / 2 || next.at >= plus(shown.at, '60s');
}

/** Adds the points of the way, in order of time, and leaves out those where the person stayed where they were. */
export async function addToTrack(ctx: Ctx, sosId: string, points: Spot[]): Promise<void> {
  const [first] = points;
  if (!first) return;
  let [last] = await ctx.db
    .select()
    .from(sosTrack)
    .where(and(eq(sosTrack.sosId, sosId), lt(sosTrack.at, first.at)))
    .orderBy(desc(sosTrack.at))
    .limit(1);
  const way = [];
  for (const { at, lat, lng, accuracy } of points) {
    const point = { sosId, at, lat, lng, accuracy };
    if (last && !hasMoved(last, point)) continue;
    way.push(point);
    last = point;
  }
  if (way.length > 0) await ctx.db.insert(sosTrack).values(way).onConflictDoNothing();
}
