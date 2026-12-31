import { eq, lt } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { FbModule } from '../../core/ctx.ts';
import { oldestGrant } from '../../core/shares.ts';
import { families, grants, members, shares } from '../../db/schema/index.ts';
import { routes } from './routes.ts';

/** Who sees whom: exact, approximate or not, for good or for a while. */
export const sharing: FbModule = {
  name: 'sharing',
  async register(app, ctx) {
    ctx.cleanup.add('grants', async (now) => {
      await ctx.db.delete(grants).where(lt(grants.untilAt, oldestGrant(now)));
    });

    // Only what the person has set. Who may see more for a while is not in there: that could tell of a silent SOS.
    ctx.privacy.onExport('sharing', (userId) => {
      const other = alias(members, 'other');
      const { mode, tempMode, tempUntil } = shares;
      return ctx.db
        .select({ family: families.name, with: other.displayName, mode, tempMode, tempUntil })
        .from(shares)
        .innerJoin(members, eq(members.id, shares.ownerId))
        .innerJoin(other, eq(other.id, shares.viewerId))
        .innerJoin(families, eq(families.id, shares.familyId))
        .where(eq(members.userId, userId))
        .orderBy(families.createdAt, families.name, other.displayName, other.id);
    });

    await routes(app, ctx);
  },
};
