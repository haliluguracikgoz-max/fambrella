import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** Being followed on the way until arrival. */
export const trips: FbModule = {
  name: 'trips',
  async register(app, ctx) {
    await routes(app, ctx);
  },
};
