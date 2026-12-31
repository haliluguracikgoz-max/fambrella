import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  like,
  lte,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { jobs as table } from '../db/schema/index.ts';
import { byItself } from './asking.ts';
import type { Database } from './db.ts';
import type { Logger } from './log.ts';
import type { Neighbour } from './neighbour.ts';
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
   *
   * A job that fails for hours is given up. Not one that is `endless`: it looks after somebody by planning itself
   * again and again, and nothing else would ever notice that nobody does any more.
   */
  handle<K extends JobKind>(
    kind: K,
    handler: (payload: JobPayload[K]) => Promise<void>,
    options?: { transaction?: boolean; endless?: boolean },
  ): void;
  schedule<K extends JobKind>(job: Job<K>): Promise<void>;
  /** Like `schedule`, but keeps the job that is already there, unless it was given up. For jobs that repeat for ever. */
  ensure<K extends JobKind>(job: Job<K>): Promise<void>;
  /** Cancels `key` and everything below it: `checkin:<id>` also cancels `checkin:<id>:step`. */
  cancel(keyOrPrefix: string): Promise<void>;
}

export interface JobRunner {
  /**
   * Frees the jobs that the server before us had started and perhaps never finished. For the moment when it is gone;
   * should it still be at work, one of the two finishes first, and what the other one did is taken back.
   */
  takeOver(): Promise<void>;
  start(): void;
  /** Waits for running jobs. */
  stop(): Promise<void>;
  /** Runs what is due, one after the other, until nothing is left. For tests. */
  runDue(): Promise<number>;
  /** Runs all jobs of these kinds one after the other, whenever they were to run. False when one of them failed. */
  runNow(kinds: JobKind[]): Promise<boolean>;
  /** When the next one may start. */
  nextAt(): Promise<Date | null>;
}

const EVERY_MS = 2000;
const PARALLEL = 10;
/** So many of one kind that waits for somebody else, a mail service for example. They take no place from the alarms. */
const PARALLEL_SLOW = 4;
/** Then a job may be started again. One that takes longer here is not, because we know that it is still running. */
const LEASE: Duration = '1m';
const RETRY: Duration[] = ['5s', '15s', '1m', '5m', '15m', '1h', '3h'];
/** The longest pause of one that is never given up, so that it goes on soon after its mistake is repaired. */
const ENDLESS: Duration = '15m';

type Row = typeof table.$inferSelect;
type Handler = { run: (payload: never) => Promise<void>; transaction: boolean; endless: boolean };
/** While the job ran, somebody cancelled it or planned it anew, or another server took it over. */
class Superseded extends Error {}
/** As if it had never been tried. */
const FRESH = { attempts: 0, claim: null, claimedUntil: null, lastError: null, failedAt: null };

export function createJobs(ctx: {
  database: Database;
  clock: Clock;
  log: Logger;
  neighbour: Pick<Neighbour, 'isThere'>;
}): Jobs & JobRunner {
  const { db } = ctx.database;
  const handlers = new Map<string, Handler>();
  const running = new Map<string, { kind: string; done: Promise<void> }>();
  /** The claims of those that failed while the database was away: it still takes them for running. */
  const unsettled = new Set<string>();
  /** Around a handler: it may cancel its own job or plan it anew, and that is no reason to take its work back. */
  const inside = new AsyncLocalStorage<{ job: Row; changedItself: boolean; isOver: boolean }>();
  let timer: NodeJS.Timeout | undefined;
  let polling: Promise<unknown> | undefined;

  const notHere = () => (running.size > 0 ? notInArray(table.key, [...running.keys()]) : undefined);

  const claim = async (limit: number, which?: SQL): Promise<Row[]> => {
    const now = ctx.clock.now();
    const free = or(isNull(table.claimedUntil), lte(table.claimedUntil, now));
    // A newer server beside us has planned kinds of which we know nothing. They are its business.
    const known = ctx.neighbour.isThere() ? inArray(table.kind, [...handlers.keys()]) : undefined;
    // In a `with`, which PostgreSQL works out once because of its lock. A plain subquery it may ask again for every row
    // of the table, and as those already taken are skipped, that takes more than `limit`.
    const due = db.$with('due').as(
      db
        .select({ key: table.key })
        .from(table)
        .where(and(isNull(table.failedAt), lte(table.runAt, now), free, notHere(), known, which))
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
      await inside.run(own, () => byItself(() => handler.run(job.payload as never)));
      const { rowCount } = await db.delete(table).where(mine(job));
      own.isOver = true;
      if (!rowCount && !own.changedItself) throw new Superseded();
    };
    try {
      if (handler?.transaction === false) await work();
      else await db.transaction(work);
    } catch (error) {
      if (error instanceof Superseded) return;
      const later = RETRY[job.attempts - 1];
      const wait = handler?.endless && job.attempts > RETRY.indexOf(ENDLESS) ? ENDLESS : later;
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

  const giveBack = async (): Promise<void> => {
    if (unsettled.size === 0) return;
    const these = [...unsettled];
    await db.update(table).set({ claimedUntil: ctx.clock.now() }).where(inArray(table.claim, these));
    for (const one of these) unsettled.delete(one);
  };

  const begin = (job: Row): Promise<void> => {
    const done = run(job)
      .catch((error: unknown) => {
        ctx.log.error({ err: error }, 'a job could not be settled');
        if (job.claim) unsettled.add(job.claim);
      })
      .finally(() => {
        running.delete(job.key);
        wake();
      });
    running.set(job.key, { kind: job.kind, done });
    return done;
  };

  const poll = async () => {
    await giveBack();
    const slow = [...handlers].filter(([, { transaction }]) => !transaction).map(([kind]) => kind);
    const count = (isMeant: (kind: string) => boolean) =>
      [...running.values()].filter(({ kind }) => isMeant(kind)).length;

    const free = PARALLEL - count((kind) => !slow.includes(kind));
    if (free > 0) for (const job of await claim(free, notInArray(table.kind, slow))) void begin(job);
    for (;;) {
      const open = slow.filter((one) => count((kind) => kind === one) < PARALLEL_SLOW);
      const [job] = open.length > 0 ? await claim(1, inArray(table.kind, open)) : [];
      if (!job) return;
      void begin(job);
    }
  };

  const runAll = async (which?: SQL): Promise<number> => {
    let count = 0;
    await giveBack();
    for (;;) {
      const claimed = await claim(1, which);
      if (claimed.length === 0) return count;
      for (const job of claimed) await begin(job);
      count += claimed.length;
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
   * what somebody else has planned meanwhile is newer than what the job knew when it began. `how` hears whether the
   * row under this key is the running job itself, which is as good as gone.
   */
  const change = async (key: string, how: (isItself: boolean) => Promise<unknown>): Promise<void> => {
    const own = inside.getStore();
    const isItself = own && (own.job.key === key || own.job.key.startsWith(`${key}:`));
    if (!isItself || own.isOver || own.changedItself) {
      await how(false);
      return;
    }
    await db.transaction(async (tx) => {
      const [row] = await tx.select({ key: table.key }).from(table).where(mine(own.job)).for('update');
      if (!row) throw new Superseded();
      own.changedItself = true;
      await how(own.job.key === key);
    });
  };

  const add = async (job: Job, keep: boolean) => {
    const values = { key: job.key, kind: job.kind, payload: job.payload, runAt: job.runAt };
    await change(job.key, async (isItself) => {
      const insert = db.insert(table).values(values);
      const setWhere = keep && !isItself ? isNotNull(table.failedAt) : undefined;
      await insert.onConflictDoUpdate({ target: table.key, set: { ...values, ...FRESH }, setWhere });
    });
    if (job.runAt <= ctx.clock.now()) await ctx.database.afterCommit(wake);
  };

  return {
    handle(kind, handler, options = {}) {
      if (handlers.has(kind)) throw new Error(`Jobs of kind ${kind} already have a handler`);
      const { transaction = true, endless = false } = options;
      handlers.set(kind, { run: handler, transaction, endless });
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
      await db
        .update(table)
        .set({ claimedUntil: now })
        .where(and(gt(table.claimedUntil, now), notHere()));
    },
    start() {
      timer = setInterval(wake, EVERY_MS);
      wake();
    },
    async stop() {
      clearInterval(timer);
      timer = undefined;
      await polling;
      await Promise.all([...running.values()].map(({ done }) => done));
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
      // One that somebody has taken may be started again only when its lease is over. `greatest` skips what is null.
      const free = sql<Date | null>`min(greatest(${table.runAt}, ${table.claimedUntil}))`;
      const [row] = await db
        .select({ at: free.mapWith(table.runAt) })
        .from(table)
        .where(isNull(table.failedAt));
      return row?.at ?? null;
    },
  };
}
