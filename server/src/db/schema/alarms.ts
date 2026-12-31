import { sql } from 'drizzle-orm';
import { index, jsonb, pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core';
import { at, choice, oneOf } from '../columns.ts';
import { families, members } from './families.ts';

/**
 * Who is told, one after the other: the people chosen for it, the close contacts, the admins and caregivers, everybody.
 */
export const CIRCLES = ['first', 'close', 'carers', 'family'] as const;
export type Circle = (typeof CIRCLES)[number];
/** Who is told while the person is in a silent SOS: those who know of it, or only those who were left out. */
export const DURING_SILENT_SOS = ['known', 'leftOut'] as const;
export type DuringSilentSos = (typeof DURING_SILENT_SOS)[number];

/** What must not end with nobody. Read and changed only through `core/alarms.ts`. */
export const alarms = pgTable(
  'alarms',
  {
    kind: text('kind').notNull(),
    key: text('key').notNull(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    /** Whom it is about. */
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    payload: jsonb('payload').notNull(),
    /** Null: the close contacts are the first. */
    firstIds: uuid('first_ids').array(),
    duringSilentSos: choice('during_silent_sos', DURING_SILENT_SOS).notNull(),
    /** The last circle that was told, and everybody who was told so far. */
    circle: choice('circle', CIRCLES),
    toldIds: uuid('told_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    /** Of the notification they got. */
    tag: text('tag'),
    createdAt: at('created_at').notNull(),
    stoppedAt: at('stopped_at'),
  },
  (t) => [
    primaryKey({ columns: [t.kind, t.key] }),
    index('alarms_family_idx').on(t.familyId),
    index('alarms_member_idx').on(t.memberId),
    index('alarms_created_idx').on(t.createdAt),
    oneOf('alarms_circle_check', t.circle, CIRCLES),
    oneOf('alarms_during_silent_sos_check', t.duringSilentSos, DURING_SILENT_SOS),
  ],
);
export type AlarmRow = typeof alarms.$inferSelect;

/** Who was really reached by the notification with this tag, see "Reached" in `docs/api/device.md`. */
export const reached = pgTable(
  'reached',
  {
    tag: text('tag').notNull(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    at: at('at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.tag, t.memberId] }),
    index('reached_member_idx').on(t.memberId),
    index('reached_at_idx').on(t.at),
  ],
);
