import { and, desc, eq, inArray, isNull, lt, lte, or } from 'drizzle-orm';
import type { z } from 'zod';
import type { Ctx } from '../../core/ctx.ts';
import { page, readCursor, type PageQuery } from '../../core/shapes.ts';
import { notifications as table } from '../../db/schema/index.ts';
import type { Entry } from './shapes.ts';

/** Of all families the person is in now, and what is about the person alone. A family they have left is gone here too. */
const readableBy = async (ctx: Ctx, userId: string) => {
  const memberIds = (await ctx.access.memberships(userId)).map((member) => member.id);
  return and(eq(table.userId, userId), or(isNull(table.memberId), inArray(table.memberId, memberIds)));
};

/** Newest first. */
export async function listOf(ctx: Ctx, userId: string, { limit, before }: z.output<typeof PageQuery>) {
  const cursor = readCursor(before);
  const { createdAt: at, id } = table;
  const rows = await ctx.db
    .select()
    .from(table)
    .where(
      and(
        await readableBy(ctx, userId),
        cursor ? or(lt(at, cursor.at), and(eq(at, cursor.at), lt(id, cursor.id))) : undefined,
      ),
    )
    .orderBy(desc(at), desc(id))
    .limit(limit + 1);
  return page(
    rows,
    limit,
    (row) => ({ at: row.createdAt, id: row.id }),
    ({ createdAt, readAt, ...row }): Entry => ({ ...row, at: createdAt, read: readAt !== null }),
  );
}

export async function markRead(ctx: Ctx, userId: string, upTo: Date): Promise<void> {
  await ctx.db
    .update(table)
    .set({ readAt: ctx.clock.now() })
    .where(and(eq(table.userId, userId), isNull(table.readAt), lte(table.createdAt, upTo)));
}

/** What the person can read in the app as well. */
export async function exportList(ctx: Ctx, userId: string) {
  return ctx.db
    .select({ at: table.createdAt, title: table.title, body: table.body })
    .from(table)
    .where(await readableBy(ctx, userId))
    .orderBy(desc(table.createdAt));
}
