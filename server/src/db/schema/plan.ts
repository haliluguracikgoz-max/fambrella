import { index, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { families } from './families.ts';
import { users } from './users.ts';

export const STORES = ['google', 'apple'] as const;

/** Purchases that a store confirmed. The token is kept as a hash; it identifies one subscription for ever. */
export const purchases = pgTable(
  'purchases',
  {
    id: id(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    store: choice('store', STORES).notNull(),
    productId: text('product_id').notNull(),
    tokenHash: text('token_hash').notNull(),
    paidUntil: at('paid_until').notNull(),
    createdAt: at('created_at').notNull(),
    checkedAt: at('checked_at').notNull(),
  },
  (t) => [
    uniqueIndex('purchases_token_key').on(t.store, t.tokenHash),
    index('purchases_family_idx').on(t.familyId),
    oneOf('purchases_store_check', t.store, STORES),
  ],
);
