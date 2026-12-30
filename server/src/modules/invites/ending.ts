import { and, eq, gt, inArray, isNotNull, isNull, lt } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { plus } from '../../core/time.ts';
import { invites, members } from '../../db/schema/index.ts';

/** So long after its last day an invitation is still there, for whoever asks again or invites again. */
const KEPT_FOR = '30d';

/**
 * Whoever may no longer invite has no open invitations either. They look as if they had run out, so whoever was
 * prepared with one keeps the place, and another admin can invite them again.
 */
export async function endInvitationsBy(ctx: Ctx, memberId: string): Promise<void> {
  const now = ctx.clock.now();
  await ctx.db
    .update(invites)
    .set({ expiresAt: now })
    .where(and(eq(invites.createdBy, memberId), isNull(invites.usedAt), gt(invites.expiresAt, now)));
}

/** With an invitation nobody has used for so long goes the name of whoever was prepared, and never came. */
export async function forgetOld(ctx: Ctx, now: Date): Promise<void> {
  const old = lt(invites.expiresAt, plus(now, `-${KEPT_FOR}`));
  await ctx.db.transaction(async (tx) => {
    const waiting = tx
      .select({ id: invites.memberId })
      .from(invites)
      .where(and(old, isNull(invites.usedAt), isNotNull(invites.memberId)));
    await tx.delete(members).where(and(eq(members.status, 'invited'), inArray(members.id, waiting)));
    await tx.delete(invites).where(old);
  });
}
