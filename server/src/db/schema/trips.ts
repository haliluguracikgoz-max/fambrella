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
    destName: text('dest_name').notNull(),
    destKind: choice('dest_kind', PLACE_KINDS).notNull(),
    destLat: doublePrecision('dest_lat').notNull(),
    destLng: doublePrecision('dest_lng').notNull(),
    destRadiusM: integer('dest_radius_m').notNull(),
    status: choice('status', TRIP_STATUSES).notNull(),
    startedAt: at('started_at').notNull(),
    dueAt: at('due_at'),
    /** What the followers read. How it comes about is in `modules/trips/eta.ts`. */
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
    endedAt: at('ended_at'),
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
  },
  (t) => [primaryKey({ columns: [t.tripId, t.memberId] }), index('trip_followers_member_idx').on(t.memberId)],
);
