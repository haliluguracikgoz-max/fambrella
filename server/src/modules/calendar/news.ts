import { isDeepStrictEqual } from 'node:util';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { localDay, plus } from '../../core/time.ts';
import type { FeedTypes } from '../../core/feed.ts';
import { contentOn } from './edit.ts';
import { nearest, occurrenceOn, type Every, type When } from './repeat.ts';
import type { CalendarEvent, Content } from './store.ts';
import { linkTo, linkToDay, REPEAT_TEXT, writeWhen } from './wording.ts';

/** What people are told about. */
export interface Glimpse {
  event: CalendarEvent;
  day: string;
  when: When;
  content: Content;
  /** `none` when it is about this one occurrence. */
  every: Every;
}

/** The occurrence of a day alone, or without a day the whole event, of which people see the next occurrence. */
export function glimpse(ctx: Ctx, event: CalendarEvent, day: string | null): Glimpse | null {
  const { series, own } = event;
  const seen = day === null ? nearest(series, own, ctx.clock.now()) : occurrenceOn(series, own, day);
  const every = day === null ? series.every : 'none';
  return seen && { event, ...seen, content: contentOn(event, seen.day), every };
}

/** Corrections right after adding are part of the adding. */
const CORRECTING = '10m';

/**
 * Tells those who take part, the feed and the open screens. `before` is missing for something new, `after` for
 * something that is gone. Nobody is told about what lies in the past, or about their own doing.
 */
export async function announce(
  ctx: Ctx,
  me: Member,
  { before, after }: { before: Glimpse | null; after: Glimpse | null },
): Promise<void> {
  const family = await ctx.access.family(me.familyId);
  const eventId = (after ?? before)?.event.id;
  if (eventId === undefined) return;
  ctx.ws.toMembers(
    family.map((member) => member.id),
    { type: 'calendar.changed', familyId: me.familyId, data: { eventId } },
  );
  await tellPeople(ctx, me, family, before, after);
  await writeFeed(ctx, me, before, after);
}

const isOver = (ctx: Ctx, { when }: Glimpse) => (when.endsAt ?? when.startsAt) <= ctx.clock.now();
/** Whoever has a birthday does not take part in it. */
const takingPart = (seen: Glimpse | null) =>
  seen && seen.content.kind !== 'birthday' ? seen.content.memberIds : [];

async function tellPeople(
  ctx: Ctx,
  me: Member,
  family: Member[],
  before: Glimpse | null,
  after: Glimpse | null,
): Promise<void> {
  const seen = after ?? before;
  if (!seen || isOver(ctx, seen)) return;
  const { id } = seen.event;
  const { title, place } = seen.content;
  const by = { name: me.displayName };
  const was = takingPart(before);
  const is = takingPart(after);
  const isMoved = before?.every !== seen.every || !isDeepStrictEqual(before.when, seen.when);
  const isElsewhere = place !== null && before?.content.place !== place;

  for (const receiver of family) {
    if (receiver.id === me.id || !(was.includes(receiver.id) || is.includes(receiver.id))) continue;
    const repeat = REPEAT_TEXT[seen.every];
    const when = [
      writeWhen(ctx, receiver, seen.when, ctx.clock.now()),
      ...(repeat ? [ctx.t(receiver, repeat.key)] : []),
    ];
    const tell = (
      type: 'event.added' | 'event.changed' | 'event.removed',
      heading: string,
      ...lines: (string | null)[]
    ) =>
      ctx.notify({
        type,
        familyId: me.familyId,
        to: [receiver.id],
        about: me.id,
        channel: 'calendar',
        title: heading,
        body: lines.filter((line) => line !== null).join(' · '),
        tag: `event:${id}`,
        link: after ? linkTo(after.event, after.day) : linkToDay(seen.when, receiver.timezone),
        data: { eventId: id },
        pref: 'calendar',
      });

    if (!after) {
      const heading = ctx.t(receiver, 'calendar.removedTitle', { title });
      await tell('event.removed', heading, ...when, ctx.t(receiver, 'calendar.removedBy', by));
    } else if (!is.includes(receiver.id)) {
      const lines = [ctx.t(receiver, 'calendar.notYours'), ctx.t(receiver, 'calendar.changedBy', by)];
      await tell('event.changed', title, ...lines);
    } else if (!was.includes(receiver.id)) {
      await tell('event.added', title, ...when, place, ctx.t(receiver, 'calendar.addedBy', by));
    } else if (isMoved) {
      const heading = ctx.t(receiver, 'calendar.movedTitle', { title });
      const lines = [...when, isElsewhere ? place : null, ctx.t(receiver, 'calendar.changedBy', by)];
      await tell('event.changed', heading, ...lines);
    } else if (isElsewhere) {
      const heading = ctx.t(receiver, 'calendar.newPlaceTitle', { title });
      await tell('event.changed', heading, place, ctx.t(receiver, 'calendar.changedBy', by));
    }
  }
}

async function writeFeed(ctx: Ctx, me: Member, before: Glimpse | null, after: Glimpse | null): Promise<void> {
  const seen = after ?? before;
  if (!seen) return;
  const { event, when } = seen;
  const { title, kind } = seen.content;
  const startsAt = when.allDay ? when.startDay : when.startsAt.toISOString();
  const data: FeedTypes['event.added'] = { eventId: event.id, title, kind, allDay: when.allDay, startsAt };
  const now = ctx.clock.now();
  // Also the subject: during a silent SOS whoever is left out reads nothing that a dead phone could not have sent.
  const entry = {
    familyId: me.familyId,
    actorId: me.id,
    subjectId: me.id,
    data,
    visibleTo: 'family' as const,
  };
  const added = `event.added:${event.id}`;

  if (!after) return ctx.feed.add({ type: 'event.removed', ...entry });
  if (!before) return ctx.feed.add({ type: 'event.added', ...entry, once: added });
  const isSame =
    isDeepStrictEqual(before.when, when) &&
    before.every === seen.every &&
    (['title', 'kind', 'place'] as const).every((key) => before.content[key] === seen.content[key]);
  if (isSame) return;
  if (event.createdBy === me.id && plus(event.createdAt, CORRECTING) > now) {
    return ctx.feed.add({ type: 'event.added', ...entry, once: added, update: true });
  }
  const once = `event.changed:${event.id}:${localDay(now, me.timezone)}`;
  return ctx.feed.add({ type: 'event.changed', ...entry, once, update: true });
}
