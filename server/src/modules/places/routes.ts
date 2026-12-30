import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, IdParam, type App } from '../../core/http.ts';
import { Items, Nothing, pageOf } from '../../core/shapes.ts';
import { alertsOf, setAlerts } from './alerts.ts';
import { addPlace, changePlace, eventsOf, placesOf, removePlace } from './places.ts';
import { Alerts, EventQuery, NewPlace, Place, PlaceChange, PlaceEvent, Wishes } from './shapes.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await familyRoutes(app, ctx, (routes) => {
    routes.get('/places', { schema: { response: { 200: Items(Place) } } }, async ({ me }) => ({
      items: await placesOf(ctx, me.familyId),
    }));

    routes.post('/places', { schema: { body: NewPlace, response: { 200: Place } } }, ({ me, body }) =>
      addPlace(ctx, me, body),
    );

    routes.patch(
      '/places/:id',
      { schema: { params: IdParam, body: PlaceChange, response: { 200: Place } } },
      ({ me, params, body }) => changePlace(ctx, me, params.id, body),
    );

    routes.delete(
      '/places/:id',
      { schema: { params: IdParam, response: { 204: Nothing } } },
      ({ me, params }) => removePlace(ctx, me, params.id),
    );

    routes.get('/places/alerts', { schema: { response: { 200: Alerts } } }, ({ me }) => alertsOf(ctx, me));

    routes.put(
      '/places/:id/alerts',
      { schema: { params: IdParam, body: Wishes, response: { 200: Wishes } } },
      ({ me, params, body }) => setAlerts(ctx, me, params.id, body),
    );

    routes.get(
      '/place-events',
      { schema: { querystring: EventQuery, response: { 200: pageOf(PlaceEvent) } } },
      ({ me, query }) => eventsOf(ctx, me, query),
    );
  });
}
