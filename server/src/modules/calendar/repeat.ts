import { addDays, daysBetween, localDay, localTime, momentOf, startOfDay } from '../../core/time.ts';
import type { REPEATS } from '../../db/schema/index.ts';

/**
 * When something happens, and when again. Every occurrence is worked out from the same one, the anchor, and never from
 * the one before it: so the 31st comes back after a February, the 29th after three years, and 02:30 on the day after
 * summer time began.
 */

export type Every = (typeof REPEATS)[number];

export interface When {
  allDay: boolean;
  startsAt: Date;
  endsAt: Date | null;
  /** The days in the time zone of the event. For something all day they are what counts, not the moments. */
  startDay: string;
  endDay: string;
}

export interface Series {
  /** One occurrence. The rhythm goes through it in both directions, `since` and `until` cut it off. */
  anchor: When;
  every: Every;
  /** The first and the last day on which an occurrence may begin. */
  since: string;
  until: string | null;
  /** Repetitions keep the time on the clocks there. */
  timezone: string;
}

/** What is different about one occurrence. */
export interface Exception {
  cancelled: boolean;
  /** Its own time, when it was moved. */
  when: When | null;
}
/** By the day on which the occurrence would normally begin. That day is its name, also after it was moved. */
export type Exceptions = ReadonlyMap<string, Exception>;

export interface Occurrence {
  day: string;
  when: When;
}

export const at = (startsAt: Date, endsAt: Date | null, timezone: string): When => ({
  allDay: false,
  startsAt,
  endsAt,
  startDay: localDay(startsAt, timezone),
  endDay: localDay(endsAt ?? startsAt, timezone),
});

export const allDay = (startDay: string, endDay: string, timezone: string): When => ({
  allDay: true,
  startsAt: startOfDay(startDay, timezone),
  endsAt: startOfDay(addDays(endDay, 1), timezone),
  startDay,
  endDay,
});

// The rhythm

const monthOf = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;

/** The same day some months later. A month that does not have it uses its last day. */
function addMonths(day: string, count: number): string {
  const month = monthOf(day) + count;
  const last = new Date(Date.UTC(Math.floor(month / 12), (month % 12) + 1, 0)).toISOString().slice(0, 10);
  const wanted = last.slice(0, 8) + day.slice(8);
  return wanted < last ? wanted : last;
}

/** The day of an occurrence, counted from the anchor. */
function dayAt({ anchor, every }: Pick<Series, 'anchor' | 'every'>, n: number): string {
  switch (every) {
    case 'none':
      return anchor.startDay;
    case 'day':
      return addDays(anchor.startDay, n);
    case 'week':
      return addDays(anchor.startDay, 7 * n);
    case 'month':
      return addMonths(anchor.startDay, n);
    case 'year':
      return addMonths(anchor.startDay, 12 * n);
  }
}

/** The first occurrence of the endless rhythm that begins on this day or later. */
function indexFrom(series: Series, day: string): number {
  const { startDay } = series.anchor;
  if (series.every === 'none') return 0;
  if (series.every === 'day') return daysBetween(startDay, day);
  if (series.every === 'week') return Math.ceil(daysBetween(startDay, day) / 7);
  const n = Math.ceil((monthOf(day) - monthOf(startDay)) / (series.every === 'month' ? 1 : 12));
  return dayAt(series, n) < day ? n + 1 : n;
}

const firstIndex = (series: Series) => indexFrom(series, series.since);
const lastIndex = (series: Series) => {
  if (series.every === 'none') return 0;
  return series.until === null ? Infinity : indexFrom(series, addDays(series.until, 1)) - 1;
};

function indexOf(series: Series, day: string): number | null {
  const n = indexFrom(series, day);
  return dayAt(series, n) === day && n >= firstIndex(series) && n <= lastIndex(series) ? n : null;
}

/** The same time on the clock on another day. */
function onDay(when: When, day: string, timezone: string): When {
  if (day === when.startDay) return when;
  const endDay = addDays(day, daysBetween(when.startDay, when.endDay));
  if (when.allDay) return allDay(day, endDay, timezone);
  const startsAt = momentOf(day, localTime(when.startsAt, timezone), timezone);
  if (when.endsAt === null) return at(startsAt, null, timezone);
  const endsAt = momentOf(endDay, localTime(when.endsAt, timezone), timezone);
  const length = when.endsAt.getTime() - when.startsAt.getTime();
  // On the night the clocks change, the end on the clock can come before the start.
  const possible = endsAt > startsAt || length === 0;
  return at(startsAt, possible ? endsAt : new Date(startsAt.getTime() + length), timezone);
}

// Asking

/** When the occurrence of this day normally is, or null when there is none. */
export function regular(series: Series, day: string): When | null {
  return indexOf(series, day) === null ? null : onDay(series.anchor, day, series.timezone);
}

/** The occurrence of this day as it really is, or null when there is none or it was cancelled. */
export function occurrenceOn(series: Series, exceptions: Exceptions, day: string): Occurrence | null {
  const exception = exceptions.get(day);
  const when = exception?.cancelled ? null : regular(series, day);
  return when && { day, when: exception?.when ?? when };
}

/** Days as somebody sees them, both included, and the moments they last from and to in their time zone. */
export interface Span {
  fromDay: string;
  toDay: string;
  from: Date;
  to: Date;
}

export const spanOf = (fromDay: string, toDay: string, timezone: string): Span => ({
  fromDay,
  toDay,
  from: startOfDay(fromDay, timezone),
  to: startOfDay(addDays(toDay, 1), timezone),
});

const isIn = (when: When, span: Span) =>
  when.allDay
    ? when.startDay <= span.toDay && when.endDay >= span.fromDay
    : when.startsAt < span.to &&
      (when.startsAt >= span.from || (when.endsAt !== null && when.endsAt > span.from));

const byStart = (a: Occurrence, b: Occurrence) =>
  a.when.startsAt.getTime() - b.when.startsAt.getTime() || (a.day < b.day ? -1 : 1);

/** Everything that happens within these days, also what began before them and still lasts. */
export function occurrencesIn(series: Series, exceptions: Exceptions, span: Span): Occurrence[] {
  const { anchor, timezone } = series;
  const length = daysBetween(anchor.startDay, anchor.endDay);
  const from = addDays(anchor.allDay ? span.fromDay : localDay(span.from, timezone), -length);
  const to = anchor.allDay ? span.toDay : localDay(span.to, timezone);

  const found: Occurrence[] = [];
  const last = Math.min(
    lastIndex(series),
    series.every === 'none' ? 0 : indexFrom(series, addDays(to, 1)) - 1,
  );
  for (let n = Math.max(firstIndex(series), indexFrom(series, from)); n <= last; n += 1) {
    const day = dayAt(series, n);
    if (!exceptions.has(day)) found.push({ day, when: onDay(anchor, day, timezone) });
  }
  // A moved one can come from anywhere, so all of them are looked at.
  for (const day of exceptions.keys()) {
    const occurrence = occurrenceOn(series, exceptions, day);
    if (occurrence) found.push(occurrence);
  }
  return found.filter(({ when }) => isIn(when, span)).sort(byStart);
}

const isOver = (when: When, now: Date) => (when.endsAt ?? when.startsAt) <= now;

/** The occurrence that is on now or comes next. When all are over it is the last one, when none is left null. */
export function nearest(series: Series, exceptions: Exceptions, now: Date): Occurrence | null {
  const { anchor, timezone } = series;
  const first = firstIndex(series);
  const last = lastIndex(series);
  const search = (from: number, step: 1 | -1): Occurrence | null => {
    for (let n = from; n >= first && n <= last; n += step) {
      const day = dayAt(series, n);
      const when = onDay(anchor, day, timezone);
      if (!exceptions.has(day) && (step === -1 || !isOver(when, now))) return { day, when };
    }
    return null;
  };
  const length = daysBetween(anchor.startDay, anchor.endDay);
  const today = indexFrom(series, addDays(localDay(now, timezone), -length));
  const special = [...exceptions.keys()]
    .map((day) => occurrenceOn(series, exceptions, day))
    .filter((occurrence) => occurrence !== null)
    .sort(byStart);

  const coming = [search(Math.max(first, today), 1), special.find(({ when }) => !isOver(when, now))]
    .filter((occurrence) => occurrence != null)
    .sort(byStart);
  if (coming[0]) return coming[0];
  const past = [search(last, -1), special.at(-1)].filter((occurrence) => occurrence != null).sort(byStart);
  return past.at(-1) ?? null;
}

/** The first day that was not cancelled, or null when nothing is left. */
export function firstDay(series: Series, exceptions: Exceptions): string | null {
  const last = lastIndex(series);
  for (let n = firstIndex(series); n <= last; n += 1) {
    const day = dayAt(series, n);
    if (!exceptions.get(day)?.cancelled) return day;
  }
  return null;
}

// Changing

/** Cuts a series in two. Together they are exactly what there was: both keep the anchor. */
export const split = (series: Series, day: string): { before: Series; after: Series } => ({
  before: { ...series, until: addDays(day, -1) },
  after: { ...series, since: day },
});

export interface Rescheduled {
  series: Series;
  /** What the occurrence of an old day is called now, or null when it is no longer part of the series. */
  rename: (day: string) => string | null;
}

/**
 * Moves the whole series so that the occurrence of `day` is now at `to`. In the same rhythm every occurrence moves
 * along. In another one, the series goes on through the occurrence that was changed, because that is what the person
 * was looking at.
 */
export function reschedule(
  series: Series,
  day: string,
  to: When,
  { every, until, timezone }: Pick<Series, 'every' | 'until' | 'timezone'>,
): Rescheduled {
  const n = indexOf(series, day);
  if (n === null) throw new RangeError(`Nothing happens on ${day}`);

  if (every !== series.every) {
    const since = addDays(series.since, daysBetween(day, to.startDay));
    const moved: Series = { anchor: to, every, since, until: every === 'none' ? null : until, timezone };
    return { series: moved, rename: (old) => (indexOf(moved, old) === null ? null : old) };
  }
  // Only the time is new: a series that aims at the 31st still does when it is changed in February.
  const sameDay = to.startDay === day;
  const anchor = sameDay ? onDay(to, series.anchor.startDay, timezone) : to;
  const shift = sameDay ? 0 : n;
  const since = sameDay ? series.since : dayAt({ anchor, every }, firstIndex(series) - shift);
  const moved: Series = { anchor, every, since, until, timezone };
  return {
    series: moved,
    rename(old) {
      const index = indexOf(series, old);
      const renamed = index === null ? null : dayAt(moved, index - shift);
      return renamed === null || indexOf(moved, renamed) === null ? null : renamed;
    },
  };
}
