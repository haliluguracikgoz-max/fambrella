import { z } from 'zod';
import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, userRoutes, type App } from '../../core/http.ts';
import { Id, line } from '../../core/shapes.ts';
import { createFamily } from './membership.ts';
import { familyState, FamilyState } from './state.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await userRoutes(app, ctx, (routes) => {
    const NewFamily = z.object({ id: Id.optional(), name: line(60) });
    routes.post('/families', { schema: { body: NewFamily, response: { 200: FamilyState } } }, async (req) => {
      const { id: userId, displayName, phone } = req.user;
      const me = await createFamily(ctx, req.body, { userId, displayName: displayName ?? '', phone });
      return familyState(ctx, me);
    });
  });

  await familyRoutes(app, ctx, (routes) => {
    routes.get('/', { schema: { response: { 200: FamilyState } } }, ({ me }) => familyState(ctx, me));
  });
}
