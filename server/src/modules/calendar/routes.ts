import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, IdParam, type App } from '../../core/http.ts';
import { Items, Nothing } from '../../core/shapes.ts';
import { addEvent, editEvent, eventOf, eventsIn, removeEvent } from './events.ts';
import { EventEdit, EventView, Looking, NewEvent, Period, Which } from './shapes.ts';

/** The calendar belongs to the whole family: everybody sees everything and may add. */
export async function routes(app: App, ctx: Ctx): Promise<void> {
  await familyRoutes(app, ctx, (routes) => {
    routes.get(
      '/events',
      { schema: { querystring: Period, response: { 200: Items(EventView) } } },
      async ({ me, query }) => ({ items: await eventsIn(ctx, me, query.from, query.to) }),
    );

    routes.post('/events', { schema: { body: NewEvent, response: { 200: EventView } } }, ({ me, body }) =>
      addEvent(ctx, me, body),
    );

    routes.get(
      '/events/:id',
      { schema: { params: IdParam, querystring: Looking, response: { 200: EventView } } },
      ({ me, params, query }) => eventOf(ctx, me, params.id, query.occurrence),
    );

    routes.patch(
      '/events/:id',
      { schema: { params: IdParam, querystring: Which, body: EventEdit, response: { 200: EventView } } },
      ({ me, params, query, body }) => editEvent(ctx, me, params.id, query, body),
    );

    routes.delete(
      '/events/:id',
      { schema: { params: IdParam, querystring: Which, response: { 204: Nothing } } },
      ({ me, params, query }) => removeEvent(ctx, me, params.id, query),
    );
  });
}
