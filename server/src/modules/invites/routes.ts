import type { Ctx } from '../../core/ctx.ts';
import { callerOf, familyRoutes, IdParam, publicRoutes, userRoutes, type App } from '../../core/http.ts';
import { Items, Nothing } from '../../core/shapes.ts';
import { familyState, FamilyState } from '../families/state.ts';
import { accept } from './accept.ts';
import { invitationsOf, invite, preview, withdraw } from './invites.ts';
import { Acceptance, CodeParam, Invite, NewInvite, Preview } from './shapes.ts';

/**
 * Whoever guesses codes. Counted before looking, together for reading and joining. A whole family that joins in one
 * living room stays far below it.
 */
const TRIES = { max: 60, per: '1h' } as const;

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await publicRoutes(app, (routes) => {
    routes.get(
      '/invites/:code',
      { schema: { params: CodeParam, response: { 200: Preview } } },
      async (req) => {
        ctx.limits.take('invites.code', callerOf(ctx, req), TRIES);
        return preview(ctx, req.params.code);
      },
    );
  });

  await userRoutes(app, ctx, (routes) => {
    routes.post(
      '/invites/:code/accept',
      { schema: { params: CodeParam, body: Acceptance, response: { 200: FamilyState } } },
      async (req) => {
        ctx.limits.take('invites.code', callerOf(ctx, req), TRIES);
        return familyState(ctx, await accept(ctx, req.user, req.params.code, req.body));
      },
    );
  });

  await familyRoutes(app, ctx, (routes) => {
    routes.get('/invites', { schema: { response: { 200: Items(Invite) } } }, async ({ me }) => ({
      items: await invitationsOf(ctx, me),
    }));

    routes.post('/invites', { schema: { body: NewInvite, response: { 200: Invite } } }, ({ me, body }) =>
      invite(ctx, me, body),
    );

    routes.delete(
      '/invites/:id',
      { schema: { params: IdParam, response: { 204: Nothing } } },
      ({ me, params }) => withdraw(ctx, me, params.id),
    );
  });
}
