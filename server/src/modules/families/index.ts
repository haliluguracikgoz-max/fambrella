import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** Families, their members and who hears first. */
export const families: FbModule = {
  name: 'families',
  async register(app, ctx) {
    await routes(app, ctx);
  },
};
