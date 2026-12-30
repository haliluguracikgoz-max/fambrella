import { eq } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import type { SignedIn } from '../../core/identity.ts';
import { invites, users } from '../../db/schema/index.ts';
import { join, lockFamily, nameFrom } from '../families/membership.ts';
import { tellJoined } from '../families/messages.ts';
import { personIn, refreshScreens } from '../families/people.ts';
import { openInvite } from './invites.ts';
import type { Acceptance } from './shapes.ts';

/** Somebody signed in joins with a code. Only one person ever does, however many try it at the same moment. */
export async function accept(
  ctx: Ctx,
  user: SignedIn,
  code: string,
  { displayName, mode }: Acceptance,
): Promise<Member> {
  return ctx.db.transaction(async (tx) => {
    const invalid = () => new AppError('invite_invalid');
    const [known] = await tx.select().from(invites).where(eq(invites.code, code));
    if (!known) throw invalid();
    // From here on nobody else changes this family, and what was read before is read again.
    await lockFamily(ctx, known.familyId);
    const here = (await ctx.access.memberships(user.id)).find((one) => one.familyId === known.familyId);
    const [now] = await tx.select().from(invites).where(eq(invites.id, known.id));
    // They have joined with it already, and the answer was lost.
    if (here && now?.usedBy === here.id) return here;
    const open = await openInvite(ctx, code);
    if (!open) throw invalid();
    if (here) throw new AppError('conflict', { text: { key: 'invites.alreadyIn' } });
    const [person] = await tx.select({ review: users.review }).from(users).where(eq(users.id, user.id));
    if (person?.review) throw new AppError('forbidden', { text: { key: 'invites.notInReview' } });

    const { invite, by } = open;
    const prepared = invite.memberId ? await personIn(ctx, by, invite.memberId) : null;
    const me = await join(ctx, {
      familyId: invite.familyId,
      userId: user.id,
      displayName: nameFrom(displayName, user.displayName, prepared?.displayName),
      role: invite.role,
      preparedId: invite.memberId,
      ...(invite.role === 'child' && { guardian: { memberId: by.id, at: invite.createdAt } }),
      mode,
    });
    await tx.update(invites).set({ usedAt: ctx.clock.now(), usedBy: me.id }).where(eq(invites.id, invite.id));
    await tellJoined(ctx, me);
    await refreshScreens(ctx, me.familyId);
    return me;
  });
}
