import { and, eq, inArray, ne } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { members } from '../../db/schema/index.ts';

/**
 * Those of these members who are still in the family, in its order. A request may have waited without internet while
 * somebody left; that is no reason to lose the rest of it. Somebody who never was in this family is not found.
 */
export async function stillHere(ctx: Ctx, me: Member, memberIds: string[]): Promise<string[]> {
  const wanted = [...new Set(memberIds)];
  if (wanted.length === 0) return [];
  const known = await ctx.db
    .select({ id: members.id })
    .from(members)
    .where(
      and(eq(members.familyId, me.familyId), inArray(members.id, wanted), ne(members.status, 'invited')),
    );
  if (known.length < wanted.length) throw new AppError('not_found');
  const family = await ctx.access.family(me.familyId);
  return family.map((member) => member.id).filter((id) => wanted.includes(id));
}
