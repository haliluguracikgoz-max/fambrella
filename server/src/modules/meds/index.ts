import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** Medicines, doses and stock. */
export const meds: FbModule = {
  name: 'meds',
  async register(app, ctx) {
    await routes(app, ctx);
  },
};
