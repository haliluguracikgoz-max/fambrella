import { sql } from 'drizzle-orm';
import { index, jsonb, pgTable, primaryKey, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { at, choice, oneOf } from '../columns.ts';
import { devices } from './devices.ts';
import { families, members } from './families.ts';
import { SOS_KINDS } from './sos.ts';
import { users } from './users.ts';

/**
 * What the whole server has to know about an SOS: who is in danger, and who may know. What is shown of it belongs to
 * the module `sos`. Read and changed only through `core/emergencies.ts`.
 */
export const emergencies = pgTable(
  'emergencies',
  {
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    /** The same in every family of the person. */
    sosId: uuid('sos_id').notNull(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The one the person is holding. While it runs, it sends the positions, even if it is not the main device. */
    deviceId: uuid('device_id').references(() => devices.id, { onDelete: 'set null' }),
    kind: choice('kind', SOS_KINDS).notNull(),
    /** By the clock of the phone, which may have been offline since. */
    startedAt: at('started_at').notNull(),
    /** When we heard of it. */
    reportedAt: at('reported_at').notNull(),
    /** A silent one was made loud. */
    loudAt: at('loud_at'),
    endedAt: at('ended_at'),
    /** Of a silent one: how the person looked at that moment. Whoever is left out sees them like this until it ends. */
    snapshot: jsonb('snapshot'),
  },
  (t) => [
    primaryKey({ columns: [t.familyId, t.sosId] }),
    index('emergencies_sos_idx').on(t.sosId),
    index('emergencies_user_idx').on(t.userId),
    uniqueIndex('emergencies_running_key')
      .on(t.memberId)
      .where(sql`${t.endedAt} is null`),
    oneOf('emergencies_kind_check', t.kind, SOS_KINDS),
  ],
);
export type EmergencyRow = typeof emergencies.$inferSelect;
export type SosKind = EmergencyRow['kind'];

/** Who may know of an SOS, and from when on. For whoever has no row there is none. */
export const emergencyViewers = pgTable(
  'emergency_viewers',
  {
    sosId: uuid('sos_id').notNull(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    /** The start; the moment it was made loud for whoever had been left out; or when they joined the family. */
    since: at('since').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.sosId, t.memberId] }),
    index('emergency_viewers_member_idx').on(t.memberId),
  ],
);

/**
 * Who gets the silent SOS of a member. A missing row: the whole family and all emergency contacts. Only the person
 * may ever learn that there is a choice.
 */
export const silentSosChoices = pgTable('silent_sos_choices', {
  memberId: uuid('member_id')
    .primaryKey()
    .references(() => members.id, { onDelete: 'cascade' }),
  /** Null: the whole family, also those who join later. A list never grows by itself, not even when it is empty. */
  memberIds: uuid('member_ids').array(),
  /** Null: all emergency contacts. */
  contactIds: uuid('contact_ids').array(),
});
