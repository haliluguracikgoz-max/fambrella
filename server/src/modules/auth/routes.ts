import type { Ctx } from '../../core/ctx.ts';
import { publicRoutes, type App } from '../../core/http.ts';
import { Nothing } from '../../core/shapes.ts';
import { callerOf } from './caller.ts';
import { sendCode } from './codes.ts';
import { AuthResult, CodeRequest, RefreshToken, SignIn, Tokens } from './shapes.ts';
import { signIn } from './signIn.ts';
import { renew, signOut } from './tokens.ts';

/** All phones of one mobile network may share an address, so these only stop somebody who tries very many. */
const CODES = { max: 30, per: '24h' } as const;
const TRIES = { max: 30, per: '10m' } as const;

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await publicRoutes(app, (routes) => {
    routes.post('/auth/otp', { schema: { body: CodeRequest, response: { 204: Nothing } } }, async (req) => {
      ctx.limits.take('auth.otp', callerOf(ctx, req), CODES);
      await sendCode(ctx, req.body);
    });

    routes.post('/auth/verify', { schema: { body: SignIn, response: { 200: AuthResult } } }, async (req) => {
      ctx.limits.take('auth.code', callerOf(ctx, req), TRIES);
      return signIn(ctx, req.body);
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
