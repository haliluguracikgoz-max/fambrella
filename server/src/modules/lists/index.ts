import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** Shopping and to-do lists. */
export const lists: FbModule = {
  name: 'lists',
  async register(app, ctx) {
    await routes(app, ctx);
  },
};
