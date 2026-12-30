import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import { at, choice, oneOf } from '../columns.ts';
import { families, members, SHARE_MODES } from './families.ts';
import { users } from './users.ts';

/**
 * One direction of a pair: how `ownerId` lets `viewerId` see where they are. Both directions must be on for either
 * to see the other. A missing row means off. Read and changed only through `core/shares.ts`.
 */
export const shares = pgTable(
  'shares',
  {
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    viewerId: uuid('viewer_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    mode: choice('mode', SHARE_MODES).notNull(),
    /** Before this moment we do not know the setting any more, so nothing older becomes visible. */
    modeSince: at('mode_since').notNull(),
    /** The owner has set `mode` themselves. Until then it comes from joining, and nobody was told about it. */
    modeChosen: boolean('mode_chosen').notNull().default(false),
    tempMode: choice('temp_mode', SHARE_MODES),
    tempFrom: at('temp_from'),
    tempUntil: at('temp_until'),
  },
  (t) => [
    primaryKey({ columns: [t.ownerId, t.viewerId] }),
    index('shares_viewer_idx').on(t.viewerId),
    index('shares_family_idx').on(t.familyId),
    oneOf('shares_mode_check', t.mode, SHARE_MODES),
    check(
      'shares_temp_check',
      sql`num_nulls(${t.tempMode}, ${t.tempFrom}, ${t.tempUntil}) in (0, 3) and (${t.tempUntil} is null or ${t.tempUntil} > ${t.tempFrom})`,
    ),
    check('shares_other_check', sql`${t.ownerId} <> ${t.viewerId}`),
  ],
);
export type ShareRow = typeof shares.$inferSelect;

/**
 * Precise visibility for a while, whatever the switches say: an SOS, a trip, a safety timer. One row per viewer and
 * reason, so ending one reason never ends another. Kept until the positions of that time are gone.
 */
export const grants = pgTable(
  'grants',
  {
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    viewerId: uuid('viewer_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    reason: text('reason').notNull(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    fromAt: at('from_at').notNull(),
    untilAt: at('until_at').notNull(),
    /** Of a silent SOS: the person's own phone must not show that somebody more is watching. */
    secret: boolean('secret').notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.subjectId, t.viewerId, t.reason] }),
    index('grants_viewer_idx').on(t.viewerId),
    index('grants_until_idx').on(t.untilAt),
  ],
);
export type GrantRow = typeof grants.$inferSelect;

/**
 * The circle everybody with approximate access sees. There is one per person, not one per viewer, so that two
 * relatives comparing their phones learn nothing more. Changed only by `core/positions.ts`.
 */
export const approximatePositions = pgTable('approximate_positions', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  row: integer('grid_row').notNull(),
  column: integer('grid_column').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  /** When the person was last known to be inside. Viewers get it rounded down, never exactly. */
  pointAt: at('point_at').notNull(),
});
export type ApproximatePosition = typeof approximatePositions.$inferSelect;
