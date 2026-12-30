import { randomUUID } from 'node:crypto';
import { and, asc, eq, isNull } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { later, plus } from '../../core/time.ts';
import { LIST_KINDS, listItems, lists, type ListItemRow, type ListRow } from '../../db/schema/index.ts';
import { changedAt, type Item } from './merge.ts';
import type { ItemView, ListEdit, ListView, NewList } from './shapes.ts';

export const itemOf = (row: ListItemRow): Item => ({
  text: row.text,
  amount: row.amount,
  assigneeId: row.assigneeId,
  dueAt: row.dueAt,
  done: row.doneAt !== null,
  position: row.position,
  stamps: row.stamps,
});

export function viewOf(row: ListItemRow): ItemView {
  const { id, text, amount, assigneeId, dueAt, doneAt, doneBy, position } = row;
  return { id, text, amount, assigneeId, dueAt, doneAt, doneBy, position, changedAt: changedAt(itemOf(row)) };
}

export async function listsOf(ctx: Ctx, familyId: string): Promise<ListView[]> {
  const here = and(eq(lists.familyId, familyId), isNull(lists.deletedAt));
  const all = await ctx.db
    .select()
    .from(lists)
    .where(here)
    .orderBy(asc(lists.createdAt), asc(lists.kind), asc(lists.id));
  const items = await ctx.db
    .select({ item: listItems })
    .from(listItems)
    .innerJoin(lists, eq(lists.id, listItems.listId))
    .where(and(here, isNull(listItems.offAt)))
    .orderBy(asc(listItems.position), asc(listItems.id));
  return all.map(({ id, kind, title }) => {
    const lines = items.filter(({ item }) => item.listId === id);
    return { id, kind, title, items: lines.map(({ item }) => viewOf(item)) };
  });
}

export async function listOf(ctx: Ctx, me: Member, id: string): Promise<ListView> {
  const list = (await listsOf(ctx, me.familyId)).find((one) => one.id === id);
  if (!list) throw new AppError('not_found');
  return list;
}

/** Everybody who has the lists open fetches them again. */
export async function announce(ctx: Ctx, familyId: string, listId: string): Promise<void> {
  const family = (await ctx.access.family(familyId)).map((member) => member.id);
  ctx.ws.toMembers(family, { type: 'list.changed', familyId, data: { listId } });
}

/** The list for a change. Whoever changes it at the same moment waits. */
export async function hold(ctx: Ctx, me: Member, id: string): Promise<ListRow> {
  const [list] = await ctx.db
    .select()
    .from(lists)
    .where(and(eq(lists.id, id), eq(lists.familyId, me.familyId)))
    .for('update');
  if (!list) throw new AppError('not_found');
  if (list.deletedAt) throw new AppError('not_found', { text: { key: 'lists.gone' } });
  return list;
}

/**
 * When something was said. Without a time it is the last word so far. The clock of a phone may be wrong; if it is far
 * ahead, its words would win against everybody's for a long time.
 */
export function saidAt(ctx: Ctx, at: Date | undefined, last: Date): Date {
  const now = ctx.clock.now();
  if (at) return at > plus(now, '2m') ? now : at;
  return later(now, new Date(last.getTime() + 1));
}

export async function addList(ctx: Ctx, me: Member, request: NewList): Promise<ListView> {
  const { id = randomUUID(), kind, title } = request;
  return ctx.db.transaction(async () => {
    const now = ctx.clock.now();
    const [made] = await ctx.db
      .insert(lists)
      .values({ id, familyId: me.familyId, kind, title, titledAt: now, createdBy: me.id, createdAt: now })
      .onConflictDoNothing()
      .returning({ id: lists.id });
    if (made) await announce(ctx, me.familyId, id);
    else await hold(ctx, me, id);
    return listOf(ctx, me, id);
  });
}

export async function editList(ctx: Ctx, me: Member, id: string, { title, at }: ListEdit): Promise<ListView> {
  return ctx.db.transaction(async () => {
    const list = await hold(ctx, me, id);
    const titledAt = saidAt(ctx, at, list.titledAt);
    if (title !== list.title && titledAt >= list.titledAt) {
      await ctx.db.update(lists).set({ title, titledAt }).where(eq(lists.id, id));
      await announce(ctx, me.familyId, id);
    }
    return listOf(ctx, me, id);
  });
}

export async function removeList(ctx: Ctx, me: Member, id: string): Promise<void> {
  await ctx.db.transaction(async () => {
    const mine = and(eq(lists.id, id), eq(lists.familyId, me.familyId));
    const [list] = await ctx.db.select().from(lists).where(mine).for('update');
    if (!list) throw new AppError('not_found');
    if (list.deletedAt) return;
    await ctx.db.update(lists).set({ deletedAt: ctx.clock.now() }).where(mine);
    await announce(ctx, me.familyId, id);
  });
}

/** A new family finds one list of each kind, so that there is something to write on. */
export async function firstLists(ctx: Ctx, familyId: string, userId: string): Promise<void> {
  const [any] = await ctx.db
    .select({ id: lists.id })
    .from(lists)
    .where(eq(lists.familyId, familyId))
    .limit(1);
  if (any) return;
  const me = await ctx.access.membership(userId, familyId);
  const at = ctx.clock.now();
  const list = { familyId, titledAt: at, createdBy: me.id, createdAt: at };
  const titled = LIST_KINDS.map((kind) => ({ ...list, kind, title: ctx.t(me, `lists.${kind}`) }));
  await ctx.db.insert(lists).values(titled);
}
