import { boolean, index, pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core';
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
    /** The end of the free days where it is later than seven days after that, see `LICENCE_OPEN_UNTIL`. */
    freeUntil: at('free_until'),
    /** Of a subscription. Null: there is none, or with `givesAccess` a licence without an end. */
    paidUntil: at('paid_until'),
    renews: boolean('renews').notNull().default(false),
    /** What the store says of the subscription. It may go on after `paidUntil` while it tries to collect a payment. */
    givesAccess: boolean('gives_access').notNull().default(false),
    /** The end of the single years, which the store does not know: we count them, see `licence_years`. */
    yearsUntil: at('years_until'),
    /** Where the last thing was bought. */
    store: choice('store', STORES),
    /** When we asked the store for what is written here. */
    checkedAt: at('checked_at'),
    /** Since when the app is off for this person. A little later than the end when something still ran. */
    offSince: at('off_since'),
  },
  (t) => [index('licences_paid_until_idx').on(t.paidUntil), oneOf('licences_store_check', t.store, STORES)],
);
export type LicenceRow = typeof licences.$inferSelect;

/** The single years that somebody has bought, so that each of them counts once. */
export const licenceYears = pgTable(
  'licence_years',
  {
    licenceId: uuid('licence_id')
      .notNull()
      .references(() => licences.id, { onDelete: 'cascade' }),
    /** At RevenueCat. */
    purchaseId: text('purchase_id').notNull(),
    boughtAt: at('bought_at').notNull(),
    /** Not any more once the money was given back. */
    counts: boolean('counts').notNull(),
    /** Paid with a test card, see `LICENCE_TEST_PURCHASES`. */
    isTest: boolean('is_test').notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.licenceId, t.purchaseId] })],
);

/** The calls of RevenueCat that have arrived, because it may send one twice. */
export const storeEvents = pgTable(
  'store_events',
  { id: text('id').primaryKey(), at: at('at').notNull() },
  (t) => [index('store_events_at_idx').on(t.at)],
);
