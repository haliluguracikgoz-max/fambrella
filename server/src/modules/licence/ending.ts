import { and, between, eq, isNull, or } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { freeDaysEnd, licenceAt, TRIAL } from '../../core/licence.ts';
import { addDays, localDay, localTime, momentOf, plus } from '../../core/time.ts';
import { licences, users } from '../../db/schema/index.ts';

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    'licence.ending': Record<never, never>;
  }
}

const MORNING = '10:00';
const EVENING = '20:00';
/** Less than this on the last day is too little: then the day before has to do. */
const TIME_TO_ACT = '3h';

/** Which of the two messages it is time for: two days before the end, or on the last day. Never at night. */
function dueAt(now: Date, until: Date, timezone: string): 'soon' | 'last' | null {
  const time = localTime(now, timezone);
  if (time < MORNING || time >= EVENING) return null;
  const [today, end] = [localDay(now, timezone), localDay(until, timezone)];
  const isTooLate = momentOf(end, MORNING, timezone) > plus(until, `-${TIME_TO_ACT}`);
  if (today >= (isTooLate ? addDays(end, -1) : end)) return 'last';
  return today >= addDays(end, -2) ? 'soon' : null;
}

/**
 * Tells everybody in time that the app is about to be switched off, and what will not work then. Not whoever is
 * renewed by the store, and not in the middle of an alarm: an hour later is early enough.
 */
export async function tellWhoseEndIsNear(ctx: Ctx, now: Date): Promise<void> {
  const near = plus(now, '3d');
  const trialEnds = between(licences.trialStartedAt, plus(now, `-${TRIAL}`), plus(near, `-${TRIAL}`));
  const freeEnds = between(licences.freeUntil, now, near);
  const paidEnds = and(eq(licences.givesAccess, true), between(licences.paidUntil, now, near));
  const yearEnds = between(licences.yearsUntil, now, near);
  const people = await ctx.db
    .select({ userId: users.id, timezone: users.timezone, licence: licences })
    .from(users)
    .innerJoin(licences, eq(licences.id, users.licenceId))
    .where(and(isNull(users.deletedAt), or(trialEnds, freeEnds, paidEnds, yearEnds)));
  for (const { userId, timezone, licence } of people) {
    const { until, renews, kind } = licenceAt(licence, now);
    // Free days that last longer than what was paid: nothing is switched off yet.
    const goesOn = until && until < freeDaysEnd(licence);
    const due = !renews && !goesOn && until && until > now && dueAt(now, until, timezone);
    if (!due || (await ctx.licence.isBusy(userId)) || (await ctx.emergencies.running(userId))) continue;
    await ctx.tellPerson(userId, {
      type: 'licence.ending',
      channel: 'safety',
      title: {
        key: `licence.${kind ?? 'trial'}Ends`,
        params: { until: { dateTime: until } },
      },
      body: { key: ctx.env.LICENCE_ALARMS === 'open' ? 'licence.endingBody' : 'licence.endingBodyClosed' },
      tag: 'licence',
      link: '/licence',
      once: `licence.ending:${until.toISOString()}:${due}`,
      data: {},
    });
  }
}
