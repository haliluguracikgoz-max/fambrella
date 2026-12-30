import { AsyncLocalStorage } from 'node:async_hooks';
import { drizzle, type NodePgQueryResultHKT } from 'drizzle-orm/node-postgres';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import pg from 'pg';
import * as schema from '../db/schema/index.ts';
import type { Logger } from './log.ts';

export type Db = PgDatabase<NodePgQueryResultHKT, typeof schema>;

/** What a transaction still has to do once it is safely stored: tell phones, screens and other modules. */
type Effect = () => unknown;

interface Scope {
  db: Db;
  effects: Effect[];
  open: boolean;
}

export interface Database {
  /**
   * Drizzle, with one addition: inside `db.transaction(...)` every use of `ctx.db`, also in functions that are
   * called from there and in `ctx.jobs`, `ctx.notify`, `ctx.feed` and so on, belongs to that transaction.
   */
  db: Db;
  /** Runs now, or right after the surrounding transaction is stored. Dropped if it is rolled back. */
  afterCommit: (effect: Effect) => Promise<void>;
  close(): Promise<void>;
}

export function openDatabase(url: string, log: Logger, options: { maxConnections?: number } = {}): Database {
  const pool = new pg.Pool({
    connectionString: url,
    max: options.maxConnections ?? 20,
    idleTimeoutMillis: 30_000,
  });
  pool.on('error', (error) => log.warn({ err: error }, 'an idle database connection was lost'));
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

  const transaction: Db['transaction'] = async (work, config) => {
    const outer = current();
    const scope: Scope = { db: root, effects: [], open: true };
    const inside = (tx: Parameters<typeof work>[0]) => {
      scope.db = tx;
      return scopes.run(scope, () => work(tx));
    };
    let result;
    try {
      result = outer ? await outer.db.transaction(inside) : await root.transaction(inside, config);
    } finally {
      scope.open = false;
    }
    if (outer) outer.effects.push(...scope.effects);
    else for (const effect of scope.effects) await run(effect);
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
    async afterCommit(effect) {
      const scope = current();
      if (scope) scope.effects.push(effect);
      else await run(effect);
    },
    close: () => pool.end(),
  };
}
