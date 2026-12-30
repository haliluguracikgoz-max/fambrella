import { and, eq } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { feedEntries } from '../../db/schema/index.ts';

export const removeFeed = (ctx: Ctx, familyId: string, once: string) =>
  ctx.db.delete(feedEntries).where(and(eq(feedEntries.familyId, familyId), eq(feedEntries.onceKey, once)));
