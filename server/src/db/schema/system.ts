import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core';
import { at, id } from '../columns.ts';
import { devices } from './devices.ts';
import { users } from './users.ts';

/** Deadlines. See `core/jobs.ts`. */
export const jobs = pgTable(
  'jobs',
  {
    key: text('key').primaryKey(),
    kind: text('kind').notNull(),
    payload: jsonb('payload').notNull(),
    runAt: at('run_at').notNull(),
    attempts: integer('attempts').notNull().default(0),
    /** The runner that took it. Scheduling the same key again clears this, so an old run cannot delete the new job. */
    claim: uuid('claim'),
    claimedUntil: at('claimed_until'),
    lastError: text('last_error'),
    /** Set when it was given up after too many attempts. */
    failedAt: at('failed_at'),
  },
  (t) => [
    index('jobs_run_idx')
      .on(t.runAt)
      .where(sql`${t.failedAt} is null`),
    index('jobs_key_prefix_idx').on(t.key.op('text_pattern_ops')),
  ],
);

/** Calls of a phone that were handled. It repeats a call until it hears the answer, so each can come twice. */
export const deviceCalls = pgTable(
  'device_calls',
  {
    deviceId: uuid('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    handledAt: at('handled_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.deviceId, t.key] }), index('device_calls_handled_idx').on(t.handledAt)],
);

/** Buttons already handled, so that a repeated request gets the first answer. */
export const actionUses = pgTable(
  'action_uses',
  {
    key: text('key').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    message: text('message'),
    /** `Outcome` of `core/actions.ts`, from buttons that say whether they have counted. */
    outcome: jsonb('outcome').$type<{
      counted: boolean;
      reason?: 'tooEarly' | 'tooLate' | 'alreadyTaken' | 'alreadySkipped' | 'gone' | undefined;
      dueAt?: string | undefined;
      at?: string | undefined;
      by?: string | null | undefined;
    }>(),
    usedAt: at('used_at').notNull(),
  },
  (t) => [index('action_uses_user_idx').on(t.userId), index('action_uses_used_idx').on(t.usedAt)],
);

/** How far this database has come, in one row. The file store knows it too, see `core/restored/age.ts`. */
export const databaseAge = pgTable(
  'database_age',
  { id: integer('id').primaryKey(), step: integer('step').notNull(), at: at('at').notNull() },
  (t) => [check('database_age_one_check', sql`${t.id} = 1`)],
);

/** How many e-mails went out, to stay inside the quota. No addresses. */
export const mailSends = pgTable(
  'mail_sends',
  { id: id(), kind: text('kind').notNull(), sentAt: at('sent_at').notNull() },
  (t) => [index('mail_sends_at_idx').on(t.sentAt)],
);
