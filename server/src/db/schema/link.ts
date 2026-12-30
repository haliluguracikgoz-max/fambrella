import { sql } from 'drizzle-orm';
import { bigint, index, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { devices } from './devices.ts';
import { families, members } from './families.ts';
import { users } from './users.ts';

export const PRIORITIES = ['low', 'normal', 'high', 'critical'] as const;
export type Priority = (typeof PRIORITIES)[number];

/**
 * Messages on their way to one phone. A row waits until the phone confirms it or it expires, also when the family is
 * gone by then: the end of an SOS has to arrive. Written and read only by `core/link/`.
 */
export const envelopes = pgTable(
  'envelopes',
  {
    id: id(),
    /** The order in which they arrive. Several can be made in the same millisecond. */
    number: bigint('number', { mode: 'number' }).notNull().generatedAlwaysAsIdentity(),
    deviceId: uuid('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    familyId: uuid('family_id').references(() => families.id, { onDelete: 'set null' }),
    /** The member who receives it. */
    memberId: uuid('member_id').references(() => members.id, { onDelete: 'set null' }),
    /** The member it is about. */
    subjectId: uuid('subject_id'),
    type: text('type').notNull(),
    /** Of several waiting envelopes with the same key only the newest is kept. Usually the notification tag. */
    replaceKey: text('replace_key'),
    priority: choice('priority', PRIORITIES).notNull(),
    body: jsonb('body').notNull(),
    createdAt: at('created_at').notNull(),
    expiresAt: at('expires_at').notNull(),
    deliveredAt: at('delivered_at'),
    shownAt: at('shown_at'),
    ringingAt: at('ringing_at'),
    answeredAt: at('answered_at'),
    failedAt: at('failed_at'),
  },
  (t) => [
    index('envelopes_waiting_idx')
      .on(t.deviceId, t.number)
      .where(sql`${t.deliveredAt} is null`),
    index('envelopes_replace_idx').on(t.deviceId, t.replaceKey),
    index('envelopes_member_idx').on(t.memberId, t.replaceKey),
    index('envelopes_expires_idx').on(t.expiresAt),
    oneOf('envelopes_priority_check', t.priority, PRIORITIES),
  ],
);
export type EnvelopeRow = typeof envelopes.$inferSelect;
