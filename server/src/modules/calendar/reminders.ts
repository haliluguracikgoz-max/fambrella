import { isDeepStrictEqual } from 'node:util';
import { and, gte, isNull, lte, ne, or } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { DeviceOwner, Reminder } from '../../core/deviceConfig.ts';
import { comma, type Reader } from '../../core/i18n.ts';
import { addDays, earlier, localDay, momentOf, plus, startOfDay } from '../../core/time.ts';
import { events } from '../../db/schema/index.ts';
import { contentOn } from './edit.ts';
import { occurrencesIn, spanOf, type When } from './repeat.ts';
import { load, type CalendarEvent, type Content } from './store.ts';
import { firstDayOf, linkTo, writeWhen } from './wording.ts';

/** How far ahead a phone knows its reminders, so that they ring without internet. */
const DAYS = 7;
/** Something all day begins, as far as reminders are concerned, when people are up. */
const MORNING = '09:00';
const A_DAY = 24 * 60;
export const MAX_AHEAD = 28 * A_DAY;

/** Everybody who may be reminded, and the phone's language and time zone. */
interface Reminded {
  me: Member;
  reader: Reader;
  family: Member[];
}

const minutesBefore = (moment: Date, minutes: number) => new Date(moment.getTime() - minutes * 60_000);

function ringsAt(when: When, minutes: number, timezone: string): Date {
  if (!when.allDay) return minutesBefore(when.startsAt, minutes);
  const day = addDays(when.startDay, -Math.floor(minutes / A_DAY));
  return minutesBefore(momentOf(day, MORNING, timezone), minutes % A_DAY);
}

function endOf(when: When, timezone: string): Date {
  if (when.allDay) return startOfDay(addDays(when.endDay, 1), timezone);
  return when.endsAt !== null && when.endsAt > when.startsAt ? when.endsAt : plus(when.startsAt, '1h');
}

/**
 * Whom an occurrence concerns: those who take part, or whoever made it when nobody is named. A birthday is for all
 * the others to remember. With a close contact come the elders whose appointment it is.
 */
async function audienceOf(
  ctx: Ctx,
  family: Member[],
  { createdBy }: CalendarEvent,
  { kind, memberIds, tellClose }: Content,
): Promise<Map<string, Member[]>> {
  const named = family.filter((member) => memberIds.includes(member.id));
  const concerned = family.filter((member) => {
    if (named.length === 0) return member.id === createdBy;
    return named.includes(member) !== (kind === 'birthday');
  });
  const audience = new Map(concerned.map((member): [string, Member[]] => [member.id, []]));
  if (!tellClose || kind !== 'appointment') return audience;
  for (const elder of named.filter((member) => member.role === 'elder')) {
    for (const { id } of await ctx.access.closeContacts(elder)) {
      const elders = audience.get(id);
      if (!elders) audience.set(id, [elder]);
      else if (elders.length > 0) elders.push(elder);
    }
  }
  return audience;
}

async function remindersOf(
  ctx: Ctx,
  { me, reader, family }: Reminded,
  event: CalendarEvent,
): Promise<Reminder[]> {
  const { id, series, own, plannedAt } = event;
  const { timezone } = reader;
  const now = ctx.clock.now();
  const today = localDay(now, timezone);
  const contents = [event.content, ...[...own.values()].map(({ content }) => content)];
  const ahead = Math.max(0, ...contents.flatMap(({ remindMin = [] }) => remindMin));
  const span = spanOf(today, addDays(today, DAYS + Math.ceil(ahead / A_DAY) + 1), timezone);

  const reminders: Reminder[] = [];
  for (const { day, when } of occurrencesIn(series, own, span)) {
    const content = contentOn(event, day);
    const elders = (await audienceOf(ctx, family, event, content)).get(me.id);
    if (!elders) continue;
    const { title, place, remindMin } = content;
    const names = elders.map((elder) => elder.displayName).join(comma(reader.lang));

    for (const minutes of remindMin) {
      const at = ringsAt(when, minutes, timezone);
      const tomorrow = addDays(localDay(at, timezone), 1);
      // "Bugün" and "Yarın" are true until midnight.
      const isNear = firstDayOf(when, timezone) <= tomorrow;
      const end = endOf(when, timezone);
      const expiresAt = isNear ? earlier(end, startOfDay(tomorrow, timezone)) : end;
      if (at < plannedAt || expiresAt <= now || at > plus(now, `${DAYS}d`)) continue;
      const text = writeWhen(ctx, reader, when, at);
      reminders.push({
        memberId: me.id,
        id: `event:${id}:${day}:${minutes}`,
        at,
        kind: 'event',
        title: names === '' ? title : ctx.t(reader, 'calendar.forElder', { names, title }),
        body: place === null ? text : `${text} · ${place}`,
        channel: 'calendar',
        link: linkTo(event, day),
        tag: `event:${id}:${day}`,
        sound: 'soft',
        repeatEveryMin: null,
        repeatUntil: null,
        expiresAt,
        actions: [],
      });
    }
  }
  return reminders;
}

/** What the phone of somebody should ring for in the next days, in all their families. */
export async function phoneReminders(ctx: Ctx, owner: DeviceOwner): Promise<Reminder[]> {
  const today = localDay(ctx.clock.now(), owner.timezone);
  const soon = and(
    gte(events.endDay, addDays(today, -2)),
    lte(events.startDay, addDays(today, DAYS + MAX_AHEAD / A_DAY + 2)),
  );
  const reminders: Reminder[] = [];
  for (const me of owner.members) {
    const family = await ctx.access.family(me.familyId);
    const planned = and(isNull(events.deletedAt), or(ne(events.repeatEvery, 'none'), soon));
    for (const event of await load(ctx, me.familyId, planned)) {
      reminders.push(...(await remindersOf(ctx, { me, reader: owner, family }, event)));
    }
  }
  return reminders;
}

/** Lets those phones fetch their reminders again that have to ring differently now. */
export async function refreshPhones(
  ctx: Ctx,
  familyId: string,
  change: { before: CalendarEvent[]; after: CalendarEvent[] },
): Promise<void> {
  const family = await ctx.access.family(familyId);
  const all = async (me: Member, planned: CalendarEvent[]) => {
    const lists = [];
    for (const event of planned) lists.push(...(await remindersOf(ctx, { me, reader: me, family }, event)));
    return lists;
  };
  const changed: string[] = [];
  for (const me of family) {
    if (!isDeepStrictEqual(await all(me, change.before), await all(me, change.after)))
      changed.push(me.userId);
  }
  await ctx.deviceConfig.touch(changed);
}
