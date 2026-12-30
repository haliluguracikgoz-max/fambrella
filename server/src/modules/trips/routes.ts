import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, type App } from '../../core/http.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await familyRoutes(app, ctx, (_routes) => {
    // See `modules/mood/routes.ts` for a complete example.
  });
}
