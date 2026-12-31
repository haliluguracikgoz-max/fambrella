import { and, desc, eq, exists, lt, or, sql, type SQL } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import { askedElsewhere } from '../../core/asking.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import type { Text } from '../../core/i18n.ts';
import type { Words } from '../../core/notify.ts';
import { page, readCursor } from '../../core/shapes.ts';
import { plus } from '../../core/time.ts';
import { members, tripFollowers, trips } from '../../db/schema/index.ts';
import { whereIs, whereText } from '../sos/where.ts';
import { isBelievable } from './eta.ts';
import type { Trip, TripQuery, Way } from './shapes.ts';
import { circleOf, closesAt, idsOf, isRunning, LATE, SILENT, withFollowers, type Running } from './trips.ts';

/** Who sees which trip, and how much of it. Only the traveller and the followers know that there is one. */

const follows = (ctx: Ctx, me: Member, also?: SQL) =>
  exists(
    ctx.db
      .select({ one: sql`1` })
      .from(tripFollowers)
      .where(and(eq(tripFollowers.tripId, trips.id), eq(tripFollowers.memberId, me.id), also)),
  );
const known = (ctx: Ctx, me: Member) =>
  and(eq(trips.familyId, me.familyId), or(eq(trips.memberId, me.id), follows(ctx, me)));

export async function tripsOf(ctx: Ctx, me: Member, { status, memberId, limit, before }: TripQuery) {
  const cursor = readCursor(before);
  const rows = await ctx.db
    .select()
    .from(trips)
    .where(
      and(
        known(ctx, me),
        memberId === undefined ? undefined : eq(trips.memberId, memberId),
        status &&
          or(
            isRunning,
            and(eq(trips.memberId, me.id), trips.missedEnd),
            follows(ctx, me, eq(tripFollowers.missedEnd, true)),
          ),
        cursor
          ? or(lt(trips.startedAt, cursor.at), and(eq(trips.startedAt, cursor.at), lt(trips.id, cursor.id)))
          : undefined,
      ),
    )
    .orderBy(desc(trips.startedAt), desc(trips.id))
    .limit(limit + 1);
  const all = page(
    await withFollowers(ctx, rows),
    limit,
    ({ startedAt, id }) => ({ at: startedAt, id }),
    (row) => row,
  );
  const items: Trip[] = [];
  for (const row of all.items) {
    const trip = await knownTo(ctx, me, row);
    if (trip && (!status || trip.endedAt === null)) items.push(await toTrip(ctx, me, trip));
  }
  return { ...all, items };
}

export async function tripOf(ctx: Ctx, me: Member, id: string): Promise<Trip> {
  const rows = await ctx.db
    .select()
    .from(trips)
    .where(and(eq(trips.id, id), known(ctx, me)));
  const [row] = await withFollowers(ctx, rows);
  const trip = row && (await knownTo(ctx, me, row));
  if (!trip) throw new AppError('not_found');
  return toTrip(ctx, me, trip);
}

/** The way so far, as far as the reader may see it. */
export async function wayOf(ctx: Ctx, me: Member, id: string): Promise<Way> {
  const { memberId, startedAt, endedAt } = await tripOf(ctx, me, id);
  const traveller = (await ctx.access.everybody(me.familyId)).find((member) => member.id === memberId);
  if (!traveller) return { points: [] };
  const until = endedAt ? new Date(endedAt.getTime() + 1) : undefined;
  const fixes = await ctx.positions.trail(me, traveller, startedAt, until);
  return {
    points: fixes
      .filter(isBelievable)
      .map(({ at, lat, lng, accuracy }) => [Math.floor(at.getTime() / 1000), lat, lng, accuracy]),
  };
}

/** "Okul", or for a point without a name "Evden 1,2 km". */
export async function destinationName(ctx: Ctx, trip: Running): Promise<Words> {
  const elsewhere: Text = { key: 'trips.onTheMap' };
  return trip.destName ?? whereText(await whereIs(ctx, trip.familyId, circleOf(trip))) ?? elsewhere;
}

/** `trip` as `knownTo` gives it. */
export async function toTrip(ctx: Ctx, reader: Member, trip: Running): Promise<Trip> {
  const name = await destinationName(ctx, trip);
  const { id, memberId, status, startedAt, dueAt, awaitedAt, checkinId, endedAt, endedBy } = trip;
  return {
    id,
    memberId,
    dest: {
      placeId: trip.destPlaceId,
      name: typeof name === 'string' ? name : ctx.t(reader, name.key, name.params),
      kind: trip.destKind,
      ...circleOf(trip),
    },
    followerIds: idsOf(trip),
    status,
    startedAt,
    dueAt,
    awaitedAt,
    etaAt: endedAt ? null : trip.etaAt,
    remainingM: status === 'arrived' ? null : trip.remainingM,
    silentSince: trip.isSilent && !endedAt ? (trip.heardAt ?? startedAt) : null,
    checkinId,
    endedAt,
    endedBy,
  };
}

/**
 * What this member may know of a trip. Null: for them there is none.
 *
 * Whoever is left out of a silent SOS of the traveller hears nothing the phone says meanwhile. What they missed they
 * learn when it is over, as if the phone had only then found its connection again. Until then the trip goes on for
 * them as it does without a word: late, and closed in the end.
 *
 * The same goes for the traveller on every device but the one that called. When the traveller is no longer in the family,
 * it is over for everybody. `traveller`: as they were before that, if they leave at this very moment.
 */
export async function knownTo(
  ctx: Ctx,
  member: Member,
  trip: Running,
  traveller?: Member,
): Promise<Running | null> {
  const follower = trip.followers.find(({ memberId }) => memberId === member.id);
  if (follower) return asSeenBy(ctx, member, trip, follower, traveller);
  const isHidden = (await ctx.emergencies.hiddenFrom(member, [member])).has(member.id);
  const known = isHidden ? await asSeenBy(ctx, member, trip, trip, traveller) : trip;
  // Their own phone is in their hand.
  return known && { ...known, isSilent: false };
}

async function asSeenBy(
  ctx: Ctx,
  member: Member,
  trip: Running,
  { missedStart, missedEnd }: Pick<Running, 'missedStart' | 'missedEnd'>,
  as?: Member,
): Promise<Running | null> {
  if (!missedStart && !missedEnd && !trip.isSilent) return trip;
  const everybody = as ? [] : await ctx.access.everybody(trip.familyId);
  const traveller = as ?? everybody.find(({ id }) => id === trip.memberId);
  if (!traveller) return trip;
  const learned = (at: Date) => ctx.emergencies.knownFrom(member, traveller, at);
  const startedAt = missedStart ? await learned(trip.startedAt) : trip.startedAt;
  // A phone without a connection starts no trip, and one that was over before they could know was never there.
  if (!startedAt || (missedStart && trip.endedAt && trip.endedAt <= startedAt)) return null;
  const cutOff = await ctx.emergencies.cutOff(traveller.userId);
  // Whoever knows of the SOS knows that the phone is not silent at all.
  const isSilent = trip.isSilent && (cutOff.size === 0 || cutOff.has(member.id));
  const known = { ...trip, startedAt, isSilent };
  if (!missedEnd || !trip.endedAt) return known;
  const endedAt = await learned(trip.endedAt);
  const leftAt = traveller.hasLeft ? await leftAtOf(ctx, traveller) : null;
  if (leftAt && leftAt < closesAt(trip) && !(endedAt && endedAt <= leftAt)) {
    return { ...known, status: 'ended', endedAt: leftAt, endedBy: 'traveller' };
  }
  return endedAt && endedAt < closesAt(trip) ? { ...known, endedAt } : withoutWord(known, ctx.clock.now());
}

async function leftAtOf(ctx: Ctx, { id }: Member): Promise<Date | null> {
  const [row] = await ctx.db.select({ leftAt: members.leftAt }).from(members).where(eq(members.id, id));
  return row?.leftAt ?? null;
}

/**
 * A trip that has ended during a silent SOS, as it goes on for those who have not heard of that: they are its followers
 * here, and if there are none it goes on at least on the other devices of the traveller. Null: everybody knows.
 */
export async function believed(
  ctx: Ctx,
  truth: Running,
  traveller: Member,
  family: Member[],
): Promise<Running | null> {
  const goesOn = async (member: Member) => {
    const known = await knownTo(ctx, member, truth, traveller);
    return known !== null && (!known.endedAt || known.endedBy === 'time');
  };
  const followers = [];
  for (const follower of truth.followers.filter((one) => one.missedEnd)) {
    const member = family.find((one) => one.id === follower.memberId);
    if (member && (await goesOn(member))) followers.push(follower);
  }
  const isOpenElsewhere =
    truth.missedEnd && (await askedElsewhere(traveller.userId, () => goesOn(traveller)));
  return followers.length > 0 || isOpenElsewhere
    ? { ...withoutWord(truth, ctx.clock.now()), followers }
    : null;
}

/** What has become of a trip by now when nothing more was heard. */
export function withoutWord(trip: Running, now: Date): Running {
  const { awaitedAt, heardAt, startedAt } = trip;
  const closes = closesAt(trip);
  if (now >= closes) return { ...trip, status: 'ended', endedAt: closes, endedBy: 'time' };
  return {
    ...trip,
    status: awaitedAt && now >= plus(awaitedAt, LATE) ? 'late' : 'active',
    isSilent: (heardAt ?? startedAt) <= plus(now, `-${SILENT}`),
    endedAt: null,
    endedBy: null,
  };
}
