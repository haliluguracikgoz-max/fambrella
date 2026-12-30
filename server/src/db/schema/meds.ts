import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  doublePrecision,
  index,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { families, members } from './families.ts';

/** 1 is Monday, 7 is Sunday. `every`: each n-th day, `from` is the first. */
export type MedDays =
  { kind: 'daily' } | { kind: 'weekdays'; list: number[] } | { kind: 'every'; n: number; from: string };

export interface MedStock {
  left: number;
  perDose: number;
  /** Say so when the box lasts this many days or less. */
  warnDays: number;
  /** How many were in the last box, the best guess for the next one. */
  box: number;
}

/** Days are `YYYY-MM-DD` and times `HH:mm`, both in the person's own time zone. */
export const meds = pgTable(
  'meds',
  {
    id: id(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    dose: text('dose').notNull(),
    times: text('times').array().notNull(),
    days: jsonb('days').$type<MedDays>().notNull(),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    endDate: date('end_date', { mode: 'string' }),
    note: text('note'),
    stock: jsonb('stock').$type<MedStock>(),
    /** Reminders already sent for this box; cleared by a refill. */
    stockWarnedAt: at('stock_warned_at'),
    stockLastDayWarnedAt: at('stock_last_day_warned_at'),
    /** The last refill as the client named it, so that a repeated request counts once. */
    stockRefillId: uuid('stock_refill_id'),
    active: boolean('active').notNull().default(true),
    /** The last day whose doses are written. Null while it is stopped or waits for the person's consent. */
    plannedUntil: date('planned_until', { mode: 'string' }),
    createdBy: uuid('created_by').references(() => members.id, { onDelete: 'set null' }),
    createdAt: at('created_at').notNull(),
    updatedAt: at('updated_at').notNull(),
    /** Deleted medicines keep their history. */
    deletedAt: at('deleted_at'),
  },
  (t) => [
    index('meds_member_idx')
      .on(t.memberId)
      .where(sql`${t.deletedAt} is null`),
    index('meds_family_idx').on(t.familyId),
  ],
);
export type MedRow = typeof meds.$inferSelect;

/** `open`: not answered yet. Whether it is due or still to come is a question of the time. */
export const DOSE_STATES = ['open', 'taken', 'late', 'skipped', 'missed'] as const;
export type DoseState = (typeof DOSE_STATES)[number];

/**
 * Doses are written ahead for a few days, so that each has an id which a button on an offline phone can name. `day` and
 * `time` are the plan, `dueAt` is the moment, which moves with the person's time zone.
 */
export const doses = pgTable(
  'doses',
  {
    id: id(),
    medId: uuid('med_id')
      .notNull()
      .references(() => meds.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
    time: text('time').notNull(),
    dueAt: at('due_at').notNull(),
    state: choice('state', DOSE_STATES).notNull(),
    /** When it was taken or skipped, and by whom. */
    at: at('at'),
    byId: uuid('by_id').references(() => members.id, { onDelete: 'set null' }),
    /** What it took out of the box, to put back when the answer was wrong. */
    stockUsed: doublePrecision('stock_used').notNull().default(0),
    /** Who has been told that it was missed. Those outside the medicines only know that something was not answered. */
    missedToldTo: uuid('missed_told_to').array().notNull().default([]),
    /**
     * The person's own answer during a silent SOS that leaves somebody out. For them the phone has lost its connection,
     * so it counts only when that is over. Until then it is shown to those who may know.
     */
    held: jsonb('held').$type<{ state: 'taken' | 'skipped' | 'due'; at: string }>(),
  },
  (t) => [
    uniqueIndex('doses_plan_key').on(t.medId, t.day, t.time),
    index('doses_member_idx').on(t.memberId, t.dueAt),
    oneOf('doses_state_check', t.state, DOSE_STATES),
  ],
);
export type DoseRow = typeof doses.$inferSelect;
