import { z } from 'zod';
import type { Ctx } from '../../core/ctx.ts';
import { userRoutes, type App } from '../../core/http.ts';
import { Membership, membershipsOf, Profile, profileOf } from './profile.ts';

const Me = z.object({ user: Profile, memberships: z.array(Membership) });

/** Everything here is about the person who calls, whatever family they are in. */
export async function routes(app: App, ctx: Ctx): Promise<void> {
  await userRoutes(app, ctx, (routes) => {
    routes.get('/me', { schema: { response: { 200: Me } } }, async ({ user }) => ({
      user: await profileOf(ctx, user.id),
      memberships: await membershipsOf(ctx, user.id),
    }));
  });
}
