import { sql } from 'drizzle-orm';
import {
  date,
  doublePrecision,
  index,
  jsonb,
  pgTable,
  text,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { families, members } from './families.ts';

export const LIST_KINDS = ['shopping', 'tasks'] as const;
export type ListKind = (typeof LIST_KINDS)[number];

export const lists = pgTable(
  'lists',
  {
    id: id(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    kind: choice('kind', LIST_KINDS).notNull(),
    title: text('title').notNull(),
    /** When it was given this title, so that an older request does not undo a newer one. */
    titledAt: at('titled_at').notNull(),
    createdBy: uuid('created_by').references(() => members.id, { onDelete: 'set null' }),
    createdAt: at('created_at').notNull(),
    /** Kept for a while, so that a late request does not bring it back. */
    deletedAt: at('deleted_at'),
  },
  (t) => [index('lists_family_idx').on(t.familyId), oneOf('lists_kind_check', t.kind, LIST_KINDS)],
);
export type ListRow = typeof lists.$inferSelect;

/** When something was said about an item and by whom. ISO texts of moments compare like the moments. */
export interface Stamp {
  at: string;
  by: string;
}
type Said = 'text' | 'amount' | 'assigneeId' | 'dueAt' | 'done' | 'position' | 'removed' | 'cleared';
/** The last word about each field. What nobody spoke about has none. */
export type Stamps = Partial<Record<Said, Stamp>>;

export const listItems = pgTable(
  'list_items',
  {
    id: id(),
    listId: uuid('list_id')
      .notNull()
      .references(() => lists.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    amount: text('amount'),
    assigneeId: uuid('assignee_id').references(() => members.id, { onDelete: 'set null' }),
    dueAt: date('due_at', { mode: 'string' }),
    doneAt: at('done_at'),
    doneBy: uuid('done_by').references(() => members.id, { onDelete: 'set null' }),
    /** Between its neighbours, so that moving one item changes one row. */
    position: doublePrecision('position').notNull(),
    /** How they are used is in `modules/lists/merge.ts`. */
    stamps: jsonb('stamps').$type<Stamps>().notNull(),
    /** Since when it is off the list. A later change can bring it back. */
    offAt: at('off_at'),
    /** Two people wrote the same without knowing of each other: this one gave way, and what is said about it goes there. */
    sameAs: uuid('same_as').references((): AnyPgColumn => listItems.id, { onDelete: 'cascade' }),
    /** Since when the assignee has it without having been told. */
    untoldSince: at('untold_since'),
    createdBy: uuid('created_by').references(() => members.id, { onDelete: 'set null' }),
    createdAt: at('created_at').notNull(),
  },
  (t) => [
    index('list_items_list_idx').on(t.listId, t.position),
    index('list_items_assignee_idx')
      .on(t.assigneeId)
      .where(sql`${t.untoldSince} is not null`),
    index('list_items_due_idx')
      .on(t.listId, t.dueAt)
      .where(sql`${t.dueAt} is not null`),
    index('list_items_off_idx')
      .on(t.offAt)
      .where(sql`${t.offAt} is not null`),
  ],
);
export type ListItemRow = typeof listItems.$inferSelect;
