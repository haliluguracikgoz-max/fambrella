import { sql } from 'drizzle-orm';
import { boolean, date, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { at, choice, oneOf } from '../columns.ts';
import { members } from './families.ts';

export const BLOOD_TYPES = ['0+', '0-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'] as const;

export const healthCards = pgTable(
  'health_cards',
  {
    memberId: uuid('member_id')
      .primaryKey()
      .references(() => members.id, { onDelete: 'cascade' }),
    bloodType: choice('blood_type', BLOOD_TYPES),
    allergies: text('allergies')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    conditions: text('conditions')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    notes: text('notes'),
    birthDate: date('birth_date', { mode: 'string' }),
    includeMeds: boolean('include_meds').notNull().default(false),
    showOnLockScreen: boolean('show_on_lock_screen').notNull().default(false),
    updatedAt: at('updated_at').notNull(),
    updatedBy: uuid('updated_by').references(() => members.id, { onDelete: 'set null' }),
  },
  (t) => [oneOf('health_cards_blood_check', t.bloodType, BLOOD_TYPES)],
);
export type HealthCardRow = typeof healthCards.$inferSelect;
