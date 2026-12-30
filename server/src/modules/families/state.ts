import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import { z } from 'zod';
import { pickCloseContacts, type Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { Presence } from '../../core/presence.ts';
import { Avatar, Id, Time } from '../../core/shapes.ts';
import { closeContacts, families, members, PLANS, ROLES, users } from '../../db/schema/index.ts';

export const MemberView = z.object({
  id: Id,
  userId: Id.nullable(),
  status: z.enum(['active', 'invited']),
  displayName: z.string(),
  relation: z.string().nullable(),
  role: z.enum(ROLES),
  colorIndex: z.number().int(),
  phone: z.string().nullable(),
  avatar: Avatar,
  simpleMode: z.boolean(),
  sharingLocked: z.boolean(),
  sharingLockedBy: Id.nullable(),
  /** Who really hears first, also when nobody was chosen. */
  closeContactIds: z.array(Id),
  joinedAt: Time.nullable(),
  presence: Presence.nullable(),
});
export type MemberView = z.output<typeof MemberView>;

export const FamilyState = z.object({
  family: z.object({ id: Id, name: z.string(), plan: z.enum(PLANS), planUntil: Time.nullable() }),
  me: Id,
  members: z.array(MemberView),
});
export type FamilyState = z.output<typeof FamilyState>;

/** The family as one of its members sees it. */
export async function familyState(ctx: Ctx, me: Member): Promise<FamilyState> {
  const [family] = await ctx.db.select().from(families).where(eq(families.id, me.familyId));
  if (!family) throw new AppError('not_found');
  const { plan, until } = await ctx.plan.of(me.familyId);
  return {
    family: { id: family.id, name: family.name, plan, planUntil: until },
    me: me.id,
    members: await memberViews(ctx, me),
  };
}

export async function memberView(ctx: Ctx, me: Member, memberId: string): Promise<MemberView> {
  const view = (await memberViews(ctx, me)).find((member) => member.id === memberId);
  if (!view) throw new AppError('not_found');
  return view;
}

async function memberViews(ctx: Ctx, me: Member): Promise<MemberView[]> {
  const rows = await ctx.db
    .select({ member: members, photoId: users.photoId })
    .from(members)
    .leftJoin(users, eq(users.id, members.userId))
    .where(and(eq(members.familyId, me.familyId), ne(members.status, 'left')))
    .orderBy(asc(members.joinedAt), asc(members.createdAt), asc(members.id));
  const active = await ctx.access.family(me.familyId);
  const presences = await ctx.presence.of(me, active);
  const chosen = await ctx.db
    .select()
    .from(closeContacts)
    .where(
      inArray(
        closeContacts.memberId,
        active.map((member) => member.id),
      ),
    )
    .orderBy(asc(closeContacts.position));

  return rows.map(({ member, photoId }) => {
    const person = active.find((other) => other.id === member.id);
    const chosenIds = chosen.filter((row) => row.memberId === member.id).map((row) => row.contactId);
    return {
      ...member,
      status: person ? 'active' : 'invited',
      avatar: { photoUrl: ctx.media.photoUrl(photoId) },
      sharingLocked: member.sharingLockedAt !== null,
      closeContactIds: person
        ? pickCloseContacts(person, active, chosenIds).map((contact) => contact.id)
        : [],
      presence: presences.get(member.id) ?? null,
    };
  });
}
