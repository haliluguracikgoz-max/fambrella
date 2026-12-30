import { lt } from 'drizzle-orm';
import type { FbModule } from '../../core/ctx.ts';
import { otpCodes } from '../../db/schema/index.ts';
import { handleSignOut } from './newDevice.ts';
import { routes } from './routes.ts';
import { forgetOldTokens } from './tokens.ts';

/** Signing in: an e-mail address, a code, and nothing else. */
export const auth: FbModule = {
  name: 'auth',
  async register(app, ctx) {
    ctx.cleanup.add('otpCodes', (now) => ctx.db.delete(otpCodes).where(lt(otpCodes.expiresAt, now)));
    ctx.cleanup.add('sessions', (now) => forgetOldTokens(ctx, now));
    handleSignOut(ctx);
    await routes(app, ctx);
  },
};
