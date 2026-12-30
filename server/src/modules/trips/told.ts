import { and, between, eq, inArray, isNotNull, or } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { plus } from '../../core/time.ts';
import { tripFollowers, trips } from '../../db/schema/index.ts';

/** Who hears of this arrival anyway, because they see a trip that ends with it. */
export async function followersTo(
  ctx: Ctx,
  memberId: string,
  placeId: string,
  at: Date,
): Promise<Set<string>> {
  const arrived = and(eq(trips.status, 'arrived'), between(trips.endedAt, plus(at, '-10m'), plus(at, '10m')));
  const rows = await ctx.db
    .select({ followerId: tripFollowers.memberId })
    .from(trips)
    .innerJoin(tripFollowers, eq(tripFollowers.tripId, trips.id))
    .where(
      and(
        eq(trips.memberId, memberId),
        eq(trips.destPlaceId, placeId),
        isNotNull(trips.awayAt),
        or(inArray(trips.status, ['active', 'late']), arrived),
      ),
    );
  return new Set(rows.map(({ followerId }) => followerId));
}
