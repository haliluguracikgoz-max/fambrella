import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** Who sees whom: exact, approximate or not, for good or for a while. */
export const sharing: FbModule = {
  name: 'sharing',
  async register(app, ctx) {
    await routes(app, ctx);
  },
};
