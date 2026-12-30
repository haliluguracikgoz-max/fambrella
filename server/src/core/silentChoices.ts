import { asc, eq, inArray } from 'drizzle-orm';
import { emergencyContacts, members, silentSosChoices, users } from '../db/schema/index.ts';
import type { Member } from './access.ts';
import type { Ctx } from './ctx.ts';
import type { Emergencies } from './emergencies.ts';
import { AppError } from './errors.ts';

export interface Recipient {
  name: string;
  phone: string;
}

/** Who gets the silent SOS of a member. */
export interface SilentChoice {
  to: 'family' | string[];
  contacts: 'all' | string[];
}

/** By the last nine digits, because people type `+90 0555…` too. When in doubt it is the same phone. */
export function samePhone(a: string, b: string): boolean {
  const [x, y] = [a, b].map((phone) => phone.replace(/\D/g, '').slice(-9));
  return x === y;
}

const onceEach = (recipients: Recipient[]) =>
  recipients.filter(({ phone }, index) => recipients.findIndex((other) => other.phone === phone) === index);

const withPhone = (people: Member[]): Recipient[] =>
  people.flatMap(({ displayName, phone }) => (phone ? [{ name: displayName, phone }] : []));

type SilentChoices = Pick<Emergencies, 'choice' | 'choose' | 'smsRecipients'> & {
  /** Whom this person leaves out, in any of their families. */
  leavesOut: (userId: string) => Promise<(other: Member) => boolean>;
};

/** The part of `core/emergencies.ts` that says who is meant to get a silent SOS. */
export function createSilentChoices(ctx: Ctx): SilentChoices {
  /** Chosen, but no longer in the family. They still get the SMS, so nobody can cut the help off by removing them. */
  const goneOf = async ({ familyId }: Member, chosen: string[] | null): Promise<Member[]> =>
    chosen === null
      ? []
      : (await ctx.access.everybody(familyId)).filter((other) => other.hasLeft && chosen.includes(other.id));

  /**
   * The person in all families, with whom they chose. Whoever is left out in one family gets it through no other one
   * either, and no emergency contact with their phone number does.
   */
  const choicesOf = async (userId: string) => {
    // Whoever was removed during an SOS, or whose family was deleted, still needs the help that was there.
    const departed = await ctx.emergencies.departed(userId);
    const mine = [...(await ctx.access.memberships(userId)), ...departed.subjects];
    const ids = mine.map((member) => member.id);
    const choices =
      ids.length === 0
        ? []
        : await ctx.db.select().from(silentSosChoices).where(inArray(silentSosChoices.memberId, ids));
    const contacts =
      ids.length === 0
        ? []
        : await ctx.db
            .select()
            .from(emergencyContacts)
            .where(inArray(emergencyContacts.memberId, ids))
            .orderBy(asc(emergencyContacts.position), asc(emergencyContacts.id));
    const families = [];
    for (const person of mine) {
      const { memberIds = null, contactIds = null } = choices.find((row) => row.memberId === person.id) ?? {};
      const others = [
        ...(await ctx.access.family(person.familyId)).filter((other) => other.id !== person.id),
        ...departed.viewers.filter((other) => other.familyId === person.familyId),
      ];
      families.push({
        others,
        leftOut: memberIds ? others.filter((other) => !memberIds.includes(other.id)) : [],
        gone: await goneOf(person, memberIds),
        contacts: contacts
          .filter((contact) => contact.memberId === person.id)
          .map(({ id, name, phone }) => ({ name, phone, chosen: contactIds?.includes(id) ?? true })),
      });
    }
    const leftOut = new Set(families.flatMap((family) => family.leftOut.map((other) => other.userId)));
    return { families, leftOut };
  };

  /** Every number we know of these people: the one in each of their families and their own. */
  const numbersOf = async (userIds: string[]): Promise<string[]> => {
    if (userIds.length === 0) return [];
    const rows = await ctx.db
      .select({ here: members.phone, own: users.phone })
      .from(users)
      .innerJoin(members, eq(members.userId, users.id))
      .where(inArray(users.id, userIds));
    return rows.flatMap(({ here, own }) => [here, own]).filter((phone) => phone !== null);
  };

  return {
    async leavesOut(userId) {
      const { leftOut } = await choicesOf(userId);
      return (other) => leftOut.has(other.userId);
    },

    async choice(member) {
      const [row] = await ctx.db
        .select()
        .from(silentSosChoices)
        .where(eq(silentSosChoices.memberId, member.id));
      const { memberIds = null, contactIds = null } = row ?? {};
      const gone = await goneOf(member, memberIds);
      return {
        to: memberIds?.filter((id) => !gone.some((one) => one.id === id)) ?? 'family',
        contacts: contactIds ?? 'all',
        gone: gone.map(({ id, displayName }) => ({ id, name: displayName })),
      };
    },

    choose: (member, { to, contacts }) =>
      ctx.db.transaction(async (tx) => {
        const chosen = to === 'family' ? null : await ctx.access.members(member, to);
        const mine = await tx
          .select({ id: emergencyContacts.id })
          .from(emergencyContacts)
          .where(eq(emergencyContacts.memberId, member.id));
        if (contacts !== 'all' && contacts.some((id) => !mine.some((contact) => contact.id === id))) {
          throw new AppError('not_found');
        }
        const memberIds = chosen && chosen.map(({ id }) => id).filter((id) => id !== member.id);
        const contactIds = contacts === 'all' ? null : [...new Set(contacts)];
        // Otherwise a silent SOS would reach nobody, and the person would not know.
        if (memberIds?.length === 0 && (contactIds ?? mine).length === 0) {
          throw new AppError('invalid_request', { text: { key: 'common.nobodyChosen' } });
        }
        const values = { memberIds, contactIds };
        await tx
          .insert(silentSosChoices)
          .values({ memberId: member.id, ...values })
          .onConflictDoUpdate({ target: silentSosChoices.memberId, set: values });
        await ctx.deviceConfig.touch([member.userId]);
      }),

    async smsRecipients(userId) {
      const { families, leftOut } = await choicesOf(userId);
      const others = families.flatMap((family) => family.others);
      const gone = families.flatMap((family) => family.gone);
      const contacts = families.flatMap((family) => family.contacts);
      const plain = ({ name, phone }: Recipient) => ({ name, phone });
      const theirs = await numbersOf([...leftOut]);
      const all = onceEach([...withPhone(others), ...contacts.map(plain)]);
      const meant = onceEach([
        ...withPhone([...others, ...gone].filter((other) => !leftOut.has(other.userId))),
        ...contacts.filter((contact) => contact.chosen).map(plain),
      ]);
      return {
        all,
        silent: meant.filter(({ phone }) => !theirs.some((number) => samePhone(number, phone))),
      };
    },
  };
}
