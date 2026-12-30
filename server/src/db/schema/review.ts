import { index, pgTable, primaryKey, smallint, text, uuid } from 'drizzle-orm/pg-core';
import { at } from '../columns.ts';
import { devices } from './devices.ts';
import { members } from './families.ts';

/**
 * Emergency contacts that somebody who tests the app for a shop has entered. Many testers share one account, so a
 * number belongs to the phone it was typed on: nobody else sees it, no other phone sends a message to it, and it is
 * gone an hour after its last use. See `modules/review/contacts.ts`.
 */
export const reviewContacts = pgTable(
  'review_contacts',
  {
    deviceId: uuid('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    /** Made by the app, as for every contact. */
    id: uuid('id').notNull(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    relation: text('relation'),
    position: smallint('position').notNull(),
    usedAt: at('used_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.deviceId, t.id] }),
    index('review_contacts_member_idx').on(t.memberId),
    index('review_contacts_used_idx').on(t.usedAt),
  ],
);
