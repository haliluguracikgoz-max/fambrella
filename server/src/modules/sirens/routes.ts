import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, IdParam, type App } from '../../core/http.ts';
import { NewSiren, Siren, SirenList } from './shapes.ts';
import { listOf, sound, stop } from './sirens.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await familyRoutes(app, ctx, (routes) => {
    routes.post('/sirens', { schema: { body: NewSiren, response: { 200: Siren } } }, ({ me, body }) =>
      sound(ctx, me, body),
    );

    routes.get('/sirens', { schema: { response: { 200: SirenList } } }, ({ me }) => listOf(ctx, me));

    routes.post(
      '/sirens/:id/stop',
      { schema: { params: IdParam, response: { 200: Siren } } },
      ({ me, user, params }) => stop(ctx, me, params.id, user.deviceId),
    );
  });
}
