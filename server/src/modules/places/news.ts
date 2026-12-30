import { and, asc, eq, gte, inArray } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { BusEvents } from '../../core/bus.ts';
import type { Ctx } from '../../core/ctx.ts';
import { placeAlerts, placeEvents, places, type PlaceRow } from '../../db/schema/index.ts';
import { followersTo } from '../trips/told.ts';
import { turnWords } from './words.ts';

/** Somebody came or went. */
export interface Turn {
  place: PlaceRow;
  kind: 'arrive' | 'leave';
  at: Date;
  /** The last sign of the opposite: of being elsewhere for an arrival, of being there for a departure. */
  from: Date;
  /** When it was certain. */
  knownAt: Date;
}

interface News extends Turn {
  eventId: string;
  seenBy: string[];
  /** They follow a trip that ends here. */
  followers: Set<string>;
}

/**
 * Writes down who came and went, for everybody who could see it, and tells those who asked for it. Belongs into the
 * transaction in which it was found out, so that nothing is told twice or forgotten.
 */
export async function tell(ctx: Ctx, member: Member, turns: Turn[]): Promise<void> {
  const news: News[] = [];
  for (const turn of turns) {
    const seenBy = await whoSaw(ctx, member, turn);
    const one = await write(ctx, member, turn, seenBy, [member.id, ...seenBy]);
    if (!one) continue;
    news.push(one);
    await ctx.bus.emit('place.event', {
      eventId: one.eventId,
      familyId: member.familyId,
      memberId: member.id,
      placeId: turn.place.id,
      placeName: turn.place.name,
      kind: turn.kind,
      at: turn.at,
      visibleTo: seenBy,
    });
  }
  await notify(ctx, member, news);
}

/**
 * A silent SOS is over, and whoever was left out of it hears of this person again. For them the phone was as good as
 * switched off: what is different from before has only just happened, and of the rest they learn nothing.
 */
export async function catchUp(
  ctx: Ctx,
  { userId, memberIds, from, at }: BusEvents['silence.over'],
): Promise<void> {
  for (const member of await ctx.access.memberships(userId)) {
    const seers = await whoSaw(ctx, member, { at, from, knownAt: at });
    const rows = await ctx.db
      .select({ event: placeEvents, place: places })
      .from(placeEvents)
      .innerJoin(places, eq(places.id, placeEvents.placeId))
      .where(and(eq(placeEvents.memberId, member.id), gte(placeEvents.createdAt, from)))
      .orderBy(asc(placeEvents.at));
    const missed = new Map<string, { turn: Turn; seenBy: string[] }>();
    for (const id of seers.filter((seer) => memberIds.includes(seer))) {
      const unknown = rows.filter(({ event }) => !event.visibleTo.includes(id));
      for (const [placeId, theirs] of Map.groupBy(unknown, ({ place }) => place.id)) {
        const [first, last] = [theirs[0], theirs.at(-1)];
        // Whoever left and came back is where they were.
        if (!first || !last || first.event.kind !== last.event.kind) continue;
        const { kind } = last.event;
        const same = missed.get(`${placeId}:${kind}`);
        if (same) same.seenBy.push(id);
        else {
          const turn = { place: last.place, kind, at, from, knownAt: at };
          missed.set(`${placeId}:${kind}`, { turn, seenBy: [id] });
        }
      }
    }
    await ctx.db.transaction(async () => {
      const news: News[] = [];
      for (const { turn, seenBy } of missed.values()) {
        const one = await write(ctx, member, turn, seenBy, seenBy);
        if (one) news.push(one);
      }
      await notify(ctx, member, news);
    });
  }
}

/** Null when it was written already. */
async function write(
  ctx: Ctx,
  { id: memberId, familyId }: Member,
  turn: Turn,
  seenBy: string[],
  readers: string[],
): Promise<News | null> {
  const { place, kind, at } = turn;
  const [event] = await ctx.db
    .insert(placeEvents)
    .values({
      familyId,
      placeId: place.id,
      memberId,
      kind,
      at,
      visibleTo: readers,
      createdAt: ctx.clock.now(),
    })
    .onConflictDoNothing()
    .returning({ id: placeEvents.id });
  if (!event) return null;
  // Whoever follows a trip to this place hears of the arrival from the trip.
  const followers = kind === 'arrive' ? await followersTo(ctx, memberId, place.id, at) : new Set<string>();
  await ctx.feed.add({
    type: kind === 'arrive' ? 'place.arrived' : 'place.left',
    familyId,
    subjectId: memberId,
    at,
    data: { placeId: place.id, name: place.name, kind: place.kind },
    visibleTo: followers.size > 0 ? seenBy.filter((id) => !followers.has(id)) : readers,
    once: `place:${event.id}`,
  });
  ctx.ws.toMembers(readers, { type: 'place.event', familyId, data: { id: event.id, memberId } });
  return { ...turn, eventId: event.id, seenBy, followers };
}

/**
 * Who could see this person exactly the whole time, from the last sign of the opposite until it was certain. What
 * happened during a silent SOS is never told to somebody who was left out of it, also not afterwards.
 */
async function whoSaw(
  ctx: Ctx,
  member: Member,
  { at, from, knownAt }: Pick<Turn, 'at' | 'from' | 'knownAt'>,
): Promise<string[]> {
  const seers: string[] = [];
  for (const { subjectId, viewer, sightAt } of await ctx.shares.audience(member.userId)) {
    if (subjectId !== member.id) continue;
    const { view, since } = sightAt(knownAt);
    if (view !== 'precise' || since > from) continue;
    const views = [
      await ctx.access.locationView(viewer, member, at),
      await ctx.access.locationView(viewer, member, knownAt),
    ];
    if (views.every((one) => one === 'precise')) seers.push(viewer.id);
  }
  return seers;
}

async function notify(ctx: Ctx, member: Member, news: News[]): Promise<void> {
  // A phone that was offline may tell of a whole day. Only what is still true is worth a sound: the last word about
  // each place, and for each receiver the newest of those they asked for. The rest is in the list and in the feed.
  const lastWords = new Map(news.map((one) => [one.place.id, one]));
  if (lastWords.size === 0) return;
  const wishes = await ctx.db
    .select()
    .from(placeAlerts)
    .where(and(eq(placeAlerts.memberId, member.id), inArray(placeAlerts.placeId, [...lastWords.keys()])));
  const newest = new Map<string, News>();
  for (const { listenerId, placeId, onArrive, onLeave } of wishes) {
    const one = lastWords.get(placeId);
    if (!one?.seenBy.includes(listenerId) || !(one.kind === 'arrive' ? onArrive : onLeave)) continue;
    const other = newest.get(listenerId);
    if (!other || other.at < one.at) newest.set(listenerId, one);
  }

  const family = await ctx.access.family(member.familyId);
  for (const one of new Set(newest.values())) {
    const to: string[] = [];
    for (const receiver of family) {
      if (newest.get(receiver.id) !== one || one.followers.has(receiver.id)) continue;
      if ((await ctx.access.locationView(receiver, member)) === 'precise') to.push(receiver.id);
    }
    if (to.length === 0) continue;
    const { place, kind, eventId } = one;
    await ctx.notify({
      type: 'place.event',
      familyId: member.familyId,
      to,
      about: member.id,
      channel: 'arrivals',
      ...turnWords(ctx, member, one.place, one),
      tag: `place:${member.id}`,
      link: `/member/${member.id}`,
      sound: 'arrive',
      data: { placeId: place.id, memberId: member.id, kind },
      ttl: '12h',
      pref: 'arrivals',
      once: `place:${eventId}`,
    });
  }
}
