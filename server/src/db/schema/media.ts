import { index, integer, pgTable, text, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { at, id } from '../columns.ts';
import { families } from './families.ts';
import { users } from './users.ts';

/**
 * A stored file; the object in the bucket has the same id. Rows lose their owner instead of disappearing, so the
 * nightly clean-up can remove the object too.
 */
export const media = pgTable(
  'media',
  {
    id: id(),
    kind: text('kind').notNull(),
    ownerId: uuid('owner_id').references((): AnyPgColumn => users.id, { onDelete: 'set null' }),
    familyId: uuid('family_id').references((): AnyPgColumn => families.id, { onDelete: 'set null' }),
    mime: text('mime').notNull(),
    size: integer('size').notNull(),
    createdAt: at('created_at').notNull(),
    expiresAt: at('expires_at'),
  },
  (t) => [
    index('media_owner_idx').on(t.ownerId),
    index('media_family_idx').on(t.familyId),
    index('media_expires_idx').on(t.expiresAt),
  ],
);
export type MediaRow = typeof media.$inferSelect;
