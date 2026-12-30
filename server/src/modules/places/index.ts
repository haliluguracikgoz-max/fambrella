import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** Home, school, work: arrivals and departures. */
export const places: FbModule = {
  name: 'places',
  async register(app, ctx) {
    await routes(app, ctx);
  },
};
