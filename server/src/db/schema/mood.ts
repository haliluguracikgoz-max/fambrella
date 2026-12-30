import { sql } from 'drizzle-orm';
import { boolean, check, date, index, pgTable, smallint, text, uuid } from 'drizzle-orm/pg-core';
import { at, id } from '../columns.ts';
import { members } from './families.ts';

/**
 * One a day, `day` in the person's own time zone. 1 is the lowest mood, 5 the best. `visibleTo`: the members who may
 * know it, fixed when it was chosen, and nobody is in two rows of the same day. There is a second row only when somebody
 * was left out of a silent SOS: it is what they knew before, so that they do not notice the change.
 */
export const moods = pgTable(
  'moods',
  {
    id: id(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
    level: smallint('level').notNull(),
    note: text('note'),
    at: at('at').notNull(),
    visibleTo: uuid('visible_to').array().notNull(),
  },
  (t) => [
    index('moods_member_day_idx').on(t.memberId, t.day),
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
