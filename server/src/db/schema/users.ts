import { boolean, index, integer, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { media } from './media.ts';

export const LANGS = ['tr', 'en', 'fr', 'de', 'es', 'pt', 'ar'] as const;
export type Lang = (typeof LANGS)[number];

export const users = pgTable(
  'users',
  {
    id: id(),
    /** Always lower case, see `core/email.ts`. */
    email: text('email').notNull(),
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
  },
  (t) => [
    uniqueIndex('users_email_key').on(t.email),
    index('users_photo_idx').on(t.photoId),
    oneOf('users_lang_check', t.lang, LANGS),
  ],
);
export type User = typeof users.$inferSelect;
