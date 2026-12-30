import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgTable,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { families, members } from './families.ts';

/** Why the server asks by itself. */
export const CHECKIN_CAUSES = ['inactivity', 'trip_late'] as const;
export type CheckinCause = (typeof CHECKIN_CAUSES)[number];
/** What the others see. As long as a person asks too it is `ask`. */
export const CHECKIN_KINDS = ['ask', ...CHECKIN_CAUSES] as const;
export type CheckinKind = (typeof CHECKIN_KINDS)[number];
export const CHECKIN_STATES = ['open', 'ok', 'help', 'cancelled', 'expired'] as const;
/** What ended it. The last two are `cancelled`: taken back, or somebody else has talked to the person. */
export const CHECKIN_ENDS = ['answer', 'activity', 'arrival', 'sos', 'withdrawn', 'settled'] as const;
export type CheckinEnd = (typeof CHECKIN_ENDS)[number];

/** One question to one person. Step 1 asks, 2 asks louder, 3 tells the close contacts, 4 tells the family. */
export const checkins = pgTable(
  'checkins',
  {
    id: id(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    toId: uuid('to_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    /** Null: only because people asked. */
    cause: choice('cause', CHECKIN_CAUSES),
    /** Of an inactivity question: the last thing the person did before it. */
    quietSince: at('quiet_since'),
    /** Of a late trip, with whoever follows it: they are the first to hear that nobody answered. */
    tripId: uuid('trip_id'),
    followerIds: uuid('follower_ids').array(),
    askedAt: at('asked_at').notNull(),
    step: smallint('step').notNull().default(1),
    nextStepAt: at('next_step_at'),
    /** When the other steps were really taken, and whether the second one rang like an alarm. */
    louderAt: at('louder_at'),
    loud: boolean('loud').notNull().default(false),
    closeAt: at('close_at'),
    familyAt: at('family_at'),
    /** When it first appeared on one of their devices. */
    shownAt: at('shown_at'),
    state: choice('state', CHECKIN_STATES).notNull().default('open'),
    endedAt: at('ended_at'),
    endedBy: choice('ended_by', CHECKIN_ENDS),
    /** Which member of the family, when it is `cancelled`. */
    closedBy: uuid('closed_by').references(() => members.id, { onDelete: 'set null' }),
    answerNote: text('answer_note'),
    /** How often "Yardım lazım" was said. Every time is an alarm of its own. */
    helps: smallint('helps').notNull().default(0),
  },
  (t) => [
    index('checkins_family_idx').on(t.familyId, t.askedAt.desc()),
    index('checkins_to_idx').on(t.toId, t.askedAt.desc()),
    index('checkins_trip_idx').on(t.tripId),
    // Nobody is asked twice at the same time, whoever asks.
    uniqueIndex('checkins_open_key')
      .on(t.toId)
      .where(sql`${t.state} = 'open'`),
    oneOf('checkins_cause_check', t.cause, CHECKIN_CAUSES),
    oneOf('checkins_state_check', t.state, CHECKIN_STATES),
    oneOf('checkins_ended_by_check', t.endedBy, CHECKIN_ENDS),
    check('checkins_step_check', sql`${t.step} between 1 and 4`),
    check('checkins_ended_check', sql`(${t.state} = 'open') = (${t.endedAt} is null)`),
  ],
);
export type CheckinRow = typeof checkins.$inferSelect;

/** Every time a person asked. Whoever has not taken it back waits for the answer. */
export const checkinAsks = pgTable(
  'checkin_asks',
  {
    askerId: uuid('asker_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    /** One request may ask several people; sent again it returns the same questions. */
    requestId: uuid('request_id').notNull(),
    toId: uuid('to_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    checkinId: uuid('checkin_id')
      .notNull()
      .references(() => checkins.id, { onDelete: 'cascade' }),
    at: at('at').notNull(),
    note: text('note'),
    takenBackAt: at('taken_back_at'),
  },
  (t) => [
    primaryKey({ columns: [t.askerId, t.requestId, t.toId] }),
    index('checkin_asks_checkin_idx').on(t.checkinId),
    index('checkin_asks_pair_idx').on(t.askerId, t.toId, t.at),
  ],
);
export type CheckinAskRow = typeof checkinAsks.$inferSelect;

/** Who was told that nobody answered or that help is needed. From then on they may see the question. */
export const checkinTold = pgTable(
  'checkin_told',
  {
    checkinId: uuid('checkin_id')
      .notNull()
      .references(() => checkins.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    at: at('at').notNull(),
    /** Their phone really rang or showed it, or they answered. */
    reachedAt: at('reached_at'),
  },
  (t) => [
    primaryKey({ columns: [t.checkinId, t.memberId] }),
    index('checkin_told_member_idx').on(t.memberId),
  ],
);
export type CheckinToldRow = typeof checkinTold.$inferSelect;
