import { asc, eq, lt } from 'drizzle-orm';
import type { FbModule } from '../../core/ctx.ts';
import { devices, otpCodes } from '../../db/schema/index.ts';
import { handleSignInMail, handleSignOut } from './newDevice.ts';
import { routes } from './routes.ts';
import { forgetOldTokens } from './tokens.ts';

/** Signing in: an e-mail address, a code, and nothing else. */
export const auth: FbModule = {
  name: 'auth',
  async register(app, ctx) {
    ctx.cleanup.add('otpCodes', (now) => ctx.db.delete(otpCodes).where(lt(otpCodes.expiresAt, now)));
    ctx.cleanup.add('sessions', (now) => forgetOldTokens(ctx, now));
    handleSignOut(ctx);
    handleSignInMail(ctx);
    ctx.privacy.onExport('devices', async (userId) => {
      const mine = eq(devices.userId, userId);
      const rows = await ctx.db.select().from(devices).where(mine).orderBy(asc(devices.signedInAt));
      return rows.map((device) => {
        const { kind, platform, model, osVersion, appVersion, signedInAt, revokedAt, endingAt } = device;
        // One that goes on for an SOS looks signed out, as everywhere else.
        const signedOutAt = revokedAt ?? endingAt;
        return { kind, platform, model, osVersion, appVersion, signedInAt, signedOutAt };
      });
    });
    await routes(app, ctx);
  },
};
