import { z } from 'zod';
import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, MemberParam, userRoutes, type App } from '../../core/http.ts';
import { Nothing } from '../../core/shapes.ts';
import { readCard, writeCard } from './card.ts';
import { setConsent } from './consent.ts';
import { HealthCard, NewHealthCard } from './shapes.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await familyRoutes(app, ctx, (routes) => {
    routes.get(
      '/members/:mid/health-card',
      { schema: { params: MemberParam, response: { 200: HealthCard } } },
      ({ me, params }) => readCard(ctx, me, params.mid),
    );
    routes.put(
      '/members/:mid/health-card',
      { schema: { params: MemberParam, body: NewHealthCard, response: { 200: HealthCard } } },
      ({ me, params, body }) => writeCard(ctx, me, params.mid, body),
    );
  });
  // Stands in for the route of core.
  await userRoutes(app, ctx, (routes) => {
    routes.put(
      '/me/consents/health',
      {
        schema: {
          body: z.object({ version: z.string(), given: z.boolean() }),
          response: { 204: Nothing },
        },
      },
      ({ user, body }) => setConsent(ctx, user.id, body.version, body.given),
    );
  });
}
