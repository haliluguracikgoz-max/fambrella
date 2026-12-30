import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** Emergencies. */
export const sos: FbModule = {
  name: 'sos',
  async register(app, ctx) {
    await routes(app, ctx);
  },
};
