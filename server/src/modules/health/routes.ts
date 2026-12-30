import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, MemberParam, type App } from '../../core/http.ts';
import { readCard, writeCard } from './card.ts';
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
}
