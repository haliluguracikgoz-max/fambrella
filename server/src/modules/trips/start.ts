import { and, eq, or } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import { askedOn } from '../../core/asking.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import type { LocPoint, Point } from '../../core/shapes.ts';
import { plus } from '../../core/time.ts';
import { places, tripFollowers, trips } from '../../db/schema/index.ts';
import { sideOf } from '../places/stay.ts';
import { estimate, isBelievable, roundedTime } from './eta.ts';
import { finish } from './ending.ts';
import { showTraveller, tellFollowers } from './news.ts';
import { knownTo, tripOf } from './seen.ts';
import type { Dest, Estimate, NewTrip, Trip } from './shapes.ts';
import {
  announce,
  circleOf,
  during,
  hearing,
  isRunning,
  listenFrom,
  LONGEST,
  secretly,
  shownMetres,
  watch,
  withFollowers,
  type Running,
} from './trips.ts';

/** A point on the map has no edge. This is how close counts as there. */
const POINT_RADIUS_M = 100;
/** A phone at rest says every quarter of an hour where it is. */
const FRESH = '1h';
/** Perhaps they sit in the car already. How they moved in this time says so. */
export const JUST_BEFORE = '5m';

export async function startTrip(ctx: Ctx, me: Member, wanted: NewTrip): Promise<Trip> {
  const now = ctx.clock.now();
  const { id, dueAt = null } = wanted;
  const chosen = await ctx.access.members(me, [...new Set(wanted.followerIds)]);
  const followerIds = chosen.map((member) => member.id).filter((memberId) => memberId !== me.id);
  if (followerIds.length === 0) throw refused('trips.nobodyChosen');
  // Being seen on the way protects, but the followers read what somebody writes about a point on the map.
  if ('name' in wanted.dest && wanted.dest.name !== undefined) ctx.access.requireNotSuspended(me);

  return ctx.db.transaction(async (tx) => {
    const same = await already(ctx, me, id);
    if (same) return same;
    // They would not see them, and whoever is on the way would rely on it.
    const off = chosen.find((member) => member.offSince);
    if (off) throw isOff(off);
    if (dueAt && dueAt <= now) throw refused('trips.dueInPast');
    if (dueAt && dueAt > plus(now, LONGEST)) throw refused('trips.dueTooFar');

    const dest = await destination(ctx, me, wanted.dest);
    const ahead = await lookAhead(ctx, me, circleOf(dest));
    const isElsewhere = ahead && ['outside', 'far'].includes(sideOf(circleOf(dest), ahead.here) ?? '');
    const etaAt = isElsewhere ? roundedTime(ahead.etaAt) : null;
    const [row] = await tx
      .insert(trips)
      .values({
        ...(id && { id }),
        ...dest,
        familyId: me.familyId,
        memberId: me.id,
        status: 'active',
        startedAt: now,
        missedStart: (await secretly(ctx, me)) !== null,
        dueAt,
        awaitedAt: dueAt ?? etaAt,
        heardAt: ahead?.here.at ?? null,
        ...(isElsewhere && {
          awayAt: now,
          etaAt,
          toldEtaAt: etaAt,
          expectedAt: ahead.etaAt,
          remainingM: shownMetres(ahead.remainingM),
          lengthM: ahead.remainingM,
        }),
      })
      .onConflictDoNothing()
      .returning();
    if (!row) {
      const other = await already(ctx, me, id);
      if (other) return other;
      throw new AppError('not_found');
    }
    const told = await ctx.emergencies.mayHear(me.id, followerIds);
    const followers = await tx
      .insert(tripFollowers)
      .values(
        followerIds.map((memberId) => ({ tripId: row.id, memberId, missedStart: !told.includes(memberId) })),
      )
      .returning();
    const trip: Running = { ...row, followers };
    await watch(ctx, me, trip);
    await listenFrom(ctx, trip.id, now);
    await tellStart(ctx, me, trip, [me.id]);
    await showTraveller(ctx, me, trip);
    return tripOf(ctx, me, trip.id);
  });
}

/** Tells the followers of `trip`, and in the feed also `others`, that it has begun. */
export async function tellStart(
  ctx: Ctx,
  traveller: Member,
  trip: Running,
  others: string[] = [],
): Promise<void> {
  const { id: tripId, familyId, memberId, destName, startedAt } = trip;
  const readers = await hearing(ctx, trip);
  await ctx.feed.add({
    type: 'trip.started',
    familyId,
    actorId: memberId,
    subjectId: memberId,
    at: startedAt,
    data: { tripId, name: destName },
    visibleTo: [...others, ...readers],
    // Twice when somebody learns it later.
    once: `trip:${tripId}:started:${startedAt.getTime()}`,
  });
  announce(ctx, trip, readers, await ctx.emergencies.readers(memberId, [memberId]));
  await tellFollowers(ctx, traveller, trip, 'started');
}

/** When they would be there if they set off now. */
export async function estimateTo(ctx: Ctx, me: Member, wanted: Dest): Promise<Estimate> {
  const ahead = await lookAhead(ctx, me, circleOf(await destination(ctx, me, wanted)));
  return ahead
    ? { etaAt: roundedTime(ahead.etaAt), remainingM: shownMetres(ahead.remainingM) }
    : { etaAt: null, remainingM: null };
}

/** From where the phone was last. Null when it has not said that. */
async function lookAhead(
  ctx: Ctx,
  me: Member,
  dest: Point,
): Promise<{ here: LocPoint; etaAt: Date; remainingM: number } | null> {
  const now = ctx.clock.now();
  const fixes = (await ctx.positions.trail(me, me, plus(now, `-${FRESH}`))).filter(isBelievable);
  const here = fixes.at(-1);
  if (!here) return null;
  const since = plus(here.at, `-${JUST_BEFORE}`);
  const ahead = estimate(
    dest,
    fixes.filter((fix) => fix.at >= since),
    null,
  );
  if (!ahead) return null;
  // They set off now, not when the phone was last heard.
  const left = ahead.etaAt.getTime() - here.at.getTime();
  return { here, etaAt: new Date(now.getTime() + left), remainingM: ahead.remainingM };
}

/**
 * The app sends a trip again when the answer got lost, and gets the first result. Another one that is still running
 * has to be ended first.
 */
async function already(ctx: Ctx, me: Member, id: string | undefined): Promise<Trip | null> {
  const isOpen = or(isRunning, trips.missedEnd, id === undefined ? undefined : eq(trips.id, id));
  const rows = await ctx.db
    .select()
    .from(trips)
    .where(and(eq(trips.memberId, me.id), isOpen));
  const mine = await withFollowers(ctx, rows);
  const same = mine.find((trip) => trip.id === id);
  if (same) return tripOf(ctx, me, same.id);
  for (const trip of mine) {
    const known = await knownTo(ctx, me, trip);
    if (known && !known.endedAt) {
      throw new AppError('conflict', { text: { key: 'trips.alreadyRunning' }, details: { tripId: trip.id } });
    }
    if (!known && !trip.endedAt) await endInSilence(ctx, me, trip.id);
  }
  return null;
}

/**
 * This device must not say that a trip is running, which was started on the phone that has called for help in silence.
 * There is only one at a time, so that one is over, and only that phone and whoever knows of the SOS hears of it.
 */
async function endInSilence(ctx: Ctx, { userId }: Member, id: string): Promise<void> {
  const caller = await ctx.emergencies.caller(userId);
  if (!caller) return;
  await askedOn({ userId, deviceId: caller.deviceId }, () =>
    during(ctx, eq(trips.id, id), (trip, traveller) =>
      finish(ctx, trip, traveller, { status: 'ended', at: ctx.clock.now(), by: 'traveller' }),
    ),
  );
}

const refused = (key: 'trips.nobodyChosen' | 'trips.dueInPast' | 'trips.dueTooFar') =>
  new AppError('invalid_request', { text: { key } });
const isOff = ({ displayName: name }: Member) =>
  new AppError('conflict', { text: { key: 'trips.followerOff', params: { name } } });

/** A copy, so that the trip stays true when the place changes. */
async function destination(ctx: Ctx, me: Member, dest: Dest) {
  if (!('placeId' in dest)) {
    return {
      destPlaceId: null,
      destName: dest.name ?? null,
      destKind: 'other' as const,
      destLat: dest.lat,
      destLng: dest.lng,
      destRadiusM: POINT_RADIUS_M,
    };
  }
  const [place] = await ctx.db
    .select()
    .from(places)
    .where(and(eq(places.id, dest.placeId), eq(places.familyId, me.familyId)));
  if (!place) throw new AppError('not_found');
  const { id, name, kind, lat, lng, radiusM } = place;
  return {
    destPlaceId: id,
    destName: name,
    destKind: kind,
    destLat: lat,
    destLng: lng,
    destRadiusM: radiusM,
  };
}
