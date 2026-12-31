import { eq, type SQL } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import { askedElsewhere } from '../../core/asking.ts';
import type { Ctx } from '../../core/ctx.ts';
import { plus } from '../../core/time.ts';
import { trips } from '../../db/schema/index.ts';
import { finish, tellEnd } from './ending.ts';
import { tellFollowers, tellTraveller } from './news.ts';
import { knownTo, withoutWord } from './seen.ts';
import {
  announce,
  askAbout,
  elsewhere,
  knowing,
  listenFrom,
  SILENT,
  travellerOf,
  withFollowers,
  type Running,
} from './trips.ts';

/** What happens to a trip without a word from the phone: nothing is heard, somebody is late, the time is up. */

/**
 * `trip` is as whoever hears of it now knows it, `truth` as it is. They differ when the trip has ended during a silent
 * SOS: for `trip.followers`, who were left out of it, and for the other devices of the traveller the clock goes on as if
 * nothing had been heard, and nobody else notices.
 */
async function byTheClock(
  ctx: Ctx,
  which: SQL,
  fn: (trip: Running, traveller: Member, truth: Running) => Promise<void>,
): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const rows = await tx.select().from(trips).where(which).for('update');
    const [truth] = await withFollowers(ctx, rows);
    const traveller = truth && (await travellerOf(ctx, truth));
    if (!traveller) return;
    if (!truth.endedAt) return fn(truth, traveller, truth);
    const family = await ctx.access.family(truth.familyId);
    const followers = [];
    for (const follower of truth.followers.filter((one) => one.missedEnd)) {
      const member = family.find((one) => one.id === follower.memberId);
      const known = member && (await knownTo(ctx, member, truth));
      if (known && (!known.endedAt || known.endedBy === 'time')) followers.push(follower);
    }
    const isOpenElsewhere = async () => {
      const known = await askedElsewhere(traveller.userId, () => knownTo(ctx, traveller, truth));
      return known !== null && (!known.endedAt || known.endedBy === 'time');
    };
    if (followers.length > 0 || (truth.missedEnd && (await isOpenElsewhere()))) {
      await fn({ ...withoutWord(truth, ctx.clock.now()), followers }, traveller, truth);
    }
  });
}

/** Looks whether the phone still says where it is. */
export const listen = (ctx: Ctx, id: string): Promise<void> =>
  byTheClock(ctx, eq(trips.id, id), async (trip, traveller, truth) => {
    const { heardAt } = trip;
    if (heardAt && heardAt > plus(ctx.clock.now(), `-${SILENT}`)) return listenFrom(ctx, id, heardAt);
    if (!truth.endedAt) await ctx.db.update(trips).set({ isSilent: true }).where(eq(trips.id, id));
    // During a silent SOS it is silent only for those who are left out of it.
    const cutOff = await ctx.emergencies.cutOff(traveller.userId);
    const followers = trip.followers.filter(({ memberId }) => cutOff.size === 0 || cutOff.has(memberId));
    const next: Running = { ...trip, isSilent: true, followers };
    announce(ctx, next, await knowing(ctx, next));
    await tellFollowers(ctx, traveller, next, 'silent');
  });

export const beLate = (ctx: Ctx, id: string): Promise<void> =>
  byTheClock(ctx, eq(trips.id, id), async (trip, traveller, truth) => {
    const { awaitedAt } = trip;
    if (!awaitedAt || truth.status === 'late') return;
    const next: Running = { ...trip, status: 'late' };
    if (!truth.endedAt) await ctx.db.update(trips).set({ status: 'late' }).where(eq(trips.id, id));
    announce(ctx, next, await knowing(ctx, next));
    await tellFollowers(ctx, traveller, next, 'overdue');
    // The whole family may see the question. While somebody must not know that there is this trip, nobody asks: those who
    // know of it know of the silent SOS as well, and `catchUp` asks afterwards.
    const cutOff = await ctx.emergencies.cutOff(traveller.userId);
    for (const member of await ctx.access.family(trip.familyId)) {
      if (!cutOff.has(member.id)) continue;
      if (!(await ctx.emergencies.knownFrom(member, traveller, truth.startedAt))) return;
    }
    // Also if it is over in truth: a late trip about which nobody asks would be a trace, and so would a missing name.
    await askAbout(ctx, truth, awaitedAt);
  });

/** They have been asked whether they are OK, and everybody on the trip can read what becomes of it. */
export const noteQuestion = (ctx: Ctx, tripId: string, checkinId: string): Promise<void> =>
  byTheClock(ctx, eq(trips.id, tripId), async (trip, traveller) => {
    if (trip.endedAt || trip.checkinId === checkinId) return;
    await ctx.db.update(trips).set({ checkinId }).where(eq(trips.id, tripId));
    announce(ctx, trip, await knowing(ctx, trip));
    await tellFollowers(ctx, traveller, { ...trip, checkinId }, 'overdue');
  });

/** They are fine. The followers read it in the place where it said that they are late. */
export const noteAnswer = (ctx: Ctx, checkinId: string, at: Date): Promise<void> =>
  byTheClock(ctx, eq(trips.checkinId, checkinId), async (trip, traveller) => {
    if (trip.endedAt) return;
    await ctx.db.update(trips).set({ answeredAt: at }).where(eq(trips.id, trip.id));
    await tellFollowers(ctx, traveller, { ...trip, answeredAt: at }, 'answered');
  });

/** Nobody ended it, and it must not show for ever where somebody is. */
export const expire = (ctx: Ctx, id: string): Promise<void> =>
  byTheClock(ctx, eq(trips.id, id), async (trip, traveller, truth) => {
    if (!truth.endedAt) {
      return finish(ctx, trip, traveller, { status: 'ended', at: ctx.clock.now(), by: 'time' });
    }
    await tellEnd(ctx, traveller, trip, truth.missedEnd ? await elsewhere(ctx, traveller) : []);
    if (!truth.missedEnd) return;
    const silences = await ctx.emergencies.silences(traveller.userId);
    await tellTraveller(
      ctx,
      traveller,
      trip,
      'closed',
      silences.flatMap(({ callers }) => callers),
    );
  });
