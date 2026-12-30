import { lt } from 'drizzle-orm';
import type { FbModule } from '../../core/ctx.ts';
import { plus } from '../../core/time.ts';
import { notifications as table } from '../../db/schema/index.ts';
import { exportList } from './list.ts';
import { exportPrefs } from './prefs.ts';
import { routes } from './routes.ts';

/** The list of what came, and the switches. The entries are written by `ctx.notify` and `ctx.tellPerson`. */
export const notifications: FbModule = {
  name: 'notifications',
  async register(app, ctx) {
    ctx.cleanup.add('notifications', (now) =>
      ctx.db.delete(table).where(lt(table.createdAt, plus(now, '-90d'))),
    );
    ctx.privacy.onExport('notifications', async (userId) => ({
      list: await exportList(ctx, userId),
      switches: await exportPrefs(ctx, userId),
    }));
    await routes(app, ctx);
  },
};
