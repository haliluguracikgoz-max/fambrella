import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { users } from './users.ts';

export const PLATFORMS = ['android', 'ios'] as const;
export const RINGERS = ['normal', 'vibrate', 'silent'] as const;

/** One row per person and installation. Signing in again on the same phone reuses it. */
export const devices = pgTable(
  'devices',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    installId: uuid('install_id').notNull(),
    platform: choice('platform', PLATFORMS).notNull(),
    model: text('model').notNull(),
    osVersion: text('os_version').notNull(),
    appVersion: text('app_version').notNull(),
    /** Hash of the long-lived token the native code uses. */
    tokenHash: text('token_hash').notNull(),
    createdAt: at('created_at').notNull(),
    /** The phone with the latest value is the one the person carries; only its positions count. */
    carriedSince: at('carried_since').notNull(),
    revokedAt: at('revoked_at'),
  },
  (t) => [
    uniqueIndex('devices_user_install_key').on(t.userId, t.installId),
    uniqueIndex('devices_token_key').on(t.tokenHash),
    index('devices_install_idx').on(t.installId),
    oneOf('devices_platform_check', t.platform, PLATFORMS),
  ],
);
export type Device = typeof devices.$inferSelect;

/** What the phone last told us about itself. */
export const deviceState = pgTable(
  'device_state',
  {
    deviceId: uuid('device_id')
      .primaryKey()
      .references(() => devices.id, { onDelete: 'cascade' }),
    lastSeenAt: at('last_seen_at').notNull(),
    batteryPct: smallint('battery_pct'),
    batteryCharging: boolean('battery_charging'),
    ringer: choice('ringer', RINGERS),
    /** `{ <guard>: boolean }` for "Koruma durumu". */
    protection: jsonb('protection').$type<Record<string, boolean>>().notNull().default({}),
    lastActivityAt: at('last_activity_at'),
    /** Set when the phone said it is being switched off, cleared by the next sign of life. */
    poweredOffAt: at('powered_off_at'),
    /** Set after 45 silent minutes, cleared by the next sign of life. */
    unreachableSince: at('unreachable_since'),
    configVersion: integer('config_version'),
    configFetchedAt: at('config_fetched_at'),
  },
  (t) => [oneOf('device_state_ringer_check', t.ringer, RINGERS)],
);
export type DeviceState = typeof deviceState.$inferSelect;
