import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** Sounding a siren on another phone. */
export const sirens: FbModule = {
  name: 'sirens',
  async register(app, ctx) {
    await routes(app, ctx);
  },
};
