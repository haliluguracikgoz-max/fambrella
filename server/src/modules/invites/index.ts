import type { FbModule } from '../../core/ctx.ts';
import { forgetOld } from './ending.ts';
import { routes } from './routes.ts';

/** Adding people to a family: by link, code or e-mail, once and for two days. */
export const invites: FbModule = {
  name: 'invites',
  async register(app, ctx) {
    ctx.cleanup.add('invites', (now) => forgetOld(ctx, now));
    await routes(app, ctx);
  },
};
