import { sql } from 'drizzle-orm';
import { doublePrecision, index, jsonb, pgTable, primaryKey, real, text, uuid } from 'drizzle-orm/pg-core';
import { at, choice, oneOf } from '../columns.ts';
import { families, members } from './families.ts';
import { users } from './users.ts';

export const SOS_KINDS = ['sos', 'silent', 'crash'] as const;
/** `expired`: nobody ended it for 12 hours. */
export const SOS_REASONS = ['safe', 'mistake', 'helped', 'expired'] as const;
export type SosReason = (typeof SOS_REASONS)[number];

/**
 * One emergency of a person, the same one in all their families. The phone makes the id. What is told about it is
 * here; who may know of it is decided in `core/emergencies.ts`.
 */
export const sosAlerts = pgTable(
  'sos_alerts',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: choice('kind', SOS_KINDS).notNull(),
    /** The ids other devices of the person used when they asked for help while this one was open. */
    otherIds: uuid('other_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    /** By the clock of the phone. Hours before the first alert if the phone had no connection. */
    startedAt: at('started_at').notNull(),
    /** A silent one was made loud. For whoever had been left out it began then. */
    loudAt: at('loud_at'),
    /** When everybody was told the last time: at the start, because the person asked again, or when it was made loud. */
    alertedAt: at('alerted_at').notNull(),
    /** The newest position. It stays readable when the positions themselves are gone. */
    point: jsonb('point'),
    note: text('note'),
    /** Phone numbers that got an SMS from the phone in danger. */
    smsSentTo: text('sms_sent_to')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** What was said while it was silent. Whoever had been left out does not hear of it after it was made loud. */
    noteWhileSilent: text('note_while_silent'),
    smsWhileSilent: text('sms_while_silent')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
  },
  (t) => [
    index('sos_alerts_user_idx').on(t.userId),
    index('sos_alerts_started_idx').on(t.startedAt),
    oneOf('sos_alerts_kind_check', t.kind, SOS_KINDS),
  ],
);
export type SosRow = typeof sosAlerts.$inferSelect;

/** The emergency in one family. An admin can end it for a child or an elder there, and it goes on elsewhere. */
export const sosFamilies = pgTable(
  'sos_families',
  {
    sosId: uuid('sos_id')
      .notNull()
      .references(() => sosAlerts.id, { onDelete: 'cascade' }),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    /** The person in danger as a member of this family. */
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    /** The name of the family's place where the person is. */
    place: text('place'),
    endedAt: at('ended_at'),
    /** Null when it ran out. */
    endedBy: uuid('ended_by').references(() => members.id, { onDelete: 'set null' }),
    reason: choice('reason', SOS_REASONS),
  },
  (t) => [
    primaryKey({ columns: [t.sosId, t.familyId] }),
    index('sos_families_family_idx').on(t.familyId),
    index('sos_families_member_idx').on(t.memberId),
    oneOf('sos_families_reason_check', t.reason, SOS_REASONS),
  ],
);
export type SosFamilyRow = typeof sosFamilies.$inferSelect;

/** One row for everybody who was told. What is older than the last alert says little: it was an answer to another one. */
export const sosResponses = pgTable(
  'sos_responses',
  {
    sosId: uuid('sos_id')
      .notNull()
      .references(() => sosAlerts.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    /** Their phone rang, or they answered. Never an open connection. */
    reachedAt: at('reached_at'),
    seenAt: at('seen_at'),
    comingAt: at('coming_at'),
    /** Whoever got the alarm by e-mail also gets the end that way. */
    mailedAt: at('mailed_at'),
  },
  (t) => [primaryKey({ columns: [t.sosId, t.memberId] }), index('sos_responses_member_idx').on(t.memberId)],
);
export type SosResponseRow = typeof sosResponses.$inferSelect;

/** The way since the start, without the points where the person hardly moved. */
export const sosTrack = pgTable(
  'sos_track',
  {
    sosId: uuid('sos_id')
      .notNull()
      .references(() => sosAlerts.id, { onDelete: 'cascade' }),
    at: at('at').notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    accuracy: real('accuracy').notNull(),
  },
  (t) => [primaryKey({ columns: [t.sosId, t.at] })],
);
