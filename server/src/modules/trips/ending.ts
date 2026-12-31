import { and, eq, exists, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Departure } from '../../core/accounts.ts';
import { askedElsewhere } from '../../core/asking.ts';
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
import { believed, knownTo, tripOf } from './seen.ts';
import type { Trip } from './shapes.ts';
import { tellStart } from './start.ts';
import {
  announce,
  askAbout,
  callersOf,
  during,
  elsewhere,
  hearing,
  idsOf,
  isRunning,
  knowing,
  secretly,
  themselves,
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
  const isNews = !isUp && !(end.status === 'ended' && end.by === 'nobody');
  const known = isUp ? idsOf(trip) : await hearing(ctx, trip);
  const missedEnd = isNews && (await secretly(ctx, traveller)) !== null;
  const over = await close(ctx, trip, traveller.userId, end, known, missedEnd);
  await tellEnd(ctx, traveller, over, isNews ? [memberId] : await themselves(ctx, traveller, trip));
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

/** `known`: the followers who may know it now. `missedEnd`: other devices of the traveller may not. */
async function close(
  ctx: Ctx,
  trip: Running,
  userId: string,
  end: End,
  known: string[],
  missedEnd = false,
): Promise<Running> {
  const { status, at } = end;
  const over = { status, endedAt: at, endedBy: end.status === 'ended' ? end.by : null, missedEnd };
  await ctx.db.update(trips).set(over).where(eq(trips.id, trip.id));
  await ctx.live.end(userId, `trip:${trip.id}`);
  const missed = idsOf(trip).filter((id) => !known.includes(id));
  const isMissed = sql<boolean>`${tripFollowers.memberId} = any(${sql.param(missed)}::uuid[])`;
  await ctx.db.update(tripFollowers).set({ missedEnd: isMissed }).where(eq(tripFollowers.tripId, trip.id));
  if (missed.length === 0 && !missedEnd) await putAway(ctx, trip, at);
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
  // The clock says it, or that nobody follows any more. Neither is a word of the phone.
  const evenFrozen = endedBy === 'time' || endedBy === 'nobody';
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
  const own = evenFrozen
    ? await themselves(ctx, traveller, trip)
    : await ctx.emergencies.readers(memberId, [memberId]);
  announce(ctx, trip, readers, own);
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
  if (trip.endedAt) return trip;
  // Also if it is over in truth, and this device of theirs must not say so: what is ended here all may know.
  await during(ctx, and(eq(trips.id, id), or(isRunning, trips.missedEnd)), (running, traveller) =>
    finish(ctx, running, traveller, { status: 'ended', at: ctx.clock.now(), by: 'traveller' }),
  );
  return tripOf(ctx, me, id);
}

/**
 * Somebody is no longer in the family. A trip of theirs is over, and they see nobody else's any more. Nobody goes on
 * believing that somebody sees them, or that they see somebody. That is also so for whoever does not know yet that a
 * trip has ended, because they are left out of a silent SOS.
 */
export async function forget(ctx: Ctx, member: Member, how: Departure): Promise<void> {
  const { id: memberId, familyId } = member;
  await ctx.db.transaction(async (tx) => {
    const isKeptBack = and(eq(tripFollowers.tripId, trips.id), eq(tripFollowers.missedEnd, true));
    const missed = exists(
      tx
        .select({ one: sql`1` })
        .from(tripFollowers)
        .where(isKeptBack),
    );
    const rows = await tx
      .select()
      .from(trips)
      .where(and(eq(trips.familyId, familyId), or(isRunning, trips.missedEnd, missed)))
      .for('update');
    const here = await ctx.access.family(familyId);
    // When all leave together it is one after the other. Whoever was before this member has no trip any more.
    const leaving = how.family.slice(how.family.findIndex((one) => one.id === memberId));
    const those: { trip: Running; truth: Running; traveller: Member }[] = [];
    for (const truth of await withFollowers(ctx, rows)) {
      const traveller = [...here, ...leaving].find((one) => one.id === truth.memberId);
      if (!traveller) continue;
      const trip = truth.endedAt ? await believed(ctx, truth, traveller, how.family) : truth;
      if (trip) those.push({ trip, truth, traveller });
    }
    await tx.delete(tripFollowers).where(eq(tripFollowers.memberId, memberId));
    for (const { trip, truth, traveller } of those) {
      if (traveller.id === memberId) {
        await partWith(ctx, trip, truth, traveller, how);
        continue;
      }
      const gone = truth.followers.filter((follower) => follower.memberId === memberId);
      if (gone.length === 0) continue;
      await clearFollowers(ctx, { ...truth, followers: gone });
      // Otherwise the turn of the traveller comes.
      if (here.includes(traveller)) await loseOne(ctx, trip, truth, traveller, memberId);
    }
  });
}

/** `trip` is as whoever hears of it now knows it, `truth` as it is, see `believed`. */
async function partWith(
  ctx: Ctx,
  trip: Running,
  truth: Running,
  traveller: Member,
  how: Departure,
): Promise<void> {
  const at = ctx.clock.now();
  const end = { status: 'ended', at, by: 'traveller' } as const;
  const gone = { ...traveller, hasLeft: true };
  let over: Running = { ...trip, status: 'ended', endedAt: at, endedBy: 'traveller' };
  // Whoever has heard of the end goes on reading that one, and all the others this one, see `knownTo`.
  if (truth.endedAt) await putAway(ctx, truth, at);
  else over = await close(ctx, truth, traveller.userId, end, idsOf(truth));
  const own = truth.endedAt ? await unaware(ctx, traveller, truth) : await themselves(ctx, traveller, truth);
  announce(ctx, over, await knowing(ctx, over), own);
  await clearFollowers(ctx, over);
  await tellGone(ctx, gone, over, how);
  if (how.account || own.length === 0) return;
  await tellTraveller(ctx, gone, over, 'nobody', truth.endedAt ? await callersOf(ctx, traveller) : []);
}

/** One of those who see the trip is gone. */
async function loseOne(
  ctx: Ctx,
  trip: Running,
  truth: Running,
  traveller: Member,
  goneId: string,
): Promise<void> {
  const left = truth.followers.filter(({ memberId }) => memberId !== goneId);
  const next: Running = { ...trip, followers: trip.followers.filter((one) => left.includes(one)) };
  const end = { status: 'ended', at: ctx.clock.now(), by: 'nobody' } as const;
  if (!truth.endedAt) {
    if (left.length === 0) return finish(ctx, next, traveller, end);
    announce(ctx, next, await knowing(ctx, next), await themselves(ctx, traveller, next));
    return showTraveller(ctx, traveller, next);
  }
  const own = await unaware(ctx, traveller, truth);
  const callers = await callersOf(ctx, traveller);
  if (left.length > 0) {
    announce(ctx, next, await knowing(ctx, next), own);
    if (own.length > 0) await showTraveller(ctx, traveller, { ...next, followers: left }, callers);
  } else if (own.length > 0) {
    // Nobody but the traveller can look at it any more, so this is the truth from now on.
    const over = await close(ctx, next, traveller.userId, end, []);
    await tellEnd(ctx, traveller, over, own);
    await tellTraveller(ctx, traveller, over, 'nobody', callers);
  }
}

/** The devices of the traveller on which a trip goes on that has ended during a silent SOS. */
const unaware = async (ctx: Ctx, traveller: Member, truth: Running): Promise<string[]> =>
  truth.missedEnd ? elsewhere(ctx, traveller) : [];

/**
 * For whoever was left out it begins only now, and nobody sets off for a time that has passed. The next position says when
 * they are expected. A time that the traveller has chosen stays.
 */
async function awaitAnew(ctx: Ctx, trip: Running): Promise<Running> {
  if (trip.dueAt || !trip.awaitedAt || trip.awaitedAt > ctx.clock.now()) return trip;
  const change = { status: 'active' as const, awaitedAt: null, etaAt: null };
  await ctx.db.update(trips).set(change).where(eq(trips.id, trip.id));
  return { ...trip, ...change };
}

/** A silent SOS of the traveller is over. Whoever was left out of it hears now which trips have begun or ended. */
export async function catchUp(
  ctx: Ctx,
  { userId, memberIds, from }: BusEvents['silence.over'],
): Promise<void> {
  const travellers = await ctx.access.memberships(userId);
  await ctx.db.transaction(async (tx) => {
    const theirs = inArray(
      trips.memberId,
      travellers.map((traveller) => traveller.id),
    );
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
      .where(and(theirs, or(isRunning, gte(trips.endedAt, from)), missedSomething))
      .for('update');
    for (const row of await withFollowers(ctx, rows)) {
      const traveller = travellers.find((member) => member.id === row.memberId);
      if (!traveller) continue;
      if (row.endedAt) await putAway(ctx, row, row.endedAt);
      const isNew = !row.endedAt && (row.missedStart || row.followers.some((one) => one.missedStart));
      const trip = isNew ? await awaitAnew(ctx, row) : row;
      const family = await ctx.access.family(trip.familyId);
      const missed = trip.followers.filter(
        (one) => memberIds.includes(one.memberId) && (trip.endedAt ? one.missedEnd : one.missedStart),
      );
      const [member] = family.filter(({ id }) => missed.some(({ memberId }) => memberId === id));
      // Their other devices have missed the same.
      const isMissed = trip.endedAt ? trip.missedEnd : trip.missedStart;
      const others = isMissed ? await elsewhere(ctx, traveller) : [];
      const known = member
        ? await knownTo(ctx, member, trip)
        : others.length > 0 && (await askedElsewhere(userId, () => knownTo(ctx, traveller, trip)));
      if (!known) continue;
      const news: Running = { ...known, followers: missed };
      if (!trip.endedAt) {
        await watch(ctx, traveller, trip);
        await tellStart(ctx, traveller, news, others);
        if (isMissed) await showTraveller(ctx, traveller, trip);
      } else if (known.endedBy !== 'time') {
        await tellEnd(ctx, traveller, news, others);
        if (isMissed) await clearTraveller(ctx, traveller, trip);
      }
    }
    // Still late, and nobody has asked, see `beLate`.
    const isUnasked = and(eq(trips.status, 'late'), isNull(trips.checkinId), gte(trips.startedAt, from));
    const unasked = await tx.select().from(trips).where(and(theirs, isUnasked));
    for (const trip of await withFollowers(ctx, unasked)) {
      if (trip.awaitedAt) await askAbout(ctx, trip, trip.awaitedAt);
    }
  });
}
