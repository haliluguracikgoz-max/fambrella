import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, IdParam, type App } from '../../core/http.ts';
import { Items } from '../../core/shapes.ts';
import { More, NewTimer, Timer, Which } from './shapes.ts';
import { activeOf, extend, start, stop, timerOf } from './timers.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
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
