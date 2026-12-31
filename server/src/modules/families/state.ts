import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import { z } from 'zod';
import { pickContacts, type Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { Presence } from '../../core/presence.ts';
import { Avatar, Id, Time } from '../../core/shapes.ts';
import { closeContacts, families, members, ROLES, users } from '../../db/schema/index.ts';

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
  /** The chosen ones, or whoever it is when nobody was chosen: they see the medicines and hear about health. */
  closeContactIds: z.array(Id),
  /** Who hears an alarm first. Somebody else only when nobody was chosen and the app of that one is off. */
  alarmContactIds: z.array(Id),
  joinedAt: Time.nullable(),
  /** Null for somebody who has not joined yet, and of the others when one's own licence has ended. */
  presence: Presence.nullable(),
});
export type MemberView = z.output<typeof MemberView>;

export const FamilyState = z.object({
  family: z.object({ id: Id, name: z.string() }),
  me: Id,
  members: z.array(MemberView),
});
export type FamilyState = z.output<typeof FamilyState>;

/** The family as one of its members sees it. */
export async function familyState(ctx: Ctx, me: Member): Promise<FamilyState> {
  const [family] = await ctx.db.select().from(families).where(eq(families.id, me.familyId));
  if (!family) throw new AppError('not_found');
  return {
    family: { id: family.id, name: family.name },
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
  const { state } = await ctx.licence.of(me.userId);
  const presences = await ctx.presence.of(me, state === 'ended' ? [me] : active);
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
    const contacts = person && pickContacts(person, active, chosenIds);
    const idsOf = (people: Member[] = []) => people.map((contact) => contact.id);
    return {
      ...member,
      status: person ? 'active' : 'invited',
      phone: person ? person.phone : member.phone,
      avatar: { photoUrl: ctx.media.photoUrl(photoId) },
      closeContactIds: idsOf(contacts?.close),
      alarmContactIds: idsOf(contacts?.alarm),
      presence: presences.get(member.id) ?? null,
    };
  });
}
