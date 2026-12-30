import { plus, type Clock, type Duration } from '../core/time.ts';

/** Time stands still until the test moves it. */
export interface TestClock extends Clock {
  now(): Date;
  /** Moves on, and everything that is due on the way happens in its order: jobs, pings, deadlines of the link. */
  advance(duration: Duration): Promise<void>;
  /** The same up to a moment, for example `kit.clock.to('2027-03-02T07:00:00Z')`. */
  to(moment: Date | string): Promise<void>;
  /** Moves on without anything happening on the way. For long times, such as the clean-up after 30 days. */
  jump(duration: Duration): Promise<void>;
  /** Only the hands, also back, and nothing happens. For `ctx.dev`. */
  set(at: Date): void;
}

export interface Machinery {
  /** The next moment something is due. */
  next(): Promise<Date | null>;
  /** Does what is due now, and waits for everything that follows from it. */
  settle(): Promise<void>;
}

export function createTestClock(start: Date, machinery: Machinery): TestClock {
  let now = start;
  const to = async (target: Date) => {
    if (target < now) throw new Error('A test cannot go back in time');
    await machinery.settle();
    for (;;) {
      const next = await machinery.next();
      if (!next || next > target) break;
      // Something that stays due would keep us here for ever.
      now = next > now ? next : new Date(now.getTime() + 1);
      await machinery.settle();
    }
    now = target;
    await machinery.settle();
  };
  return {
    now: () => new Date(now),
    advance: (duration) => to(plus(now, duration)),
    to: (moment) => to(new Date(moment)),
    async jump(duration) {
      now = plus(now, duration);
      await machinery.settle();
    },
    set(at) {
      now = at;
    },
  };
}
