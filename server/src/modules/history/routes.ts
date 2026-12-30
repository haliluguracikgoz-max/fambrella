import { z } from 'zod';
import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, MemberParam, type App } from '../../core/http.ts';
import { Day } from '../../core/shapes.ts';
import { dayOf } from './day.ts';
import { HistoryDay } from './shapes.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await familyRoutes(app, ctx, (routes) => {
    routes.get(
      '/members/:mid/history',
      {
        schema: {
          params: MemberParam,
          querystring: z.object({ day: Day }),
          response: { 200: HistoryDay },
        },
      },
      async ({ me, params, query }) => dayOf(ctx, me, await ctx.access.member(me, params.mid), query.day),
    );
  });
}
