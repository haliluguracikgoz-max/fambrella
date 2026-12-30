import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** "Bugün". The parts come from the modules through `ctx.today.contribute`. */
export const today: FbModule = {
  name: 'today',
  async register(app, ctx) {
    await routes(app, ctx);
  },
};
