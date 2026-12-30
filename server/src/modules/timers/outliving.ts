import { and, eq, gt, inArray, isNotNull, isNull, or } from 'drizzle-orm';
import type { Outliving } from '../../core/accounts.ts';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { plus } from '../../core/time.ts';
import { members, timerAlerts, timers } from '../../db/schema/index.ts';
import { helpersOf, openTimers, peopleThen } from './timers.ts';

/** A press whose answer was lost comes again, and must not hear that it was too late. */
const PRESSED_AGAIN = '1h';

/** The safety timer of somebody who was taken out of the family goes on, as if they were still there. */
export function outliving(ctx: Ctx): Outliving {
  const leftBy = async (userId: string): Promise<{ id: string; familyId: string }[]> =>
    ctx.db
      .select({ id: members.id, familyId: members.familyId })
      .from(members)
      .where(and(eq(members.userId, userId), eq(members.status, 'left')));

  return {
    prefix: 'timer.',

    async departed(userId) {
      const subjects: Member[] = [];
      const viewers: Member[] = [];
      const ids = (await leftBy(userId)).map(({ id }) => id);
      for (const timer of await openTimers(ctx, inArray(timers.memberId, ids))) {
        const everybody = await ctx.access.everybody(timer.familyId);
        const helpers = helpersOf(timer);
        subjects.push(...everybody.filter(({ id }) => id === timer.memberId));
        viewers.push(...everybody.filter(({ id, hasLeft }) => hasLeft && helpers.includes(id)));
      }
      return { subjects, viewers };
    },

    async stillIn(userId) {
      const left = await leftBy(userId);
      if (left.length === 0) return [];
      const ids = left.map(({ id }) => id);
      const isOwn = inArray(timers.memberId, ids);
      const isRecent = or(isNull(timers.finishedAt), gt(timers.finishedAt, plus(ctx.clock.now(), `-${PRESSED_AGAIN}`)));
      const own = await ctx.db
        .select({ id: timers.memberId })
        .from(timers)
        .where(and(isOwn, isRecent));
      const called = await ctx.db
        .select({ id: timerAlerts.memberId, timerId: timers.id })
        .from(timerAlerts)
        .innerJoin(timers, eq(timers.id, timerAlerts.timerId))
        .where(
          and(
            inArray(timerAlerts.memberId, ids),
            isNotNull(timerAlerts.position),
            isNotNull(timerAlerts.toldAt),
            isNull(timers.finishedAt),
          ),
        );
      const theirs = new Set(own.map(({ id }) => id));
      const found: Member[] = [];
      for (const { id, familyId } of left) {
        const everybody = await ctx.access.everybody(familyId);
        const mine = called.filter((one) => one.id === id).map(({ timerId }) => timerId);
        const isCalled = (await openTimers(ctx, inArray(timers.id, mine))).some((timer) => {
          const person = everybody.find((member) => member.id === timer.memberId);
          return person && peopleThen(timer, person)?.family.includes(id);
        });
        if (theirs.has(id) || isCalled) found.push(...everybody.filter((member) => member.id === id));
      }
      return found;
    },

    async runsIn(familyId) {
      return (await openTimers(ctx, eq(timers.familyId, familyId))).length > 0;
    },
  };
}
