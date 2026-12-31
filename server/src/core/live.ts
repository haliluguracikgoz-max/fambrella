import { and, eq, gt, like, max, min } from 'drizzle-orm';
import { liveRequests } from '../db/schema/index.ts';
import type { Ctx } from './ctx.ts';
import { plus } from './time.ts';

export interface LiveState {
  until: Date;
  intervalSec: number;
}

/**
 * Asks a phone to report every few seconds. Every reason stands alone (`sos:<id>`, `trip:<id>`, `watch:<memberId>`):
 * the shortest interval and the latest end of all running reasons count, and ending one leaves the others. A phone on
 * which the app is off reports for nobody, only for its own SOS.
 */
export interface Live {
  request(userId: string, request: { reason: string; until: Date; intervalSec: number }): Promise<void>;
  end(userId: string, reason: string): Promise<void>;
  current(userId: string): Promise<LiveState | null>;
  /** The same for one device: only the one whose positions count has anything to do. */
  forDevice(device: { id: string; userId: string }): Promise<LiveState | null>;
  /**
   * Another device may have to report from now on: says it again, and to `before`, the one that has reported until now,
   * that it need not. No other device hears of it, because it could tell them of a silent SOS.
   */
  repeat(userId: string, before: string | null): Promise<void>;
}

export function createLive(ctx: Ctx): Live {
  const current = async (userId: string): Promise<LiveState | null> => {
    const only = (await ctx.licence.isOff(userId)) ? like(liveRequests.reason, 'sos:%') : undefined;
    const running = and(eq(liveRequests.userId, userId), gt(liveRequests.untilAt, ctx.clock.now()), only);
    const [state] = await ctx.db
      .select({ until: max(liveRequests.untilAt), intervalSec: min(liveRequests.intervalSec) })
      .from(liveRequests)
      .where(running);
    return state?.until && state.intervalSec ? { until: state.until, intervalSec: state.intervalSec } : null;
  };

  const start = (userId: string, deviceId: string, { until, intervalSec }: LiveState) =>
    ctx.link.send([userId], {
      type: 'live.start',
      priority: 'high',
      onlyDevice: deviceId,
      replaceKey: 'live',
      expiresAt: until,
      data: { until, intervalSec },
    });
  const stop = (userId: string, deviceId: string) =>
    ctx.link.send([userId], {
      type: 'live.end',
      priority: 'normal',
      onlyDevice: deviceId,
      replaceKey: 'live',
      expiresAt: plus(ctx.clock.now(), '10m'),
      data: {},
    });

  const tell = async (userId: string, before: LiveState | null) => {
    const after = await current(userId);
    // A later end alone is not worth a message: the phone hears it with the answer to its next position.
    if (before?.intervalSec === after?.intervalSec) return;
    if (!before !== !after) {
      // Without anybody to share with, this is what switches the location service on or off.
      const now = ctx.clock.now();
      const watchers = await ctx.shares.audience(userId);
      const isOff = await ctx.licence.isOff(userId);
      const shared = !isOff && watchers.some((watcher) => watcher.sightAt(now).view !== 'none');
      if (!shared) await ctx.deviceConfig.touch([userId]);
    }
    const deviceId = await ctx.phones.locating(userId);
    if (!deviceId) return;
    await (after ? start(userId, deviceId, after) : stop(userId, deviceId));
  };

  return {
    current,
    async forDevice({ id, userId }) {
      const state = await current(userId);
      return state && (await ctx.phones.locating(userId)) === id ? state : null;
    },
    async repeat(userId, before) {
      const state = await current(userId);
      const deviceId = await ctx.phones.locating(userId);
      if (!state || !deviceId) return;
      await start(userId, deviceId, state);
      if (before && before !== deviceId) await stop(userId, before);
    },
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
