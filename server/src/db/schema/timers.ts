import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { families, members } from './families.ts';

/** `running`, then `due` while the loud reminder runs, then `alerted`; or `done` / `cancelled` by the person. */
export const TIMER_STATUSES = ['running', 'due', 'done', 'cancelled', 'alerted'] as const;

export const timers = pgTable(
  'timers',
  {
    id: id(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    note: text('note'),
    startedAt: at('started_at').notNull(),
    endsAt: at('ends_at').notNull(),
    graceSec: integer('grace_sec').notNull().default(120),
    status: choice('status', TIMER_STATUSES).notNull(),
    finishedAt: at('finished_at'),
  },
  (t) => [
    index('timers_open_idx')
      .on(t.familyId)
      .where(sql`${t.status} in ('running', 'due', 'alerted')`),
    index('timers_member_idx').on(t.memberId, t.startedAt.desc()),
    oneOf('timers_status_check', t.status, TIMER_STATUSES),
    check('timers_order_check', sql`${t.endsAt} > ${t.startedAt}`),
  ],
);
export type TimerRow = typeof timers.$inferSelect;

export const timerAlerts = pgTable(
  'timer_alerts',
  {
    timerId: uuid('timer_id')
      .notNull()
      .references(() => timers.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.timerId, t.memberId] }), index('timer_alerts_member_idx').on(t.memberId)],
);
