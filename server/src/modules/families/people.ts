import { and, eq, ne } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { members, users } from '../../db/schema/index.ts';

/** Somebody in the family, or somebody who is prepared and has not joined yet: then `userId` is null. */
export type Person = typeof members.$inferSelect & {
  /** The number they gave themselves. `phone` is the one of this family, and only if it is another. */
  ownPhone: string | null;
};

export async function personIn(
  ctx: Ctx,
  { familyId }: Pick<Member, 'familyId'>,
  memberId: string,
): Promise<Person> {
  const [found] = await ctx.db
    .select({ person: members, ownPhone: users.phone })
    .from(members)
    .leftJoin(users, eq(users.id, members.userId))
    .where(and(eq(members.id, memberId), eq(members.familyId, familyId), ne(members.status, 'left')));
  if (!found) throw new AppError('not_found');
  return { ...found.person, ownPhone: found.ownPhone };
}

/** Open apps load the family again, or one person of it. */
export async function refreshScreens(ctx: Ctx, familyId: string, memberId?: string): Promise<void> {
  const family = await ctx.access.family(familyId);
  ctx.ws.toMembers(
    family.map((member) => member.id),
    memberId === undefined
      ? { type: 'family.changed', familyId, data: {} }
      : { type: 'member.changed', familyId, data: { memberId } },
  );
}

/** Every phone carries names, numbers and who hears first, for the time without internet. */
export async function refreshPhones(ctx: Ctx, familyId: string): Promise<void> {
  const family = await ctx.access.family(familyId);
  await ctx.deviceConfig.touch(family.map((member) => member.userId));
}

/** Something about a person is different in all their families: the name, the number or the photo. */
export async function refreshEverywhere(ctx: Ctx, userId: string): Promise<void> {
  for (const { familyId, id } of await ctx.access.memberships(userId)) {
    await refreshScreens(ctx, familyId, id);
    await refreshPhones(ctx, familyId);
  }
}

/** A name or a photo that others see is a way of writing to them too. */
export async function requireMayShow(ctx: Ctx, userId: string): Promise<void> {
  for (const member of await ctx.access.memberships(userId)) ctx.access.requireNotSuspended(member);
}
