import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { families, members } from '../../db/schema/index.ts';

/**
 * Everything about this person goes, and a family nobody else is in. A family with others needs somebody who looks
 * after it, so its owner first hands it over or deletes it. `withFamilies` deletes those too.
 */
export async function deleteAccount(
  ctx: Ctx,
  userId: string,
  { withFamilies = false }: { withFamilies?: boolean } = {},
): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    // Whoever joins one of them or hands it over at this moment comes before or after us, never in between.
    const theirs = tx
      .select({ id: members.familyId })
      .from(members)
      .where(and(eq(members.userId, userId), eq(members.status, 'active')));
    const locked = await tx
      .select({ id: families.id, name: families.name })
      .from(families)
      .where(inArray(families.id, theirs))
      .orderBy(asc(families.id))
      .for('no key update');

    const owned: string[] = [];
    for (const { familyId, role } of await ctx.access.memberships(userId)) {
      const isShared = role === 'owner' && (await ctx.access.family(familyId)).length > 1;
      if (isShared) owned.push(familyId);
    }
    if (owned.length > 0 && !withFamilies) {
      const details = { families: locked.filter(({ id }) => owned.includes(id)) };
      throw new AppError('conflict', { text: { key: 'me.ownsFamilies' }, details });
    }
    for (const familyId of owned) await ctx.accounts.deleteFamily(familyId);
    await ctx.accounts.delete(userId);
  });
}
