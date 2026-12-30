import { and, eq } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { plus } from '../../core/time.ts';
import { trips } from '../../db/schema/index.ts';
import { finish, tellEnd } from './ending.ts';
import { tellFollowers } from './news.ts';
import { knownTo, withoutWord } from './seen.ts';
import {
  announce,
  during,
  idsOf,
  isRunning,
  knowing,
  listenFrom,
  SILENT,
  travellerOf,
  withFollowers,
  type Running,
} from './trips.ts';

/** What happens to a trip without a word from the phone: nothing is heard, somebody is late, the time is up. */

/**
 * `isOver`: in truth the trip has ended already, but `trip.followers` were left out of a silent SOS and do not know. For
 * them the clock goes on as if nothing had been heard, and nobody else notices.
 */
async function byTheClock(
  ctx: Ctx,
  id: string,
  fn: (trip: Running, traveller: Member, isOver: boolean) => Promise<void>,
): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const rows = await tx.select().from(trips).where(eq(trips.id, id)).for('update');
    const [trip] = await withFollowers(ctx, rows);
    const traveller = trip && (await travellerOf(ctx, trip));
    if (!traveller) return;
    if (!trip.endedAt) return fn(trip, traveller, false);
    const family = await ctx.access.family(trip.familyId);
    const followers = [];
    for (const follower of trip.followers.filter((one) => one.missedEnd)) {
      const member = family.find((one) => one.id === follower.memberId);
      const known = member && (await knownTo(ctx, member, trip));
      if (known && (!known.endedAt || known.endedBy === 'time')) followers.push(follower);
    }
    if (followers.length > 0) {
      await fn({ ...withoutWord(trip, ctx.clock.now()), followers }, traveller, true);
    }
  });
}

/** Looks whether the phone still says where it is. */
export const listen = (ctx: Ctx, id: string): Promise<void> =>
  byTheClock(ctx, id, async (trip, traveller, isOver) => {
    const { heardAt } = trip;
    if (heardAt && heardAt > plus(ctx.clock.now(), `-${SILENT}`)) return listenFrom(ctx, id, heardAt);
    if (!isOver) await ctx.db.update(trips).set({ isSilent: true }).where(eq(trips.id, id));
    // During a silent SOS it is silent only for those who are left out of it.
    const cutOff = await ctx.emergencies.cutOff(traveller.userId);
    const followers = trip.followers.filter(({ memberId }) => cutOff.size === 0 || cutOff.has(memberId));
    const next: Running = { ...trip, isSilent: true, followers };
    announce(ctx, next, await knowing(ctx, next));
    await tellFollowers(ctx, traveller, next, 'silent');
  });

export const beLate = (ctx: Ctx, id: string): Promise<void> =>
  byTheClock(ctx, id, async (trip, traveller, isOver) => {
    const { familyId, memberId, destName, awaitedAt } = trip;
    if (!awaitedAt || (trip.status === 'late' && !isOver)) return;
    const next: Running = { ...trip, status: 'late' };
    if (!isOver) await ctx.db.update(trips).set({ status: 'late' }).where(eq(trips.id, id));
    announce(ctx, next, await knowing(ctx, next));
    await tellFollowers(ctx, traveller, next, 'overdue');
    if (isOver) return;
    await ctx.bus.emit('trip.late', {
      tripId: id,
      familyId,
      memberId,
      followerIds: idsOf(trip),
      destName,
      dueAt: awaitedAt,
    });
  });

/** They have been asked whether they are OK, and everybody on the trip can read what becomes of it. */
export const noteQuestion = (ctx: Ctx, tripId: string, checkinId: string): Promise<void> =>
  during(ctx, and(eq(trips.id, tripId), isRunning), async (trip, traveller) => {
    if (trip.checkinId === checkinId) return;
    await ctx.db.update(trips).set({ checkinId }).where(eq(trips.id, tripId));
    announce(ctx, trip, await knowing(ctx, trip));
    await tellFollowers(ctx, traveller, { ...trip, checkinId }, 'overdue');
  });

/** They are fine. The followers read it in the place where it said that they are late. */
export const noteAnswer = (ctx: Ctx, checkinId: string, at: Date): Promise<void> =>
  during(ctx, and(eq(trips.checkinId, checkinId), isRunning), async (trip, traveller) => {
    await ctx.db.update(trips).set({ answeredAt: at }).where(eq(trips.id, trip.id));
    await tellFollowers(ctx, traveller, { ...trip, answeredAt: at }, 'answered');
  });

/** Nobody ended it, and it must not show for ever where somebody is. */
export const expire = (ctx: Ctx, id: string): Promise<void> =>
  byTheClock(ctx, id, (trip, traveller, isOver) =>
    isOver
      ? tellEnd(ctx, traveller, trip)
      : finish(ctx, trip, traveller, { status: 'ended', at: ctx.clock.now(), by: 'time' }),
  );
