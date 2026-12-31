import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { families, members } from '../../db/schema/index.ts';
import { handOver, heirOf } from '../families/roles.ts';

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
    for (const familyId of owned) await ctx.accounts.deleteFamily(familyId, userId);
    await ctx.accounts.delete(userId);
  });
}

/**
 * By us, after a report, in the same way as if the person had deleted the account. A family of theirs goes on with
 * whoever can look after it. Where nobody can, it goes with them, and everybody in it is told that no SOS arrives there.
 */
export async function closeAccount(ctx: Ctx, userId: string): Promise<void> {
  await ctx.db.transaction(async () => {
    for (const me of await ctx.access.memberships(userId)) {
      if (me.role !== 'owner') continue;
      const heir = heirOf(await ctx.access.family(me.familyId));
      if (heir) await handOver(ctx, me, heir.id, { isChosen: false });
    }
    await deleteAccount(ctx, userId, { withFamilies: true });
  });
}
