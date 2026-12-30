import { and, eq, inArray, isNull, lt, or } from 'drizzle-orm';
import { z } from 'zod';
import type { Ctx, FbModule } from '../../core/ctx.ts';
import { plus } from '../../core/time.ts';
import { members, tripFollowers, trips as table } from '../../db/schema/index.ts';
import { beLate, expire, listen, noteAnswer, noteQuestion } from './clock.ts';
import { catchUp, endTrip, forget } from './ending.ts';
import { arrive, settleTrip } from './progress.ts';
import { routes } from './routes.ts';
import { tripsOf } from './seen.ts';
import { Trip } from './shapes.ts';

/** Being seen on the way until arrival. How long it still takes is in `eta.ts`, who sees what in `seen.ts`. */
export const trips: FbModule = {
  name: 'trips',
  async register(app, ctx) {
    register(ctx);
    await routes(app, ctx);
  },
};

function register(ctx: Ctx): void {
  // For whoever is on the way and for whoever sees them on it.
  ctx.licence.whileRunning('trips', async (userId, endedAt) => {
    const found = await ctx.db
      .select({ id: table.id })
      .from(table)
      .leftJoin(tripFollowers, eq(tripFollowers.tripId, table.id))
      .innerJoin(members, or(eq(members.id, table.memberId), eq(members.id, tripFollowers.memberId)))
      .where(and(eq(members.userId, userId), isNull(table.endedAt), lt(table.startedAt, endedAt)))
      .limit(1);
    return found.length > 0;
  });

  // Positions come from `places`, which asks here first. The phone's own system may notice an arrival without a position of ours, deep inside a building.
  ctx.bus.on('place.event', async ({ kind, memberId, placeId, at }) => {
    if (kind === 'arrive') await arrive(ctx, memberId, placeId, at);
  });
  ctx.bus.on('checkin.asked', async ({ tripId, checkinId }) => {
    if (tripId) await noteQuestion(ctx, tripId, checkinId);
  });
  ctx.bus.on('checkin.answered', async ({ answer, checkinId, at }) => {
    if (answer === 'ok') await noteAnswer(ctx, checkinId, at);
  });
  ctx.bus.on('silence.over', (silence) => catchUp(ctx, silence));
  // In the same transaction, because of a deleted account nothing is left afterwards.
  ctx.accounts.onLeave((member) => forget(ctx, member));

  ctx.jobs.handle('trip.late', ({ tripId }) => beLate(ctx, tripId));
  ctx.jobs.handle('trip.expire', ({ tripId }) => expire(ctx, tripId));
  ctx.jobs.handle('trip.silent', ({ tripId }) => listen(ctx, tripId));
  ctx.jobs.handle('trip.settle', ({ tripId }) => settleTrip(ctx, tripId));

  ctx.actions.handle('trip.end', async ({ me, payload }) => {
    await endTrip(ctx, me, payload.tripId);
    return { message: { key: 'trips.over' } };
  });

  ctx.today.contribute('trips', z.array(Trip), async (me) => {
    const { items } = await tripsOf(ctx, me, { status: 'active', limit: 100 });
    return items;
  });

  // Not longer than core remembers a silent SOS: after that everybody would read when a trip really ended.
  ctx.cleanup.add('trips', (now) => ctx.db.delete(table).where(lt(table.endedAt, plus(now, '-30d'))));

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
