import { boolean, index, pgTable, uuid } from 'drizzle-orm/pg-core';
import { at, choice, oneOf } from '../columns.ts';

export const STORES = ['play', 'app'] as const;
export type Store = (typeof STORES)[number];

/**
 * Who may use the app, and until when. The key is made from the e-mail address and says nothing about it. There is no
 * way from here to a person on purpose: the row stays when the account is deleted, so that nobody begins a second
 * trial and whoever has paid finds their licence again.
 */
export const licences = pgTable(
  'licences',
  {
    id: uuid('id').primaryKey(),
    /** The first sign-in with this address. */
    trialStartedAt: at('trial_started_at').notNull(),
    /** Null: nobody has paid, or with `givesAccess` a licence without an end. */
    paidUntil: at('paid_until'),
    renews: boolean('renews').notNull().default(false),
    store: choice('store', STORES),
    /** What the store says. It may go on after `paidUntil` while it tries to collect a payment. */
    givesAccess: boolean('gives_access').notNull().default(false),
    /** When it last said so. */
    checkedAt: at('checked_at'),
    /** Since when the app is off for this person. A little later than the end when something still ran. */
    offSince: at('off_since'),
  },
  (t) => [index('licences_paid_until_idx').on(t.paidUntil), oneOf('licences_store_check', t.store, STORES)],
);
export type LicenceRow = typeof licences.$inferSelect;
