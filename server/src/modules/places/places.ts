import { and, arrayOverlaps, asc, desc, eq, inArray, lt, or, sql } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { metresBetween } from '../../core/geo.ts';
import type { PresencePart } from '../../core/presence.ts';
import { page, readCursor } from '../../core/shapes.ts';
import { placeEvents, places, placeVisits, type PlaceRow } from '../../db/schema/index.ts';
import { beliefsOf, isThere, showPresence } from './pictures.ts';
import type { EventQuery, NewPlace, Place, PlaceChange, PlaceEvent } from './shapes.ts';
import { peopleAt, survey } from './visits.ts';

/** More would be a list nobody reads, and phones can watch only a hundred circles. */
const MOST = 50;

export const placesOf = (ctx: Ctx, familyId: string): Promise<PlaceRow[]> =>
  ctx.db
    .select()
    .from(places)
    .where(eq(places.familyId, familyId))
    .orderBy(asc(places.createdAt), asc(places.id));

/** A place of the caller's family, or 404. */
export async function placeOf(ctx: Ctx, me: Pick<Member, 'familyId'>, id: string): Promise<PlaceRow> {
  const [place] = await ctx.db
    .select()
    .from(places)
    .where(and(eq(places.id, id), eq(places.familyId, me.familyId)));
  if (!place) throw new AppError('not_found');
  return place;
}

function requireEditor(ctx: Ctx, me: Member): void {
  ctx.access.require(me, 'places.edit');
  // Everybody reads its name, and its alerts are those of the others.
  ctx.access.requireNotSuspended(me);
}

export async function addPlace(ctx: Ctx, me: Member, { id, ...wanted }: NewPlace): Promise<Place> {
  requireEditor(ctx, me);
  const now = ctx.clock.now();
  return ctx.db.transaction(async (tx) => {
    const others = await placesOf(ctx, me.familyId);
    // The app sends it again when the answer got lost.
    const same = others.find((place) => place.id === id);
    if (same) return same;
    if (others.length >= MOST) {
      throw new AppError('conflict', { text: { key: 'places.tooMany', params: { count: MOST } } });
    }
    const made = { familyId: me.familyId, createdBy: me.id, createdAt: now, updatedAt: now };
    const [place] = await tx
      .insert(places)
      .values({ ...(id && { id }), ...wanted, ...made })
      .onConflictDoNothing()
      .returning();
    if (!place) {
      // Perhaps the same one came twice at the same moment. Otherwise the id belongs to another family.
      const twin = (await placesOf(ctx, me.familyId)).find((other) => other.id === id);
      if (twin) return twin;
      throw new AppError('not_found');
    }
    await survey(ctx, place);
    await ctx.feed.add({
      type: 'place.added',
      familyId: me.familyId,
      actorId: me.id,
      data: { placeId: place.id, name: place.name, kind: place.kind },
      visibleTo: 'family',
      once: `place:${place.id}`,
    });
    await announce(ctx, place, { moved: true, people: await peopleAt(ctx, place) });
    return place;
  });
}

export async function changePlace(ctx: Ctx, me: Member, id: string, change: PlaceChange): Promise<Place> {
  requireEditor(ctx, me);
  const now = ctx.clock.now();
  return ctx.db.transaction(async (tx) => {
    const before = await placeOf(ctx, me, id);
    const after = { ...before, ...given(change) };
    const moved = after.lat !== before.lat || after.lng !== before.lng || after.radiusM !== before.radiusM;
    const [place] = await tx
      .update(places)
      .set({ ...given(change), updatedAt: now, ...(moved && { movedAt: now }) })
      .where(eq(places.id, before.id))
      .returning();
    if (!place) throw new AppError('not_found');
    const people = new Map((await peopleAt(ctx, place)).map((member) => [member.id, member]));
    if (moved) await survey(ctx, place);
    for (const member of await peopleAt(ctx, place)) people.set(member.id, member);
    await announce(ctx, place, { moved, people: [...people.values()] });
    return place;
  });
}

/** Without the fields nobody spoke of. */
function given(change: PlaceChange): Partial<PlaceRow> {
  const { name, kind, lat, lng, radiusM } = change;
  return {
    ...(name !== undefined && { name }),
    ...(kind !== undefined && { kind }),
    ...(lat !== undefined && { lat }),
    ...(lng !== undefined && { lng }),
    ...(radiusM !== undefined && { radiusM }),
  };
}

export async function removePlace(ctx: Ctx, me: Member, id: string): Promise<void> {
  requireEditor(ctx, me);
  await ctx.db.transaction(async (tx) => {
    const place = await placeOf(ctx, me, id);
    const people = await peopleAt(ctx, place);
    await ctx.jobs.cancel(`place:${place.id}`);
    await tx.delete(places).where(eq(places.id, place.id));
    await announce(ctx, place, { moved: true, people });
  });
}

/** Everybody may know every place, the phones watch its edge, and these people may be somewhere else now. */
async function announce(
  ctx: Ctx,
  { id, familyId }: PlaceRow,
  { moved, people }: { moved: boolean; people: Member[] },
): Promise<void> {
  const family = await ctx.access.family(familyId);
  const everybody = family.map((member) => member.id);
  ctx.ws.toMembers(everybody, { type: 'place.changed', familyId, data: { id } });
  if (moved) await ctx.deviceConfig.touch(family.map((member) => member.userId));
  await showPresence(ctx, people);
}

export async function eventsOf(ctx: Ctx, me: Member, query: EventQuery) {
  const { memberId, placeId, limit, before } = query;
  if (memberId !== undefined) await ctx.access.member(me, memberId);
  if (placeId !== undefined) await placeOf(ctx, me, placeId);
  const cursor = readCursor(before);
  const rows = await ctx.db
    .select()
    .from(placeEvents)
    .where(
      and(
        eq(placeEvents.familyId, me.familyId),
        memberId === undefined ? undefined : eq(placeEvents.memberId, memberId),
        placeId === undefined ? undefined : eq(placeEvents.placeId, placeId),
        arrayOverlaps(placeEvents.visibleTo, await ctx.emergencies.eyes(me)),
        cursor
          ? or(
              lt(placeEvents.at, cursor.at),
              and(eq(placeEvents.at, cursor.at), lt(placeEvents.id, cursor.id)),
            )
          : undefined,
      ),
    )
    .orderBy(desc(placeEvents.at), desc(placeEvents.id))
    .limit(limit + 1);
  return page(
    rows,
    limit,
    (row) => row,
    ({ id, kind, at, ...row }): PlaceEvent => ({
      id,
      placeId: row.placeId,
      memberId: row.memberId,
      kind: kind === 'arrive' ? 'enter' : 'exit',
      at,
    }),
  );
}

/** Where each of these members is now. Of places inside each other the smallest: "Okul", not "Mahalle". */
export async function whereabouts(ctx: Ctx, members: Member[]): Promise<Map<string, PresencePart>> {
  const memberIds = members.map((member) => member.id);
  const ids = sql.param(memberIds);
  const rows = await ctx.db
    .select({
      memberId: placeVisits.memberId,
      since: placeVisits.enteredAt,
      radiusM: places.radiusM,
      place: { id: places.id, name: places.name, kind: places.kind },
    })
    .from(placeVisits)
    .innerJoin(places, eq(places.id, placeVisits.placeId))
    .where(
      sql`${placeVisits.memberId} = any(${ids}::uuid[]) and ${placeVisits.leftAt} is null and ${placeVisits.confirmedAt} is not null`,
    )
    .orderBy(desc(places.radiusM), asc(placeVisits.enteredAt));
  const found = new Map<string, PresencePart>(
    rows.map(({ memberId, place, since }) => [memberId, { place: { ...place, since } }]),
  );
  for (const [memberId, believed] of await believedPlaces(ctx, memberIds)) {
    found.set(memberId, { ...found.get(memberId), believed });
  }
  return found;
}

/** The same for whoever still believes something else, by member and viewer. */
async function believedPlaces(ctx: Ctx, memberIds: string[]) {
  const found = new Map<string, Map<string, NonNullable<PresencePart['place']> | null>>();
  const beliefs = await beliefsOf(ctx, memberIds);
  if (beliefs.length === 0) return found;
  const placeIds = beliefs.flatMap(({ stays }) => [...stays.keys()]);
  const rows = await ctx.db
    .select()
    .from(places)
    .where(inArray(places.id, placeIds))
    .orderBy(asc(places.radiusM));
  for (const { memberId, viewerId, stays } of beliefs) {
    const place = rows.find(({ id }) => isThere(stays.get(id)));
    const since = place && stays.get(place.id)?.enteredAt;
    const byViewer = found.get(memberId) ?? new Map();
    byViewer.set(
      viewerId,
      place && since ? { id: place.id, name: place.name, kind: place.kind, since } : null,
    );
    found.set(memberId, byViewer);
  }
  return found;
}

/** The circles a phone watches by itself, the nearest first, because a phone may not have room for all. */
export async function geofences(ctx: Ctx, members: Member[]) {
  const all: PlaceRow[] = [];
  for (const { familyId } of members) all.push(...(await placesOf(ctx, familyId)));
  const [me] = members;
  if (!me) return [];
  const here = (await ctx.positions.current(me, [me])).items[0]?.point;
  if (here) all.sort((a, b) => metresBetween(a, here) - metresBetween(b, here));
  return all.map(({ id, lat, lng, radiusM }) => ({ placeId: id, lat, lng, radiusM }));
}
