import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, IdParam, type App } from '../../core/http.ts';
import { pageOf } from '../../core/shapes.ts';
import { endTrip } from './ending.ts';
import { tripOf, tripsOf, wayOf } from './seen.ts';
import { Estimate, EstimateQuery, NewTrip, Trip, TripQuery, Way } from './shapes.ts';
import { estimateTo, startTrip } from './start.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await familyRoutes(app, ctx, (routes) => {
    routes.get(
      '/trips',
      { schema: { querystring: TripQuery, response: { 200: pageOf(Trip) } } },
      ({ me, query }) => tripsOf(ctx, me, query),
    );

    routes.post(
      '/trips/estimate',
      { schema: { body: EstimateQuery, response: { 200: Estimate } } },
      ({ me, body }) => estimateTo(ctx, me, body.dest),
    );

    routes.get('/trips/:id', { schema: { params: IdParam, response: { 200: Trip } } }, ({ me, params }) =>
      tripOf(ctx, me, params.id),
    );

    routes.get('/trips/:id/way', { schema: { params: IdParam, response: { 200: Way } } }, ({ me, params }) =>
      wayOf(ctx, me, params.id),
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
