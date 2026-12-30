import { sql } from 'drizzle-orm';
import { boolean, index, integer, pgTable, primaryKey, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { licences } from './licences.ts';
import { media } from './media.ts';

export const LANGS = ['tr', 'en', 'fr', 'de', 'es', 'pt', 'ar'] as const;
export type Lang = (typeof LANGS)[number];

export const users = pgTable(
  'users',
  {
    id: id(),
    /** Always lower case, see `core/email.ts`. */
    email: text('email').notNull(),
    licenceId: uuid('licence_id')
      .notNull()
      .references(() => licences.id),
    displayName: text('display_name'),
    phone: text('phone'),
    lang: choice('lang', LANGS).notNull(),
    timezone: text('timezone').notNull(),
    photoId: uuid('photo_id').references(() => media.id, { onDelete: 'set null' }),
    /** Moves the grid of approximate positions. Never leaves the server. */
    gridSecret: text('grid_secret').notNull(),
    /** Goes up whenever the phone should fetch its configuration again. */
    configVersion: integer('config_version').notNull().default(1),
    configRaisedAt: at('config_raised_at'),
    /** Something only the widget shows has changed. It becomes a new version at most every ten minutes. */
    summaryChanged: boolean('summary_changed').notNull().default(false),
    createdAt: at('created_at').notNull(),
    /** Of somebody who tests the app for a shop, see `core/review.ts`. Kept apart from all real people. */
    review: boolean('review').notNull().default(false),
    /** We closed this account, see `core/accounts.ts`. */
    suspendedAt: at('suspended_at'),
    /** An old database was put back. At their next sign-in they are told what they have to choose again. */
    restoredAt: at('restored_at'),
    /** The person deleted the account while an SOS of theirs was open. The rows go when it is over. */
    deletedAt: at('deleted_at'),
  },
  (t) => [
    uniqueIndex('users_email_key').on(t.email),
    index('users_licence_idx').on(t.licenceId),
    index('users_photo_idx').on(t.photoId),
    index('users_deleted_idx')
      .on(t.id)
      .where(sql`${t.deletedAt} is not null`),
    oneOf('users_lang_check', t.lang, LANGS),
  ],
);
export type User = typeof users.$inferSelect;

export const CONSENTS = ['terms', 'health'] as const;
export type ConsentKind = (typeof CONSENTS)[number];

/** What a person agreed to, and to which version of it. Taking it back removes the row. */
export const consents = pgTable(
  'consents',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: choice('kind', CONSENTS).notNull(),
    version: text('version').notNull(),
    at: at('at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind] }), oneOf('consents_kind_check', t.kind, CONSENTS)],
);
