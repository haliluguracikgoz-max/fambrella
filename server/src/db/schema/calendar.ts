import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { families, members } from './families.ts';

export const EVENT_KINDS = ['appointment', 'birthday', 'other'] as const;
export const REPEATS = ['none', 'day', 'week', 'month', 'year'] as const;

/**
 * One occurrence is stored; the others are worked out from it when asked. All-day events count in days (`startDay`,
 * `endDay`), the others in moments, and repeat at the same wall-clock time in `timezone`.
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
    /** Minutes before the start; before 09:00 of the first day when it is all day. */
    remindMin: integer('remind_min')
      .array()
      .notNull()
      .default(sql`'{}'::integer[]`),
    /** The close contacts of the elders who take part are reminded too. */
    tellClose: boolean('tell_close').notNull().default(false),
    repeatEvery: choice('repeat_every', REPEATS).notNull().default('none'),
    /** The first and the last day on which an occurrence may begin. The stored one can lie outside. */
    repeatSince: date('repeat_since', { mode: 'string' }).notNull(),
    repeatUntil: date('repeat_until', { mode: 'string' }),
    createdBy: uuid('created_by').references(() => members.id, { onDelete: 'set null' }),
    createdAt: at('created_at').notNull(),
    /** When its times, people or reminders were last settled. What should have rung before is not caught up on. */
    plannedAt: at('planned_at').notNull(),
    /** The request that changed it last, so that the same one again does nothing. */
    lastChangeId: uuid('last_change_id'),
    /** Kept for a while, so that a late request does not bring it back. */
    deletedAt: at('deleted_at'),
  },
  (t) => [
    index('events_family_idx').on(t.familyId, t.startDay),
    index('events_repeating_idx')
      .on(t.familyId)
      .where(sql`${t.repeatEvery} <> 'none'`),
    index('events_deleted_idx')
      .on(t.deletedAt)
      .where(sql`${t.deletedAt} is not null`),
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

/** What one occurrence has of its own. Everything that is not here it has from the event. */
export interface OwnFields {
  title?: string;
  kind?: (typeof EVENT_KINDS)[number];
  place?: string | null;
  notes?: string | null;
  memberIds?: string[];
  remindMin?: number[];
  tellClose?: boolean;
  when?: { allDay: boolean; startsAt: string; endsAt: string | null; startDay: string; endDay: string };
}

export const eventChanges = pgTable(
  'event_changes',
  {
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    /** The day on which the occurrence would normally begin. */
    day: date('day', { mode: 'string' }).notNull(),
    cancelled: boolean('cancelled').notNull(),
    own: jsonb('own').$type<OwnFields>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.day] })],
);
