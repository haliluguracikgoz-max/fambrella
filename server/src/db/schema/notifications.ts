import { sql } from 'drizzle-orm';
import { boolean, index, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { at, id } from '../columns.ts';
import { families, members } from './families.ts';
import { users } from './users.ts';

/** The list a person can read again later, in the language they had at that time. */
export const notifications = pgTable(
  'notifications',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Null for what is about the person and not about one family, for example a new sign-in. */
    memberId: uuid('member_id').references(() => members.id, { onDelete: 'cascade' }),
    familyId: uuid('family_id').references(() => families.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id').references(() => members.id, { onDelete: 'set null' }),
    type: text('type').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    link: text('link'),
    /** The same key reaches the same member or person once, so jobs can repeat safely. */
    onceKey: text('once_key'),
    createdAt: at('created_at').notNull(),
    readAt: at('read_at'),
  },
  (t) => [
    index('notifications_user_idx').on(t.userId, t.createdAt.desc()),
    uniqueIndex('notifications_once_key').on(t.memberId, t.onceKey),
    uniqueIndex('notifications_personal_once_key')
      .on(t.userId, t.onceKey)
      .where(sql`${t.memberId} is null`),
    index('notifications_created_idx').on(t.createdAt),
  ],
);

/** Missing row: everything on. Emergencies ignore this table. */
export const notificationPrefs = pgTable('notification_prefs', {
  memberId: uuid('member_id')
    .primaryKey()
    .references(() => members.id, { onDelete: 'cascade' }),
  arrivals: boolean('arrivals').notNull().default(true),
  battery: boolean('battery').notNull().default(true),
  moods: boolean('moods').notNull().default(true),
  chat: boolean('chat').notNull().default(true),
  calendar: boolean('calendar').notNull().default(true),
  lists: boolean('lists').notNull().default(true),
  meds: boolean('meds').notNull().default(true),
  family: boolean('family').notNull().default(true),
});
