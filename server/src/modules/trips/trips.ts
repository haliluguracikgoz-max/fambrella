import { asc, inArray, type SQL } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { allBut, onlyOn } from '../../core/readers.ts';
import { plus } from '../../core/time.ts';
import { tripFollowers, trips, type TripRow } from '../../db/schema/index.ts';

/** After the time at which somebody is awaited. */
export const LATE = '15m';
const FORGOTTEN = '3h';
/** Without anything to go by, a trip lasts no longer than this, and nobody plans further ahead either. */
export const LONGEST = '12h';
/** After this long everybody reads that nothing was heard. */
export const SILENT = '10m';
/** So often the phone says where it is. A map that is open asks for more by itself. */
const EVERY_SEC = 30;

type Follower = Omit<typeof tripFollowers.$inferSelect, 'tripId'>;
export type Running = TripRow & { followers: Follower[] };

export const isRunning = inArray(trips.status, ['active', 'late']);
export const idsOf = (trip: Running): string[] => trip.followers.map(({ memberId }) => memberId);

type Circle = Pick<TripRow, 'destLat' | 'destLng' | 'destRadiusM'>;
export const circleOf = ({ destLat, destLng, destRadiusM }: Circle) => ({
  lat: destLat,
  lng: destLng,
  radiusM: destRadiusM,
});

/** When a trip that nobody ends is over: it must not show for ever where somebody is. */
export const closesAt = ({ awaitedAt, startedAt }: Pick<TripRow, 'awaitedAt' | 'startedAt'>): Date =>
  awaitedAt ? plus(awaitedAt, FORGOTTEN) : plus(startedAt, LONGEST);

export async function withFollowers(ctx: Ctx, rows: TripRow[]): Promise<Running[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const all = await ctx.db
    .select()
    .from(tripFollowers)
    .where(inArray(tripFollowers.tripId, ids))
    // A fixed order. Without it the row that changed last comes last, which would show who was left out of an SOS.
    .orderBy(asc(tripFollowers.memberId));
  return rows.map((row) => ({ ...row, followers: all.filter(({ tripId }) => tripId === row.id) }));
}

/** Something happens to these trips, while nobody else touches them. */
export async function during(
  ctx: Ctx,
  which: SQL | undefined,
  fn: (trip: Running, traveller: Member) => Promise<void>,
): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const rows = await tx.select().from(trips).where(which).for('update');
    for (const trip of await withFollowers(ctx, rows)) {
      const traveller = await travellerOf(ctx, trip);
      if (traveller) await fn(trip, traveller);
    }
  });
}

export const travellerOf = async (ctx: Ctx, trip: Running): Promise<Member | undefined> =>
  (await ctx.access.family(trip.familyId)).find((member) => member.id === trip.memberId);

/** Opens the position to whoever sees the trip, whatever they see otherwise, and lets the phone report often. */
export async function watch(ctx: Ctx, traveller: Member, trip: Running): Promise<void> {
  const { id: tripId, awaitedAt } = trip;
  const reason = `trip:${tripId}`;
  const until = closesAt(trip);
  await ctx.grants.give({
    subjectId: traveller.id,
    viewerIds: await knowing(ctx, trip),
    reason,
    until,
    secret: (await onlyKnownOn(ctx, traveller, trip)) !== null,
  });
  await ctx.live.request(traveller.userId, { reason, until, intervalSec: EVERY_SEC });
  const payload = { tripId };
  await ctx.jobs.schedule({ key: `${reason}:expire`, kind: 'trip.expire', runAt: until, payload });
  if (!awaitedAt || trip.status === 'late') return;
  const runAt = plus(awaitedAt, LATE);
  await ctx.jobs.schedule({ key: `${reason}:late`, kind: 'trip.late', runAt, payload });
}

/** Asks the traveller whether they are fine. */
export const askAbout = (ctx: Ctx, trip: Running, dueAt: Date): Promise<void> =>
  ctx.bus.emit('trip.late', {
    tripId: trip.id,
    familyId: trip.familyId,
    memberId: trip.memberId,
    followerIds: idsOf(trip),
    destName: trip.destName,
    dueAt,
  });

export const listenFrom = (ctx: Ctx, tripId: string, at: Date): Promise<void> =>
  ctx.jobs.schedule({
    key: `trip:${tripId}:silent`,
    kind: 'trip.silent',
    runAt: plus(at, SILENT),
    payload: { tripId },
  });

/** Of the followers the ones who may hear what the phone says. The others are left out of a silent SOS. */
export const hearing = (ctx: Ctx, trip: Running): Promise<string[]> =>
  ctx.emergencies.mayHear(trip.memberId, idsOf(trip));

/** Of the followers the ones who know that there is a trip: not if it began during a silent SOS they were left out of. */
export async function knowing(ctx: Ctx, trip: Running): Promise<string[]> {
  if (!trip.followers.some((follower) => follower.missedStart)) return idsOf(trip);
  const hear = await hearing(ctx, trip);
  return idsOf(trip).filter(
    (id) => hear.includes(id) || !trip.followers.find(({ memberId }) => memberId === id)?.missedStart,
  );
}

/**
 * `to`: `hearing` for what the phone said, `knowing` for what the clock says. Nobody else learns that there is news.
 * `own`: the traveller, or for what the phone said during a silent SOS only that phone, see `secretly` and `themselves`.
 */
export const announce = (
  ctx: Ctx,
  { id, familyId, memberId }: Running,
  to: string[],
  own = [memberId],
): void => ctx.ws.toMembers([...own, ...to], { type: 'trip.changed', familyId, data: { id, memberId } });

/**
 * The phone from which the traveller has called for help in silence, if what they do now must not be seen on any other
 * device of theirs. Null: it may, also because they do it on one of those.
 */
export async function secretly(
  ctx: Ctx,
  { id, userId }: Pick<Member, 'id' | 'userId'>,
): Promise<string | null> {
  if ((await ctx.emergencies.readers(id, [id])).includes(id)) return null;
  return (await ctx.emergencies.caller(userId))?.deviceId ?? null;
}
/**
 * The only device of the traveller that knows of this trip, because it has begun during their silent SOS and that goes
 * on. Null: all of them know of it.
 */
export async function onlyKnownOn(
  ctx: Ctx,
  { userId }: Pick<Member, 'userId'>,
  { missedStart }: Pick<Running, 'missedStart'>,
): Promise<string | null> {
  const caller = missedStart ? await ctx.emergencies.caller(userId) : null;
  return caller?.isSilent ? caller.deviceId : null;
}
/** For what the clock says or somebody else has done: the traveller wherever the trip is known. */
export async function themselves(ctx: Ctx, traveller: Member, trip: Running): Promise<string[]> {
  const deviceId = await onlyKnownOn(ctx, traveller, trip);
  return [deviceId ? onlyOn(traveller.id, deviceId) : traveller.id];
}
/** The phones that called for help in silence. They know already what the others hear only now. */
export const callersOf = async (ctx: Ctx, { userId }: Member): Promise<string[]> =>
  (await ctx.emergencies.silences(userId)).flatMap(({ callers }) => callers);
/** The other devices of the traveller, when a silent SOS has hidden something from them. */
export async function elsewhere(ctx: Ctx, { id, userId }: Member): Promise<string[]> {
  const caller = await ctx.emergencies.caller(userId);
  return caller ? [allBut(id, caller.deviceId)] : [];
}

/** "900 m", "1,2 km", "6 km": more would pretend to know the road. */
export function shownMetres(metres: number): number {
  const step = metres < 3000 ? 100 : 1000;
  return Math.max(100, Math.round(metres / step) * step);
}
