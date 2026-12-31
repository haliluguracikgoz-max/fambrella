import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, IdParam, userRoutes, type App } from '../../core/http.ts';
import { Items } from '../../core/shapes.ts';
import { end, giveMore, one, running } from './personal.ts';
import { More, NewTimer, PersonalTimer, Timer, Which } from './shapes.ts';
import { activeOf, extend, start, stop, timerOf } from './timers.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  // By person, like an SOS: whoever is taken out of the family keeps their timer, and whoever is called an alert.
  await userRoutes(app, ctx, (routes) => {
    routes.get('/me/timers', { schema: { response: { 200: Items(PersonalTimer) } } }, async ({ user }) => ({
      items: await running(ctx, user),
    }));

    const schema = { params: IdParam, response: { 200: PersonalTimer } };
    routes.get('/me/timers/:id', { schema }, ({ user, params }) => one(ctx, user, params.id));
    routes.post('/me/timers/:id/done', { schema }, ({ user, params }) => end(ctx, user, params.id, 'done'));
    routes.post('/me/timers/:id/cancel', { schema }, ({ user, params }) =>
      end(ctx, user, params.id, 'cancelled'),
    );
    routes.post('/me/timers/:id/extend', { schema: { ...schema, body: More } }, ({ user, params, body }) =>
      giveMore(ctx, user, params.id, body),
    );
  });

  await familyRoutes(app, ctx, (routes) => {
    routes.get(
      '/timers',
      { schema: { querystring: Which, response: { 200: Items(Timer) } } },
      async ({ me }) => ({ items: await activeOf(ctx, me) }),
    );
    routes.post('/timers', { schema: { body: NewTimer, response: { 200: Timer } } }, ({ me, body }) =>
      start(ctx, me, body),
    );

    const response = { 200: Timer };
    routes.get('/timers/:id', { schema: { params: IdParam, response } }, ({ me, params }) =>
      timerOf(ctx, me, params.id),
    );
    routes.post(
      '/timers/:id/extend',
      { schema: { params: IdParam, body: More, response } },
      ({ me, params, body }) => extend(ctx, me, params.id, body),
    );
    routes.post('/timers/:id/done', { schema: { params: IdParam, response } }, ({ me, params }) =>
      stop(ctx, me, params.id, { status: 'done', at: ctx.clock.now() }),
    );
    routes.post('/timers/:id/cancel', { schema: { params: IdParam, response } }, ({ me, params }) =>
      stop(ctx, me, params.id, { status: 'cancelled', at: ctx.clock.now() }),
    );
  });
}
