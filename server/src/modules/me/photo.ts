import { eq } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { users } from '../../db/schema/index.ts';
import { refreshEverywhere, requireMayShow } from '../families/people.ts';

/** The face of a person in all their families. Null takes it away. */
export async function changePhoto(ctx: Ctx, userId: string, bytes: Buffer | null): Promise<void> {
  if (bytes) await requireMayShow(ctx, userId);
  const stored = bytes && (await ctx.media.store({ kind: 'photo', bytes, ownerId: userId }));
  const photoId = stored?.id ?? null;
  await ctx.db.transaction(async (tx) => {
    const here = eq(users.id, userId);
    const [before] = await tx.select({ photoId: users.photoId }).from(users).where(here).for('no key update');
    if (!before || before.photoId === photoId) return;
    if (before.photoId) await ctx.media.keep(before.photoId, '0s');
    if (photoId) await ctx.media.keep(photoId);
    await tx.update(users).set({ photoId }).where(here);
    await refreshEverywhere(ctx, userId);
  });
}
