import { eq } from 'drizzle-orm';
import { needsCare, type Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { families, members } from '../../db/schema/index.ts';
import { endInvitationsBy } from '../invites/ending.ts';
import { lockFamily } from './membership.ts';
import { tellChange, tellRole } from './messages.ts';
import { personIn, refreshPhones, refreshScreens, type Person } from './people.ts';
import { requireMayTurnInto } from './roles.ts';
import type { MemberEdit } from './shapes.ts';

export async function rename(ctx: Ctx, me: Member, name: string): Promise<void> {
  ctx.access.require(me, 'family.manage');
  ctx.access.requireNotSuspended(me);
  await ctx.db.transaction(async (tx) => {
    await tx.update(families).set({ name }).where(eq(families.id, me.familyId));
    await refreshScreens(ctx, me.familyId);
    await refreshPhones(ctx, me.familyId);
  });
}

/**
 * The phone sends real messages in an SOS. Many people who test the app for a shop share one account, so a number that
 * one of them enters would be rung and written to by all the others.
 */
export async function requireMayHaveNumber(ctx: Ctx, userId: string): Promise<void> {
  if (await ctx.accounts.isReview(userId))
    throw new AppError('conflict', { text: { key: 'review.noNumbers' } });
}

/** What is different now. The same again, because the answer was lost, needs no right and no message. */
function differences(person: Person, wanted: MemberEdit): MemberEdit {
  const { phone, ...rest } = wanted;
  const change: MemberEdit = Object.fromEntries(
    Object.entries(rest).filter(([field, value]) => value !== person[field as keyof typeof rest]),
  );
  // Whoever has the same number everywhere has only one, so that it changes everywhere.
  const here = phone === undefined || phone === person.ownPhone ? null : phone;
  const isShown = phone === (person.phone ?? person.ownPhone);
  if (phone !== undefined && !isShown && here !== person.phone) change.phone = here;
  return change;
}

/** The person themselves, or an admin, changes how somebody appears in the family and what they are there. */
export async function changeMember(
  ctx: Ctx,
  { userId, familyId }: Member,
  memberId: string,
  wanted: MemberEdit,
): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    await lockFamily(ctx, familyId);
    const me = await ctx.access.membership(userId, familyId);
    const person = await personIn(ctx, me, memberId);
    const isSelf = me.id === person.id;
    if (!isSelf) ctx.access.require(me, 'family.manage');
    // Their number is where an SOS goes when there is no internet.
    if (wanted.phone !== undefined && !isSelf && person.userId !== null && !needsCare(person)) {
      throw new AppError('forbidden');
    }
    const change = differences(person, wanted);
    if (change.role) requireMayTurnInto(ctx, me, person, change.role);
    if ('displayName' in change || 'relation' in change) ctx.access.requireNotSuspended(me);
    if (Object.keys(change).length === 0) return;
    if (change.phone) await requireMayHaveNumber(ctx, userId);

    await tx.update(members).set(change).where(eq(members.id, person.id));
    if (change.role) {
      if (person.role === 'admin') await endInvitationsBy(ctx, person.id);
      await ctx.markers.set('role', person.id, change.role);
      await tellRole(ctx, me, person.id, change.role);
    }
    if (isSelf && change.phone !== undefined) {
      await ctx.emergencies.ownNumberChanged(userId, { phone: change.phone, familyId });
    }
    if (!isSelf && person.userId !== null) await tellChange(ctx, me, { ...person, ...change }, change);
    await refreshScreens(ctx, familyId, person.id);
    if (person.userId !== null) await refreshPhones(ctx, familyId);
  });
}
