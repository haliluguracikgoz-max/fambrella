import { eq } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import type { TextKey } from '../../core/i18n.ts';
import { members, type Role } from '../../db/schema/index.ts';
import { lockFamily } from './membership.ts';
import { tellHeir, tellNewOwner, tellRole } from './messages.ts';
import { personIn, refreshPhones, refreshScreens, type Person } from './people.ts';

const conflict = (key: TextKey) => new AppError('conflict', { text: { key } });

/**
 * *Child* and *elder* give others power over a person. So nobody is turned into one: the person chooses it, as an
 * adult, or reads what it means before they join. The owner changes only by handing over.
 */
export function requireMayTurnInto(ctx: Ctx, me: Member, person: Person, role: Role): void {
  const isSelf = me.id === person.id;
  const intoCare = role === 'child' || role === 'elder';
  const backToAdult = isSelf && person.role === 'elder' && role === 'adult';
  if (!isSelf || (!intoCare && !backToAdult)) ctx.access.require(me, 'family.manage');
  if (person.role === 'owner' || role === 'owner') throw conflict('families.onlyHandOver');
  if (person.status === 'invited') throw conflict('families.roleOfInvite');
  if (intoCare && (!isSelf || person.role !== 'adult')) throw conflict('families.onlyThemselves');
}

const MAY_OWN: Role[] = ['admin', 'adult', 'elder'];

/** Who takes over when the owner cannot choose: an admin before all others, and of two the one who came first. */
export function heirOf<M extends Pick<Member, 'role' | 'joinedAt'>>(family: M[]): M | undefined {
  const inOrder = family.toSorted((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime());
  return MAY_OWN.map((role) => inOrder.find((member) => member.role === role)).find(Boolean);
}

/**
 * The family gets another owner, and the one who had it stays as an admin. `isChosen` is false when it is not the owner
 * who hands it over, because their account ends without them, see `closeAccount`.
 */
export async function handOver(
  ctx: Ctx,
  { userId, familyId }: Member,
  memberId: string,
  { isChosen = true }: { isChosen?: boolean } = {},
): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    await lockFamily(ctx, familyId);
    const me = await ctx.access.membership(userId, familyId);
    const heir = await personIn(ctx, me, memberId);
    // The answer was lost, and they ask again as the admin they are now.
    if (heir.role === 'owner' && ctx.access.can(me, 'family.manage')) return;
    if (me.role !== 'owner') throw new AppError('forbidden');
    if (heir.status !== 'active' || !MAY_OWN.includes(heir.role)) throw conflict('families.cannotOwn');
    // In this order, because there is never more than one owner.
    await tx.update(members).set({ role: 'admin' }).where(eq(members.id, me.id));
    await tx.update(members).set({ role: 'owner' }).where(eq(members.id, heir.id));
    await ctx.markers.set('role', me.id, 'admin');
    await ctx.markers.set('role', heir.id, 'owner');
    await tellRole(ctx, me, heir.id, 'owner');
    if (isChosen) await tellNewOwner(ctx, me, heir.id);
    else await tellHeir(ctx, await ctx.access.member(me, heir.id));
    await refreshScreens(ctx, familyId);
    await refreshPhones(ctx, familyId);
  });
}
