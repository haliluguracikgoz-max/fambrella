import { sql } from 'drizzle-orm';
import { doublePrecision, index, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { families, members } from './families.ts';

export const LIST_KINDS = ['shopping', 'tasks'] as const;

export const lists = pgTable(
  'lists',
  {
    id: id(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    kind: choice('kind', LIST_KINDS).notNull(),
    title: text('title').notNull(),
    createdBy: uuid('created_by').references(() => members.id, { onDelete: 'set null' }),
    createdAt: at('created_at').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (t) => [index('lists_family_idx').on(t.familyId), oneOf('lists_kind_check', t.kind, LIST_KINDS)],
);
export type ListRow = typeof lists.$inferSelect;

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
    dueAt: at('due_at'),
    doneAt: at('done_at'),
    doneBy: uuid('done_by').references(() => members.id, { onDelete: 'set null' }),
    /** Between its neighbours, so that moving one item changes one row. */
    position: doublePrecision('position').notNull(),
    createdBy: uuid('created_by').references(() => members.id, { onDelete: 'set null' }),
    createdAt: at('created_at').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (t) => [
    index('list_items_list_idx').on(t.listId, t.position),
    index('list_items_assignee_idx')
      .on(t.assigneeId, t.dueAt)
      .where(sql`${t.doneAt} is null`),
  ],
);
export type ListItemRow = typeof listItems.$inferSelect;
