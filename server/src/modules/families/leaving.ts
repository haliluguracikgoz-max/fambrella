import { and, eq } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { members } from '../../db/schema/index.ts';
import { endInvitationsBy } from '../invites/ending.ts';
import { whoReliesOn } from './contacts.ts';
import { lockFamily } from './membership.ts';
import { tellLeft } from './messages.ts';
import { personIn, refreshScreens } from './people.ts';

/** Somebody leaves by themselves. */
export async function leave(ctx: Ctx, { userId, familyId }: Member): Promise<void> {
  await ctx.db.transaction(async () => {
    await lockFamily(ctx, familyId);
    const me = await ctx.access.membership(userId, familyId);
    if (me.role === 'owner') throw new AppError('conflict', { text: { key: 'families.ownerStays' } });
    await end(ctx, me, me);
  });
}

/** An admin takes somebody out of the family, or takes back the place that was prepared for them. */
export async function remove(ctx: Ctx, { userId, familyId }: Member, memberId: string): Promise<void> {
  await ctx.db.transaction(async () => {
    await lockFamily(ctx, familyId);
    const me = await ctx.access.membership(userId, familyId);
    ctx.access.require(me, 'family.manage');
    const person = await personIn(ctx, me, memberId);
    if (person.status === 'invited') return takeBackPlace(ctx, familyId, person.id);
    if (person.role === 'owner') throw new AppError('conflict', { text: { key: 'families.onlyHandOver' } });
    await end(ctx, await ctx.access.member(me, person.id), me);
  });
}

async function end(ctx: Ctx, member: Member, by: Member): Promise<void> {
  const reliedOn = await whoReliesOn(ctx, member);
  await ctx.accounts.leave(member, { removed: member.id !== by.id });
  await tellLeft(ctx, member, by, reliedOn);
}

/** Whoever was prepared has not joined, so nothing of them has to stay. Their invitation goes along. */
export async function takeBackPlace(ctx: Ctx, familyId: string, memberId: string): Promise<void> {
  await ctx.db.delete(members).where(and(eq(members.id, memberId), eq(members.status, 'invited')));
  await refreshScreens(ctx, familyId);
}

export async function deleteFamily(ctx: Ctx, { userId, familyId }: Member): Promise<void> {
  await ctx.db.transaction(async () => {
    await lockFamily(ctx, familyId);
    const me = await ctx.access.membership(userId, familyId);
    if (me.role !== 'owner') throw new AppError('forbidden');
    await ctx.accounts.deleteFamily(familyId, userId);
  });
}

export function onLeaving(ctx: Ctx): void {
  ctx.accounts.onLeave(async (member, { gone }) => {
    await endInvitationsBy(ctx, member.id);
    // Who said to be the guardian of a child is kept as long as the child is in the family.
    await ctx.db.update(members).set({ guardianId: null, guardianAt: null }).where(eq(members.id, member.id));
    // Their account is being deleted, and nobody else would say so to the family.
    if (gone) await tellLeft(ctx, member, member, await whoReliesOn(ctx, member));
  });
}
