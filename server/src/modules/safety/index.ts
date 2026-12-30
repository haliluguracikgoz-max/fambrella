import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** Inactivity, battery, phone off and unreachable, and the settings for them. */
export const safety: FbModule = {
  name: 'safety',
  async register(app, ctx) {
    await routes(app, ctx);
  },
};
