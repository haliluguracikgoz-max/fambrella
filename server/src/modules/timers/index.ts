import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** Safety timer. */
export const timers: FbModule = {
  name: 'timers',
  async register(app, ctx) {
    await routes(app, ctx);
  },
};
