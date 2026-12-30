import { addDays, later, localDay, momentOf, plus, type Duration } from '../../core/time.ts';

/** The time of day during which somebody wants to be looked after, in their own time zone. */
export interface Hours {
  from: string;
  to: string;
}

/** These hours on one day. With summer time they may be an hour shorter or longer. */
export function hoursOn(day: string, { from, to }: Hours, timezone: string): { from: Date; to: Date } {
  return { from: momentOf(day, from, timezone), to: momentOf(day, to, timezone) };
}

/** The hours that `at` lies in, or null when it lies outside. */
export function hoursAt(at: Date, hours: Hours, timezone: string): { from: Date; to: Date } | null {
  const today = hoursOn(localDay(at, timezone), hours, timezone);
  return today.from <= at && at <= today.to ? today : null;
}

/**
 * The moment, now or later, at which somebody has been quiet for `long` within the hours of one day. Every morning
 * starts anew: a quiet evening does not count, so nobody is asked right after getting up.
 */
export function afterQuiet(
  now: Date,
  quietSince: Date,
  long: Duration,
  hours: Hours,
  timezone: string,
): Date | null {
  const today = localDay(now, timezone);
  for (let ahead = 0; ahead <= 7; ahead += 1) {
    const { from, to } = hoursOn(addDays(today, ahead), hours, timezone);
    const moment = later(plus(later(quietSince, from), long), now);
    if (moment <= to) return moment;
  }
  // The hours are too short for it.
  return null;
}

/** The next time these hours begin, not before `day` if one is given. */
export function nextHours(now: Date, hours: Hours, timezone: string, day?: string): Date {
  const today = localDay(now, timezone);
  for (let next = day && day > today ? day : today; ; next = addDays(next, 1)) {
    const { from } = hoursOn(next, hours, timezone);
    if (from > now) return from;
  }
}
