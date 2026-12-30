import type { Ctx } from '../../core/ctx.ts';
import { userRoutes, type App } from '../../core/http.ts';
import { Licence } from '../../core/licence.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await userRoutes(app, ctx, (routes) => {
    routes.get('/me/licence', { schema: { response: { 200: Licence } } }, ({ user }) =>
      ctx.licence.of(user.id),
    );

    /** After a purchase and after restoring one. The app never believes itself. */
    routes.post('/me/licence/refresh', { schema: { response: { 200: Licence } } }, async ({ user }) => {
      ctx.limits.take('licence.refresh', user.id, { max: 20, per: '1m' });
      const { licenceId } = await ctx.licence.of(user.id);
      await ctx.licence.check(licenceId);
      return ctx.licence.of(user.id);
    });
  });
}
