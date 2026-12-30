import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { check, text, timestamp, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core';

/** A moment in time. There is no default on purpose: every time comes from `ctx.clock`. */
export const at = (name: string) => timestamp(name, { withTimezone: true, precision: 3, mode: 'date' });

/** Primary key. Clients may bring their own id, otherwise one is made here. */
export const id = () => uuid('id').primaryKey().$defaultFn(randomUUID);

/** A text column that accepts only the given values. Pair it with `oneOf` so the database checks it too. */
export const choice = <const T extends readonly [string, ...string[]]>(name: string, values: T) =>
  text(name, { enum: values as unknown as [T[number], ...T[number][]] });

export const oneOf = (name: string, column: AnyPgColumn, values: readonly string[]) =>
  check(name, sql`${column} in (${sql.raw(values.map((v) => `'${v}'`).join(', '))})`);
