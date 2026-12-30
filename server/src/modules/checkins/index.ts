import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** "Nasılsın?", "İyiyim" and the steps when nobody answers. Listens to `trip.late` and inactivity. */
export const checkins: FbModule = {
  name: 'checkins',
  async register(app, ctx) {
    await routes(app, ctx);
  },
};
