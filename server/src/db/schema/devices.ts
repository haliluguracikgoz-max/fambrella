import { sql } from 'drizzle-orm';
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

export const DEVICE_KINDS = ['phone', 'tablet'] as const;
export const PLATFORMS = ['android', 'ios'] as const;
/** `total_silence` is Android's strictest mode: it mutes every alarm, ours too. */
export const RINGERS = ['normal', 'vibrate', 'silent', 'total_silence'] as const;
/** `unavailable`: this device cannot do it at all, for example SMS on a tablet. */
export const GUARD_STATES = ['ok', 'missing', 'unavailable'] as const;
export type GuardState = (typeof GUARD_STATES)[number];

/** One row per person and installation. Signing in again on the same phone reuses it. */
export const devices = pgTable(
  'devices',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    installId: uuid('install_id').notNull(),
    kind: choice('kind', DEVICE_KINDS).notNull(),
    platform: choice('platform', PLATFORMS).notNull(),
    model: text('model').notNull(),
    osVersion: text('os_version').notNull(),
    appVersion: text('app_version').notNull(),
    /** Hash of the long-lived token the native code uses. */
    tokenHash: text('token_hash').notNull(),
    createdAt: at('created_at').notNull(),
    signedInAt: at('signed_in_at').notNull(),
    /** The person made it their main device. Forgotten when they sign in the next time, see `core/phones.ts`. */
    chosenAt: at('chosen_at'),
    /** Signed out from elsewhere while an SOS reports from it: it goes on until that is over, and no list shows it. */
    endingAt: at('ending_at'),
    revokedAt: at('revoked_at'),
  },
  (t) => [
    uniqueIndex('devices_user_install_key').on(t.userId, t.installId),
    uniqueIndex('devices_token_key').on(t.tokenHash),
    index('devices_install_idx').on(t.installId),
    index('devices_ending_idx')
      .on(t.id)
      .where(sql`${t.endingAt} is not null`),
    oneOf('devices_kind_check', t.kind, DEVICE_KINDS),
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
    /** For "Koruma durumu", by guard. */
    protection: jsonb('protection').$type<Record<string, GuardState>>().notNull().default({}),
    protectionAt: at('protection_at'),
    lastActivityAt: at('last_activity_at'),
    /** Set when the phone said it is being switched off, cleared by the next sign of life. */
    poweredOffAt: at('powered_off_at'),
    /** Set after 45 silent minutes, cleared by the next sign of life. */
    unreachableSince: at('unreachable_since'),
    /** The person stopped the protection on this device. Only they end it; an SOS works all the same. */
    paused: boolean('paused').notNull().default(false),
    /** When they last stopped or resumed it, by the clock of the phone: an older call that comes late is ignored. */
    pauseChangedAt: at('pause_changed_at'),
    configVersion: integer('config_version'),
    configFetchedAt: at('config_fetched_at'),
  },
  (t) => [oneOf('device_state_ringer_check', t.ringer, RINGERS)],
);
export type DeviceState = typeof deviceState.$inferSelect;
