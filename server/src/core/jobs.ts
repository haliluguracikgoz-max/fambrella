import { randomUUID } from 'node:crypto';
import { and, asc, eq, isNull, like, lt, lte, or, sql } from 'drizzle-orm';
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
   * is started twice. Turn that off only for slow work and calls to other servers, and make those safe to repeat.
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
  start(): void;
  /** Waits for running jobs. */
  stop(): Promise<void>;
  /** Runs what is due, one after the other, until nothing is left. For tests. */
  runDue(): Promise<number>;
  nextAt(): Promise<Date | null>;
}

const EVERY_MS = 2000;
const PARALLEL = 10;
const LEASE: Duration = '5m';
const RETRY: Duration[] = ['5s', '15s', '1m', '5m', '15m', '1h', '3h'];

type Row = typeof table.$inferSelect;
type Handler = { run: (payload: never) => Promise<void>; transaction: boolean };

export function createJobs(ctx: { database: Database; clock: Clock; log: Logger }): Jobs & JobRunner {
  const { db } = ctx.database;
  const handlers = new Map<string, Handler>();
  const running = new Map<string, Promise<void>>();
  let timer: NodeJS.Timeout | undefined;
  let polling: Promise<unknown> | undefined;

  const claim = async (limit: number): Promise<Row[]> => {
    const now = ctx.clock.now();
    const free = or(isNull(table.claimedUntil), lt(table.claimedUntil, now));
    const due = db
      .select({ key: table.key })
      .from(table)
      .where(and(isNull(table.failedAt), lte(table.runAt, now), free))
      .orderBy(asc(table.runAt), asc(table.key))
      .limit(limit)
      .for('update', { skipLocked: true });
    const rows = await db
      .update(table)
      .set({ claim: randomUUID(), claimedUntil: plus(now, LEASE), attempts: sql`${table.attempts} + 1` })
      .where(sql`${table.key} in (${due})`)
      .returning();
    return rows.sort((a, b) => a.runAt.getTime() - b.runAt.getTime());
  };

  const mine = (job: Row) => and(eq(table.key, job.key), eq(table.claim, job.claim ?? ''));

  const run = async (job: Row): Promise<void> => {
    const handler = handlers.get(job.kind);
    const work = async () => {
      if (!handler) throw new Error(`No handler for jobs of kind ${job.kind}`);
      await handler.run(job.payload as never);
      await db.delete(table).where(mine(job));
    };
    try {
      if (handler?.transaction === false) await work();
      else await db.transaction(work);
    } catch (error) {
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

  const poll = async () => {
    const free = PARALLEL - running.size;
    if (free <= 0) return;
    for (const job of await claim(free)) {
      const done = run(job)
        .catch((error: unknown) => ctx.log.error({ err: error }, 'a job could not be settled'))
        .finally(() => {
          running.delete(job.key);
          wake();
        });
      running.set(job.key, done);
    }
  };

  const wake = () => {
    if (!timer || polling) return;
    polling = poll()
      .catch((error: unknown) => ctx.log.error({ err: error }, 'jobs could not be fetched'))
      .finally(() => (polling = undefined));
  };

  const add = async (job: Job, keep: boolean) => {
    const values = { key: job.key, kind: job.kind, payload: job.payload, runAt: job.runAt };
    const insert = db.insert(table).values(values);
    if (keep) await insert.onConflictDoNothing();
    else {
      const fresh = { attempts: 0, claim: null, claimedUntil: null, lastError: null, failedAt: null };
      await insert.onConflictDoUpdate({ target: table.key, set: { ...values, ...fresh } });
    }
    if (job.runAt <= ctx.clock.now()) await ctx.database.afterCommit(wake);
  };

  return {
    handle(kind, handler, options = {}) {
      if (handlers.has(kind)) throw new Error(`Jobs of kind ${kind} already have a handler`);
      handlers.set(kind, { run: handler, transaction: options.transaction ?? true });
    },
    schedule: (job) => add(job, false),
    ensure: (job) => add(job, true),
    async cancel(keyOrPrefix) {
      const below = `${keyOrPrefix.replace(/[\\%_]/g, '\\$&')}:%`;
      await db.delete(table).where(or(eq(table.key, keyOrPrefix), like(table.key, below)));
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
    async runDue() {
      let count = 0;
      for (;;) {
        const [job] = await claim(1);
        if (!job) return count;
        await run(job);
        count += 1;
      }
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
