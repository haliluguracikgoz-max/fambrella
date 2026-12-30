import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** Calls for trying things out: read the mails, move the clock, choose a licence. Only in development; see `core/dev.ts`. */
export const dev: FbModule = {
  name: 'dev',
  async register(app, ctx) {
    if (ctx.dev) await routes(app, ctx, ctx.dev);
  },
};
