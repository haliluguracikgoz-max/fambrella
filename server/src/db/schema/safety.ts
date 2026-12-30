import { sql } from 'drizzle-orm';
import { boolean, check, date, index, pgTable, primaryKey, smallint, text, uuid } from 'drizzle-orm/pg-core';
import { at, choice, oneOf } from '../columns.ts';
import { members } from './families.ts';

export const CRASH_SENSITIVITIES = ['low', 'normal', 'high'] as const;
export const SIREN_ALLOW = ['family', 'close', 'nobody'] as const;

/** Missing row: the defaults below. Times of day are `HH:mm` in the person's own time zone. */
export const safetySettings = pgTable(
  'safety_settings',
  {
    memberId: uuid('member_id')
      .primaryKey()
      .references(() => members.id, { onDelete: 'cascade' }),
    inactivityEnabled: boolean('inactivity_enabled').notNull().default(false),
    /** Since when we look. What was quiet before does not count. */
    inactivitySince: at('inactivity_since'),
    /** Nobody looks before this day, for example during a stay in hospital. */
    inactivityPausedUntil: date('inactivity_paused_until', { mode: 'string' }),
    inactivityHours: smallint('inactivity_hours').notNull().default(4),
    inactivityFrom: text('inactivity_from').notNull().default('09:00'),
    inactivityTo: text('inactivity_to').notNull().default('22:00'),
    /** All three count from the first question. */
    louderMin: smallint('louder_min').notNull().default(5),
    closeMin: smallint('close_min').notNull().default(10),
    familyMin: smallint('family_min').notNull().default(20),
    batteryAlertPct: smallint('battery_alert_pct').notNull().default(15),
    unreachableTellClose: boolean('unreachable_tell_close').notNull().default(false),
    crashEnabled: boolean('crash_enabled').notNull().default(false),
    crashSensitivity: choice('crash_sensitivity', CRASH_SENSITIVITIES).notNull().default('normal'),
    sirenAllow: choice('siren_allow', SIREN_ALLOW).notNull().default('family'),
    updatedAt: at('updated_at').notNull(),
    updatedBy: uuid('updated_by').references(() => members.id, { onDelete: 'set null' }),
  },
  (t) => [
    oneOf('safety_settings_sensitivity_check', t.crashSensitivity, CRASH_SENSITIVITIES),
    oneOf('safety_settings_siren_check', t.sirenAllow, SIREN_ALLOW),
    check('safety_settings_hours_check', sql`${t.inactivityHours} between 1 and 24`),
    check(
      'safety_settings_steps_check',
      sql`0 < ${t.louderMin} and ${t.louderMin} < ${t.closeMin} and ${t.closeMin} < ${t.familyMin}`,
    ),
    check('safety_settings_battery_check', sql`${t.batteryAlertPct} between 5 and 50`),
  ],
);
export type SafetySettingsRow = typeof safetySettings.$inferSelect;

/** What was already said about the phone of a member, so that each thing is said once. */
export const safetyNotices = pgTable('safety_notices', {
  memberId: uuid('member_id')
    .primaryKey()
    .references(() => members.id, { onDelete: 'cascade' }),
  /** The close contacts heard of the low battery. Forgotten when the phone is charged. */
  lowBatteryAt: at('low_battery_at'),
  /** The family read that the phone was switched off. Forgotten when they read that it is on again. */
  offAt: at('off_at'),
});

export const PHONE_NEWS = ['off', 'unreachable', 'paused'] as const;
export type PhoneNews = (typeof PHONE_NEWS)[number];

/** Who heard what about the phone of a member. The row goes when they hear that it is back. */
export const safetyTold = pgTable(
  'safety_told',
  {
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    receiverId: uuid('receiver_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    news: choice('news', PHONE_NEWS).notNull(),
    at: at('at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.memberId, t.receiverId] }),
    index('safety_told_receiver_idx').on(t.receiverId),
    oneOf('safety_told_news_check', t.news, PHONE_NEWS),
  ],
);
export type SafetyToldRow = typeof safetyTold.$inferSelect;
