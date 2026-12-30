import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** Family and private conversations. */
export const chat: FbModule = {
  name: 'chat',
  async register(app, ctx) {
    await routes(app, ctx);
  },
};
