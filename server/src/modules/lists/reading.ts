import { and, asc, desc, eq, gte, isNull, lt, lte, or } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { addDays, startOfDay } from '../../core/time.ts';
import { listItems, lists, type ListKind } from '../../db/schema/index.ts';
import { viewOf } from './lists.ts';
import type { Suggestion, Task } from './shapes.ts';

/** What this person has to do today or should have done before, also what nobody has taken, and what is done already. */
export async function tasksOf(ctx: Ctx, me: Member, day: string): Promise<Task[]> {
  const isHere = and(eq(lists.familyId, me.familyId), isNull(lists.deletedAt), isNull(listItems.offAt));
  const isMine = or(eq(listItems.assigneeId, me.id), isNull(listItems.assigneeId));
  const doneToday = and(
    gte(listItems.doneAt, startOfDay(day, me.timezone)),
    lt(listItems.doneAt, startOfDay(addDays(day, 1), me.timezone)),
  );
  const rows = await ctx.db
    .select({ item: listItems, list: lists })
    .from(listItems)
    .innerJoin(lists, eq(lists.id, listItems.listId))
    .where(and(isHere, isMine, lte(listItems.dueAt, day), or(isNull(listItems.doneAt), doneToday)))
    .orderBy(asc(listItems.dueAt), asc(lists.createdAt), asc(listItems.position));
  return rows.map(({ item, list }) => ({ ...viewOf(item), listId: list.id, listTitle: list.title }));
}

/** Enough to know the habits of a family. */
const LATEST = 2000;
const SUGGESTED = 100;

/** What the family writes on such lists, the usual things first. What was taken off the list again does not count. */
export async function suggestionsOf(ctx: Ctx, me: Member, kind: ListKind): Promise<Suggestion[]> {
  const rows = await ctx.db
    .select({ text: listItems.text, offAt: listItems.offAt, stamps: listItems.stamps })
    .from(listItems)
    .innerJoin(lists, eq(lists.id, listItems.listId))
    .where(and(eq(lists.familyId, me.familyId), eq(lists.kind, kind)))
    .orderBy(desc(listItems.createdAt), desc(listItems.position))
    .limit(LATEST);
  const wanted = rows.filter(({ offAt, stamps }) => offAt === null || stamps.cleared);
  const known = Map.groupBy(wanted, ({ text }) => text.toLocaleLowerCase(me.lang));
  return [...known.values()]
    .sort((a, b) => b.length - a.length)
    .slice(0, SUGGESTED)
    .flatMap(([latest]) => (latest ? [{ text: latest.text }] : []));
}
