import { and, eq, inArray, isNull, lt, ne, or } from 'drizzle-orm';
import type { FbModule } from '../../core/ctx.ts';
import { FAREWELL } from '../../core/privacy.ts';
import { plus } from '../../core/time.ts';
import { members, notifications as table } from '../../db/schema/index.ts';
import { exportList } from './list.ts';
import { exportPrefs } from './prefs.ts';
import { routes } from './routes.ts';

/** The list of what came, and the switches. The entries are written by `ctx.notify` and `ctx.tellPerson`. */
export const notifications: FbModule = {
  name: 'notifications',
  async register(app, ctx) {
    ctx.cleanup.add('notifications', (now) => {
      const { createdAt, type, subjectId } = table;
      const isOver = lt(createdAt, plus(now, `-${FAREWELL}`));
      const farewell = and(eq(type, 'member.left'), isNull(subjectId), isOver);
      return ctx.db.delete(table).where(or(lt(createdAt, plus(now, '-90d')), farewell));
    });
    ctx.privacy.onExport('notifications', async (userId) => ({
      list: await exportList(ctx, userId),
      switches: await exportPrefs(ctx, userId),
    }));
    // What others read about somebody goes with the account, and a little later also that they are gone.
    ctx.privacy.onDelete('notifications', async (userId) => {
      const theirs = ctx.db.select({ id: members.id }).from(members).where(eq(members.userId, userId));
      const about = inArray(table.subjectId, theirs);
      await ctx.db.delete(table).where(and(about, ne(table.type, 'member.left')));
    });
    await routes(app, ctx);
  },
};
