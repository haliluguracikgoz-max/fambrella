import { and, desc, eq, isNull, ne } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { families, members, users, type Family, type Role, type ShareMode } from '../../db/schema/index.ts';

const COLORS = 8;

/**
 * Who is in a family and as what is decided one after the other, so that nobody can be removed and become the owner at
 * the same moment. Whatever was read before has to be read again after this.
 */
export async function lockFamily(ctx: Ctx, familyId: string): Promise<Family> {
  const [family] = await ctx.db
    .select()
    .from(families)
    .where(and(eq(families.id, familyId), isNull(families.deletedAt)))
    .for('no key update');
  if (!family) throw new AppError('not_found');
  return family;
}

/** The least used colour, so that the first eight people all look different. */
async function freeColor(ctx: Ctx, familyId: string): Promise<number> {
  const rows = await ctx.db
    .select({ color: members.colorIndex })
    .from(members)
    .where(and(eq(members.familyId, familyId), ne(members.status, 'left')));
  const uses = Array.from({ length: COLORS }, (_, color) => rows.filter((row) => row.color === color).length);
  return uses.indexOf(Math.min(...uses));
}

/** What suits a role until somebody chooses otherwise. */
const usual = (role: Role) => ({ simpleMode: role === 'elder' });

/** Nobody appears in a family without a name, and we never make one up from an address. */
export function nameFrom(...names: (string | null | undefined)[]): string {
  const name = names.find((one) => one);
  if (!name) throw new AppError('invalid_request', { text: { key: 'families.nameFirst' } });
  return name;
}

/** Prepares somebody who was invited by name but has not joined yet. */
export async function prepareMember(
  ctx: Ctx,
  person: { familyId: string; displayName: string; relation: string | null; role: Role },
): Promise<string> {
  const [row] = await ctx.db
    .insert(members)
    .values({
      ...person,
      ...usual(person.role),
      status: 'invited',
      colorIndex: await freeColor(ctx, person.familyId),
      createdAt: ctx.clock.now(),
    })
    .returning({ id: members.id });
  if (!row) throw new Error('No member was stored');
  return row.id;
}

export interface Joining {
  familyId: string;
  userId: string;
  displayName: string;
  role: Role;
  /** The number in this family, if it is another than the person's own. */
  phone?: string | null;
  /** The row that was prepared with the invitation. */
  preparedId?: string | null;
  /** Who said to be the parent or guardian of this child, and when. */
  guardian?: { memberId: string | null; at: Date };
  /** How the new member shares their position with everybody. How the others do is for `ctx.shares.begin`. */
  mode: ShareMode;
}

/** Makes a person an active member. */
export async function join(ctx: Ctx, joining: Joining): Promise<Member> {
  const { familyId, userId, displayName, role, phone = null, preparedId, guardian, mode } = joining;
  return ctx.db.transaction(async (tx) => {
    const now = ctx.clock.now();
    await lockFamily(ctx, familyId);
    const others = await ctx.access.family(familyId);
    if (others.some((other) => other.userId === userId)) throw new AppError('conflict');

    const values = {
      userId,
      displayName,
      role,
      status: 'active' as const,
      joinedAt: now,
      guardianId: guardian?.memberId ?? null,
      guardianAt: guardian?.at ?? null,
    };
    let memberId: string | undefined;
    if (preparedId) {
      const prepared = and(
        eq(members.id, preparedId),
        eq(members.familyId, familyId),
        eq(members.status, 'invited'),
      );
      // The number an admin wrote down is only for somebody who has none of their own.
      const [person] = await tx.select({ phone: users.phone }).from(users).where(eq(users.id, userId));
      const [row] = await tx
        .update(members)
        .set({ ...values, ...(person?.phone && { phone: null }) })
        .where(prepared)
        .returning({ id: members.id });
      memberId = row?.id;
    }
    if (!memberId) {
      const colorIndex = await freeColor(ctx, familyId);
      const row = { ...values, ...usual(role), familyId, colorIndex, phone, createdAt: now };
      const [made] = await tx.insert(members).values(row).returning({ id: members.id });
      memberId = made?.id;
    }
    if (!memberId) throw new Error('No member was stored');

    const me = await ctx.access.membership(userId, familyId);
    await ctx.shares.begin(me, mode);
    await ctx.deviceConfig.touch([userId, ...others.map((other) => other.userId)]);
    await ctx.bus.emit('member.joined', { familyId, memberId, userId });
    return me;
  });
}

/**
 * All we know of somebody's age is the role with which they have joined. Whoever has left a family as a child stays one
 * for us until they join another as an adult. An invitation that waits says nothing: otherwise anybody could keep an
 * adult from founding a family by inviting them as a child.
 */
async function isMinor(ctx: Ctx, userId: string): Promise<boolean> {
  const joined = await ctx.db
    .select({ role: members.role, status: members.status })
    .from(members)
    .where(eq(members.userId, userId))
    .orderBy(desc(members.joinedAt));
  const now = joined.filter(({ status }) => status === 'active');
  return (now.length > 0 ? now : joined.slice(0, 1)).some(({ role }) => role === 'child');
}

/** Adults found families, as the terms say. */
export async function createFamily(
  ctx: Ctx,
  family: { id?: string | undefined; name: string },
  owner: { userId: string; displayName: string; phone?: string | null },
): Promise<Member> {
  return ctx.db.transaction(async (tx) => {
    const { id, name } = family;
    const [person] = await tx.select({ review: users.review }).from(users).where(eq(users.id, owner.userId));
    const values = {
      ...(id !== undefined && { id }),
      name,
      ...person,
      createdBy: owner.userId,
      createdAt: ctx.clock.now(),
    };
    const [made] = await tx
      .insert(families)
      .values(values)
      .onConflictDoNothing()
      .returning({ id: families.id });
    if (!made) {
      // The same request again returns the first result. Somebody else's family does not exist for the caller.
      return ctx.access.membership(owner.userId, id ?? '');
    }
    if (await isMinor(ctx, owner.userId)) {
      throw new AppError('forbidden', { text: { key: 'families.adultsFound' } });
    }
    return join(ctx, { familyId: made.id, ...owner, role: 'owner', mode: 'precise' });
  });
}
