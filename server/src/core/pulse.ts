import { setTimeout as wait } from 'node:timers/promises';

const ANSWERS_WITHIN_MS = 3000;
const PATIENCE_MS = 5 * 60_000;

/**
 * Whether this server should go on running. Railway asks all the time, and starts it anew when the answer is no. A
 * short outage of the database is no reason, because it would cut off every phone as well. A server that does not find
 * back to its database for minutes has to begin anew, and one that has never reached it is not ready.
 */
export function createPulse(ask: () => Promise<unknown>, now = () => performance.now()) {
  let answeredAt = Number.NEGATIVE_INFINITY;
  let asking: Promise<void> | null = null;

  const askNow = async (): Promise<void> => {
    try {
      await ask();
      answeredAt = now();
    } catch {
      // The pool has logged it.
    } finally {
      asking = null;
    }
  };

  return async (): Promise<boolean> => {
    // One question at a time, so that a database that hangs is not asked more and more.
    asking ??= askNow();
    await Promise.race([asking, wait(ANSWERS_WITHIN_MS, undefined, { ref: false })]);
    return now() - answeredAt < PATIENCE_MS;
  };
}
