import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, type App } from '../../core/http.ts';
import { Items, Nothing } from '../../core/shapes.ts';
import { moodsOf, removeMood, reminderOf, setMood, setReminder } from './mood.ts';
import { DayParam, Mood, NewMood, Period, Reminder } from './shapes.ts';

/** Everything here is below `/v1/families/:fid`, and `me` is an active member of that family. */
export async function routes(app: App, ctx: Ctx): Promise<void> {
  await familyRoutes(app, ctx, (routes) => {
    routes.put('/mood', { schema: { body: NewMood, response: { 200: Mood } } }, ({ me, body }) =>
      setMood(ctx, me, body),
    );

    routes.get(
      '/moods',
      { schema: { querystring: Period, response: { 200: Items(Mood) } } },
      async ({ me, query }) => ({ items: await moodsOf(ctx, me, query) }),
    );

    routes.delete(
      '/moods/:day',
      { schema: { params: DayParam, response: { 204: Nothing } } },
      ({ me, params }) => removeMood(ctx, me, params.day),
    );

    routes.get('/mood-reminder', { schema: { response: { 200: Reminder } } }, ({ me }) =>
      reminderOf(ctx, me.id),
    );

    routes.put(
      '/mood-reminder',
      { schema: { body: Reminder, response: { 200: Reminder } } },
      ({ me, body }) => setReminder(ctx, me, body),
    );
  });
}
