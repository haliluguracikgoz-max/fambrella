import { sql } from 'drizzle-orm';
import {
  doublePrecision,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  real,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { at, choice, oneOf } from '../columns.ts';
import { families, members } from './families.ts';
import { users } from './users.ts';

export const SOS_KINDS = ['sos', 'silent', 'crash'] as const;
export const SOS_REASONS = ['safe', 'mistake', 'helped'] as const;

/**
 * The phone makes the id and starts the same SOS in every family of the person, so the id is unique per family.
 * The latest point is kept here because an emergency must stay readable after the positions are gone.
 */
export const sosAlerts = pgTable(
  'sos_alerts',
  {
    id: uuid('id').notNull(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: choice('kind', SOS_KINDS).notNull(),
    note: text('note'),
    startedAt: at('started_at').notNull(),
    /** When it reached the server; later than `startedAt` if the phone had no connection. */
    receivedAt: at('received_at').notNull(),
    endedAt: at('ended_at'),
    endedBy: uuid('ended_by').references(() => members.id, { onDelete: 'set null' }),
    reason: choice('reason', SOS_REASONS),
    pointAt: at('point_at'),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    accuracy: real('accuracy'),
    /** Names or numbers the phone already sent an SMS to. */
    smsSentTo: text('sms_sent_to')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
  },
  (t) => [
    primaryKey({ columns: [t.familyId, t.id] }),
    index('sos_alerts_id_idx').on(t.id),
    index('sos_alerts_user_idx').on(t.userId),
    uniqueIndex('sos_alerts_active_key')
      .on(t.memberId)
      .where(sql`${t.endedAt} is null`),
    index('sos_alerts_family_idx').on(t.familyId, t.startedAt.desc()),
    oneOf('sos_alerts_kind_check', t.kind, SOS_KINDS),
    oneOf('sos_alerts_reason_check', t.reason, SOS_REASONS),
  ],
);
export type SosRow = typeof sosAlerts.$inferSelect;

/** One row per member who should know, made when the SOS starts. */
export const sosResponses = pgTable(
  'sos_responses',
  {
    familyId: uuid('family_id').notNull(),
    sosId: uuid('sos_id').notNull(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    /** The phone confirmed the alert. Only this counts as reached, never an open connection. */
    deliveredAt: at('delivered_at'),
    seenAt: at('seen_at'),
    comingAt: at('coming_at'),
  },
  (t) => [
    primaryKey({ columns: [t.familyId, t.sosId, t.memberId] }),
    foreignKey({
      columns: [t.familyId, t.sosId],
      foreignColumns: [sosAlerts.familyId, sosAlerts.id],
    }).onDelete('cascade'),
    index('sos_responses_member_idx').on(t.memberId),
  ],
);
