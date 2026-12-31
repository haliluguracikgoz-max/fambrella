import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { and, asc, eq, isNull, max, ne } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { localDay } from '../../core/time.ts';
import { listItems, members, type ListItemRow, type ListRow } from '../../db/schema/index.ts';
import { tellSoon } from './assigned.ts';
import { announce, hold, itemOf, listOf, saidAt, viewOf } from './lists.ts';
import { changedAt, isOff, merge, type Change, type Fields } from './merge.ts';
import { isSame, missingIn } from './same.ts';
import type { Clearing, ItemEdit, ItemView, ListView, NewItem } from './shapes.ts';

/** The answers are null when the item is off the list by now. */
const show = (row: ListItemRow): ItemView | null => (row.offAt ? null : viewOf(row));

async function find(ctx: Ctx, list: ListRow, itemId: string): Promise<ListItemRow | undefined> {
  const [row] = await ctx.db
    .select()
    .from(listItems)
    .where(and(eq(listItems.id, itemId), eq(listItems.listId, list.id)));
  return row;
}

const itemsOn = (ctx: Ctx, list: ListRow): Promise<ListItemRow[]> =>
  ctx.db
    .select()
    .from(listItems)
    .where(and(eq(listItems.listId, list.id), isNull(listItems.offAt)))
    .orderBy(asc(listItems.position), asc(listItems.id));

/** What a request says, as far as it is still possible: nothing can be given to somebody who left meanwhile. */
async function wordsOf(ctx: Ctx, me: Member, request: ItemEdit): Promise<Partial<Fields>> {
  const { text, amount, assigneeId, dueAt, done, position } = request;
  const words = { text, amount, assigneeId, dueAt, done, position };
  // Ticking and tidying up is neither to write nor to ask somebody.
  const isAsking = assigneeId !== me.id && Boolean(assigneeId);
  if (text !== undefined || Boolean(amount) || isAsking) ctx.access.requireNotSuspended(me);
  if (!assigneeId) return words;
  const [assignee] = await ctx.db
    .select({ status: members.status })
    .from(members)
    .where(and(eq(members.id, assigneeId), eq(members.familyId, me.familyId), ne(members.status, 'invited')));
  if (!assignee) throw new AppError('not_found');
  return assignee.status === 'active' ? words : { ...words, assigneeId: null };
}

/** What somebody says about an item, and when, if the request tells. */
interface Words extends Omit<Change, 'at' | 'by'> {
  at: Date | undefined;
}

/** Brings a change into an item and tells whom it concerns. Nothing happens if somebody had a later word. */
async function apply(
  ctx: Ctx,
  me: Member,
  list: ListRow,
  row: ListItemRow,
  { at, ...words }: Words,
): Promise<ListItemRow> {
  const before = itemOf(row);
  const after = merge(before, { ...words, at: saidAt(ctx, at, changedAt(before)), by: me.id });
  if (isDeepStrictEqual(before, after)) return row;
  const { done, stamps, ...fields } = after;
  const now = ctx.clock.now();
  const off = isOff(after);
  const isGiven = after.assigneeId !== before.assigneeId;
  const isMine = after.assigneeId === null || after.assigneeId === me.id;
  const tick = stamps.done === before.stamps.done ? undefined : stamps.done;
  const [stored] = await ctx.db
    .update(listItems)
    .set({
      ...fields,
      stamps,
      offAt: off ? (row.offAt ?? now) : null,
      sameAs: off ? row.sameAs : null,
      ...(tick && { doneAt: done ? new Date(tick.at) : null, doneBy: done ? tick.by : null }),
      ...(isGiven && { untoldSince: isMine ? null : now }),
    })
    .where(eq(listItems.id, row.id))
    .returning();
  if (!stored) throw new Error('No item was stored');
  if (isGiven && after.assigneeId !== null && !isMine) await tellSoon(ctx, after.assigneeId);
  if (done && !before.done && !off) await tellTheFeed(ctx, me, list, stored);
  return stored;
}

/** A thing is done, or everything on a shopping list is in the basket. */
async function tellTheFeed(ctx: Ctx, me: Member, list: ListRow, item: ListItemRow): Promise<void> {
  // Also during a silent SOS: everybody sees the tick on the list, and a line that is missing here would tell them.
  const entry = {
    familyId: me.familyId,
    actorId: me.id,
    subjectId: me.id,
    visibleTo: 'family',
    evenFrozen: true,
  } as const;
  const listId = list.id;
  if (list.kind === 'tasks') {
    const data = { listId, itemId: item.id, text: item.text };
    return ctx.feed.add({ ...entry, type: 'task.done', data, once: `task.done:${item.id}` });
  }
  const items = await itemsOn(ctx, list);
  if (items.some(({ doneAt }) => doneAt === null)) return;
  const data = { listId, title: list.title, count: items.length };
  const once = `list.done:${listId}:${localDay(ctx.clock.now(), me.timezone)}`;
  return ctx.feed.add({ ...entry, type: 'list.done', data, once, update: true });
}

/** An empty line at the end of the list, unless this request was here before. */
async function newLine(ctx: Ctx, me: Member, list: ListRow, id: string, text: string): Promise<boolean> {
  const [last] = await ctx.db
    .select({ position: max(listItems.position) })
    .from(listItems)
    .where(eq(listItems.listId, list.id));
  const position = (last?.position ?? 0) + 1;
  const line = {
    id,
    listId: list.id,
    text,
    position,
    stamps: {},
    createdBy: me.id,
    createdAt: ctx.clock.now(),
  };
  const [made] = await ctx.db
    .insert(listItems)
    .values(line)
    .onConflictDoNothing()
    .returning({ id: listItems.id });
  return made !== undefined;
}

/**
 * Somebody else wrote the same without knowing: one line is enough, with everything both of them said. The other one
 * leaves the list and comes back by itself as soon as its writer says something new about it.
 */
async function joinTwin(
  ctx: Ctx,
  me: Member,
  list: ListRow,
  row: ListItemRow,
  at: Date | undefined,
): Promise<ListItemRow> {
  const isTwin = (other: ListItemRow) =>
    other.id !== row.id && other.doneAt === null && isSame(list.kind, other, row, me.lang);
  const twin = (await itemsOn(ctx, list)).find(isTwin);
  if (!twin) return row;
  await apply(ctx, me, list, { ...row, sameAs: twin.id }, { at, off: 'removed' });
  return apply(ctx, me, list, twin, { at, set: missingIn(twin, row) });
}

export async function addItem(
  ctx: Ctx,
  me: Member,
  listId: string,
  { id = randomUUID(), at, ...request }: NewItem,
): Promise<ItemView | null> {
  return ctx.db.transaction(async () => {
    const list = await hold(ctx, me, listId);
    const set = await wordsOf(ctx, me, request);
    const isNew = await newLine(ctx, me, list, id, request.text);
    const row = await find(ctx, list, id);
    if (!row) throw new AppError('not_found');
    // The same request again has nothing new to say. With its words taken once more, a phone whose clock is ahead would
    // have the last word about what others changed since then.
    const stored = isNew ? await apply(ctx, me, list, row, { at, set }) : row;
    if (stored !== row) await announce(ctx, me.familyId, listId);
    if (isNew && !stored.doneAt) return show(await joinTwin(ctx, me, list, stored, at));
    const twin = stored.sameAs ? await find(ctx, list, stored.sameAs) : undefined;
    return show(twin ?? stored);
  });
}

export async function editItem(
  ctx: Ctx,
  me: Member,
  listId: string,
  itemId: string,
  { at, ...request }: ItemEdit,
): Promise<ItemView | null> {
  const set = await wordsOf(ctx, me, request);
  return change(ctx, me, listId, itemId, { at, set });
}

export async function removeItem(
  ctx: Ctx,
  me: Member,
  listId: string,
  itemId: string,
  at: Date | undefined,
): Promise<void> {
  await change(ctx, me, listId, itemId, { at, off: 'removed' });
}

async function change(
  ctx: Ctx,
  me: Member,
  listId: string,
  itemId: string,
  words: Words,
): Promise<ItemView | null> {
  return ctx.db.transaction(async () => {
    const list = await hold(ctx, me, listId);
    let row = await find(ctx, list, itemId);
    // Bought is bought: a tick on the line that gave way counts for the one that stayed.
    if (row?.sameAs && words.set?.done !== undefined) row = await find(ctx, list, row.sameAs);
    if (!row) throw new AppError('not_found');
    const stored = await apply(ctx, me, list, row, words);
    if (stored !== row) await announce(ctx, me.familyId, listId);
    return show(stored);
  });
}

export async function clearDone(
  ctx: Ctx,
  me: Member,
  listId: string,
  { at, itemIds }: Clearing,
): Promise<ListView> {
  return ctx.db.transaction(async () => {
    const list = await hold(ctx, me, listId);
    const isMeant = (row: ListItemRow) => itemIds?.includes(row.id) ?? row.doneAt !== null;
    const meant = (await itemsOn(ctx, list)).filter(isMeant);
    for (const row of meant) await apply(ctx, me, list, row, { at, off: 'cleared' });
    if (meant.length > 0) await announce(ctx, me.familyId, listId);
    return listOf(ctx, me, listId);
  });
}
