import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** Health card. */
export const health: FbModule = {
  name: 'health',
  async register(app, ctx) {
    await routes(app, ctx);
  },
};
