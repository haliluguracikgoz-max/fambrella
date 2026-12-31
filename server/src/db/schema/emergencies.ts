import { sql } from 'drizzle-orm';
import { boolean, index, jsonb, pgTable, primaryKey, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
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
    /** And from when on the phone looks unreachable to them, as if it had really said nothing for so long. */
    unreachableAt: at('unreachable_at'),
    /** The last thing the person did meanwhile that they can see. The phone was there then, also for them. */
    actedAt: at('acted_at'),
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

/** Somebody who is meant to get a silent SOS, with the number of the moment in which the person chose. */
export interface ChosenPerson {
  userId: string;
  name: string;
  /** Null as well when it was also the number of somebody who is left out. */
  phone: string | null;
}
export interface ChosenContact {
  id: string;
  name: string;
  phone: string;
}

/**
 * Who gets the silent SOS of a member. A missing row: the whole family and all emergency contacts. Only the person
 * may ever learn that there is a choice.
 */
export const silentSosChoices = pgTable('silent_sos_choices', {
  memberId: uuid('member_id')
    .primaryKey()
    .references(() => members.id, { onDelete: 'cascade' }),
  /** The person said "the whole family". Otherwise they chose among them. */
  toFamily: boolean('to_family').notNull(),
  /**
   * Null: nobody is left out in any family of the person, so it goes to everybody, also to those who join later.
   * Otherwise a list for every family, which never grows by itself.
   */
  people: jsonb('people').$type<ChosenPerson[]>(),
  /** The person has not chosen among the emergency contacts. */
  allContacts: boolean('all_contacts').notNull(),
  /** Next to `people` exactly these with these numbers. Without, their ids say whom the person chose. */
  contacts: jsonb('contacts').$type<ChosenContact[]>().notNull(),
});
export type SilentSosChoice = typeof silentSosChoices.$inferSelect;

/**
 * Whom a person has left out of their silent SOS, in whatever family. It still counts when one of the two leaves that
 * family or it is deleted, because they may meet in another one.
 */
export const silentSosLeftOut = pgTable(
  'silent_sos_left_out',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    otherId: uuid('other_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.otherId] }),
    index('silent_sos_left_out_other_idx').on(t.otherId),
  ],
);
