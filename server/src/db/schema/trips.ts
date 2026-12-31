import { sql } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { families, members } from './families.ts';
import { PLACE_KINDS, places } from './places.ts';

/** `late` still runs. `arrived` and `ended` are over. */
export const TRIP_STATUSES = ['active', 'late', 'arrived', 'ended'] as const;
/** Who ended it before an arrival: the traveller, or by itself, because nobody was left to see it or it took too long. */
export const TRIP_ENDS = ['traveller', 'nobody', 'time'] as const;

export const trips = pgTable(
  'trips',
  {
    id: id(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    /** The place is copied, so that the trip stays true when it changes. `other` for a point on the map. */
    destPlaceId: uuid('dest_place_id').references(() => places.id, { onDelete: 'set null' }),
    /** Null for a point on the map without a name. Then every reader is told where it lies, in their language. */
    destName: text('dest_name'),
    destKind: choice('dest_kind', PLACE_KINDS).notNull(),
    destLat: doublePrecision('dest_lat').notNull(),
    destLng: doublePrecision('dest_lng').notNull(),
    destRadiusM: integer('dest_radius_m').notNull(),
    status: choice('status', TRIP_STATUSES).notNull(),
    startedAt: at('started_at').notNull(),
    dueAt: at('due_at'),
    /** What everybody reads. How it comes about is in `modules/trips/eta.ts`. */
    etaAt: at('eta_at'),
    remainingM: integer('remaining_m'),
    expectedAt: at('expected_at'),
    lengthM: integer('length_m'),
    /** The time in the notification of the followers. */
    toldEtaAt: at('told_eta_at'),
    /** Of the newest position. */
    heardAt: at('heard_at'),
    /** When they are awaited: `dueAt`, or without it the `etaAt` of the first minutes. Being late counts from it. */
    awaitedAt: at('awaited_at'),
    /** When they were first seen away from the destination. Before that, being there is no arrival. */
    awayAt: at('away_at'),
    /** The followers were told that the phone is silent. */
    isSilent: boolean('is_silent').notNull().default(false),
    /** Of the module `checkins`: the question whether they are OK, once they are late. */
    checkinId: uuid('checkin_id'),
    /**
     * It began or ended on the phone from which the traveller has called for help in silence. All their other devices
     * learn it when that is over, like the followers who were left out.
     */
    missedStart: boolean('missed_start').notNull().default(false),
    missedEnd: boolean('missed_end').notNull().default(false),
    /** When they said that they are fine. */
    answeredAt: at('answered_at'),
    endedAt: at('ended_at'),
    endedBy: choice('ended_by', TRIP_ENDS),
  },
  (t) => [
    uniqueIndex('trips_running_key')
      .on(t.memberId)
      .where(sql`${t.status} in ('active', 'late')`),
    index('trips_family_idx').on(t.familyId, t.startedAt.desc()),
    index('trips_place_idx').on(t.destPlaceId),
    index('trips_ended_idx').on(t.endedAt),
    oneOf('trips_status_check', t.status, TRIP_STATUSES),
    oneOf('trips_kind_check', t.destKind, PLACE_KINDS),
    oneOf('trips_ended_by_check', t.endedBy, TRIP_ENDS),
  ],
);
export type TripRow = typeof trips.$inferSelect;

export const tripFollowers = pgTable(
  'trip_followers',
  {
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    /** They were left out of a silent SOS of the traveller when it began or ended, and learn it when that is over. */
    missedStart: boolean('missed_start').notNull().default(false),
    missedEnd: boolean('missed_end').notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.tripId, t.memberId] }), index('trip_followers_member_idx').on(t.memberId)],
);
