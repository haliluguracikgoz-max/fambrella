import { and, eq, gt, inArray, isNotNull, or } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { plus } from '../../core/time.ts';
import { tripFollowers, trips } from '../../db/schema/index.ts';

/** Who hears of the arrival of this member at this place anyway, because they follow a trip there. */
export async function followersTo(ctx: Ctx, memberId: string, placeId: string): Promise<Set<string>> {
  const justArrived = and(eq(trips.status, 'arrived'), gt(trips.endedAt, plus(ctx.clock.now(), '-10m')));
  const rows = await ctx.db
    .select({ followerId: tripFollowers.memberId })
    .from(trips)
    .innerJoin(tripFollowers, eq(tripFollowers.tripId, trips.id))
    .where(
      and(
        eq(trips.memberId, memberId),
        eq(trips.destPlaceId, placeId),
        isNotNull(trips.awayAt),
        or(inArray(trips.status, ['active', 'late']), justArrived),
      ),
    );
  return new Set(rows.map(({ followerId }) => followerId));
}
