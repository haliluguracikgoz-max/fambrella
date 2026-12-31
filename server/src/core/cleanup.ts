import type { Ctx } from './ctx.ts';
import { plus } from './time.ts';

declare module './jobs.ts' {
  interface JobPayload {
    'system.cleanup': Record<never, never>;
  }
}

/** Removes what is no longer needed, every hour. */
export interface Cleanup {
  add(name: string, fn: (now: Date) => Promise<unknown>): void;
  /** Makes sure the hourly job exists. Called when the server starts. */
  start(): Promise<void>;
}

export function createCleanup(ctx: Ctx): Cleanup {
  const parts = new Map<string, (now: Date) => Promise<unknown>>();
  const job = (runAt: Date) =>
    ({ key: 'system:cleanup', kind: 'system.cleanup', runAt, payload: {} }) as const;

  ctx.jobs.handle(
    'system.cleanup',
    async () => {
      const now = ctx.clock.now();
      for (const [name, fn] of parts) {
        try {
          await fn(now);
        } catch (error) {
          // One table in trouble must not keep the others from being cleaned.
          ctx.log.error({ err: error, name }, 'a clean-up failed');
        }
      }
      await ctx.jobs.schedule(job(plus(now, '1h')));
    },
    { transaction: false, endless: true },
  );

  return {
    add(name, fn) {
      if (parts.has(name)) throw new Error(`${name} is already cleaned up`);
      parts.set(name, fn);
    },
    start: () => ctx.jobs.ensure(job(ctx.clock.now())),
  };
}
