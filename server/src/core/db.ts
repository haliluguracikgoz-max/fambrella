import { AsyncLocalStorage } from 'node:async_hooks';
import { Socket } from 'node:net';
import { drizzle, type NodePgQueryResultHKT } from 'drizzle-orm/node-postgres';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import pg from 'pg';
import * as schema from '../db/schema/index.ts';
import type { Logger } from './log.ts';

export type Db = PgDatabase<NodePgQueryResultHKT, typeof schema>;
type Transaction = Parameters<Parameters<Db['transaction']>[0]>[0];

type Answer = Promise<pg.QueryArrayResult>;
type Ask = (question: pg.QueryArrayConfig, values?: unknown[]) => Answer;

/** What a transaction still has to do once it is safely stored: tell phones, screens and other modules. */
type Effect = () => unknown;

interface Scope {
  db: Db;
  effects: { effect: Effect; first: boolean }[];
  open: boolean;
}

export interface Database {
  /**
   * Drizzle, with two additions. Inside `db.transaction(...)` every use of `ctx.db`, also in functions that are
   * called from there and in `ctx.jobs`, `ctx.notify`, `ctx.feed` and so on, belongs to that transaction. And when it
   * collides with another one, the work of the outermost transaction runs again from the start: it must not change
   * anything outside the database, except through `afterCommit`.
   */
  db: Db;
  /**
   * Runs now, or right after the surrounding transaction is stored. Dropped if it is rolled back. One waits for the
   * other. `first`: before all that are not, because an alarm must not wait until everything else has heard of it.
   */
  afterCommit: (effect: Effect, options?: { first?: boolean }) => Promise<void>;
  /**
   * For work that puts something together from many places and only reads: what several of them ask is asked once, and
   * all see the same answer. If something is written in there after all, everything is asked again.
   */
  reading: <T>(work: () => Promise<T>) => Promise<T>;
  close(): Promise<void>;
}

const TRIES = 3;
/** PostgreSQL ended one of two transactions that waited for each other, or that changed the same thing. */
const COLLISIONS = ['40P01', '40001'];

function isCollision(error: unknown): boolean {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if ('code' in cause && COLLISIONS.includes(cause.code as string)) return true;
  }
  return false;
}

/** No connection, or it broke, or the database shuts down, starts, only reads or has no room, also on its disk. */
const AWAY = /^(08|25006|53|57P0|EAI_AGAIN|ECONN|EHOST|ENET|ENOTFOUND|EPIPE|ETIMEDOUT)/;
/** What pg says without a code. */
const CUT_OFF = /^(Connection terminated|timeout exceeded when trying to connect|Client (has|was) )/;

/** The database did not say no, it is away: the same work may succeed a moment later. */
export function isAway(error: unknown): boolean {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if ('code' in cause && typeof cause.code === 'string' && AWAY.test(cause.code)) return true;
    if (CUT_OFF.test(cause.message)) return true;
  }
  return false;
}

const LONGEST_MS = 60_000;

export function openDatabase(
  url: string,
  log: Logger,
  { maxConnections = 20, silentMs = LONGEST_MS + 5000 }: { maxConnections?: number; silentMs?: number } = {},
): Database {
  const pool = new pg.Pool({
    connectionString: url,
    max: maxConnections,
    idleTimeoutMillis: 30_000,
    // Nothing keeps a connection or a lock for ever: neither a query, nor a server that vanished in the middle.
    keepAlive: true,
    connectionTimeoutMillis: 30_000,
    statement_timeout: LONGEST_MS,
    idle_in_transaction_session_timeout: LONGEST_MS,
  });
  pool.on('connect', (client) => {
    // Without a listener of its own, a connection that breaks inside a transaction would end the whole server.
    client.on('error', (error) => log.warn({ err: error }, 'a database connection was lost'));
    // A machine that is gone without a word is noticed by nobody for a quarter of an hour. No query may take so long.
    const { stream } = client.connection;
    if (!(stream instanceof Socket)) return;
    const tooLong = new Error('Connection terminated after a long silence');
    stream.setTimeout(silentMs, () => stream.destroy(tooLong));
  });
  // The same news a second time, of those that nobody was using.
  pool.on('error', () => {});
  const take = pool.connect.bind(pool);
  /**
   * Drizzle gives the connection of a transaction back at its end, but not when the very `begin` finds it broken. Each
   * of those would be gone for good, and after 20 of them nobody would reach the database any more.
   */
  const takeOne = async (): Promise<pg.PoolClient> => {
    const client = await take();
    const release = client.release.bind(client);
    let isBack = false;
    const giveBack = (reason?: Error | boolean) => {
      if (isBack) return;
      isBack = true;
      client.off('error', giveBack);
      release(reason);
    };
    client.on('error', giveBack);
    client.release = giveBack;
    return client;
  };
  // `pool.query` calls it with a function, and gives back what it took by itself.
  pool.connect = ((done?: Parameters<typeof take>[0]) =>
    done ? take(done) : takeOne()) as typeof pool.connect;
  const readers = new AsyncLocalStorage<{ answers: Map<string, Answer> | null }>();
  const ask = pool.query.bind(pool) as Ask;
  const askOnce: Ask = async (question, values) => {
    const answers = readers.getStore()?.answers;
    if (!answers) return ask(question, values);
    // Drizzle makes new objects from every answer in this form, so nobody can change what somebody else gets.
    if (question.rowMode !== 'array' || !question.text.startsWith('select')) {
      return ask(question, values).finally(() => answers.clear());
    }
    const key = `${question.text} ${JSON.stringify(values)}`;
    const answer = answers.get(key) ?? ask(question, values);
    answers.set(key, answer);
    return answer;
  };
  pool.query = askOnce as typeof pool.query;
  const root: Db = drizzle(pool, { schema });
  const scopes = new AsyncLocalStorage<Scope>();

  const current = (): Scope | undefined => {
    const scope = scopes.getStore();
    return scope?.open ? scope : undefined;
  };

  const run = async (effect: Effect) => {
    try {
      await effect();
    } catch (error) {
      log.error({ err: error }, 'an effect after a transaction failed');
    }
  };

  /** One try. What it leaves to do is handed over only when everything is stored. */
  const attempt = async <T>(
    begin: (inside: (tx: Transaction) => Promise<T>) => Promise<T>,
    work: (tx: Transaction) => Promise<T>,
  ): Promise<{ result: T; effects: Scope['effects'] }> => {
    const scope: Scope = { db: root, effects: [], open: true };
    try {
      const result = await begin((tx) => {
        scope.db = tx;
        return scopes.run(scope, () => work(tx));
      });
      return { result, effects: scope.effects };
    } finally {
      scope.open = false;
    }
  };

  const insist = async <T>(work: () => Promise<T>): Promise<T> => {
    for (let tried = 1; ; tried += 1) {
      try {
        return await work();
      } catch (error) {
        if (tried === TRIES || !isCollision(error)) throw error;
        log.warn({ err: error, tried }, 'two transactions collided');
      }
    }
  };

  const transaction: Db['transaction'] = async (work, config) => {
    const outer = current();
    if (outer) {
      const { result, effects } = await attempt((inside) => outer.db.transaction(inside), work);
      outer.effects.push(...effects);
      return result;
    }
    const { result, effects } = await insist(() =>
      attempt((inside) => root.transaction(inside, config), work),
    );
    readers.getStore()?.answers?.clear();
    for (const { effect } of effects.toSorted((a, b) => Number(b.first) - Number(a.first))) await run(effect);
    return result;
  };

  const db = new Proxy(root, {
    get(_, name) {
      if (name === 'transaction') return transaction;
      const target = current()?.db ?? root;
      const value: unknown = Reflect.get(target, name, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });

  return {
    db,
    async afterCommit(effect, { first = false } = {}) {
      const scope = current();
      if (scope) scope.effects.push({ effect, first });
      else await run(effect);
    },
    async reading(work) {
      if (readers.getStore()?.answers) return work();
      const reader = { answers: new Map<string, Answer>() as Map<string, Answer> | null };
      try {
        return await readers.run(reader, work);
      } finally {
        // What was only started in there and goes on must not live with old answers.
        reader.answers = null;
      }
    },
    close: () => pool.end(),
  };
}
