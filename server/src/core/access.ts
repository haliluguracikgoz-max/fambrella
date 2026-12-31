import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import { closeContacts, licences, members, users, type Role } from '../db/schema/index.ts';
import type { Ctx } from './ctx.ts';
import { isCutOff } from './emergencies.ts';
import { AppError } from './errors.ts';
import type { Lang } from './i18n.ts';
import type { View } from './sight.ts';

/** A member with what we need of the person behind it. */
export interface Member {
  id: string;
  familyId: string;
  userId: string;
  displayName: string;
  relation: string | null;
  role: Role;
  colorIndex: number;
  /** The number set in this family, otherwise the person's own. */
  phone: string | null;
  simpleMode: boolean;
  joinedAt: Date;
  /** Left or was removed. Only `everybody` returns such members, and an SOS that is still running. */
  hasLeft: boolean;
  /** We have limited their account, see `ctx.accounts.suspend`. */
  suspended: boolean;
  /** Since when the app is off for them because their licence has ended, see `core/licence.ts`. */
  offSince: Date | null;
  lang: Lang;
  timezone: string;
  photoId: string | null;
}

/**
 * What a role may do, see `docs/FEATURES.md` 21. The second member says whose thing it is: everybody may see and
 * edit their own. Power over somebody else's safety exists only for a child or an elder.
 */
export type Capability =
  /** Invite, remove, change roles, rename the family. */
  | 'family.manage'
  | 'places.edit'
  | 'meds.edit'
  | 'health.see'
  | 'health.edit'
  /** Safety settings and "Koruma durumu". */
  | 'safety.see'
  | 'safety.edit'
  /** Who hears first, and the phone number of the member. */
  | 'contacts.edit'
  /** People outside the family. Whoever may not edit them may not see them either. */
  | 'emergencyContacts.edit'
  /** An event that `target` made. Whoever is involved in it may change it too; the calendar checks that. */
  | 'calendar.edit'
  | 'siren.send';

/** Also somebody who is prepared and has not joined yet. */
type Target = Pick<Member, 'id' | 'role'>;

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
  /** With those who left, who are still the author of a message or the person in a running SOS. */
  everybody(familyId: string): Promise<Member[]>;
  can(me: Member, what: Capability, target?: Target): boolean;
  /** Throws `forbidden` when `can` says no. */
  require(me: Member, what: Capability, target?: Target): void;
  /**
   * Before writing, asking, ringing and inviting. Throws `forbidden` with a sentence that says why. Never before an
   * SOS, an answer or an "İyiyim": a report must not take away anybody's protection.
   */
  requireNotSuspended(me: Pick<Member, 'suspended'>): void;
  /**
   * Whom this member trusts: the chosen people, or the owner, or for the owner the first adult, also when the app of
   * that one is off. Only they see the medicines, hear of a dose, an empty box or a bad day, stand on the health card
   * and may ring a phone that only close contacts may ring. For an alarm see `alarmContacts`.
   */
  closeContacts(member: Member): Promise<Member[]>;
  /**
   * Who hears first of an alarm, of an empty battery and of a phone that cannot be reached: the close contacts. When
   * nobody was chosen and the app of that one is off, the next adult stands in. Nobody has chosen the stand-in, so
   * nothing about health may go there. `family`: among whom to look, when that is not whoever is active now.
   */
  alarmContacts(member: Member, family?: Member[]): Promise<Member[]>;
  /**
   * What the viewer may see of the other's position, now or of an earlier moment. The answer for every feature that
   * says where somebody is or was. For whoever is left out of a silent SOS it is `none` for that time, also later.
   */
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
  phone: sql<string | null>`coalesce(${members.phone}, ${users.phone})`,
  simpleMode: members.simpleMode,
  joinedAt: members.joinedAt,
  hasLeft: sql<boolean>`${members.status} = 'left'`,
  suspended: sql<boolean>`${users.suspendedAt} is not null`,
  offSince: licences.offSince,
  lang: users.lang,
  timezone: users.timezone,
  photoId: users.photoId,
};

export const isAdmin = (member: Pick<Member, 'role'>) => member.role === 'owner' || member.role === 'admin';
/** Who is asked to help when nobody close to a person can be reached. */
export const isCarer = (member: Pick<Member, 'role'>) => isAdmin(member) || member.role === 'caregiver';
/** Others have some power over the safety of a child or an elder, and of nobody else. */
export const needsCare = (member: Pick<Member, 'role'>) => member.role === 'child' || member.role === 'elder';
const isGrownUp = (member: Member) => isAdmin(member) || member.role === 'adult' || member.role === 'elder';

export function can(me: Member, what: Capability, target?: Target): boolean {
  const own = target?.id === me.id;
  const inCare = target !== undefined && needsCare(target);
  switch (what) {
    case 'family.manage':
      return isAdmin(me);
    case 'places.edit':
      return isAdmin(me) || me.role === 'adult';
    case 'meds.edit':
    case 'health.see':
    case 'calendar.edit':
      return own || isAdmin(me) || me.role === 'caregiver';
    case 'health.edit':
    case 'safety.see':
      return own || isAdmin(me);
    case 'safety.edit':
    case 'contacts.edit':
      return own || (isAdmin(me) && inCare);
    case 'emergencyContacts.edit':
      return own || ((isAdmin(me) || me.role === 'caregiver') && inCare);
    case 'siren.send':
      return !own && !(me.role === 'child' && target?.role === 'child');
  }
}

/** The owner, and for the owner the first adult. */
const firstOf = (others: Member[]): Member | undefined =>
  others.find((other) => other.role === 'owner') ??
  others.find((other) => other.role === 'admin' || other.role === 'adult') ??
  others.find(isGrownUp);

/** See `Access`. `chosenIds` in the order of the person; whoever has left does not count any more. */
export function pickContacts(
  member: Member,
  family: Member[],
  chosenIds: string[],
): { close: Member[]; alarm: Member[] } {
  const others = family.filter((other) => other.id !== member.id);
  const chosen = chosenIds.flatMap((id) => others.filter((other) => other.id === id));
  // Whom the person has chosen we do not replace. Everybody else hears it then, see `safety/listeners.ts`.
  if (chosen.length > 0) return { close: chosen, alarm: chosen };
  const first = firstOf(others);
  const standIn = first?.offSince ? firstOf(others.filter((other) => !other.offSince)) : undefined;
  const only = (one: Member | undefined) => (one ? [one] : []);
  return { close: only(first), alarm: only(standIn ?? first) };
}

export function createAccess(ctx: Ctx): Access {
  const select = async (...where: Parameters<typeof and>): Promise<Member[]> => {
    const rows = await ctx.db
      .select(columns)
      .from(members)
      .innerJoin(users, eq(users.id, members.userId))
      .innerJoin(licences, eq(licences.id, users.licenceId))
      .where(and(...where))
      .orderBy(asc(members.joinedAt), asc(members.id));
    return rows.map((row) => ({ ...row, joinedAt: row.joinedAt ?? new Date(0) }));
  };
  const load = (...where: Parameters<typeof and>) => select(eq(members.status, 'active'), ...where);

  const only = (member: Member | undefined): Member => {
    if (!member) throw new AppError('not_found');
    return member;
  };

  const contacts = async (member: Member, among?: Member[]) => {
    const chosen = await ctx.db
      .select({ id: closeContacts.contactId })
      .from(closeContacts)
      .where(eq(closeContacts.memberId, member.id))
      .orderBy(asc(closeContacts.position));
    const family = among ?? (await load(eq(members.familyId, member.familyId)));
    return pickContacts(
      member,
      family,
      chosen.map(({ id }) => id),
    );
  };

  return {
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
    everybody: (familyId) => select(eq(members.familyId, familyId), ne(members.status, 'invited')),
    can,
    require(me, what, target) {
      if (!can(me, what, target)) throw new AppError('forbidden');
    },
    requireNotSuspended({ suspended }) {
      if (suspended) throw new AppError('forbidden', { text: { key: 'common.suspended' } });
    },
    closeContacts: async (member) => (await contacts(member)).close,
    alarmContacts: async (member, family) => (await contacts(member, family)).alarm,
    async locationView(viewer, subject, at = ctx.clock.now()) {
      const { view } = await ctx.shares.sight(viewer, subject, at);
      if (view === 'none' || viewer.userId === subject.userId) return view;
      return isCutOff(await ctx.emergencies.silences(subject.userId), viewer.id, at) ? 'none' : view;
    },
  };
}
