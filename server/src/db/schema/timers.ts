import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { families, members } from './families.ts';

/** `running`, then `due` while the loud reminder runs, then `alerted`; or `done` / `cancelled` by the person. */
export const TIMER_STATUSES = ['running', 'due', 'done', 'cancelled', 'alerted'] as const;
export type TimerStatus = (typeof TIMER_STATUSES)[number];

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
    alertedAt: at('alerted_at'),
    /** Every alert is one of its own: the time may be extended after the first. */
    alerts: smallint('alerts').notNull().default(0),
    /** Still `alerted`: nobody confirmed within twelve hours. */
    finishedAt: at('finished_at'),
    /**
     * The close contacts and everybody in the family, by member id, at the moment in which somebody else took the person
     * out of it. The timer goes on, and they are the ones who hear of it. Null before that.
     */
    closeIds: uuid('close_ids').array(),
    familyIds: uuid('family_ids').array(),
  },
  (t) => [
    index('timers_member_idx').on(t.memberId, t.startedAt.desc()),
    index('timers_started_idx').on(t.startedAt),
    // One at a time: two countdowns on one phone would only make it unclear which one was stopped.
    uniqueIndex('timers_open_key')
      .on(t.memberId)
      .where(sql`${t.finishedAt} is null`),
    oneOf('timers_status_check', t.status, TIMER_STATUSES),
    check('timers_order_check', sql`${t.endsAt} > ${t.startedAt}`),
    check(
      'timers_finished_check',
      sql`case when ${t.status} in ('done', 'cancelled') then ${t.finishedAt} is not null
               when ${t.status} in ('running', 'due') then ${t.finishedAt} is null
               else true end`,
    ),
  ],
);
export type TimerRow = typeof timers.$inferSelect;

/** Who is told when the time is up. Those further down the circles are added when it comes to that. */
export const timerAlerts = pgTable(
  'timer_alerts',
  {
    timerId: uuid('timer_id')
      .notNull()
      .references(() => timers.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    /** The order in which the person chose them. Null: they were told because the chosen ones could not be reached. */
    position: smallint('position'),
    /** From then on they may see the timer. */
    toldAt: at('told_at'),
    reachedAt: at('reached_at'),
  },
  (t) => [primaryKey({ columns: [t.timerId, t.memberId] }), index('timer_alerts_member_idx').on(t.memberId)],
);
export type TimerAlertRow = typeof timerAlerts.$inferSelect;
