import { and, eq, gt, min, max } from 'drizzle-orm';
import { liveRequests } from '../db/schema/index.ts';
import type { Ctx } from './ctx.ts';

export interface LiveState {
  until: Date;
  intervalSec: number;
}

/**
 * Asks a phone to report every few seconds. Every reason stands alone (`sos:<id>`, `trip:<id>`, `watch:<memberId>`):
 * the shortest interval and the latest end of all running reasons count, and ending one leaves the others.
 */
export interface Live {
  request(userId: string, request: { reason: string; until: Date; intervalSec: number }): Promise<void>;
  end(userId: string, reason: string): Promise<void>;
  current(userId: string): Promise<LiveState | null>;
}

export function createLive(ctx: Ctx): Live {
  const current = async (userId: string): Promise<LiveState | null> => {
    const running = and(eq(liveRequests.userId, userId), gt(liveRequests.untilAt, ctx.clock.now()));
    const [state] = await ctx.db
      .select({ until: max(liveRequests.untilAt), intervalSec: min(liveRequests.intervalSec) })
      .from(liveRequests)
      .where(running);
    return state?.until && state.intervalSec ? { until: state.until, intervalSec: state.intervalSec } : null;
  };

  const tell = async (userId: string, before: LiveState | null) => {
    const after = await current(userId);
    // A later end alone is not worth a message: the phone hears it with the answer to its next position.
    if (before?.intervalSec === after?.intervalSec) return;
    const now = ctx.clock.now();
    if (!before !== !after) {
      // Without anybody to share with, this is what switches the location service on or off.
      const watchers = await ctx.shares.audience(userId);
      const shared = watchers.some((watcher) => watcher.sightAt(now).view !== 'none');
      if (!shared) await ctx.deviceConfig.touch([userId]);
    }
    await ctx.link.send([userId], {
      type: after ? 'live.start' : 'live.end',
      priority: after ? 'high' : 'normal',
      replaceKey: 'live',
      expiresAt: after?.until ?? new Date(now.getTime() + 10 * 60_000),
      data: after ? { until: after.until, intervalSec: after.intervalSec } : {},
    });
  };

  return {
    current,
    request: (userId, { reason, until, intervalSec }) =>
      ctx.db.transaction(async (tx) => {
        const before = await current(userId);
        await tx
          .insert(liveRequests)
          .values({ userId, reason, untilAt: until, intervalSec })
          .onConflictDoUpdate({
            target: [liveRequests.userId, liveRequests.reason],
            set: { untilAt: until, intervalSec },
          });
        await tell(userId, before);
      }),
    end: (userId, reason) =>
      ctx.db.transaction(async (tx) => {
        const before = await current(userId);
        await tx
          .delete(liveRequests)
          .where(and(eq(liveRequests.userId, userId), eq(liveRequests.reason, reason)));
        await tell(userId, before);
      }),
  };
}
