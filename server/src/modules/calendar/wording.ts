import type { Ctx } from '../../core/ctx.ts';
import type { Reader, Text } from '../../core/i18n.ts';
import { addDays, localDay } from '../../core/time.ts';
import { regular, type Every, type When } from './repeat.ts';
import type { CalendarEvent } from './store.ts';

/** The day on which the reader sees it begin. */
export const firstDayOf = (when: When, timezone: string) =>
  when.allDay ? when.startDay : localDay(when.startsAt, timezone);

/** "Bugün 15:30", "Yarın 15:30", "4 Mart Perşembe 15:30", as it is true at the moment `readAt`. */
export function writeWhen(ctx: Ctx, reader: Reader, when: When, readAt: Date): string {
  const { key, params } = whenText(when, reader.timezone, readAt);
  return ctx.t(reader, key, params);
}

function whenText(when: When, timezone: string, readAt: Date): Text {
  const day = firstDayOf(when, timezone);
  const today = localDay(readAt, timezone);
  const time = { time: when.startsAt };
  if (day === today) {
    return when.allDay ? { key: 'calendar.today' } : { key: 'calendar.todayAt', params: { time } };
  }
  if (day === addDays(today, 1)) {
    return when.allDay ? { key: 'calendar.tomorrow' } : { key: 'calendar.tomorrowAt', params: { time } };
  }
  return when.allDay
    ? { key: 'calendar.day', params: { day: { day } } }
    : { key: 'calendar.dayAt', params: { at: { dateTime: when.startsAt } } };
}

export const REPEAT_TEXT: Record<Every, Text | null> = {
  none: null,
  day: { key: 'calendar.everyDay' },
  week: { key: 'calendar.everyWeek' },
  month: { key: 'calendar.everyMonth' },
  year: { key: 'calendar.everyYear' },
};

/** What an occurrence is called outside: the start it originally had. */
export function nameOf({ series }: CalendarEvent, day: string): string {
  const when = regular(series, day);
  return when && !when.allDay ? when.startsAt.toISOString() : day;
}

export const linkTo = (event: CalendarEvent, day: string) =>
  `/calendar/${event.id}${event.series.every === 'none' ? '' : `?occurrence=${nameOf(event, day)}`}`;
