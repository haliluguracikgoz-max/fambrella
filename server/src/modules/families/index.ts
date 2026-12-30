import type { FbModule } from '../../core/ctx.ts';
import { exported } from './exported.ts';
import { onLeaving } from './leaving.ts';
import { routes } from './routes.ts';

/** Families, their members and who hears first. */
export const families: FbModule = {
  name: 'families',
  async register(app, ctx) {
    onLeaving(ctx);
    ctx.privacy.onExport('families', (userId) => exported(ctx, userId));
    await routes(app, ctx);
  },
};
