import { and, desc, eq, exists, inArray, lt, or, sql } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { page, readCursor } from '../../core/shapes.ts';
import { plus } from '../../core/time.ts';
import { places, tripFollowers, trips, type TripRow } from '../../db/schema/index.ts';
import { sideOf } from '../places/stay.ts';
import { estimate } from './eta.ts';
import { showTraveller, tellFollowers } from './news.ts';
import type { NewTrip, Trip, TripQuery } from './shapes.ts';

/** A point on the map has no edge. This is how close counts as there. */
const POINT_RADIUS_M = 100;
/** Without anything to go by, a trip lasts no longer than this, and nobody plans further ahead either. */
const LONGEST = '12h';
/** After the time at which somebody is awaited. */
const LATE = '15m';
const FORGOTTEN = '3h';
/** So often the phone says where it is. A map that is open asks for more by itself. */
const EVERY_SEC = 30;
/** After this long the followers read that nothing was heard. */
export const SILENT = '10m';

export type Running = TripRow & { followerIds: string[] };

export const isRunning = inArray(trips.status, ['active', 'late']);
type Destination = Pick<TripRow, 'destLat' | 'destLng' | 'destRadiusM'>;
export const circleOf = ({ destLat, destLng, destRadiusM }: Destination) => ({
  lat: destLat,
  lng: destLng,
  radiusM: destRadiusM,
});

export async function withFollowers(ctx: Ctx, rows: TripRow[]): Promise<Running[]> {
  if (rows.length === 0) return [];
  const followers = await ctx.db
    .select()
    .from(tripFollowers)
    .where(
      inArray(
        tripFollowers.tripId,
        rows.map((row) => row.id),
      ),
    );
  return rows.map((row) => ({
    ...row,
    followerIds: followers.filter(({ tripId }) => tripId === row.id).map(({ memberId }) => memberId),
  }));
}

export const toTrip = (row: Running): Trip => ({
  id: row.id,
  memberId: row.memberId,
  dest: {
    placeId: row.destPlaceId,
    name: row.destName,
    kind: row.destKind,
    lat: row.destLat,
    lng: row.destLng,
    radiusM: row.destRadiusM,
  },
  followerIds: row.followerIds,
  status: row.status,
  startedAt: row.startedAt,
  dueAt: row.dueAt,
  etaAt: row.etaAt,
  remainingM: row.remainingM,
  endedAt: row.endedAt,
});

/** Only the traveller and the followers know of a trip. */
const known = (ctx: Ctx, me: Member) =>
  and(
    eq(trips.familyId, me.familyId),
    or(
      eq(trips.memberId, me.id),
      exists(
        ctx.db
          .select({ one: sql`1` })
          .from(tripFollowers)
          .where(and(eq(tripFollowers.tripId, trips.id), eq(tripFollowers.memberId, me.id))),
      ),
    ),
  );

export async function tripsOf(ctx: Ctx, me: Member, { status, limit, before }: TripQuery) {
  const cursor = readCursor(before);
  const rows = await ctx.db
    .select()
    .from(trips)
    .where(
      and(
        known(ctx, me),
        status === 'active' ? isRunning : undefined,
        cursor
          ? or(lt(trips.startedAt, cursor.at), and(eq(trips.startedAt, cursor.at), lt(trips.id, cursor.id)))
          : undefined,
      ),
    )
    .orderBy(desc(trips.startedAt), desc(trips.id))
    .limit(limit + 1);
  return page(await withFollowers(ctx, rows), limit, ({ startedAt, id }) => ({ at: startedAt, id }), toTrip);
}

export async function tripOf(ctx: Ctx, me: Member, id: string): Promise<Running> {
  const rows = await ctx.db
    .select()
    .from(trips)
    .where(and(eq(trips.id, id), known(ctx, me)));
  const [trip] = await withFollowers(ctx, rows);
  if (!trip) throw new AppError('not_found');
  return trip;
}

export async function startTrip(ctx: Ctx, me: Member, wanted: NewTrip): Promise<Trip> {
  const now = ctx.clock.now();
  const { id, dueAt = null } = wanted;
  const followers = (await ctx.access.members(me, [...new Set(wanted.followerIds)])).filter(
    (follower) => follower.id !== me.id,
  );
  if (followers.length === 0) throw refused('trips.nobodyFollows');

  return ctx.db.transaction(async (tx) => {
    const same = await already(ctx, me, id);
    if (same) return same;
    if (dueAt && dueAt <= now) throw refused('trips.dueInPast');
    if (dueAt && dueAt > plus(now, LONGEST)) throw refused('trips.dueTooFar');

    const dest = await destination(ctx, me, wanted.dest);
    const [last] = (await ctx.positions.trail(me, me, plus(now, '-1h'), new Date(now.getTime() + 1))).slice(
      -1,
    );
    const isElsewhere = last && ['outside', 'far'].includes(sideOf(circleOf(dest), last) ?? '');
    const first = isElsewhere ? estimate({ lat: dest.destLat, lng: dest.destLng }, [last], null) : null;
    const wait = first && last ? first.etaAt.getTime() - last.at.getTime() : null;
    const etaAt = wait === null ? null : new Date(now.getTime() + wait);
    const [row] = await tx
      .insert(trips)
      .values({
        ...(id && { id }),
        ...dest,
        familyId: me.familyId,
        memberId: me.id,
        status: 'active',
        startedAt: now,
        dueAt,
        etaAt,
        expectedAt: etaAt,
        toldEtaAt: etaAt,
        heardAt: last?.at ?? null,
        remainingM: first && shownMetres(first.remainingM),
        lengthM: first?.remainingM ?? null,
        awaitedAt: dueAt ?? etaAt,
        awayAt: isElsewhere ? now : null,
      })
      .onConflictDoNothing()
      .returning();
    if (!row) {
      const other = await already(ctx, me, id);
      if (other) return other;
      throw new AppError('not_found');
    }
    const followerIds = followers.map((follower) => follower.id);
    await tx.insert(tripFollowers).values(followerIds.map((memberId) => ({ tripId: row.id, memberId })));
    const trip: Running = { ...row, followerIds };
    await watch(ctx, me, trip);
    await listenFrom(ctx, trip.id, now);
    await ctx.feed.add({
      type: 'trip.started',
      familyId: me.familyId,
      actorId: me.id,
      subjectId: me.id,
      data: { tripId: trip.id, name: trip.destName },
      visibleTo: [me.id, ...followerIds],
      once: `trip:${trip.id}:started`,
    });
    announce(ctx, trip);
    await tellFollowers(ctx, me, trip, 'started');
    await showTraveller(ctx, me, trip);
    return toTrip(trip);
  });
}

/**
 * The app sends a trip again when the answer got lost, and gets the first result. Another one that is still running
 * has to be ended first.
 */
async function already(ctx: Ctx, me: Member, id: string | undefined): Promise<Trip | null> {
  const rows = await ctx.db
    .select()
    .from(trips)
    .where(and(eq(trips.memberId, me.id), id === undefined ? isRunning : or(isRunning, eq(trips.id, id))));
  const mine = await withFollowers(ctx, rows);
  const same = mine.find((trip) => trip.id === id);
  if (same) return toTrip(same);
  const [other] = mine;
  if (!other) return null;
  throw new AppError('conflict', { text: { key: 'trips.alreadyRunning' }, details: { tripId: other.id } });
}

const refused = (key: 'trips.nobodyFollows' | 'trips.dueInPast' | 'trips.dueTooFar') =>
  new AppError('invalid_request', { text: { key } });

async function destination(ctx: Ctx, me: Member, dest: NewTrip['dest']) {
  if ('placeId' in dest) {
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
  return {
    destPlaceId: null,
    destName: dest.name,
    destKind: 'other' as const,
    destLat: dest.lat,
    destLng: dest.lng,
    destRadiusM: POINT_RADIUS_M,
  };
}

/**
 * Opens the position to the followers, whatever they see otherwise, and lets the phone report often. Everything ends
 * by itself: a trip that was forgotten must not show for ever where somebody is.
 */
export async function watch(ctx: Ctx, me: Member, trip: Running): Promise<void> {
  const { id: tripId, awaitedAt, startedAt, followerIds } = trip;
  const reason = `trip:${tripId}`;
  const until = awaitedAt ? plus(awaitedAt, FORGOTTEN) : plus(startedAt, LONGEST);
  await ctx.grants.give({ subjectId: me.id, viewerIds: followerIds, reason, until });
  await ctx.live.request(me.userId, { reason, until, intervalSec: EVERY_SEC });
  await ctx.jobs.schedule({
    key: `${reason}:expire`,
    kind: 'trip.expire',
    runAt: until,
    payload: { tripId },
  });
  if (!awaitedAt || trip.status === 'late') return;
  await ctx.jobs.schedule({
    key: `${reason}:late`,
    kind: 'trip.late',
    runAt: plus(awaitedAt, LATE),
    payload: { tripId },
  });
}

export const listenFrom = (ctx: Ctx, tripId: string, at: Date): Promise<void> =>
  ctx.jobs.schedule({
    key: `trip:${tripId}:silent`,
    kind: 'trip.silent',
    runAt: plus(at, SILENT),
    payload: { tripId },
  });

export const announce = (ctx: Ctx, { id, familyId, memberId, followerIds }: Running): void =>
  ctx.ws.toMembers([memberId, ...followerIds], { type: 'trip.changed', familyId, data: { id, memberId } });

/** "4,8 km", not "4.812 m": more would pretend to know the road. */
export function shownMetres(metres: number): number {
  const step = metres < 1000 ? 50 : metres < 10_000 ? 100 : 1000;
  return Math.round(metres / step) * step;
}
