import { sql } from 'drizzle-orm';
import { boolean, check, date, index, integer, pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { families, members } from './families.ts';

export const EVENT_KINDS = ['appointment', 'birthday', 'other'] as const;
export const REPEATS = ['none', 'day', 'week', 'month', 'year'] as const;

/**
 * The first occurrence; repeats are worked out when asked. All-day events count in days (`startDay`, `endDay`), the
 * others in moments, and repeat at the same wall-clock time in `timezone`.
 */
export const events = pgTable(
  'events',
  {
    id: id(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    kind: choice('kind', EVENT_KINDS).notNull(),
    allDay: boolean('all_day').notNull(),
    startsAt: at('starts_at').notNull(),
    endsAt: at('ends_at'),
    startDay: date('start_day', { mode: 'string' }).notNull(),
    endDay: date('end_day', { mode: 'string' }).notNull(),
    timezone: text('timezone').notNull(),
    place: text('place'),
    notes: text('notes'),
    /** Minutes before the start. */
    remindMin: integer('remind_min')
      .array()
      .notNull()
      .default(sql`'{}'::integer[]`),
    repeatEvery: choice('repeat_every', REPEATS).notNull().default('none'),
    repeatUntil: date('repeat_until', { mode: 'string' }),
    createdBy: uuid('created_by').references(() => members.id, { onDelete: 'set null' }),
    createdAt: at('created_at').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (t) => [
    index('events_family_idx').on(t.familyId, t.startDay),
    index('events_repeating_idx')
      .on(t.familyId)
      .where(sql`${t.repeatEvery} <> 'none'`),
    oneOf('events_kind_check', t.kind, EVENT_KINDS),
    oneOf('events_repeat_check', t.repeatEvery, REPEATS),
    check(
      'events_order_check',
      sql`${t.endDay} >= ${t.startDay} and (${t.endsAt} is null or ${t.endsAt} >= ${t.startsAt})`,
    ),
  ],
);
export type EventRow = typeof events.$inferSelect;

export const eventMembers = pgTable(
  'event_members',
  {
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.memberId] }), index('event_members_member_idx').on(t.memberId)],
);
