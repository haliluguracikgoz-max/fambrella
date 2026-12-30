import { sql } from 'drizzle-orm';
import { boolean, check, date, pgTable, primaryKey, smallint, text, uuid } from 'drizzle-orm/pg-core';
import { at } from '../columns.ts';
import { members } from './families.ts';

/** One a day, `day` in the person's own time zone. 1 is the lowest mood, 5 the best. */
export const moods = pgTable(
  'moods',
  {
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
    level: smallint('level').notNull(),
    note: text('note'),
    at: at('at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.memberId, t.day] }),
    check('moods_level_check', sql`${t.level} between 1 and 5`),
  ],
);
export type MoodRow = typeof moods.$inferSelect;

/** Missing row: no daily question. */
export const moodReminders = pgTable('mood_reminders', {
  memberId: uuid('member_id')
    .primaryKey()
    .references(() => members.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull(),
  at: text('at').notNull(),
});
