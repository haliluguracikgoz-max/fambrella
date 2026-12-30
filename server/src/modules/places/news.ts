import { and, eq, inArray } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { LANGS, type Text } from '../../core/i18n.ts';
import type { Words } from '../../core/notify.ts';
import { plus } from '../../core/time.ts';
import { placeAlerts, placeEvents, type PlaceRow } from '../../db/schema/index.ts';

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
}

/**
 * Writes down who came and went, for everybody who could see it, and tells those who asked for it. Belongs into the
 * transaction in which it was found out, so that nothing is told twice or forgotten.
 */
export async function tell(ctx: Ctx, member: Member, turns: Turn[]): Promise<void> {
  if (turns.length === 0) return;
  const { id: memberId, familyId } = member;
  const news: News[] = [];
  for (const turn of turns) {
    const { place, kind, at } = turn;
    const seenBy = await whoSaw(ctx, member, turn);
    const [event] = await ctx.db
      .insert(placeEvents)
      .values({
        familyId,
        placeId: place.id,
        memberId,
        kind,
        at,
        visibleTo: seenBy,
        createdAt: ctx.clock.now(),
      })
      .onConflictDoNothing()
      .returning({ id: placeEvents.id });
    if (!event) continue;
    news.push({ ...turn, eventId: event.id, seenBy });

    const readers = [memberId, ...seenBy];
    await ctx.feed.add({
      type: kind === 'arrive' ? 'place.arrived' : 'place.left',
      familyId,
      subjectId: memberId,
      data: { placeId: place.id, name: place.name, kind: place.kind },
      visibleTo: readers,
      once: `place:${event.id}`,
    });
    ctx.ws.toMembers(readers, { type: 'place.event', familyId, data: { id: event.id, memberId } });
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
  await notify(ctx, member, news);
}

/** Who could see this person exactly the whole time, from the last sign of the opposite until it was certain. */
async function whoSaw(ctx: Ctx, member: Member, { from, knownAt }: Turn): Promise<string[]> {
  const seers: string[] = [];
  for (const { subjectId, viewer, sightAt } of await ctx.shares.audience(member.userId)) {
    if (subjectId !== member.id) continue;
    const { view, since } = sightAt(knownAt);
    if (view !== 'precise' || since > from) continue;
    if ((await ctx.access.locationView(viewer, member, knownAt)) === 'precise') seers.push(viewer.id);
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
      if (newest.get(receiver.id) !== one) continue;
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
      ...words(ctx, member, one),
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

const SENTENCES = {
  home: { arrive: 'places.arrivedHome', leave: 'places.leftHome', standard: 'places.home' },
  school: { arrive: 'places.arrivedSchool', leave: 'places.leftSchool', standard: 'places.school' },
  work: { arrive: 'places.arrivedWork', leave: 'places.leftWork', standard: 'places.work' },
} as const;

/** "Zeynep okula vardı". A name the family gave never meets a suffix: "Zeynep vardı", and below "Spor salonu". */
function words(ctx: Ctx, member: Member, { place, kind, at }: News): { title: Words; body: Words } {
  const time: Text['params'] = {
    time: at < plus(ctx.clock.now(), '-12h') ? { dateTime: at } : { time: at },
  };
  const params = { name: member.displayName };
  const sentence = place.kind === 'other' ? null : SENTENCES[place.kind];
  if (sentence && LANGS.some((lang) => ctx.t(lang, sentence.standard) === place.name)) {
    return { title: { key: sentence[kind], params }, body: { key: 'places.at', params: time } };
  }
  return {
    title: { key: kind === 'arrive' ? 'places.arrived' : 'places.left', params },
    body: { key: 'places.placeAt', params: { place: place.name, ...time } },
  };
}
