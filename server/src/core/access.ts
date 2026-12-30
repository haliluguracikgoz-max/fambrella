import { and, asc, eq, inArray } from 'drizzle-orm';
import { closeContacts, members, users, type Role } from '../db/schema/index.ts';
import type { Ctx } from './ctx.ts';
import { AppError } from './errors.ts';
import type { Lang } from './i18n.ts';
import type { View } from './sight.ts';

/** An active member, with what we need of the person behind it. */
export interface Member {
  id: string;
  familyId: string;
  userId: string;
  displayName: string;
  relation: string | null;
  role: Role;
  colorIndex: number;
  phone: string | null;
  simpleMode: boolean;
  sharingLockedAt: Date | null;
  joinedAt: Date;
  lang: Lang;
  timezone: string;
  photoId: string | null;
}

/** What a role may do. `*.edit` also asks whose thing it is: everybody may edit their own. */
export type Capability =
  | 'family.manage'
  | 'places.edit'
  | 'contacts.edit'
  | 'meds.edit'
  | 'health.edit'
  | 'safety.edit'
  | 'calendar.edit'
  | 'siren.send';

export interface Access {
  /** The caller's membership. Throws `not_found` when there is none, also when the family does not exist. */
  membership(userId: string, familyId: string): Promise<Member>;
  /** All active memberships of a person. */
  memberships(userId: string): Promise<Member[]>;
  /** Another member of the same family. Throws `not_found`. */
  member(me: Pick<Member, 'familyId'>, memberId: string): Promise<Member>;
  /** Several members of the same family in the given order, without repeats. Throws `not_found` if one is missing. */
  members(me: Pick<Member, 'familyId'>, memberIds: string[]): Promise<Member[]>;
  /** Everybody who is active in the family, in the order they joined. */
  family(familyId: string): Promise<Member[]>;
  can(me: Member, what: Capability, target?: Member): boolean;
  /** Throws `forbidden` when `can` says no. */
  require(me: Member, what: Capability, target?: Member): void;
  /** Who hears first when something is wrong: the chosen people, or the owner, or for the owner the first adult. */
  closeContacts(member: Member): Promise<Member[]>;
  /** What the viewer may see of the other's position. The answer for every feature that says where somebody is. */
  locationView(viewer: Member, subject: Member, at?: Date): Promise<View>;
}

const columns = {
  id: members.id,
  familyId: members.familyId,
  userId: users.id,
  displayName: members.displayName,
  relation: members.relation,
  role: members.role,
  colorIndex: members.colorIndex,
  phone: members.phone,
  simpleMode: members.simpleMode,
  sharingLockedAt: members.sharingLockedAt,
  joinedAt: members.joinedAt,
  lang: users.lang,
  timezone: users.timezone,
  photoId: users.photoId,
};

const isAdmin = (member: Member) => member.role === 'owner' || member.role === 'admin';
const isGrownUp = (member: Member) => isAdmin(member) || member.role === 'adult' || member.role === 'elder';

export function can(me: Member, what: Capability, target?: Member): boolean {
  const own = target?.id === me.id;
  switch (what) {
    case 'family.manage':
      return isAdmin(me);
    case 'places.edit':
      return isAdmin(me) || me.role === 'adult';
    case 'contacts.edit':
    case 'meds.edit':
      return own || isAdmin(me) || me.role === 'caregiver';
    case 'health.edit':
    case 'safety.edit':
      return own || isAdmin(me);
    case 'calendar.edit':
      return true;
    case 'siren.send':
      return !own && (me.role !== 'child' || (target !== undefined && isGrownUp(target)));
  }
}

/** The chosen ones who are still there, otherwise the owner; for the owner the first adult. */
export function pickCloseContacts(member: Member, family: Member[], chosenIds: string[]): Member[] {
  const others = family.filter((other) => other.id !== member.id);
  const chosen = chosenIds.flatMap((id) => others.filter((other) => other.id === id));
  if (chosen.length > 0) return chosen;
  const first =
    others.find((other) => other.role === 'owner') ??
    others.find((other) => other.role === 'admin' || other.role === 'adult') ??
    others.find(isGrownUp);
  return first ? [first] : [];
}

export function createAccess(ctx: Ctx): Access {
  const load = async (...where: Parameters<typeof and>): Promise<Member[]> => {
    const rows = await ctx.db
      .select(columns)
      .from(members)
      .innerJoin(users, eq(users.id, members.userId))
      .where(and(eq(members.status, 'active'), ...where))
      .orderBy(asc(members.joinedAt), asc(members.id));
    return rows.map((row) => ({ ...row, joinedAt: row.joinedAt ?? new Date(0) }));
  };

  const only = (member: Member | undefined): Member => {
    if (!member) throw new AppError('not_found');
    return member;
  };

  const access: Access = {
    membership: async (userId, familyId) =>
      only((await load(eq(members.userId, userId), eq(members.familyId, familyId)))[0]),
    memberships: (userId) => load(eq(members.userId, userId)),
    member: async (me, memberId) =>
      only((await load(eq(members.id, memberId), eq(members.familyId, me.familyId)))[0]),
    async members(me, memberIds) {
      const wanted = [...new Set(memberIds)];
      if (wanted.length === 0) return [];
      const found = await load(inArray(members.id, wanted), eq(members.familyId, me.familyId));
      const byId = new Map(found.map((member) => [member.id, member]));
      return wanted.map((id) => only(byId.get(id)));
    },
    family: (familyId) => load(eq(members.familyId, familyId)),
    can,
    require(me, what, target) {
      if (!can(me, what, target)) throw new AppError('forbidden');
    },
    async closeContacts(member) {
      const chosen = await ctx.db
        .select({ id: closeContacts.contactId })
        .from(closeContacts)
        .where(eq(closeContacts.memberId, member.id))
        .orderBy(asc(closeContacts.position));
      return pickCloseContacts(
        member,
        await access.family(member.familyId),
        chosen.map(({ id }) => id),
      );
    },
    async locationView(viewer, subject, at) {
      return (await ctx.shares.sight(viewer, subject, at)).view;
    },
  };
  return access;
}
