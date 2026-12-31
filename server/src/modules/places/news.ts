import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { isCutOff } from '../../core/emergencies.ts';
import { allBut, onlyOn } from '../../core/readers.ts';
import { placeAlerts, placeEvents, type PlaceRow } from '../../db/schema/index.ts';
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

/** Whose picture shows it, see `pictures.ts`. */
interface Audience {
  /** Null: the truth, for everybody but those who believe something else. */
  believer: Member | null;
  isMeant: (viewerId: string) => boolean;
  /** Whether the latest sign says that the member is not at this place any more. */
  isInDoubt: (place: PlaceRow) => boolean;
}

/**
 * Writes down who came and went, for everybody who could see it, and tells those who asked for it. Belongs into the
 * transaction in which it was found out, so that nothing is told twice or forgotten.
 */
export async function tell(ctx: Ctx, member: Member, turns: Turn[], audience: Audience): Promise<void> {
  const news: News[] = [];
  for (const turn of turns) {
    const one = await write(ctx, member, turn, audience);
    if (one) news.push(one);
  }
  await notify(ctx, member, news, audience);
}

/** Null when it was written already. */
async function write(ctx: Ctx, member: Member, turn: Turn, audience: Audience): Promise<News | null> {
  const { id: memberId, familyId } = member;
  const { believer } = audience;
  const { place, kind, at } = turn;
  const seenBy = await whoSaw(ctx, member, turn, audience);
  const readers = [...(await themselves(ctx, member, turn, audience)), ...seenBy];
  if (readers.length === 0) return null;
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
    .onConflictDoUpdate({
      target: [placeEvents.memberId, placeEvents.placeId, placeEvents.kind, placeEvents.at],
      set: { visibleTo: sql`${placeEvents.visibleTo} || excluded.visible_to` },
      setWhere: sql`not ${placeEvents.visibleTo} && excluded.visible_to`,
    })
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
    evenFrozen: believer !== null,
    once: ['place', event.id, ...(believer ? [believer.id] : [])].join(':'),
  });
  ctx.ws.toMembers(readers, { type: 'place.event', familyId, data: { id: event.id, memberId } });
  if (!believer) {
    await ctx.bus.emit('place.event', {
      eventId: event.id,
      familyId,
      memberId,
      placeId: place.id,
      placeName: place.name,
      kind,
      at,
      visibleTo: seenBy,
    });
  }
  return { ...turn, eventId: event.id, seenBy, followers };
}

/**
 * What somebody only believes is nothing for the person: they know better. But since a silent SOS only the phone that
 * called may show that, and all their other devices believe what those believe who were left out.
 */
async function themselves(
  ctx: Ctx,
  { id, userId }: Member,
  { at }: Turn,
  { believer, isMeant }: Audience,
): Promise<string[]> {
  if (believer && believer.id !== id) return [];
  const caller = await ctx.emergencies.caller(userId);
  if (believer) return caller ? [allBut(id, caller.deviceId)] : [id];
  if (caller && !isMeant(id)) return [onlyOn(id, caller.deviceId)];
  return ctx.emergencies.readers(id, [id], at);
}

/**
 * Who could see this person exactly the whole time, from the last sign of the opposite until it was certain. What
 * happened during a silent SOS is never told to somebody who was left out of it, also not afterwards.
 */
async function whoSaw(
  ctx: Ctx,
  member: Member,
  { at, from, knownAt }: Turn,
  { believer, isMeant }: Audience,
): Promise<string[]> {
  // A picture of their own holds only what they may know.
  const silences = believer ? [] : await ctx.emergencies.silences(member.userId);
  const watchers = await ctx.shares.audience(member.userId);
  return watchers
    .filter(({ subjectId, viewer, sightAt }) => {
      if (subjectId !== member.id || !isMeant(viewer.id)) return false;
      const { view, since } = sightAt(knownAt);
      if (view !== 'precise' || since > from) return false;
      return !isCutOff(silences, viewer.id, at) && !isCutOff(silences, viewer.id, knownAt);
    })
    .map(({ viewer }) => viewer.id);
}

async function notify(
  ctx: Ctx,
  member: Member,
  news: News[],
  { believer, isInDoubt }: Audience,
): Promise<void> {
  // A phone that was offline may tell of a whole day. Only what is still true is worth a sound: the last word about
  // each place, and for each receiver the newest of those they asked for. The rest is in the list and in the feed.
  const lastWords = new Map(news.map((one) => [one.place.id, one]));
  for (const [id, { kind, place }] of lastWords)
    if (kind === 'arrive' && isInDoubt(place)) lastWords.delete(id);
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
      if ((await ctx.shares.sight(receiver, member)).view === 'precise') to.push(receiver.id);
    }
    if (to.length === 0) continue;
    const { place, kind, eventId } = one;
    await ctx.notify({
      type: 'place.event',
      familyId: member.familyId,
      to,
      about: member.id,
      evenFrozen: believer !== null,
      channel: 'arrivals',
      ...turnWords(ctx, member, one.place, one),
      tag: `place:${member.id}`,
      link: `/member/${member.id}`,
      sound: 'arrive',
      data: { placeId: place.id, memberId: member.id, kind },
      ttl: '12h',
      pref: 'arrivals',
      once: ['place', eventId, ...(believer ? [believer.id] : [])].join(':'),
    });
  }
}
