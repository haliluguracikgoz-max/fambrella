import { and, eq, type SQL } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import type { LocPoint } from '../../core/shapes.ts';
import { later, plus } from '../../core/time.ts';
import { tripFollowers, trips } from '../../db/schema/index.ts';
import { firstStay, settle, settlesAt, sideOf } from '../places/stay.ts';
import { advance, estimate, type Course } from './eta.ts';
import { clearFollowers, clearTraveller, showTraveller, tellFollowers, tellTraveller } from './news.ts';
import type { Trip } from './shapes.ts';
import {
  announce,
  circleOf,
  isRunning,
  listenFrom,
  shownMetres,
  SILENT,
  toTrip,
  tripOf,
  watch,
  withFollowers,
  type Running,
} from './trips.ts';

/** The first minutes show whether somebody walks or takes the car. After them the time they are awaited is fixed. */
const FIRST_MINUTES = '10m';
/** How somebody came is remembered for this long. */
const RECENT = '-30m';
/** The followers hear of a new time when it is this far from the one they read. */
const WORTH_TELLING = 10 * 60_000;

const justAfter = (at: Date) => new Date(at.getTime() + 1);

/** Something happens to a running trip, while nobody else touches it. */
async function during(
  ctx: Ctx,
  which: SQL | undefined,
  fn: (trip: Running, traveller: Member) => Promise<void>,
): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const rows = await tx.select().from(trips).where(and(which, isRunning)).for('update');
    const [trip] = await withFollowers(ctx, rows);
    if (!trip) return;
    const traveller = (await ctx.access.family(trip.familyId)).find((member) => member.id === trip.memberId);
    if (traveller) await fn(trip, traveller);
  });
}

/** The phone has said where it is, or where it has been. */
export const lookAtPositions = (ctx: Ctx, member: Member, points: LocPoint[]): Promise<void> =>
  during(ctx, eq(trips.memberId, member.id), async (trip, traveller) => {
    const oldest = points.reduce<Date | null>((at, point) => (at && at <= point.at ? at : point.at), null);
    if (!oldest) return;
    const now = ctx.clock.now();
    const from = later(trip.startedAt, plus(oldest, RECENT));
    const fixes = await ctx.positions.trail(traveller, traveller, from, justAfter(now));
    const last = fixes.at(-1);
    if (!last) return;

    const circle = circleOf(trip);
    const isAway = (fix: LocPoint) => ['outside', 'far'].includes(sideOf(circle, fix) ?? '');
    const awayAt = trip.awayAt ?? fixes.find(isAway)?.at ?? null;
    const stay =
      awayAt &&
      firstStay(
        circle,
        fixes.filter((fix) => fix.at >= awayAt),
      );
    if (stay?.confirmedAt) return finish(ctx, trip, traveller, { status: 'arrived', at: stay.enteredAt });

    const course = awayAt ? nextCourse(trip, fixes) : null;
    const awaitedAt = trip.dueAt ?? awaited(trip, course, now);
    const isTold = !course || (trip.toldEtaAt && gapOf(trip.toldEtaAt, course.etaAt) < WORTH_TELLING);
    const change = {
      awayAt,
      awaitedAt,
      heardAt: trip.heardAt ? later(trip.heardAt, last.at) : last.at,
      isSilent: trip.isSilent && last.at < plus(now, `-${SILENT}`),
      ...(course && {
        etaAt: course.etaAt,
        expectedAt: course.expectedAt,
        remainingM: shownMetres(course.remainingM),
        lengthM: trip.lengthM ?? course.remainingM,
      }),
      ...(course && !isTold && { toldEtaAt: course.etaAt }),
    };
    await ctx.db.update(trips).set(change).where(eq(trips.id, trip.id));
    const next: Running = { ...trip, ...change };
    if (awaitedAt?.getTime() !== trip.awaitedAt?.getTime()) await watch(ctx, traveller, next);
    if (stay) {
      await ctx.jobs.schedule({
        key: `trip:${trip.id}:settle`,
        kind: 'trip.settle',
        runAt: settlesAt(circle, stay),
        payload: { tripId: trip.id },
      });
    }
    if (next.etaAt?.getTime() !== trip.etaAt?.getTime() || next.remainingM !== trip.remainingM) {
      announce(ctx, next);
    }
    if (next.isSilent !== trip.isSilent) await listenFrom(ctx, trip.id, now);
    if (!isTold || next.isSilent !== trip.isSilent) await tellFollowers(ctx, traveller, next, 'changed');
  });

const gapOf = (a: Date, b: Date) => Math.abs(a.getTime() - b.getTime());

/** Somebody waits for this time, so it stays as it is once the first minutes are over. */
function awaited(trip: Running, course: Course | null, now: Date): Date | null {
  if (trip.awaitedAt && now >= plus(trip.startedAt, FIRST_MINUTES)) return trip.awaitedAt;
  return course?.etaAt ?? trip.awaitedAt;
}

function nextCourse(trip: Running, fixes: LocPoint[]): Course | null {
  const { etaAt, expectedAt, heardAt, remainingM, lengthM } = trip;
  const last =
    etaAt && expectedAt && heardAt && remainingM !== null
      ? { etaAt, expectedAt, at: heardAt, remainingM }
      : null;
  const here = fixes.at(-1);
  const now = estimate({ lat: trip.destLat, lng: trip.destLng }, fixes, lengthM);
  // What comes in late does not change where they are now.
  if (!here || !now || (last && here.at <= last.at)) return last;
  return advance(last, now, here.at);
}

interface End {
  status: 'arrived' | 'ended';
  at: Date;
  /** Who ended it, when it was not the arrival. */
  by?: 'traveller' | 'nobody' | 'time';
}

/** The trip is over, and with it the view of the followers. */
async function close(ctx: Ctx, trip: Running, userId: string, { status, at }: End): Promise<Running> {
  const reason = `trip:${trip.id}`;
  const over = { status, endedAt: at, remainingM: null, etaAt: null };
  await ctx.db.update(trips).set(over).where(eq(trips.id, trip.id));
  await ctx.jobs.cancel(reason);
  await ctx.live.end(userId, reason);
  await ctx.grants.end(trip.memberId, reason);
  announce(ctx, trip);
  return { ...trip, ...over };
}

async function finish(ctx: Ctx, trip: Running, traveller: Member, end: End): Promise<void> {
  const { id: tripId, familyId, memberId, followerIds, destName } = trip;
  const { status, at, by = 'traveller' } = end;
  const over = await close(ctx, trip, traveller.userId, end);
  await ctx.feed.add({
    type: status === 'arrived' ? 'trip.arrived' : 'trip.ended',
    familyId,
    subjectId: memberId,
    data: { tripId, name: destName },
    visibleTo: [memberId, ...followerIds],
    once: `trip:${tripId}:over`,
  });
  const event = { tripId, familyId, memberId, followerIds, destName, at };
  if (status === 'arrived') {
    await tellFollowers(ctx, traveller, over, 'arrived');
    await tellTraveller(ctx, traveller, over, 'arrived');
    await ctx.bus.emit('trip.arrived', event);
    return;
  }
  await tellFollowers(ctx, traveller, over, by === 'time' ? 'expired' : 'ended');
  if (by === 'traveller') await clearTraveller(ctx, traveller, over);
  else await tellTraveller(ctx, traveller, over, by === 'time' ? 'expired' : 'nobody');
  await ctx.bus.emit('trip.ended', { ...event, by });
}

/** The traveller has had enough of being followed. */
export async function endTrip(ctx: Ctx, me: Member, id: string): Promise<Trip> {
  const trip = await tripOf(ctx, me, id);
  if (trip.memberId !== me.id) throw new AppError('forbidden');
  await during(ctx, eq(trips.id, id), (running, traveller) =>
    finish(ctx, running, traveller, { status: 'ended', at: ctx.clock.now(), by: 'traveller' }),
  );
  return toTrip(await tripOf(ctx, me, id));
}

export const arrive = (ctx: Ctx, memberId: string, placeId: string, at: Date): Promise<void> =>
  during(ctx, and(eq(trips.memberId, memberId), eq(trips.destPlaceId, placeId)), async (trip, traveller) => {
    if (at > trip.startedAt) await finish(ctx, trip, traveller, { status: 'arrived', at });
  });

/** They came in and nothing more was heard. */
export const settleTrip = (ctx: Ctx, id: string): Promise<void> =>
  during(ctx, eq(trips.id, id), async (trip, traveller) => {
    const { awayAt } = trip;
    if (!awayAt) return;
    const now = ctx.clock.now();
    const from = later(awayAt, plus(now, RECENT));
    const circle = circleOf(trip);
    const open = firstStay(circle, await ctx.positions.trail(traveller, traveller, from, justAfter(now)));
    const { now: isConnected, lastSeenAt } = await ctx.link.reachable(traveller.userId);
    const wasHeard = open !== null && lastSeenAt !== null && lastSeenAt >= settlesAt(circle, open);
    const stay = open && settle(circle, open, now, isConnected || wasHeard);
    if (stay?.confirmedAt) await finish(ctx, trip, traveller, { status: 'arrived', at: stay.enteredAt });
  });

export const beLate = (ctx: Ctx, id: string): Promise<void> =>
  during(ctx, eq(trips.id, id), async (trip, traveller) => {
    const { familyId, memberId, followerIds, destName, awaitedAt } = trip;
    if (trip.status === 'late' || !awaitedAt) return;
    const next: Running = { ...trip, status: 'late' };
    await ctx.db.update(trips).set({ status: 'late' }).where(eq(trips.id, id));
    announce(ctx, next);
    await tellFollowers(ctx, traveller, next, 'changed');
    await ctx.bus.emit('trip.late', {
      tripId: id,
      familyId,
      memberId,
      followerIds,
      destName,
      dueAt: awaitedAt,
    });
  });

export const expire = (ctx: Ctx, id: string): Promise<void> =>
  during(ctx, eq(trips.id, id), (trip, traveller) =>
    finish(ctx, trip, traveller, { status: 'ended', at: ctx.clock.now(), by: 'time' }),
  );

/** Looks whether the phone still says where it is. */
export const listen = (ctx: Ctx, id: string): Promise<void> =>
  during(ctx, eq(trips.id, id), async (trip, traveller) => {
    const { heardAt } = trip;
    if (heardAt && heardAt > plus(ctx.clock.now(), `-${SILENT}`)) return listenFrom(ctx, id, heardAt);
    await ctx.db.update(trips).set({ isSilent: true }).where(eq(trips.id, id));
    await tellFollowers(ctx, traveller, { ...trip, isSilent: true }, 'changed');
  });

/** Somebody has left the family. A trip of theirs is over, and they follow nobody any more. */
export async function forget(
  ctx: Ctx,
  { memberId, familyId, userId }: { memberId: string; familyId: string; userId: string },
): Promise<void> {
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
      const followerIds = trip.followerIds.filter((id) => id !== memberId);
      const next: Running = { ...trip, followerIds };
      const traveller = family.find((member) => member.id === trip.memberId);
      if (trip.memberId === memberId) {
        await close(ctx, next, userId, { status: 'ended', at: now });
        await clearFollowers(ctx, next);
      } else if (traveller && followerIds.length === 0) {
        await finish(ctx, next, traveller, { status: 'ended', at: now, by: 'nobody' });
      } else if (traveller && followerIds.length < trip.followerIds.length) {
        announce(ctx, next);
        await showTraveller(ctx, traveller, next);
      }
    }
  });
}
