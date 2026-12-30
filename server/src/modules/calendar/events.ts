import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { and, eq, gte, isNull, lte, ne, or } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { addDays, daysBetween } from '../../core/time.ts';
import { events } from '../../db/schema/index.ts';
import { cancelOne, contentOn, cutBefore, edit, isEmpty, type Edit, type Scope } from './edit.ts';
import { announce, glimpse } from './news.ts';
import { stillHere } from './people.ts';
import { refreshPhones } from './reminders.ts';
import {
  allDay,
  at,
  firstDay,
  nearest,
  occurrenceOn,
  occurrencesIn,
  regular,
  spanOf,
  type When,
} from './repeat.ts';
import type { EventEdit, EventView, NewEvent, Which } from './shapes.ts';
import { bury, insert, load, update, type CalendarEvent, type Content } from './store.ts';
import { firstDayOf } from './wording.ts';

const LONGEST_PERIOD = 400;
const MINUTE = 60_000;
/** One day and one hour before. Something all day is announced the morning before and that morning. */
const USUAL_REMINDERS = { timed: [1440, 60], allDay: [1440, 0] };

const wrong = (key: 'calendar.endBeforeStart' | 'calendar.nothingLeft') =>
  new AppError('invalid_request', { text: { key } });
const confusing = (problem: string) => new AppError('invalid_request', { details: { problem } });

// Reading

const edges = (when: When) =>
  when.allDay
    ? { startsAt: when.startDay, endsAt: when.endDay }
    : { startsAt: when.startsAt, endsAt: when.endsAt };

/** The occurrence of a day, or the event as a whole with the times of its first one. */
function view(event: CalendarEvent, day: string | null): EventView {
  const { id, createdBy, series, own } = event;
  const first = day ?? firstDay(series, new Map());
  const when = day === null ? regular(series, first ?? '') : occurrenceOn(series, own, day)?.when;
  if (!when) throw new AppError('not_found');
  return {
    id,
    ...contentOn(event, day),
    allDay: when.allDay,
    ...edges(when),
    timezone: series.timezone,
    repeat: { every: series.every, until: series.until },
    createdBy,
    occurrence: day,
  };
}

/** Everything the family has on these days, in the order somebody reads it: day by day, all-day events first. */
export async function eventsIn(ctx: Ctx, me: Member, from: string, to: string): Promise<EventView[]> {
  const days = daysBetween(from, to);
  if (days < 0 || days > LONGEST_PERIOD) throw confusing('period');
  const soon = and(gte(events.endDay, addDays(from, -2)), lte(events.startDay, addDays(to, 2)));
  const found = await load(
    ctx,
    me.familyId,
    and(isNull(events.deletedAt), or(ne(events.repeatEvery, 'none'), soon)),
  );
  const span = spanOf(from, to, me.timezone);
  return found
    .flatMap((event) =>
      occurrencesIn(event.series, event.own, span).map(({ day, when }) => ({
        seen: view(event, day),
        rank: [firstDayOf(when, me.timezone), when.allDay ? 0 : 1, when.startsAt.toISOString()].join(' '),
      })),
    )
    .sort((a, b) => a.rank.localeCompare(b.rank) || a.seen.title.localeCompare(b.seen.title, me.lang))
    .map(({ seen }) => seen);
}

async function find(ctx: Ctx, me: Member, id: string): Promise<CalendarEvent> {
  const [event] = await load(ctx, me.familyId, eq(events.id, id));
  if (!event) throw new AppError('not_found');
  return event;
}

export async function eventOf(
  ctx: Ctx,
  me: Member,
  id: string,
  occurrence: string | undefined,
): Promise<EventView> {
  const event = await find(ctx, me, id);
  if (event.deleted) throw new AppError('not_found');
  if (occurrence !== 'next') return view(event, occurrence ?? null);
  return view(event, nearest(event.series, event.own, ctx.clock.now())?.day ?? null);
}

// Writing

const toMinute = (moment: Date) => new Date(Math.floor(moment.getTime() / MINUTE) * MINUTE);

/** The time that results from a request and from the time the person saw, if there was one. */
function timeOf(
  request: Pick<NewEvent, 'allDay' | 'startsAt' | 'endsAt'> | EventEdit,
  timezone: string,
  seen?: When,
): When {
  const { startsAt = seen && edges(seen).startsAt, endsAt } = request;
  if (request.allDay ?? seen?.allDay ?? false) {
    if (typeof startsAt !== 'string' || endsAt instanceof Date) throw confusing('allDay');
    const length = seen?.allDay ? daysBetween(seen.startDay, seen.endDay) : 0;
    const end = endsAt === undefined ? addDays(startsAt, length) : (endsAt ?? startsAt);
    if (end < startsAt) throw wrong('calendar.endBeforeStart');
    return allDay(startsAt, end, timezone);
  }
  if (!(startsAt instanceof Date) || typeof endsAt === 'string') throw confusing('allDay');
  const start = toMinute(startsAt);
  const length = seen && !seen.allDay && seen.endsAt ? seen.endsAt.getTime() - seen.startsAt.getTime() : null;
  const usual = length === null ? null : new Date(start.getTime() + length);
  const end = endsAt === undefined ? usual : endsAt && toMinute(endsAt);
  if (end && end < start) throw wrong('calendar.endBeforeStart');
  return at(start, end, timezone);
}

const minutes = (list: number[]) => [...new Set(list)].sort((a, b) => b - a);

export async function addEvent(ctx: Ctx, me: Member, request: NewEvent): Promise<EventView> {
  const { title, kind = 'other', place = null, notes = null, tellClose = false, repeat } = request;
  const { timezone = me.timezone, id = randomUUID() } = request;
  ctx.access.requireNotSuspended(me);
  const when = timeOf(request, timezone);
  const usual = kind === 'appointment' ? USUAL_REMINDERS[when.allDay ? 'allDay' : 'timed'] : [];
  const every = repeat?.every ?? 'none';
  const now = ctx.clock.now();
  return ctx.db.transaction(async () => {
    const memberIds = await stillHere(ctx, me, request.memberIds ?? []);
    const event: CalendarEvent = {
      id,
      familyId: me.familyId,
      createdBy: me.id,
      createdAt: now,
      plannedAt: now,
      lastChangeId: null,
      deleted: false,
      content: {
        title,
        kind,
        place,
        notes,
        memberIds,
        remindMin: minutes(request.remindMin ?? usual),
        tellClose,
      },
      series: {
        anchor: when,
        every,
        since: when.startDay,
        until: every === 'none' ? null : (repeat?.until ?? null),
        timezone,
      },
      own: new Map(),
    };
    if (isEmpty(event)) throw wrong('calendar.nothingLeft');
    // The same request again returns the first result, also when the event was deleted meanwhile.
    if (!(await insert(ctx, event))) return view(await find(ctx, me, id), null);
    await announce(ctx, me, { before: null, after: glimpse(ctx, event, null) });
    await refreshPhones(ctx, me.familyId, { before: [], after: [event] });
    return view(event, null);
  });
}

/** Whoever made it or takes part, admins and caregivers. `day`: somebody may take part in one occurrence only. */
function requireEditor(ctx: Ctx, me: Member, event: CalendarEvent, day: string | null): void {
  const mine = event.createdBy === me.id || contentOn(event, day).memberIds.includes(me.id);
  if (mine || ctx.access.can(me, 'family.manage') || me.role === 'caregiver') return;
  throw new AppError('forbidden', { text: { key: 'calendar.mayNotEdit' } });
}

/** What a request is about. Something that does not repeat is always meant as a whole. */
function meant(event: CalendarEvent, which: Which): { scope: Scope; day: string | null } {
  const { scope, occurrence: day = null } = which;
  if (event.series.every === 'none') return { scope: 'all', day };
  if (scope !== 'all' && day === null) throw confusing('occurrence');
  return { scope, day };
}

/** Locks the event, so that two people who change it at once do so one after the other. */
async function hold(ctx: Ctx, me: Member, id: string): Promise<CalendarEvent> {
  await ctx.db.select({ id: events.id }).from(events).where(eq(events.id, id)).for('update');
  return find(ctx, me, id);
}

/** What the request changes about what the person saw. Something that is as it was is not a change. */
async function editOf(
  ctx: Ctx,
  me: Member,
  { series }: CalendarEvent,
  seen: { when: When; content: Content },
  request: EventEdit,
): Promise<Edit> {
  const { title, kind, place, notes, tellClose, memberIds, remindMin } = request;
  const wanted: Partial<Content> = {
    title,
    kind,
    place,
    notes,
    tellClose,
    memberIds: memberIds && (await stillHere(ctx, me, memberIds)),
    remindMin: remindMin && minutes(remindMin),
  };
  const isNew = ([key, value]: [string, unknown]) =>
    value !== undefined && !isDeepStrictEqual(value, seen.content[key as keyof Content]);

  const { timezone = series.timezone, allDay: whole, startsAt, endsAt } = request;
  const isAboutTime = whole !== undefined || startsAt !== undefined || endsAt !== undefined;
  const when = isAboutTime ? timeOf(request, timezone, seen.when) : seen.when;
  const now = { every: series.every, until: series.until };
  const repeat = request.repeat ? { every: request.repeat.every, until: request.repeat.until ?? null } : now;
  return {
    content: Object.fromEntries(Object.entries(wanted).filter(isNew)),
    ...(!isDeepStrictEqual(edges(when), edges(seen.when)) && { when }),
    ...(!isDeepStrictEqual(repeat, now) && { repeat }),
    ...(timezone !== series.timezone && { timezone }),
  };
}

/** Whether it says something to others in words of one's own, or asks somebody to come. */
const isWriting = (me: Member, { content }: Edit, before: Content) =>
  (['title', 'place', 'notes'] as const).some((key) => content[key]) ||
  (content.memberIds ?? []).some((id) => id !== me.id && !before.memberIds.includes(id));

/** Whether it has to be decided anew when phones ring. */
const isPlanning = ({ content, when, repeat, timezone }: Edit) =>
  [when, repeat, timezone].some((change) => change !== undefined) ||
  (['kind', 'memberIds', 'remindMin', 'tellClose'] as const).some((key) => key in content);

export async function editEvent(
  ctx: Ctx,
  me: Member,
  id: string,
  which: Which,
  request: EventEdit,
): Promise<EventView> {
  return ctx.db.transaction(async () => {
    const event = await hold(ctx, me, id);
    if (event.deleted) throw new AppError('not_found');
    const { scope, day } = meant(event, which);
    requireEditor(ctx, me, event, day);
    if (request.id !== undefined && request.id === event.lastChangeId) {
      // Sent twice because the answer got lost. After `following` it is the new event that has this id.
      const [made] = await load(ctx, me.familyId, eq(events.id, request.id));
      return view(made ?? event, null);
    }

    const target = day ?? firstDay(event.series, new Map());
    const when =
      day === null ? regular(event.series, target ?? '') : occurrenceOn(event.series, event.own, day)?.when;
    if (target === null || !when) throw new AppError('not_found');
    const seen = { when, content: contentOn(event, day) };
    const change = await editOf(ctx, me, event, seen, request);
    if (isWriting(me, change, seen.content)) ctx.access.requireNotSuspended(me);
    if (scope === 'one' && (change.repeat ?? change.timezone)) throw confusing('scope');
    if (Object.keys(change).length === 1 && Object.keys(change.content).length === 0) return view(event, day);

    const marked = {
      ...event,
      lastChangeId: request.id ?? null,
      plannedAt: isPlanning(change) ? ctx.clock.now() : event.plannedAt,
    };
    const { head, before, ...after } = edit(marked, scope, target, change, request.id ?? randomUUID());
    if (isEmpty(after.event)) throw wrong('calendar.nothingLeft');
    if (!head) await update(ctx, after.event);
    else {
      await update(ctx, { ...head, plannedAt: event.plannedAt });
      if (!(await insert(ctx, after.event))) throw new AppError('conflict');
    }
    const [old, now] = scope === 'one' ? [target, target] : [null, null];
    await announce(ctx, me, {
      before: glimpse(ctx, before, old),
      after: glimpse(ctx, after.event, now),
    });
    await refreshPhones(ctx, me.familyId, {
      before: [event],
      after: head ? [head, after.event] : [after.event],
    });
    // With an earlier end, the occurrence the person looks at may be no longer part of it.
    const isThere = occurrenceOn(after.event.series, after.event.own, after.day) !== null;
    return view(after.event, day !== null && isThere ? after.day : null);
  });
}

export async function removeEvent(ctx: Ctx, me: Member, id: string, which: Which): Promise<void> {
  await ctx.db.transaction(async () => {
    const event = await hold(ctx, me, id);
    if (event.deleted) return;
    const { scope, day } = meant(event, which);
    requireEditor(ctx, me, event, day);
    // Gone already: that is what was asked for.
    if (day !== null && !occurrenceOn(event.series, event.own, day)) return;

    let left: CalendarEvent | null = null;
    let gone = glimpse(ctx, event, scope === 'one' ? day : null);
    if (scope === 'one' && day !== null) left = cancelOne(event, day);
    if (scope === 'following' && day !== null) {
      const { head, tail } = cutBefore(event, day, id);
      left = head;
      gone = glimpse(ctx, tail, null);
    }
    if (left && isEmpty(left)) left = null;
    if (left) await update(ctx, left);
    else await bury(ctx, id);
    await announce(ctx, me, { before: gone, after: null });
    await refreshPhones(ctx, me.familyId, { before: [event], after: left ? [left] : [] });
  });
}
