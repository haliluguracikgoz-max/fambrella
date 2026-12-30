import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, type App } from '../../core/http.ts';
import { readFeed } from './feed.ts';
import { FeedPage, FeedQuery } from './shapes.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await familyRoutes(app, ctx, (routes) => {
    const schema = { querystring: FeedQuery, response: { 200: FeedPage } };
    routes.get('/feed', { schema }, ({ me, query }) => readFeed(ctx, me, query));
  });
}
