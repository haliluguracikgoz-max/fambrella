import { and, eq, ne } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { families, members, shares, type Role, type ShareMode } from '../../db/schema/index.ts';

const COLORS = 8;

/** The least used colour, so that the first eight people all look different. */
async function freeColor(ctx: Ctx, familyId: string): Promise<number> {
  const rows = await ctx.db
    .select({ color: members.colorIndex })
    .from(members)
    .where(and(eq(members.familyId, familyId), ne(members.status, 'left')));
  const uses = Array.from({ length: COLORS }, (_, color) => rows.filter((row) => row.color === color).length);
  return uses.indexOf(Math.min(...uses));
}

/** How the others share with somebody new: as carefully as they do with the rest, and not at all if they never do. */
async function usualModes(ctx: Ctx, familyId: string): Promise<(memberId: string) => ShareMode> {
  const rows = await ctx.db.select().from(shares).where(eq(shares.familyId, familyId));
  return (memberId) => {
    const modes = rows.filter((row) => row.ownerId === memberId).map((row) => row.mode);
    if (modes.includes('approximate')) return 'approximate';
    return modes.length === 0 || modes.includes('precise') ? 'precise' : 'off';
  };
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
  phone?: string | null;
  /** The row that was prepared with the invitation. */
  preparedId?: string | null;
  /** With whom the new member shares their position, and how. */
  shareWith: 'all' | string[];
  mode: ShareMode;
}

/**
 * Makes a person an active member. The new member chose with whom to share; the others share with them as usual, but
 * with a caregiver only the elders do.
 */
export async function join(ctx: Ctx, joining: Joining): Promise<Member> {
  const { familyId, userId, displayName, role, phone = null, preparedId, shareWith, mode } = joining;
  return ctx.db.transaction(async (tx) => {
    const now = ctx.clock.now();
    // One after the other, so that two people who join at once do not get the same colour.
    await tx.select({ id: families.id }).from(families).where(eq(families.id, familyId)).for('update');
    const others = await ctx.access.family(familyId);
    if (others.some((other) => other.userId === userId)) throw new AppError('conflict');

    const values = { userId, displayName, role, phone, status: 'active' as const, joinedAt: now };
    let memberId: string | undefined;
    if (preparedId) {
      const prepared = and(
        eq(members.id, preparedId),
        eq(members.familyId, familyId),
        eq(members.status, 'invited'),
      );
      const [row] = await tx.update(members).set(values).where(prepared).returning({ id: members.id });
      memberId = row?.id;
    }
    if (!memberId) {
      const colorIndex = await freeColor(ctx, familyId);
      const row = { ...values, familyId, colorIndex, createdAt: now, simpleMode: role === 'elder' };
      const [made] = await tx.insert(members).values(row).returning({ id: members.id });
      memberId = made?.id;
    }
    if (!memberId) throw new Error('No member was stored');

    const id = memberId;
    const usual = await usualModes(ctx, familyId);
    const directions = others.flatMap((other) => {
      const mine = shareWith === 'all' || shareWith.includes(other.id) ? mode : 'off';
      const theirs = role !== 'caregiver' || other.role === 'elder' ? usual(other.id) : 'off';
      return [
        { ownerId: id, viewerId: other.id, familyId, mode: mine, modeSince: now },
        { ownerId: other.id, viewerId: id, familyId, mode: theirs, modeSince: now },
      ];
    });
    if (directions.length > 0) await tx.insert(shares).values(directions);
    await ctx.deviceConfig.touch([userId, ...others.map((other) => other.userId)]);
    await ctx.bus.emit('member.joined', { familyId, memberId: id, userId });
    return ctx.access.membership(userId, familyId);
  });
}

export async function createFamily(
  ctx: Ctx,
  family: { id?: string | undefined; name: string },
  owner: { userId: string; displayName: string; phone: string | null },
): Promise<Member> {
  return ctx.db.transaction(async (tx) => {
    const { id, name } = family;
    const values = {
      ...(id !== undefined && { id }),
      name,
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
    return join(ctx, { familyId: made.id, ...owner, role: 'owner', shareWith: 'all', mode: 'precise' });
  });
}
