import { and, eq, gt, or } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { isCutOff } from '../../core/emergencies.ts';
import type { LocPoint } from '../../core/shapes.ts';
import { later, plus } from '../../core/time.ts';
import { trips } from '../../db/schema/index.ts';
import { firstStay, settle, settlesAt, sideOf, type Stay } from '../places/stay.ts';
import { finish } from './ending.ts';
import { advance, estimate, type Course } from './eta.ts';
import { tellFollowers } from './news.ts';
import { JUST_BEFORE } from './start.ts';
import {
  announce,
  circleOf,
  during,
  idsOf,
  isRunning,
  listenFrom,
  shownMetres,
  SILENT,
  watch,
  type Running,
} from './trips.ts';

/** What the phone of the traveller says: how far they are, and that they have arrived. */

/** The first minutes show whether somebody walks or takes the car. After them the time they are awaited is fixed. */
const FIRST_MINUTES = '10m';
/** How somebody came is remembered for this long. */
const RECENT = '-30m';
/** Whoever sees the trip hears of a new time when it is this far from the one they read. */
const WORTH_TELLING_MS = 10 * 60_000;

/**
 * While somebody is left out of a silent SOS of the traveller, the trip stands still: what the phone says in that time
 * changes nothing in it, neither now nor later, as if there had been no connection. This holds also when nobody of the
 * followers is left out, because the other devices of the traveller show the trip too. Whoever knows of the SOS sees the
 * way there.
 */
async function silenceOf(ctx: Ctx, trip: Running, { id, userId }: Member): Promise<(at: Date) => boolean> {
  const silences = await ctx.emergencies.silences(userId);
  return (at) => [id, ...idsOf(trip)].some((one) => isCutOff(silences, one, at));
}

/** The phone has said where it is, or where it has been. */
export async function lookAtPositions(ctx: Ctx, member: Member, points: LocPoint[]): Promise<void> {
  const [first] = points;
  const isClosed = and(eq(trips.endedBy, 'time'), gt(trips.endedAt, first?.at ?? ctx.clock.now()));
  const which = and(eq(trips.memberId, member.id), or(isRunning, isClosed));
  const [any] = await ctx.db.select({ id: trips.id }).from(trips).where(which).limit(1);
  if (!first || !any) return;
  await during(ctx, which, async (trip, traveller) => {
    const isSecret = await silenceOf(ctx, trip, traveller);
    if (isSecret(ctx.clock.now())) return;
    if (trip.endedAt) await lookBack(ctx, trip, traveller, trip.endedAt, isSecret);
    else await lookAhead(ctx, trip, traveller, first.at, isSecret);
  });
}

/** When they were first seen away from the destination, and whether they have come to stay there since. */
function stayOf(trip: Running, fixes: LocPoint[]): { awayAt: Date | null; stay: Stay | null } {
  const circle = circleOf(trip);
  const isAway = (fix: LocPoint) =>
    fix.at >= trip.startedAt && ['outside', 'far'].includes(sideOf(circle, fix) ?? '');
  const awayAt = trip.awayAt ?? fixes.find(isAway)?.at ?? null;
  const since = fixes.filter((fix) => awayAt !== null && fix.at >= awayAt);
  return { awayAt, stay: firstStay(circle, since) };
}

/** The trip was closed without an arrival, and now a phone that had been offline tells of it after all. */
async function lookBack(
  ctx: Ctx,
  trip: Running,
  traveller: Member,
  endedAt: Date,
  isSecret: (at: Date) => boolean,
): Promise<void> {
  const fixes = await ctx.positions.trail(traveller, traveller, trip.startedAt, endedAt);
  const { stay } = stayOf(
    trip,
    fixes.filter(({ at }) => !isSecret(at)),
  );
  if (stay?.confirmedAt) await finish(ctx, trip, traveller, { status: 'arrived', at: stay.enteredAt });
}

async function lookAhead(
  ctx: Ctx,
  trip: Running,
  traveller: Member,
  oldest: Date,
  isSecret: (at: Date) => boolean,
): Promise<void> {
  const now = ctx.clock.now();
  const from = later(plus(trip.startedAt, `-${JUST_BEFORE}`), plus(oldest, RECENT));
  // Without an end: the clock of the phone may run ahead.
  const fixes = (await ctx.positions.trail(traveller, traveller, from)).filter(({ at }) => !isSecret(at));
  const last = fixes.at(-1);
  if (!last || last.at < trip.startedAt) return;

  const { awayAt, stay } = stayOf(trip, fixes);
  if (stay?.confirmedAt) return finish(ctx, trip, traveller, { status: 'arrived', at: stay.enteredAt });

  const course = awayAt && nextCourse(trip, fixes);
  const awaitedAt = trip.dueAt ?? awaited(trip, course, now);
  const isTold = !course || (trip.toldEtaAt && gapOf(trip.toldEtaAt, course.etaAt) < WORTH_TELLING_MS);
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
      runAt: settlesAt(circleOf(trip), stay, now),
      payload: { tripId: trip.id },
    });
  }
  const isBack = next.isSilent !== trip.isSilent;
  if (isBack || next.etaAt?.getTime() !== trip.etaAt?.getTime() || next.remainingM !== trip.remainingM) {
    announce(ctx, next, idsOf(next));
  }
  if (isBack) await listenFrom(ctx, trip.id, now);
  if (isBack || !isTold) await tellFollowers(ctx, traveller, next, 'changed');
}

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
  const now = estimate(circleOf(trip), fixes, lengthM);
  // What comes in late does not change where they are now.
  if (!here || !now || (last && here.at <= last.at)) return last;
  return advance(last, now, here.at);
}

/** Their phone has noticed the arrival by itself. */
export const arrive = (ctx: Ctx, memberId: string, placeId: string, at: Date): Promise<void> =>
  during(
    ctx,
    and(eq(trips.memberId, memberId), eq(trips.destPlaceId, placeId), isRunning),
    async (trip, traveller) => {
      const isSecret = await silenceOf(ctx, trip, traveller);
      if (at <= trip.startedAt || isSecret(at) || isSecret(ctx.clock.now())) return;
      await finish(ctx, trip, traveller, { status: 'arrived', at });
    },
  );

/** They came in and nothing more was heard. */
export const settleTrip = (ctx: Ctx, id: string): Promise<void> =>
  during(ctx, and(eq(trips.id, id), isRunning), async (trip, traveller) => {
    const { awayAt } = trip;
    const now = ctx.clock.now();
    const isSecret = await silenceOf(ctx, trip, traveller);
    if (!awayAt || isSecret(now)) return;
    const circle = circleOf(trip);
    const fixes = await ctx.positions.trail(traveller, traveller, later(awayAt, plus(now, RECENT)));
    const open = firstStay(
      circle,
      fixes.filter(({ at }) => !isSecret(at)),
    );
    if (!open) return;
    const { now: isConnected, lastSeenAt } = await ctx.link.reachable(traveller.userId);
    const wasHeard = lastSeenAt !== null && lastSeenAt >= settlesAt(circle, open);
    const stay = settle(circle, open, now, isConnected || wasHeard);
    if (stay?.confirmedAt) await finish(ctx, trip, traveller, { status: 'arrived', at: stay.enteredAt });
  });
