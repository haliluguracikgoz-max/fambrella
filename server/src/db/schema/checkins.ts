import { sql } from 'drizzle-orm';
import { check, index, pgTable, smallint, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { families, members } from './families.ts';

export const CHECKIN_KINDS = ['ask', 'inactivity', 'trip_late'] as const;
export const CHECKIN_STATES = ['open', 'ok', 'help', 'cancelled', 'expired'] as const;

/** One question to one person. Step 1 asks, 2 asks louder, 3 tells the close contacts, 4 tells the family. */
export const checkins = pgTable(
  'checkins',
  {
    id: id(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    kind: choice('kind', CHECKIN_KINDS).notNull(),
    /** Null when the server asks: inactivity or a late trip. */
    fromId: uuid('from_id').references(() => members.id, { onDelete: 'cascade' }),
    toId: uuid('to_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    /** What made the server ask, for example the trip. */
    causeId: uuid('cause_id'),
    note: text('note'),
    askedAt: at('asked_at').notNull(),
    step: smallint('step').notNull().default(1),
    nextStepAt: at('next_step_at'),
    state: choice('state', CHECKIN_STATES).notNull().default('open'),
    answeredAt: at('answered_at'),
    answerNote: text('answer_note'),
  },
  (t) => [
    index('checkins_family_idx').on(t.familyId, t.askedAt.desc()),
    index('checkins_open_idx')
      .on(t.toId)
      .where(sql`${t.state} = 'open'`),
    index('checkins_from_idx').on(t.fromId),
    // The server never asks the same person twice at once for the same kind.
    uniqueIndex('checkins_server_open_key')
      .on(t.toId, t.kind)
      .where(sql`${t.state} = 'open' and ${t.kind} <> 'ask'`),
    oneOf('checkins_kind_check', t.kind, CHECKIN_KINDS),
    oneOf('checkins_state_check', t.state, CHECKIN_STATES),
    check('checkins_step_check', sql`${t.step} between 1 and 4`),
  ],
);
export type CheckinRow = typeof checkins.$inferSelect;
