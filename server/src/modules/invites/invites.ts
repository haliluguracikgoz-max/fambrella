import { and, desc, eq, gt, isNotNull, isNull, or } from 'drizzle-orm';
import { isAdmin, type Member } from '../../core/access.ts';
import { randomCode } from '../../core/crypto.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { plus } from '../../core/time.ts';
import { families, invites, type Family, type InviteRow } from '../../db/schema/index.ts';
import { takeBackPlace } from '../families/leaving.ts';
import { lockFamily, prepareMember } from '../families/membership.ts';
import { personIn, refreshScreens, type Person } from '../families/people.ts';
import { mailInvite } from './mail.ts';
import type { Invite, NewInvite, Preview } from './shapes.ts';

const LIFE = '48h';
/** Without the signs that look like another one: 0 and O, 1, I and L. */
const SIGNS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

const view = (ctx: Ctx, row: InviteRow): Invite => {
  const { id, code, role, memberId, email, expiresAt, usedAt, createdBy } = row;
  const url = `${ctx.env.WEB_URL}/i/${code}`;
  return { id, code, url, role, memberId, email, expiresAt, usedAt, createdBy };
};

/** With whom the family waits for this person. A new invitation takes the place of the old one. */
async function waitingPerson(ctx: Ctx, me: Member, memberId: string): Promise<Person> {
  const person = await personIn(ctx, me, memberId);
  if (person.status !== 'invited') throw new AppError('conflict', { text: { key: 'invites.hasJoined' } });
  return person;
}

/** An admin makes an invitation, and prepares the place of whoever has a name already. */
export async function invite(ctx: Ctx, { userId, familyId }: Member, wanted: NewInvite): Promise<Invite> {
  const { me, row, isNew } = await ctx.db.transaction(async (tx) => {
    const family = await lockFamily(ctx, familyId);
    const me = await ctx.access.membership(userId, familyId);
    ctx.access.require(me, 'family.manage');
    ctx.access.requireNotSuspended(me);
    if (family.review) throw new AppError('forbidden', { text: { key: 'invites.notInReview' } });

    const { id, memberId, name, relation = null, email = null, guardian = false } = wanted;
    const [before] = id ? await tx.select().from(invites).where(eq(invites.id, id)) : [];
    if (before && before.familyId !== familyId) throw new AppError('not_found');
    if (before) return { me, row: before, isNew: false };

    const person = memberId ? await waitingPerson(ctx, me, memberId) : null;
    const role = person?.role ?? wanted.role;
    if (!role) throw new AppError('invalid_request');
    if (role === 'child' && !guardian) {
      throw new AppError('invalid_request', { text: { key: 'invites.guardian' } });
    }
    if (person) {
      const unused = and(eq(invites.memberId, person.id), isNull(invites.usedAt));
      await tx.delete(invites).where(unused);
    }
    const prepared = name && !person ? { familyId, displayName: name, relation, role } : null;
    const place = person?.id ?? (prepared && (await prepareMember(ctx, prepared)));
    const now = ctx.clock.now();
    const values = {
      ...(id !== undefined && { id }),
      familyId,
      role,
      memberId: place,
      email,
      createdBy: me.id,
      createdAt: now,
      expiresAt: plus(now, LIFE),
    };
    const row = await insert(ctx, values);
    await refreshScreens(ctx, familyId);
    return { me, row, isNew: true };
  });
  const made = view(ctx, row);
  if (row.email && !row.mailedAt) {
    try {
      await mailInvite(ctx, me, { ...made, email: row.email });
    } catch (error) {
      // They pressed "send", so without the mail nothing has happened.
      if (isNew) await takeBack(ctx, row, { keepPlace: wanted.memberId !== undefined });
      throw error;
    }
    await ctx.db.update(invites).set({ mailedAt: ctx.clock.now() }).where(eq(invites.id, row.id));
  }
  return made;
}

async function insert(ctx: Ctx, values: Omit<typeof invites.$inferInsert, 'code'>): Promise<InviteRow> {
  for (;;) {
    const [row] = await ctx.db
      .insert(invites)
      .values({ ...values, code: randomCode(SIGNS, 6) })
      .onConflictDoNothing({ target: invites.code })
      .returning();
    if (row) return row;
  }
}

/** Those nobody has used. One that has run out stays as long as somebody prepared waits for a new one. */
export async function invitationsOf(ctx: Ctx, me: Member): Promise<Invite[]> {
  ctx.access.require(me, 'family.manage');
  const isOpen = or(gt(invites.expiresAt, ctx.clock.now()), isNotNull(invites.memberId));
  const rows = await ctx.db
    .select()
    .from(invites)
    .where(and(eq(invites.familyId, me.familyId), isNull(invites.usedAt), isOpen))
    .orderBy(desc(invites.createdAt), desc(invites.id));
  return rows.map((row) => view(ctx, row));
}

export async function withdraw(ctx: Ctx, { userId, familyId }: Member, id: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    await lockFamily(ctx, familyId);
    const me = await ctx.access.membership(userId, familyId);
    ctx.access.require(me, 'family.manage');
    const here = and(eq(invites.id, id), eq(invites.familyId, familyId));
    const [row] = await tx.select().from(invites).where(here);
    if (!row) throw new AppError('not_found');
    // They want to keep somebody out who is in already, so they have to know.
    if (row.usedAt) throw new AppError('conflict', { text: { key: 'invites.hasJoined' } });
    await takeBack(ctx, row, { keepPlace: false });
  });
}

async function takeBack(ctx: Ctx, row: InviteRow, { keepPlace }: { keepPlace: boolean }): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    await tx.delete(invites).where(and(eq(invites.id, row.id), isNull(invites.usedAt)));
    if (row.memberId && !keepPlace) await takeBackPlace(ctx, row.familyId, row.memberId);
    else await refreshScreens(ctx, row.familyId);
  });
}

export interface OpenInvite {
  invite: InviteRow;
  family: Family;
  /** Who made it, and may still invite. */
  by: Member;
}

/** What a code opens at this moment. Nobody learns why it opens nothing. */
export async function openInvite(ctx: Ctx, code: string): Promise<OpenInvite | null> {
  const isOpen = and(isNull(invites.usedAt), gt(invites.expiresAt, ctx.clock.now()));
  const [found] = await ctx.db
    .select({ invite: invites, family: families })
    .from(invites)
    .innerJoin(families, eq(families.id, invites.familyId))
    .where(and(eq(invites.code, code), isOpen, isNull(families.deletedAt), eq(families.review, false)));
  if (!found) return null;
  const here = await ctx.access.family(found.family.id);
  const by = here.find((member) => member.id === found.invite.createdBy);
  return by && isAdmin(by) && !by.suspended ? { ...found, by } : null;
}

/** For the page of the invitation, which anybody can open who has the code. */
export async function preview(ctx: Ctx, code: string): Promise<Preview> {
  const open = await openInvite(ctx, code);
  if (!open) return { valid: false };
  const { invite, family, by } = open;
  const person = invite.memberId && (await personIn(ctx, by, invite.memberId));
  return {
    valid: true,
    familyName: family.name,
    inviterName: by.displayName,
    role: invite.role,
    memberName: person ? person.displayName : null,
  };
}
