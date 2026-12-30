import { z } from 'zod';
import { Day, Id, line, Time } from '../../core/shapes.ts';
import { LIST_KINDS } from '../../db/schema/index.ts';

export const ItemView = z.object({
  id: Id,
  text: z.string(),
  amount: z.string().nullable(),
  assigneeId: Id.nullable(),
  dueAt: Day.nullable(),
  doneAt: Time.nullable(),
  doneBy: Id.nullable(),
  position: z.number(),
  /** The last word about anything. The next change of somebody who saw this is later. */
  changedAt: Time,
});
export type ItemView = z.output<typeof ItemView>;

const Kind = z.enum(LIST_KINDS);

export const ListView = z.object({
  id: Id,
  kind: Kind,
  title: z.string(),
  /** The last word about the title. */
  changedAt: Time,
  items: z.array(ItemView),
});
export type ListView = z.output<typeof ListView>;

export const NewList = z.object({ id: Id.optional(), kind: Kind, title: line(80) });
export type NewList = z.output<typeof NewList>;

/** When a change was made; now, if nothing is said. */
const At = z.object({ at: Time.optional() });

export const ListEdit = At.extend({ title: line(80) });
export type ListEdit = z.output<typeof ListEdit>;

const fields = z.object({
  text: line(200),
  amount: line(40).nullable(),
  assigneeId: Id.nullable(),
  dueAt: Day.nullable(),
  done: z.boolean(),
  position: z.number(),
});

export const NewItem = At.extend(fields.partial().required({ text: true }).shape).extend({
  id: Id.optional(),
});
export type NewItem = z.output<typeof NewItem>;

export const ItemEdit = At.extend(fields.partial().shape);
export type ItemEdit = z.output<typeof ItemEdit>;

export const Removal = z.object({ at: Time.optional() });

/** The ticked items the person saw. Without them, all that are ticked. */
export const Clearing = At.extend({ itemIds: z.array(Id).max(1000).optional() });
export type Clearing = z.output<typeof Clearing>;

export const ItemParam = z.object({ id: Id, itemId: Id });
export const KindQuery = z.object({ kind: Kind.default('shopping') });
export const Suggestion = z.object({ text: z.string() });
export type Suggestion = z.output<typeof Suggestion>;

/** An item that is due, as "Bugün" shows it. */
export const Task = ItemView.extend({ listId: Id, listTitle: z.string() });
export type Task = z.output<typeof Task>;
