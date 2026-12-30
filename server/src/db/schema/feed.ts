import { index, jsonb, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { at, id } from '../columns.ts';
import { families, members } from './families.ts';

/** What happened in the family. `visibleTo`: the members who may see it, fixed when it was written. */
export const feedEntries = pgTable(
  'feed_entries',
  {
    id: id(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    at: at('at').notNull(),
    type: text('type').notNull(),
    actorId: uuid('actor_id').references(() => members.id, { onDelete: 'set null' }),
    subjectId: uuid('subject_id').references(() => members.id, { onDelete: 'set null' }),
    data: jsonb('data').notNull(),
    visibleTo: uuid('visible_to').array().notNull(),
    /** The same key is added once, so jobs can repeat safely. */
    onceKey: text('once_key'),
  },
  (t) => [
    index('feed_entries_family_idx').on(t.familyId, t.at.desc(), t.id.desc()),
    uniqueIndex('feed_entries_once_key').on(t.familyId, t.onceKey),
    index('feed_entries_at_idx').on(t.at),
  ],
);
