import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  pgTable,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { families, members } from './families.ts';

export const MED_DAY_KINDS = ['daily', 'weekdays', 'every'] as const;
export const DOSE_STATES = ['upcoming', 'due', 'taken', 'late', 'skipped', 'missed'] as const;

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
    dayKind: choice('day_kind', MED_DAY_KINDS).notNull(),
    /** For `weekdays`: 1 is Monday, 7 is Sunday. */
    weekdays: smallint('weekdays').array(),
    /** For `every`: every N days, counted from `everyFrom`. */
    everyDays: smallint('every_days'),
    everyFrom: date('every_from', { mode: 'string' }),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    endDate: date('end_date', { mode: 'string' }),
    note: text('note'),
    /** All three are set or none. */
    stockLeft: doublePrecision('stock_left'),
    stockPerDose: doublePrecision('stock_per_dose'),
    stockWarnDays: smallint('stock_warn_days'),
    /** Reminders already sent for this box; cleared by a refill. */
    stockWarnedAt: at('stock_warned_at'),
    stockLastDayWarnedAt: at('stock_last_day_warned_at'),
    active: boolean('active').notNull().default(true),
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
    oneOf('meds_day_kind_check', t.dayKind, MED_DAY_KINDS),
    check(
      'meds_days_check',
      sql`(${t.dayKind} = 'weekdays') = (${t.weekdays} is not null) and (${t.dayKind} = 'every') = (${t.everyDays} is not null and ${t.everyFrom} is not null)`,
    ),
    check(
      'meds_stock_check',
      sql`num_nulls(${t.stockLeft}, ${t.stockPerDose}, ${t.stockWarnDays}) in (0, 3)`,
    ),
  ],
);
export type MedRow = typeof meds.$inferSelect;

/** Doses are written ahead for a few days. `day` and `time` are the plan, `dueAt` the exact moment. */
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
    /** The close contacts were told that it was missed. */
    missedToldAt: at('missed_told_at'),
  },
  (t) => [
    uniqueIndex('doses_plan_key').on(t.medId, t.day, t.time),
    index('doses_member_idx').on(t.memberId, t.dueAt),
    oneOf('doses_state_check', t.state, DOSE_STATES),
  ],
);
export type DoseRow = typeof doses.$inferSelect;
