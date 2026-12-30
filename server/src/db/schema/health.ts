import { sql } from 'drizzle-orm';
import { boolean, date, jsonb, pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core';
import { at, choice, oneOf } from '../columns.ts';
import { members } from './families.ts';

export const BLOOD_TYPES = ['0+', '0-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'] as const;

/** What a health card says. Everything in it is health data. */
export interface HealthFacts {
  bloodType: (typeof BLOOD_TYPES)[number] | null;
  allergies: string[];
  conditions: string[];
  notes: string | null;
  birthDate: string | null;
}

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
    /** The two switches belong to the person alone. */
    includeMeds: boolean('include_meds').notNull().default(true),
    showOnLockScreen: boolean('show_on_lock_screen').notNull().default(false),
    updatedAt: at('updated_at').notNull(),
    updatedBy: uuid('updated_by').references(() => members.id, { onDelete: 'set null' }),
  },
  (t) => [oneOf('health_cards_blood_check', t.bloodType, BLOOD_TYPES)],
);
export type HealthCardRow = typeof healthCards.$inferSelect;

/**
 * What others entered for somebody who has not agreed yet, one per author, who alone sees it. A yes moves it into the
 * card, a no deletes it.
 */
export const healthDrafts = pgTable(
  'health_drafts',
  {
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    facts: jsonb('facts').$type<HealthFacts>().notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.authorId] })],
);
