import { and, desc, eq, lt, or, sql } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { FeedEntry } from '../../core/feed.ts';
import { familyRoutes, type App } from '../../core/http.ts';
import { Id, page, pageOf, PageQuery, readCursor } from '../../core/shapes.ts';
import { feedEntries as table } from '../../db/schema/index.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await familyRoutes(app, ctx, (routes) => {
    const Query = PageQuery.extend({ memberId: Id.optional() });
    const schema = { querystring: Query, response: { 200: pageOf(FeedEntry) } };
    routes.get('/feed', { schema }, async ({ me, query }) => {
      const before = readCursor(query.before);
      const rows = await ctx.db
        .select()
        .from(table)
        .where(
          and(
            eq(table.familyId, me.familyId),
            sql`${table.visibleTo} @> array[${me.id}]::uuid[]`,
            query.memberId
              ? or(eq(table.subjectId, query.memberId), eq(table.actorId, query.memberId))
              : undefined,
            before
              ? or(lt(table.at, before.at), and(eq(table.at, before.at), lt(table.id, before.id)))
              : undefined,
          ),
        )
        .orderBy(desc(table.at), desc(table.id))
        .limit(query.limit + 1);
      return page(
        rows,
        query.limit,
        (row) => row,
        (row) => ({ ...row, data: row.data as FeedEntry['data'] }),
      );
    });
  });
}
