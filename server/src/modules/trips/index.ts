import { and, eq, inArray, lt } from 'drizzle-orm';
import { z } from 'zod';
import type { Ctx, FbModule } from '../../core/ctx.ts';
import { plus } from '../../core/time.ts';
import { members, trips as table } from '../../db/schema/index.ts';
import { arrive, beLate, endTrip, expire, forget, listen, lookAtPositions, settleTrip } from './progress.ts';
import { routes } from './routes.ts';
import { Trip } from './shapes.ts';
import { isRunning, tripsOf } from './trips.ts';

/** Being followed on the way until arrival. How long it still takes is in `eta.ts`. */
export const trips: FbModule = {
  name: 'trips',
  async register(app, ctx) {
    register(ctx);
    await routes(app, ctx);
  },
};

function register(ctx: Ctx): void {
  ctx.bus.on('location.received', async ({ members: them, points }) => {
    const ids = them.map((member) => member.id);
    if (ids.length === 0) return;
    const running = await ctx.db
      .select({ memberId: table.memberId })
      .from(table)
      .where(and(inArray(table.memberId, ids), isRunning));
    for (const member of them) {
      if (running.some(({ memberId }) => memberId === member.id)) await lookAtPositions(ctx, member, points);
    }
  });
  // The phone's own system may notice an arrival without a position of ours, deep inside a building.
  ctx.bus.on('place.event', async ({ kind, memberId, placeId, at }) => {
    if (kind === 'arrive') await arrive(ctx, memberId, placeId, at);
  });
  ctx.bus.on('member.left', (left) => forget(ctx, left));

  ctx.jobs.handle('trip.late', ({ tripId }) => beLate(ctx, tripId));
  ctx.jobs.handle('trip.expire', ({ tripId }) => expire(ctx, tripId));
  ctx.jobs.handle('trip.silent', ({ tripId }) => listen(ctx, tripId));
  ctx.jobs.handle('trip.settle', ({ tripId }) => settleTrip(ctx, tripId));

  ctx.actions.handle('trip.end', async ({ me, payload }) => {
    await endTrip(ctx, me, payload.tripId);
    return { message: { key: 'trips.ownEnded' } };
  });

  ctx.today.contribute('trips', z.array(Trip), async (me) => {
    const { items } = await tripsOf(ctx, me, { status: 'active', limit: 100 });
    return items;
  });

  ctx.cleanup.add('trips', (now) => ctx.db.delete(table).where(lt(table.endedAt, plus(now, '-90d'))));

  ctx.privacy.onExport('trips', async (userId) => {
    const mine = ctx.db.select({ id: members.id }).from(members).where(eq(members.userId, userId));
    return ctx.db
      .select({
        to: table.destName,
        lat: table.destLat,
        lng: table.destLng,
        startedAt: table.startedAt,
        dueAt: table.dueAt,
        endedAt: table.endedAt,
        status: table.status,
      })
      .from(table)
      .where(inArray(table.memberId, mine))
      .orderBy(table.startedAt);
  });
}
