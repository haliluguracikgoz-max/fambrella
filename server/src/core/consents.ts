import { and, eq, inArray, ne } from 'drizzle-orm';
import { consents as table, type ConsentKind } from '../db/schema/index.ts';
import type { Ctx } from './ctx.ts';
import { AppError } from './errors.ts';

export interface Consent {
  /** Of the text they agreed to. */
  version: string;
  at: Date;
}
type Listener = (userId: string, given: boolean) => Promise<void>;

/** What people agreed to. `health` is asked for separately: without it nothing about somebody's health is stored. */
export interface Consents {
  of(userId: string): Promise<Record<ConsentKind, Consent | null>>;
  /** Those of these people who have agreed. */
  has(userIds: string[], kind: ConsentKind): Promise<Set<string>>;
  /** Throws `conflict` with `details.consent` when this person has not agreed, so that the app can ask. */
  require(userId: string, kind: ConsentKind): Promise<void>;
  /** The person says yes to this version, or no. */
  set(userId: string, kind: ConsentKind, answer: { version: string; given: boolean }): Promise<void>;
  /**
   * Runs in the same transaction, for a yes when there was none before and for every no. Also for the first one: what
   * somebody else has entered for this person was waiting for the answer.
   */
  onChange(kind: ConsentKind, listener: Listener): void;
}

export function createConsents(ctx: Ctx): Consents {
  const listeners = new Map<ConsentKind, Listener[]>();

  const consents: Consents = {
    async of(userId) {
      const rows = await ctx.db.select().from(table).where(eq(table.userId, userId));
      const given = (kind: ConsentKind): Consent | null => {
        const row = rows.find((one) => one.kind === kind);
        return row ? { version: row.version, at: row.at } : null;
      };
      return { terms: given('terms'), health: given('health') };
    },

    async has(userIds, kind) {
      if (userIds.length === 0) return new Set();
      const rows = await ctx.db
        .select({ userId: table.userId })
        .from(table)
        .where(and(inArray(table.userId, userIds), eq(table.kind, kind)));
      return new Set(rows.map((row) => row.userId));
    },

    async require(userId, kind) {
      if ((await consents.has([userId], kind)).has(userId)) return;
      throw new AppError('conflict', { text: { key: 'common.consentNeeded' }, details: { consent: kind } });
    },

    set: (userId, kind, { version, given }) =>
      ctx.db.transaction(async (tx) => {
        const before = (await consents.has([userId], kind)).has(userId);
        if (given) {
          const values = { version, at: ctx.clock.now() };
          await tx
            .insert(table)
            .values({ userId, kind, ...values })
            .onConflictDoUpdate({
              target: [table.userId, table.kind],
              set: values,
              setWhere: ne(table.version, version),
            });
        } else {
          await tx.delete(table).where(and(eq(table.userId, userId), eq(table.kind, kind)));
          if (kind === 'health') await ctx.markers.set('noHealth', userId);
        }
        if (given && before) return;
        for (const listener of listeners.get(kind) ?? []) await listener(userId, given);
      }),

    onChange(kind, listener) {
      listeners.set(kind, [...(listeners.get(kind) ?? []), listener]);
    },
  };
  ctx.privacy.onExport('consents', (userId) => consents.of(userId));
  return consents;
}
