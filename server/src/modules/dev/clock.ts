import { setTimeout as sleep } from 'node:timers/promises';
import type { Ctx } from '../../core/ctx.ts';
import type { Dev } from '../../core/dev.ts';
import { plus } from '../../core/time.ts';

/** How long a phone may take to confirm what a moment sent to it, before the clock goes on without it. */
const PATIENCE_MS = 2000;

/**
 * Moves the clock of a running server. What becomes due on the way happens one after the other, each with the clock at
 * its own time, and between two moments the phones get the time to answer. Otherwise a check "did anybody hear it
 * within 20 seconds?" would run before any phone had a chance.
 *
 * `away`: as if the server had not been there meanwhile. Whatever became due happens now, with the clock at its end.
 */
export function clockMover(
  ctx: Ctx,
  dev: Dev,
): (where: (now: Date) => Date, away?: boolean) => Promise<void> {
  let last: Promise<void> = Promise.resolve();

  const settle = async () => {
    await ctx.background.idle();
    if (dev.unconfirmed() === 0) return;
    const until = performance.now() + PATIENCE_MS;
    while (dev.unconfirmed() > 0 && performance.now() < until) await sleep(5);
    await sleep(50); // whether an alarm really rings is said right after confirming it
    await ctx.background.idle();
  };

  const move = async (target: Date, away: boolean) => {
    await dev.jobs.stop();
    try {
      await settle();
      if (target < ctx.clock.now()) return dev.setTime(target);
      if (away) dev.setTime(target);
      for (;;) {
        const next = await dev.jobs.nextAt();
        if (!next || next > target) break;
        if (next > ctx.clock.now()) dev.setTime(next);
        // One that cannot be had, because another server is at it, must not hold the clock.
        if ((await dev.jobs.runDue()) === 0) dev.setTime(plus(ctx.clock.now(), '1s'));
        await settle();
      }
      if (target > ctx.clock.now()) dev.setTime(target);
    } finally {
      dev.jobs.start();
    }
  };

  return (where, away = false) => {
    const mine = last.then(() => move(where(ctx.clock.now()), away));
    last = mine.catch(() => undefined);
    return mine;
  };
}
