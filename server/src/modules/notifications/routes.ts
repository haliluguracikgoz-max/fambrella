import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, userRoutes, type App } from '../../core/http.ts';
import { readPrefs } from '../../core/notify.ts';
import { Nothing, PageQuery } from '../../core/shapes.ts';
import { listOf, markRead } from './list.ts';
import { changePrefs } from './prefs.ts';
import { EntryPage, Prefs, PrefsChange, ReadUpTo } from './shapes.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await userRoutes(app, ctx, (routes) => {
    routes.get(
      '/notifications',
      { schema: { querystring: PageQuery, response: { 200: EntryPage } } },
      ({ user, query }) => listOf(ctx, user.id, query),
    );
    routes.post(
      '/notifications/read',
      { schema: { body: ReadUpTo, response: { 204: Nothing } } },
      ({ user, body }) => markRead(ctx, user.id, body.upTo),
    );
  });

  await familyRoutes(app, ctx, (routes) => {
    routes.get('/notification-prefs', { schema: { response: { 200: Prefs } } }, ({ me }) =>
      readPrefs(ctx, me.id),
    );
    routes.put(
      '/notification-prefs',
      { schema: { body: PrefsChange, response: { 200: Prefs } } },
      ({ me, body }) => changePrefs(ctx, me.id, body),
    );
  });
}
