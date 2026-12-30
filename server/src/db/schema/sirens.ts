import { index, pgTable, primaryKey, smallint, text, uuid } from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { families, members } from './families.ts';

export const SIREN_STATES = [
  'sent',
  'delivered',
  'ringing',
  'answered',
  'failed',
  'unreachable',
  'not_allowed',
  'limited',
] as const;
export type SirenState = (typeof SIREN_STATES)[number];

export const sirens = pgTable(
  'sirens',
  {
    id: id(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    fromId: uuid('from_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    message: text('message'),
    at: at('at').notNull(),
    /** The sender ended it for everybody. */
    stoppedAt: at('stopped_at'),
  },
  (t) => [
    index('sirens_family_idx').on(t.familyId, t.at.desc()),
    index('sirens_from_idx').on(t.fromId, t.at.desc()),
    index('sirens_at_idx').on(t.at),
  ],
);
export type SirenRow = typeof sirens.$inferSelect;

export const sirenTargets = pgTable(
  'siren_targets',
  {
    sirenId: uuid('siren_id')
      .notNull()
      .references(() => sirens.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    state: choice('state', SIREN_STATES).notNull(),
    /** When the state last changed. */
    at: at('at').notNull(),
    /** How often it was really sent to the phone: up to three times. */
    rounds: smallint('rounds').notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.sirenId, t.memberId] }),
    index('siren_targets_member_idx').on(t.memberId),
    oneOf('siren_targets_state_check', t.state, SIREN_STATES),
  ],
);
export type SirenTargetRow = typeof sirenTargets.$inferSelect;
