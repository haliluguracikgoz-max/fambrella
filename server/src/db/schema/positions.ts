import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  real,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { at, choice, oneOf } from '../columns.ts';
import { devices } from './devices.ts';
import { users } from './users.ts';

/** Worked out from the speed. We ask for no permission for physical activity, because that counts as health data. */
export const MOTIONS = ['still', 'walking', 'vehicle', 'unknown'] as const;
export const SOURCES = ['live', 'moving', 'still', 'geofence', 'sos', 'manual'] as const;

/**
 * Exact points. `visibleTo` holds the members (of any family) who were allowed to see the exact position when the
 * point was recorded; nobody else ever gets it. Read only through `ctx.positions`.
 */
export const positions = pgTable(
  'positions',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deviceId: uuid('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    at: at('at').notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    accuracy: real('accuracy').notNull(),
    speed: real('speed'),
    heading: real('heading'),
    altitude: real('altitude'),
    motion: choice('motion', MOTIONS).notNull(),
    source: choice('source', SOURCES).notNull(),
    mock: boolean('mock').notNull().default(false),
    visibleTo: uuid('visible_to').array().notNull(),
    receivedAt: at('received_at').notNull(),
  },
  (t) => [
    uniqueIndex('positions_device_at_key').on(t.deviceId, t.at),
    index('positions_user_at_idx').on(t.userId, t.at.desc()),
    oneOf('positions_motion_check', t.motion, MOTIONS),
    oneOf('positions_source_check', t.source, SOURCES),
    check(
      'positions_point_check',
      sql`${t.lat} between -90 and 90 and ${t.lng} between -180 and 180 and ${t.accuracy} >= 0`,
    ),
  ],
);
export type PositionRow = typeof positions.$inferSelect;

/** Who needs this phone to report every few seconds, and why. Reasons stack, see `core/live.ts`. */
export const liveRequests = pgTable(
  'live_requests',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reason: text('reason').notNull(),
    untilAt: at('until_at').notNull(),
    intervalSec: integer('interval_sec').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.reason] }),
    index('live_requests_until_idx').on(t.untilAt),
    check('live_requests_interval_check', sql`${t.intervalSec} between 1 and 300`),
  ],
);
