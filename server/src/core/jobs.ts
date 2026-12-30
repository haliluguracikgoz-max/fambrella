import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { and, asc, eq, gt, inArray, isNull, like, lte, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { jobs as table } from '../db/schema/index.ts';
import type { Database } from './db.ts';
import type { Logger } from './log.ts';
import { plus, type Clock, type Duration } from './time.ts';

/**
 * What each kind of job needs. A module adds its own in its folder:
 *
 *   declare module '../../core/jobs.ts' {
 *     interface JobPayload { 'meds.missed': { doseId: string } }
 *   }
 */
// oxlint-disable-next-line typescript/no-empty-object-type -- filled by declaration merging
export interface JobPayload {}
export type JobKind = keyof JobPayload;

export interface Job<K extends JobKind = JobKind> {
  /** For example `checkin:<id>:step`. The same key replaces the earlier job. */
  key: string;
  kind: K;
  runAt: Date;
  payload: JobPayload[K];
}

export interface Jobs {
  /**
   * The handler runs in a transaction together with the removal of the job, so what it writes happens once even if it
   * is started twice, and not at all if somebody cancels the job or plans it anew meanwhile. Turn that off only for
   * slow work and calls to other servers, and make those safe to repeat.
   */
  handle<K extends JobKind>(
    kind: K,
    handler: (payload: JobPayload[K]) => Promise<void>,
    options?: { transaction?: boolean },
  ): void;
  schedule<K extends JobKind>(job: Job<K>): Promise<void>;
  /** Like `schedule`, but keeps the job that is already there. For jobs that repeat for ever. */
  ensure<K extends JobKind>(job: Job<K>): Promise<void>;
  /** Cancels `key` and everything below it: `checkin:<id>` also cancels `checkin:<id>:step`. */
  cancel(keyOrPrefix: string): Promise<void>;
}

export interface JobRunner {
  /**
   * Frees the jobs that the server before us had started and perhaps never finished. If it is still at work, one of
   * the two finishes first, and what the other one did is taken back.
   */
  takeOver(): Promise<void>;
  start(): void;
  /** Waits for running jobs. */
  stop(): Promise<void>;
  /** Runs what is due, one after the other, until nothing is left. For tests. */
  runDue(): Promise<number>;
  /** Runs all jobs of these kinds one after the other, whenever they were to run. False when one of them failed. */
  runNow(kinds: JobKind[]): Promise<boolean>;
  nextAt(): Promise<Date | null>;
}

const EVERY_MS = 2000;
const PARALLEL = 10;
/** Then a job may be started again. One that takes longer here is not, because we know that it is still running. */
const LEASE: Duration = '1m';
const RETRY: Duration[] = ['5s', '15s', '1m', '5m', '15m', '1h', '3h'];

type Row = typeof table.$inferSelect;
type Handler = { run: (payload: never) => Promise<void>; transaction: boolean };
/** While the job ran, somebody cancelled it or planned it anew, or another server took it over. */
class Superseded extends Error {}
/** As if it had never been tried. */
const FRESH = { attempts: 0, claim: null, claimedUntil: null, lastError: null, failedAt: null };

export function createJobs(ctx: { database: Database; clock: Clock; log: Logger }): Jobs & JobRunner {
  const { db } = ctx.database;
  const handlers = new Map<string, Handler>();
  const running = new Map<string, Promise<void>>();
  /** Around a handler: it may cancel its own job or plan it anew, and that is no reason to take its work back. */
  const inside = new AsyncLocalStorage<{ job: Row; changedItself: boolean; isOver: boolean }>();
  let timer: NodeJS.Timeout | undefined;
  let polling: Promise<unknown> | undefined;

  const claim = async (limit: number, which?: SQL): Promise<Row[]> => {
    const now = ctx.clock.now();
    const free = or(isNull(table.claimedUntil), lte(table.claimedUntil, now));
    const notHere = running.size > 0 ? notInArray(table.key, [...running.keys()]) : undefined;
    // In a `with`, which PostgreSQL works out once because of its lock. A plain subquery it may ask again for every row
    // of the table, and as those already taken are skipped, that takes more than `limit`.
    const due = db.$with('due').as(
      db
        .select({ key: table.key })
        .from(table)
        .where(and(isNull(table.failedAt), lte(table.runAt, now), free, notHere, which))
        .orderBy(asc(table.runAt), asc(table.key))
        .limit(limit)
        .for('update', { skipLocked: true }),
    );
    const rows = await db
      .with(due)
      .update(table)
      .set({ claim: randomUUID(), claimedUntil: plus(now, LEASE), attempts: sql`${table.attempts} + 1` })
      .where(inArray(table.key, db.select({ key: due.key }).from(due)))
      .returning();
    return rows.sort((a, b) => a.runAt.getTime() - b.runAt.getTime());
  };

  const mine = (job: Row) => and(eq(table.key, job.key), eq(table.claim, job.claim ?? ''));

  const run = async (job: Row): Promise<void> => {
    const handler = handlers.get(job.kind);
    const work = async () => {
      if (!handler) throw new Error(`No handler for jobs of kind ${job.kind}`);
      const own = { job, changedItself: false, isOver: false };
      await inside.run(own, () => handler.run(job.payload as never));
      const { rowCount } = await db.delete(table).where(mine(job));
      own.isOver = true;
      if (!rowCount && !own.changedItself) throw new Superseded();
    };
    try {
      if (handler?.transaction === false) await work();
      else await db.transaction(work);
    } catch (error) {
      if (error instanceof Superseded) return;
      const wait = RETRY[job.attempts - 1];
      const now = ctx.clock.now();
      ctx.log.error({ err: error, kind: job.kind, attempt: job.attempts, givenUp: !wait }, 'a job failed');
      await db
        .update(table)
        .set({
          claim: null,
          claimedUntil: null,
          lastError: error instanceof Error ? error.name : 'unknown',
          ...(wait ? { runAt: plus(now, wait) } : { failedAt: now }),
        })
        .where(mine(job));
    }
  };

  const begin = (job: Row): Promise<void> => {
    const done = run(job)
      .catch((error: unknown) => ctx.log.error({ err: error }, 'a job could not be settled'))
      .finally(() => {
        running.delete(job.key);
        wake();
      });
    running.set(job.key, done);
    return done;
  };

  const poll = async () => {
    const free = PARALLEL - running.size;
    if (free > 0) for (const job of await claim(free)) void begin(job);
  };

  const runAll = async (which?: SQL): Promise<number> => {
    let count = 0;
    for (;;) {
      const [job] = await claim(1, which);
      if (!job) return count;
      await begin(job);
      count += 1;
    }
  };

  const wake = () => {
    if (!timer || polling) return;
    polling = poll()
      .catch((error: unknown) => ctx.log.error({ err: error }, 'jobs could not be fetched'))
      .finally(() => (polling = undefined));
  };

  /**
   * Changes `key`, or everything below it. If that is the job which is running here, then only as long as it is ours:
   * what somebody else has planned meanwhile is newer than what the job knew when it began.
   */
  const change = async (key: string, how: () => Promise<unknown>): Promise<void> => {
    const own = inside.getStore();
    const isItself = own && (own.job.key === key || own.job.key.startsWith(`${key}:`));
    if (!isItself || own.isOver || own.changedItself) {
      await how();
      return;
    }
    await db.transaction(async (tx) => {
      const [row] = await tx.select({ key: table.key }).from(table).where(mine(own.job)).for('update');
      if (!row) throw new Superseded();
      own.changedItself = true;
      await how();
    });
  };

  const add = async (job: Job, keep: boolean) => {
    const values = { key: job.key, kind: job.kind, payload: job.payload, runAt: job.runAt };
    await change(job.key, async () => {
      const insert = db.insert(table).values(values);
      if (keep) await insert.onConflictDoNothing();
      else await insert.onConflictDoUpdate({ target: table.key, set: { ...values, ...FRESH } });
    });
    if (job.runAt <= ctx.clock.now()) await ctx.database.afterCommit(wake);
  };

  return {
    handle(kind, handler, options = {}) {
      if (handlers.has(kind)) throw new Error(`Jobs of kind ${kind} already have a handler`);
      handlers.set(kind, { run: handler, transaction: options.transaction ?? true });
    },
    schedule: (job) => add(job, false),
    ensure: (job) => add(job, true),
    cancel(keyOrPrefix) {
      const below = `${keyOrPrefix.replace(/[\\%_]/g, '\\$&')}:%`;
      const these = or(eq(table.key, keyOrPrefix), like(table.key, below));
      return change(keyOrPrefix, () => db.delete(table).where(these));
    },
    async takeOver() {
      const now = ctx.clock.now();
      await db.update(table).set({ claimedUntil: now }).where(gt(table.claimedUntil, now));
    },
    start() {
      timer = setInterval(wake, EVERY_MS);
      wake();
    },
    async stop() {
      clearInterval(timer);
      timer = undefined;
      await polling;
      await Promise.all(running.values());
    },
    runDue: () => runAll(),
    async runNow(kinds) {
      const these = inArray(table.kind, kinds);
      await db
        .update(table)
        .set({ ...FRESH, runAt: ctx.clock.now() })
        .where(these);
      await runAll(these);
      return (await db.select({ key: table.key }).from(table).where(these)).length === 0;
    },
    async nextAt() {
      const [row] = await db
        .select({ runAt: table.runAt })
        .from(table)
        .where(isNull(table.failedAt))
        .orderBy(asc(table.runAt))
        .limit(1);
      return row?.runAt ?? null;
    },
  };
}
