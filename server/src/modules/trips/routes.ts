import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, IdParam, type App } from '../../core/http.ts';
import { pageOf } from '../../core/shapes.ts';
import { endTrip } from './progress.ts';
import { NewTrip, Trip, TripQuery } from './shapes.ts';
import { startTrip, toTrip, tripOf, tripsOf } from './trips.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await familyRoutes(app, ctx, (routes) => {
    routes.get(
      '/trips',
      { schema: { querystring: TripQuery, response: { 200: pageOf(Trip) } } },
      ({ me, query }) => tripsOf(ctx, me, query),
    );

    routes.get(
      '/trips/:id',
      { schema: { params: IdParam, response: { 200: Trip } } },
      async ({ me, params }) => toTrip(await tripOf(ctx, me, params.id)),
    );

    routes.post('/trips', { schema: { body: NewTrip, response: { 200: Trip } } }, ({ me, body }) =>
      startTrip(ctx, me, body),
    );

    routes.post(
      '/trips/:id/end',
      { schema: { params: IdParam, response: { 200: Trip } } },
      ({ me, params }) => endTrip(ctx, me, params.id),
    );
  });
}
