import { and, asc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { plus } from '../../core/time.ts';
import { listItems, lists, members, type Stamp } from '../../db/schema/index.ts';
import { announce, firstLists } from './lists.ts';

/** What was ticked a month ago needs nobody to clear it away. */
const KEEP_DONE = '30d';
/** Long enough for a phone that was offline for a holiday, and for suggestions. */
const KEEP_OFF = '180d';
const KEEP_DELETED = '30d';

export function register(ctx: Ctx): void {
  ctx.bus.on('member.joined', ({ familyId, userId }) => firstLists(ctx, familyId, userId));

  // What they had to do is open for somebody else.
  ctx.bus.on('member.left', async ({ familyId, memberId }) => {
    const theirs = await ctx.db
      .update(listItems)
      .set({
        assigneeId: sql`nullif(${listItems.assigneeId}, ${memberId})`,
        doneBy: sql`nullif(${listItems.doneBy}, ${memberId})`,
      })
      .where(or(eq(listItems.assigneeId, memberId), eq(listItems.doneBy, memberId)))
      .returning({ listId: listItems.listId });
    for (const listId of new Set(theirs.map((row) => row.listId))) await announce(ctx, familyId, listId);
  });

  ctx.privacy.onExport('lists', async (userId) => {
    const mine = ctx.db.select({ id: members.id }).from(members).where(eq(members.userId, userId));
    const isTheirs = or(inArray(listItems.createdBy, mine), inArray(listItems.assigneeId, mine));
    const { text, amount, dueAt, doneAt, createdAt } = listItems;
    return ctx.db
      .select({ list: lists.title, text, amount, dueAt, doneAt, createdAt })
      .from(listItems)
      .innerJoin(lists, eq(lists.id, listItems.listId))
      .where(and(isNull(listItems.offAt), isNull(lists.deletedAt), isTheirs))
      .orderBy(asc(createdAt));
  });

  ctx.cleanup.add('lists', async (now) => {
    const cleared: Stamp = { at: now.toISOString(), by: '' };
    await ctx.db
      .update(listItems)
      .set({ offAt: now, stamps: sql`${listItems.stamps} || ${JSON.stringify({ cleared })}::jsonb` })
      .where(and(isNull(listItems.offAt), lt(listItems.doneAt, plus(now, `-${KEEP_DONE}`))));
    await ctx.db.delete(listItems).where(lt(listItems.offAt, plus(now, `-${KEEP_OFF}`)));
    await ctx.db.delete(lists).where(lt(lists.deletedAt, plus(now, `-${KEEP_DELETED}`)));
  });
}
