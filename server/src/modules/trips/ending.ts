import { and, eq, exists, gte, inArray, or, sql } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Departure } from '../../core/accounts.ts';
import type { BusEvents } from '../../core/bus.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { tripFollowers, trips } from '../../db/schema/index.ts';
import {
  clearFollowers,
  clearTraveller,
  showTraveller,
  tellFollowers,
  tellGone,
  tellTraveller,
} from './news.ts';
import { knownTo, tripOf } from './seen.ts';
import type { Trip } from './shapes.ts';
import { tellStart } from './start.ts';
import {
  announce,
  during,
  hearing,
  idsOf,
  isRunning,
  knowing,
  watch,
  withFollowers,
  type Running,
} from './trips.ts';
import type { TripEnd } from './types.ts';

type End = { status: 'arrived'; at: Date } | { status: 'ended'; at: Date; by: TripEnd };

/** The trip is over, and with it the view of whoever saw it. */
export async function finish(ctx: Ctx, trip: Running, traveller: Member, end: End): Promise<void> {
  const { id: tripId, familyId, memberId, destName } = trip;
  const { at } = end;
  // Whoever is left out of a silent SOS must not notice that the phone still says something. For them the trip goes
  // on, unless the time is up, because the clock says that and not the phone.
  const isUp = end.status === 'ended' && end.by === 'time';
  const over = await close(ctx, trip, traveller.userId, end, isUp ? idsOf(trip) : await hearing(ctx, trip));
  await tellEnd(ctx, traveller, over, [memberId]);
  const event = { tripId, familyId, memberId, followerIds: idsOf(trip), destName, at };
  if (end.status === 'arrived') {
    await tellTraveller(ctx, traveller, over, 'arrived');
    await ctx.bus.emit('trip.arrived', event);
    return;
  }
  const { by } = end;
  if (by === 'traveller') await clearTraveller(ctx, traveller, over);
  else await tellTraveller(ctx, traveller, over, by === 'time' ? 'closed' : 'nobody');
  await ctx.bus.emit('trip.ended', { ...event, by });
}

/** `known`: the followers who may know it now. */
async function close(ctx: Ctx, trip: Running, userId: string, end: End, known: string[]): Promise<Running> {
  const { status, at } = end;
  const over = { status, endedAt: at, endedBy: end.status === 'ended' ? end.by : null };
  await ctx.db.update(trips).set(over).where(eq(trips.id, trip.id));
  await ctx.live.end(userId, `trip:${trip.id}`);
  const missed = idsOf(trip).filter((id) => !known.includes(id));
  if (missed.length > 0) {
    const theirs = and(eq(tripFollowers.tripId, trip.id), inArray(tripFollowers.memberId, missed));
    await ctx.db.update(tripFollowers).set({ missedEnd: true }).where(theirs);
  } else await putAway(ctx, trip, at);
  return { ...trip, ...over };
}

/** Everybody knows that it is over. */
async function putAway(ctx: Ctx, { id, memberId }: Running, endedAt: Date): Promise<void> {
  await ctx.grants.end(memberId, `trip:${id}`, endedAt);
  await ctx.jobs.cancel(`trip:${id}`);
}

/** Tells the followers of `trip`, and in the feed also `others`, how it ended. */
export async function tellEnd(
  ctx: Ctx,
  traveller: Member,
  trip: Running,
  others: string[] = [],
): Promise<void> {
  const { id: tripId, familyId, memberId, status, destName, endedAt, endedBy } = trip;
  if (!endedAt) return;
  const evenFrozen = endedBy === 'time';
  const readers = evenFrozen ? await knowing(ctx, trip) : await hearing(ctx, trip);
  const line = {
    familyId,
    subjectId: memberId,
    at: endedAt,
    visibleTo: [...others, ...readers],
    evenFrozen,
    // Twice when somebody learns it later.
    once: `trip:${tripId}:over:${endedAt.getTime()}`,
  };
  const data = { tripId, name: destName };
  if (status === 'arrived') await ctx.feed.add({ ...line, type: 'trip.arrived', data });
  else if (endedBy) await ctx.feed.add({ ...line, type: 'trip.ended', data: { ...data, by: endedBy } });
  announce(ctx, trip, readers);
  await tellFollowers(
    ctx,
    traveller,
    trip,
    status === 'arrived' ? 'arrived' : endedBy === 'time' ? 'closed' : 'ended',
  );
}

/** The traveller does not want to be seen any longer. */
export async function endTrip(ctx: Ctx, me: Member, id: string): Promise<Trip> {
  const trip = await tripOf(ctx, me, id);
  if (trip.memberId !== me.id) throw new AppError('forbidden');
  await during(ctx, and(eq(trips.id, id), isRunning), (running, traveller) =>
    finish(ctx, running, traveller, { status: 'ended', at: ctx.clock.now(), by: 'traveller' }),
  );
  return tripOf(ctx, me, id);
}

/**
 * Somebody is no longer in the family. A trip of theirs is over, and they see nobody else's any more. Nobody goes on
 * believing that somebody sees them, or that they see somebody.
 */
export async function forget(ctx: Ctx, member: Member, how: Departure): Promise<void> {
  const { id: memberId, familyId } = member;
  const now = ctx.clock.now();
  await ctx.db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(trips)
      .where(and(eq(trips.familyId, familyId), isRunning))
      .for('update');
    const running = await withFollowers(ctx, rows);
    await tx.delete(tripFollowers).where(eq(tripFollowers.memberId, memberId));
    const family = await ctx.access.family(familyId);
    for (const trip of running) {
      if (trip.memberId === memberId) {
        await partWith(ctx, trip, { ...member, hasLeft: true }, how, now);
        continue;
      }
      const theirs = trip.followers.filter((follower) => follower.memberId === memberId);
      const followers = trip.followers.filter((follower) => follower.memberId !== memberId);
      if (theirs.length === 0) continue;
      await clearFollowers(ctx, { ...trip, followers: theirs });
      const next: Running = { ...trip, followers };
      const traveller = family.find((one) => one.id === trip.memberId);
      // They leave together, and the turn of the traveller comes.
      if (!traveller) continue;
      if (followers.length === 0) {
        await finish(ctx, next, traveller, { status: 'ended', at: now, by: 'nobody' });
        continue;
      }
      announce(ctx, next, await knowing(ctx, next));
      await showTraveller(ctx, traveller, next);
    }
  });
}

async function partWith(ctx: Ctx, trip: Running, traveller: Member, how: Departure, at: Date): Promise<void> {
  const end = { status: 'ended', at, by: 'traveller' } as const;
  const over = await close(ctx, trip, traveller.userId, end, idsOf(trip));
  announce(ctx, over, await knowing(ctx, over));
  await clearFollowers(ctx, over);
  await tellGone(ctx, traveller, over, how);
  if (!how.account) await tellTraveller(ctx, traveller, over, 'nobody');
}

/** A silent SOS of the traveller is over. Whoever was left out of it hears now which trips have begun or ended. */
export async function catchUp(
  ctx: Ctx,
  { userId, memberIds, from }: BusEvents['silence.over'],
): Promise<void> {
  const travellers = await ctx.access.memberships(userId);
  await ctx.db.transaction(async (tx) => {
    const missedSomething = exists(
      tx
        .select({ one: sql`1` })
        .from(tripFollowers)
        .where(
          and(
            eq(tripFollowers.tripId, trips.id),
            inArray(tripFollowers.memberId, memberIds),
            or(eq(tripFollowers.missedStart, true), eq(tripFollowers.missedEnd, true)),
          ),
        ),
    );
    const rows = await tx
      .select()
      .from(trips)
      .where(
        and(
          inArray(
            trips.memberId,
            travellers.map((traveller) => traveller.id),
          ),
          or(isRunning, gte(trips.endedAt, from)),
          missedSomething,
        ),
      )
      .for('update');
    for (const trip of await withFollowers(ctx, rows)) {
      const traveller = travellers.find((member) => member.id === trip.memberId);
      if (!traveller) continue;
      if (trip.endedAt) await putAway(ctx, trip, trip.endedAt);
      const family = await ctx.access.family(trip.familyId);
      const missed = trip.followers.filter(
        (one) => memberIds.includes(one.memberId) && (trip.endedAt ? one.missedEnd : one.missedStart),
      );
      const [member] = family.filter(({ id }) => missed.some(({ memberId }) => memberId === id));
      const known = member && (await knownTo(ctx, member, trip));
      if (!known) continue;
      const theirs: Running = { ...known, followers: missed };
      if (!trip.endedAt) {
        await watch(ctx, traveller, trip);
        await tellStart(ctx, traveller, theirs);
      } else if (known.endedBy !== 'time') await tellEnd(ctx, traveller, theirs);
    }
  });
}
