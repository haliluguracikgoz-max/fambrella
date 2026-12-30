import { z } from 'zod';
import type { Ctx } from '../../core/ctx.ts';
import { userRoutes, type App } from '../../core/http.ts';
import type { SignedIn } from '../../core/identity.ts';
import { changeMe, ProfileEdit } from './change.ts';
import { Membership, membershipsOf, Profile, profileOf } from './profile.ts';

const Me = z.object({ user: Profile, memberships: z.array(Membership) });

/** Everything here is about the person who calls, whatever family they are in. */
export async function routes(app: App, ctx: Ctx): Promise<void> {
  const meOf = async ({ id }: SignedIn) => ({
    user: await profileOf(ctx, id),
    memberships: await membershipsOf(ctx, id),
  });

  await userRoutes(app, ctx, (routes) => {
    routes.get('/me', { schema: { response: { 200: Me } } }, ({ user }) => meOf(user));

    routes.patch('/me', { schema: { body: ProfileEdit, response: { 200: Me } } }, async ({ user, body }) => {
      await changeMe(ctx, user, body);
      return meOf(user);
    });
  });
}
