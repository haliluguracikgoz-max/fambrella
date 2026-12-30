import { eq, inArray } from 'drizzle-orm';
import type { FbModule } from '../../core/ctx.ts';
import { healthCards, healthDrafts, members } from '../../db/schema/index.ts';
import { onAnswer } from './answer.ts';
import { lockScreenCard } from './card.ts';
import { consents } from './consent.ts';
import { routes } from './routes.ts';

/** The health card, and what happens when somebody agrees to keep health data or takes that back. */
export const health: FbModule = {
  name: 'health',
  async register(app, ctx) {
    consents(ctx).onChange('health', (userId, given) => onAnswer(ctx, userId, given));
    ctx.deviceConfig.contribute('healthCard', (owner) => lockScreenCard(ctx, owner));

    ctx.privacy.onExport('healthCards', async (userId) => {
      const rows = await ctx.db
        .select({ card: healthCards })
        .from(healthCards)
        .innerJoin(members, eq(members.id, healthCards.memberId))
        .where(eq(members.userId, userId));
      return rows.map(({ card }) => card);
    });
    ctx.cleanup.add('health cards', async () => {
      // Whoever has left cannot reach their card any more, and nobody else may.
      const left = ctx.db.select({ id: members.id }).from(members).where(eq(members.status, 'left'));
      await ctx.db.delete(healthCards).where(inArray(healthCards.memberId, left));
      await ctx.db.delete(healthDrafts).where(inArray(healthDrafts.memberId, left));
    });

    await routes(app, ctx);
  },
};
