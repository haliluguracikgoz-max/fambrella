import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { families, members } from './families.ts';

export const PLACE_KINDS = ['home', 'school', 'work', 'other'] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];
export const PLACE_EVENT_KINDS = ['arrive', 'leave'] as const;
/** How somebody moves, as far as it matters for the question whether they stay. */
export const PACES = ['still', 'on_foot', 'unknown', 'parked', 'driving'] as const;
export type Pace = (typeof PACES)[number];

export const places = pgTable(
  'places',
  {
    id: id(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    kind: choice('kind', PLACE_KINDS).notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    radiusM: integer('radius_m').notNull().default(150),
    createdBy: uuid('created_by').references(() => members.id, { onDelete: 'set null' }),
    createdAt: at('created_at').notNull(),
    updatedAt: at('updated_at').notNull(),
    /** When the circle was moved or resized. What was recorded before says nothing about arriving or leaving. */
    movedAt: at('moved_at'),
  },
  (t) => [
    index('places_family_idx').on(t.familyId),
    oneOf('places_kind_check', t.kind, PLACE_KINDS),
    check('places_radius_check', sql`${t.radiusM} between 100 and 1000`),
    check('places_point_check', sql`${t.lat} between -90 and 90 and ${t.lng} between -180 and 180`),
  ],
);
export type PlaceRow = typeof places.$inferSelect;

/** `listenerId` wants to hear when `memberId` arrives at or leaves the place. */
export const placeAlerts = pgTable(
  'place_alerts',
  {
    placeId: uuid('place_id')
      .notNull()
      .references(() => places.id, { onDelete: 'cascade' }),
    listenerId: uuid('listener_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    onArrive: boolean('on_arrive').notNull(),
    onLeave: boolean('on_leave').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.placeId, t.listenerId, t.memberId] }),
    index('place_alerts_member_idx').on(t.memberId, t.placeId),
    index('place_alerts_listener_idx').on(t.listenerId),
  ],
);

/** A stay at a place, as `modules/places/stay.ts` explains it. The open one (`leftAt` null) is where the member is now. */
export const placeVisits = pgTable(
  'place_visits',
  {
    id: id(),
    placeId: uuid('place_id')
      .notNull()
      .references(() => places.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    enteredAt: at('entered_at').notNull(),
    /** Null as long as they may only be passing by. */
    confirmedAt: at('confirmed_at'),
    leftAt: at('left_at'),
    awayAt: at('away_at'),
    insideAt: at('inside_at').notNull(),
    pace: choice('pace', PACES).notNull(),
    restAt: at('rest_at').notNull(),
    outsideAt: at('outside_at'),
    outsideWeight: integer('outside_weight').notNull(),
  },
  (t) => [
    uniqueIndex('place_visits_open_key')
      .on(t.memberId, t.placeId)
      .where(sql`${t.leftAt} is null`),
    index('place_visits_member_idx').on(t.memberId, t.enteredAt.desc()),
    index('place_visits_place_idx').on(t.placeId),
    index('place_visits_left_idx').on(t.leftAt),
    oneOf('place_visits_pace_check', t.pace, PACES),
  ],
);
export type PlaceVisitRow = typeof placeVisits.$inferSelect;

/** How far the positions of a member were looked at. Whoever looks holds the row, so that nothing counts twice. */
export const placeProgress = pgTable('place_progress', {
  memberId: uuid('member_id')
    .primaryKey()
    .references(() => members.id, { onDelete: 'cascade' }),
  seenAt: at('seen_at').notNull(),
});

/**
 * Where `viewerId` believes a member to be since a silent SOS they were left out of, until they are right again. The
 * stays by place, see `modules/places/pictures.ts`.
 */
export const placeBeliefs = pgTable(
  'place_beliefs',
  {
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    viewerId: uuid('viewer_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    stays: jsonb('stays').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.memberId, t.viewerId] }),
    index('place_beliefs_viewer_idx').on(t.viewerId),
  ],
);

export const placeEvents = pgTable(
  'place_events',
  {
    id: id(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    placeId: uuid('place_id')
      .notNull()
      .references(() => places.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    kind: choice('kind', PLACE_EVENT_KINDS).notNull(),
    at: at('at').notNull(),
    /** The member, and whoever could see the exact position then. */
    visibleTo: uuid('visible_to').array().notNull(),
    createdAt: at('created_at').notNull(),
  },
  (t) => [
    uniqueIndex('place_events_once_key').on(t.memberId, t.placeId, t.kind, t.at),
    index('place_events_family_idx').on(t.familyId, t.at.desc()),
    index('place_events_member_idx').on(t.memberId, t.at.desc()),
    index('place_events_place_idx').on(t.placeId),
    oneOf('place_events_kind_check', t.kind, PLACE_EVENT_KINDS),
  ],
);
