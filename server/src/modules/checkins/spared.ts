import { randomInt } from 'node:crypto';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { plus, type Duration } from '../../core/time.ts';

/** `until`: so long we wait for a phone that is off. */
interface Spared {
  tag: string;
  familyId: string;
  memberId: string;
  until: string;
}

declare module '../../core/jobs.ts' {
  interface JobPayload {
    /** See `spare`. */
    'alarm.spared': Spared;
  }
}

/** Between telling somebody and the word of their phone, in milliseconds. */
const TRAVEL = [1000, 3000] as const;
/** A phone that is off is heard when it is on again. We look so often, and as long as a question or an alert lasts. */
const AGAIN: Duration = '1m';
const AT_MOST: Duration = '12h';

const schedule = (ctx: Ctx, runAt: Date, payload: Spared) =>
  ctx.jobs.schedule({
    // Not below the key of what it is about, because a phone is also heard when that has just ended.
    key: `spared:${payload.tag}:${payload.memberId}`,
    kind: 'alarm.spared',
    runAt,
    payload,
  });

/**
 * Whoever knows of a silent SOS hears nothing of what those who are left out are told, but stands with them in the
 * list of who was told. Every phone in that list says a moment later that it was heard, so for a phone that was spared
 * it is said as well: a gap would be a trace, and so would the very same moment. How long it took is drawn once and
 * written down. Calculated from the ids it would be a proof, because everybody can read this code.
 */
export async function spare(ctx: Ctx, tag: string, people: Member[]): Promise<void> {
  const now = ctx.clock.now();
  const until = plus(now, AT_MOST).toISOString();
  for (const { id: memberId, familyId } of people) {
    const runAt = new Date(now.getTime() + randomInt(...TRAVEL));
    await schedule(ctx, runAt, { tag, familyId, memberId, until });
  }
}

/** From here on it goes the way of every other phone. */
export function registerSpared(ctx: Ctx): void {
  ctx.jobs.handle('alarm.spared', async (spared) => {
    const { until, ...who } = spared;
    const person = (await ctx.access.family(who.familyId)).find(({ id }) => id === who.memberId);
    if (!person) return;
    const now = ctx.clock.now();
    const { userId } = person;
    if ((await ctx.link.reachable(userId)).now) {
      await ctx.bus.emit('person.reached', { ...who, userId, type: null, data: {}, at: now });
    } else if (plus(now, AGAIN) <= new Date(until)) {
      await schedule(ctx, plus(now, AGAIN), spared);
    }
  });
}
