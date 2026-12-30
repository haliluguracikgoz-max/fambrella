import { asc, eq } from 'drizzle-orm';
import type { FbModule } from '../../core/ctx.ts';
import { invites as table, members } from '../../db/schema/index.ts';
import { forgetOld } from './ending.ts';
import { routes } from './routes.ts';

/** Adding people to a family: by link, code or e-mail, once and for two days. */
export const invites: FbModule = {
  name: 'invites',
  async register(app, ctx) {
    ctx.cleanup.add('invites', (now) => forgetOld(ctx, now));
    // Neither the code, which still opens the family, nor the address, which is somebody else's.
    ctx.privacy.onExport('invitations', (userId) =>
      ctx.db
        .select({
          role: table.role,
          createdAt: table.createdAt,
          mailedAt: table.mailedAt,
          expiresAt: table.expiresAt,
          usedAt: table.usedAt,
        })
        .from(table)
        .innerJoin(members, eq(members.id, table.createdBy))
        .where(eq(members.userId, userId))
        .orderBy(asc(table.createdAt)),
    );
    await routes(app, ctx);
  },
};
