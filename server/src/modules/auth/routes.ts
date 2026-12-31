import type { Ctx } from '../../core/ctx.ts';
import { callerOf, publicRoutes, type App } from '../../core/http.ts';
import { Nothing } from '../../core/shapes.ts';
import { reviewAccount, sendCode } from './codes.ts';
import { deleteByCode } from './deletion.ts';
import { AuthResult, CodeRequest, CodeSent, Deletion, RefreshToken, SignIn, Tokens } from './shapes.ts';
import { signIn } from './signIn.ts';
import { renew, signOut } from './tokens.ts';

/** All phones of one mobile network may share an address, so these only stop somebody who tries very many. */
const CODES = { max: 30, per: '24h' } as const;
const TRIES = { max: 30, per: '10m' } as const;

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await publicRoutes(app, (routes) => {
    routes.post('/auth/otp', { schema: { body: CodeRequest, response: { 200: CodeSent } } }, async (req) => {
      // Nothing is sent to these, so there is nothing to limit, and all of them may sit behind one address.
      if (reviewAccount(ctx, req.body.email)) return { newcomersFrom: null };
      const caller = callerOf(ctx, req);
      ctx.limits.take('auth.otp', caller, CODES);
      return sendCode(ctx, req.body, caller);
    });

    routes.post('/auth/verify', { schema: { body: SignIn, response: { 200: AuthResult } } }, async (req) => {
      const caller = callerOf(ctx, req);
      ctx.limits.take('auth.code', caller, TRIES);
      return signIn(ctx, req.body, caller);
    });

    routes.post('/auth/delete', { schema: { body: Deletion, response: { 204: Nothing } } }, async (req) => {
      const caller = callerOf(ctx, req);
      ctx.limits.take('auth.code', caller, TRIES);
      await deleteByCode(ctx, req.body, caller);
    });

    // No limit by address for these two: whoever has no token of ours gets nowhere.
    routes.post('/auth/refresh', { schema: { body: RefreshToken, response: { 200: Tokens } } }, ({ body }) =>
      renew(ctx, body.refreshToken),
    );

    routes.post('/auth/logout', { schema: { body: RefreshToken, response: { 204: Nothing } } }, ({ body }) =>
      signOut(ctx, body.refreshToken),
    );
  });
}
