import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, notInArray, sql, type SQLWrapper } from 'drizzle-orm';
import {
  devices,
  emergencies,
  emergencyContacts,
  members,
  silentSosChoices,
  silentSosLeftOut,
  users,
  type ChosenContact,
  type ChosenPerson,
  type SilentSosChoice,
} from '../db/schema/index.ts';
import type { Member } from './access.ts';
import { askedBy, type Asking } from './asking.ts';
import type { Ctx } from './ctx.ts';
import { AppError } from './errors.ts';
import { plus } from './time.ts';

/** What the person has done with their emergency contacts, by id. */
interface ContactNews {
  /** New ones, and those with another number. */
  changed: string[];
  removed: string[];
}

declare module './jobs.ts' {
  interface JobPayload {
    'silent.contacts': Asking & ContactNews & { memberId: string };
  }
}

export interface Recipient {
  name: string;
  phone: string;
}

/** Somebody outside the family who may be called and gets the SOS by SMS. */
export interface Contact extends Recipient {
  id: string;
  relation: string | null;
}

/** Who gets the silent SOS of a member. */
export interface SilentChoice {
  to: 'family' | string[];
  contacts: 'all' | string[];
  /** Contacts whom the person wants although they have a phone number of somebody who is left out. */
  sameNumber?: string[];
}
export type CurrentChoice = Required<SilentChoice> & {
  /** Chosen people and contacts who are no longer there. They still get the SMS. */
  gone: { name: string }[];
};

/**
 * Who is meant to get a silent SOS. As soon as the person leaves somebody out, people, contacts and numbers count as
 * they were at that moment, in all families of the person, and only the person changes them: whoever is left out may
 * be the one who manages the family. See "Silent SOS" in `docs/api/features.md`.
 *
 * Whoever can read the mails of the person can sign in as them. So a device that was signed in on just now neither shows
 * nor changes any of this, and says so in the same words to everybody, before it has looked whether there is a choice.
 */
export interface SilentChoices {
  /** When the choice opens on this device. Null: it is open. */
  opensAt(device: Asking): Promise<Date | null>;
  choice(member: Member): Promise<CurrentChoice>;
  choose(member: Member, choice: SilentChoice): Promise<void>;
  /**
   * After an old database was put back: none of these gets a silent SOS of this person, whoever they are. User ids and
   * ids of emergency contacts. Whoever comes later does not get it either, because one of them may be somebody whom
   * this database does not know.
   */
  leaveOut(userId: string, ids: string[]): Promise<void>;
  /**
   * Every phone number the SMS goes to, once each: family first, then the contacts. `evenLeft`: also of a family which
   * the person had to leave during the SOS that is running. On another device than the one that called this would tell
   * of the SOS.
   */
  smsRecipients(
    userId: string,
    options: { evenLeft: boolean },
  ): Promise<{ all: Recipient[]; silent: Recipient[] }>;

  contacts(person: Member): Promise<Contact[]>;
  /** Replaces the emergency contacts, in this order. The app makes the ids. Whether `by` may do it is for the caller. */
  setContacts(person: Member, contacts: Contact[], by: Member): Promise<void>;
  /**
   * Somebody has changed their own phone number, in one family or for all, so whoever chose them means the new one.
   * Not to be called when anybody else has changed it.
   */
  ownNumberChanged(userId: string, change: { phone: string | null; familyId?: string }): Promise<void>;
}

/** Long enough for the person to notice the sign-in: on their other devices, on the home screen or in their mail. */
const NEW_FOR = '7d';
/** The first sign-in makes the account, and nobody else can be meant yet. */
const WITH_THE_ACCOUNT = '1m';

/** By the last nine digits, because people type `+90 0555…` too. When in doubt it is the same phone. */
export function samePhone(a: string, b: string): boolean {
  const [x, y] = [a, b].map((phone) => phone.replace(/\D/g, '').slice(-9));
  return x === y;
}
const hasPhone = (numbers: string[], phone: string) => numbers.some((number) => samePhone(number, phone));

const onceEach = (recipients: Recipient[]) =>
  recipients.filter(
    ({ phone }, index) => recipients.findIndex((other) => samePhone(other.phone, phone)) === index,
  );
const withPhone = (people: { name: string; phone: string | null }[]): Recipient[] =>
  people.flatMap(({ name, phone }) => (phone === null ? [] : [{ name, phone }]));

const find = <T extends { id: string }>(some: T[], { id }: { id: string }) =>
  some.find((one) => one.id === id);
const findPerson = <T extends { userId: string }>(some: T[], { userId }: { userId: string }) =>
  some.find((one) => one.userId === userId);
const toPerson = ({ userId, displayName, phone }: Member): ChosenPerson => ({
  userId,
  name: displayName,
  phone,
});
const toContact = ({ id, name, phone }: Contact): ChosenContact => ({ id, name, phone });

/** One family of the person. */
interface Place {
  person: Member;
  /** Everybody else who is in it. */
  here: Member[];
  /** Removed while an SOS that is still open was theirs. */
  departed: Member[];
  /** The emergency contacts as they are now. */
  contacts: Contact[];
  choice: SilentSosChoice | undefined;
}
interface Picture {
  places: Place[];
  /** User ids of those the person has left out, also of somebody who is in none of these families any more. */
  marked: Set<string>;
}
/** What the person has just said about one family. */
interface Page {
  memberId: string;
  people: Member[];
  toFamily: boolean;
  contacts: SilentChoice['contacts'];
  sameNumber: string[];
}

const peopleIn = ({ here, departed, choice }: Place, marked: Set<string>): ChosenPerson[] =>
  choice?.people ?? [...here, ...departed].map(toPerson).filter(({ userId }) => !marked.has(userId));
/** Chosen, and no longer in the family. Nobody can cut the help off by removing them. */
const goneFrom = ({ here, choice }: Place): ChosenPerson[] =>
  (choice?.people ?? []).filter((one) => one.phone !== null && !findPerson(here, one));
const contactsIn = ({ contacts, choice }: Place): ChosenContact[] => {
  if (choice?.people) return choice.contacts;
  return contacts.filter((one) => !choice || choice.allContacts || find(choice.contacts, one)).map(toContact);
};

export function createSilentChoices(ctx: Ctx): SilentChoices & {
  /** Whom this person leaves out, in any of their families. */
  leavesOut: (userId: string) => Promise<(other: Member) => boolean>;
  /** The person has joined a family. If they leave somebody out, whoever is there now is meant, and nobody later. */
  settleIn: (person: Member) => Promise<void>;
} {
  /** Choices are rare, and one can touch what another has just read. */
  const oneByOne = () =>
    ctx.db.execute(sql`select pg_advisory_xact_lock(hashtextextended('silent choices', 0))`);

  const contactsOf = (memberIds: string[]) =>
    ctx.db
      .select()
      .from(emergencyContacts)
      .where(inArray(emergencyContacts.memberId, memberIds))
      .orderBy(asc(emergencyContacts.position), asc(emergencyContacts.id));

  const read = async (userId: string, { evenLeft } = { evenLeft: true }): Promise<Picture> => {
    // Whoever was removed during an SOS, or whose family was deleted, still needs the help that was there.
    const departed = evenLeft ? await ctx.emergencies.departed(userId) : { subjects: [], viewers: [] };
    const mine = [...(await ctx.access.memberships(userId)), ...departed.subjects];
    const ids = mine.map((member) => member.id);
    const choices = await ctx.db
      .select()
      .from(silentSosChoices)
      .where(inArray(silentSosChoices.memberId, ids));
    const contacts = await contactsOf(ids);
    const marks = await ctx.db.select().from(silentSosLeftOut).where(eq(silentSosLeftOut.userId, userId));
    const places: Place[] = [];
    for (const person of mine) {
      const { id, familyId } = person;
      places.push({
        person,
        here: (await ctx.access.family(familyId)).filter((other) => other.userId !== userId),
        departed: departed.viewers.filter((other) => other.familyId === familyId),
        contacts: contacts.filter((contact) => contact.memberId === id),
        choice: choices.find((choice) => choice.memberId === id),
      });
    }
    return { places, marked: new Set(marks.map((mark) => mark.otherId)) };
  };
  const placeOf = ({ places }: Picture, member: Member): Place => {
    const place = places.find(({ person }) => person.id === member.id);
    if (!place) throw new AppError('not_found');
    return place;
  };
  /** Whoever is meant in one family gets it in all of them. */
  const receivers = ({ places, marked }: Picture): Set<string> =>
    new Set(places.flatMap((place) => peopleIn(place, marked)).map(({ userId }) => userId));

  /** Every number we know of these people: the one in each of their families and their own. */
  const numbersOf = async (userIds: Iterable<string>): Promise<string[]> => {
    const rows = await ctx.db
      .select({ here: members.phone, own: users.phone })
      .from(users)
      .leftJoin(members, eq(members.userId, users.id))
      .where(inArray(users.id, [...userIds]));
    return rows.flatMap(({ here, own }) => [here, own]).filter((phone) => phone !== null);
  };

  const save = async (memberId: string, choice: Omit<SilentSosChoice, 'memberId'>) => {
    await ctx.db
      .insert(silentSosChoices)
      .values({ memberId, ...choice })
      .onConflictDoUpdate({ target: silentSosChoices.memberId, set: choice });
  };

  /**
   * Stores for every family whom a silent SOS reaches there. What was stored before stays, without whoever is left out
   * from now on and their numbers.
   */
  const freeze = async (places: Place[], before: Set<string>, marked: Set<string>, page?: Page) => {
    const all = await numbersOf(marked);
    const added = await numbersOf([...marked].filter((id) => !before.has(id)));
    for (const place of places) {
      const { person, here, contacts, choice } = place;
      const says = page?.memberId === person.id ? page : null;
      const stored = choice?.people ? { people: choice.people, contacts: choice.contacts } : null;
      const people = says ? says.people.map(toPerson) : (stored?.people ?? here.map(toPerson));
      const listed = contacts
        .filter(({ id }) => says?.contacts === 'all' || says?.contacts.includes(id))
        .map((contact) => find(stored?.contacts ?? [], contact) ?? toContact(contact));
      await save(person.id, {
        toFamily: says?.toFamily ?? choice?.toFamily ?? true,
        people: people
          .filter(({ userId }) => !marked.has(userId))
          .map((one) => {
            const known = findPerson(stored?.people ?? [], one);
            const { phone } = known ?? one;
            return { ...one, phone: phone && hasPhone(known ? added : all, phone) ? null : phone };
          }),
        allContacts: says ? says.contacts === 'all' : (choice?.allContacts ?? true),
        contacts: says
          ? listed.filter(({ id, phone }) => !hasPhone(all, phone) || says.sameNumber.includes(id))
          : contactsIn(place).filter(({ phone }) => !hasPhone(stored ? added : all, phone)),
      });
    }
  };

  /** Nobody is left out any more: people and numbers count as they are, and of the contacts whom the person chose. */
  const loosen = async (places: Place[], page: Page) => {
    for (const { person, contacts, choice } of places) {
      const says = page.memberId === person.id ? page.contacts : null;
      if (says ? says === 'all' : (choice?.allContacts ?? true)) {
        await ctx.db.delete(silentSosChoices).where(eq(silentSosChoices.memberId, person.id));
        continue;
      }
      const chosen = says ? contacts.filter(({ id }) => says.includes(id)).map(toContact) : choice?.contacts;
      await save(person.id, { toFamily: true, people: null, allContacts: false, contacts: chosen ?? [] });
    }
  };

  /** The person has changed these contacts themselves, so what is stored for their silent SOS follows. */
  const follow = async (person: Member, { changed, removed }: ContactNews): Promise<void> => {
    const picture = await read(person.userId);
    const { choice, contacts: now } = placeOf(picture, person);
    if (!choice?.people) return;
    const theirs = await numbersOf(picture.marked);
    const listed = now.flatMap((contact): ChosenContact[] => {
      const stored = find(choice.contacts, contact);
      if (!changed.includes(contact.id)) return stored ? [{ ...stored, name: contact.name }] : [];
      return (stored || choice.allContacts) && !hasPhone(theirs, contact.phone) ? [toContact(contact)] : [];
    });
    // Somebody else had deleted these. They stay until the person chooses anew.
    const gone = choice.contacts.filter((one) => !removed.includes(one.id) && !find(now, one));
    await save(person.id, { ...choice, contacts: [...listed, ...gone] });
  };

  const opensAt = async ({ userId, deviceId }: Asking): Promise<Date | null> => {
    const [device] = await ctx.db
      .select({ signedInAt: devices.signedInAt, accountAt: users.createdAt })
      .from(devices)
      .innerJoin(users, eq(users.id, devices.userId))
      .where(and(eq(devices.id, deviceId), eq(devices.userId, userId)));
    if (!device || device.signedInAt <= plus(device.accountAt, WITH_THE_ACCOUNT)) return null;
    const at = plus(device.signedInAt, NEW_FOR);
    // Whoever tries the app for a shop is new on every phone, and has to see everything.
    return at <= ctx.clock.now() || (await ctx.accounts.isReview(userId)) ? null : at;
  };
  const mustBeOpen = async (): Promise<void> => {
    const device = askedBy();
    const at = device && (await opensAt(device));
    if (!at) return;
    const text = { key: 'common.silentLater', params: { time: { dateTime: at } } } as const;
    throw new AppError('forbidden', { text, details: { from: at.toISOString() } });
  };

  /** What was changed on a new device counts once it is open there, if the person has not signed it out by then. */
  const followFrom = async (device: Asking, person: Member, news: ContactNews): Promise<void> => {
    const runAt = await opensAt(device);
    if (!runAt) return follow(person, news);
    const payload = { ...device, memberId: person.id, ...news };
    await ctx.jobs.schedule({
      key: `silent:contacts:${randomUUID()}`,
      kind: 'silent.contacts',
      runAt,
      payload,
    });
  };
  ctx.jobs.handle('silent.contacts', async ({ userId, deviceId, memberId, ...news }) => {
    await oneByOne();
    const isSignedIn = (await ctx.phones.all(userId)).some(({ device }) => device.id === deviceId);
    const person = (await ctx.access.memberships(userId)).find(({ id }) => id === memberId);
    if (!isSignedIn || !person) return;
    await followFrom({ userId, deviceId }, person, news);
    await ctx.deviceConfig.touch([userId]);
  });

  /** Changes what others have stored about somebody. */
  const rewrite = async (
    userId: string,
    how: (one: ChosenPerson) => ChosenPerson[],
    familyId?: string,
  ): Promise<void> => {
    const isAmong = sql`${silentSosChoices.people} @> ${JSON.stringify([{ userId }])}::jsonb`;
    const rows = await ctx.db
      .select({ choice: silentSosChoices, chooserId: members.userId })
      .from(silentSosChoices)
      .innerJoin(members, eq(members.id, silentSosChoices.memberId))
      .where(and(isAmong, familyId === undefined ? undefined : eq(members.familyId, familyId)));
    for (const { choice, chooserId } of rows) {
      const people = (choice.people ?? []).flatMap((one) => (one.userId === userId ? how(one) : [one]));
      await save(choice.memberId, { ...choice, people });
      if (chooserId) await ctx.deviceConfig.touch([chooserId]);
    }
  };

  const forgetWhoeverLeft = async () => {
    const isOver = (memberId: SQLWrapper) => sql`
      exists (select 1 from ${members} m where m.id = ${memberId} and m.status = 'left')
      and not exists (select 1 from ${emergencies} e where e.member_id = ${memberId} and e.ended_at is null)`;
    await ctx.db.delete(silentSosChoices).where(isOver(silentSosChoices.memberId));
    await ctx.db.delete(emergencyContacts).where(isOver(emergencyContacts.memberId));
  };
  ctx.accounts.onLeave(forgetWhoeverLeft);
  ctx.cleanup.add('emergency contacts', forgetWhoeverLeft);
  ctx.privacy.onDelete('silent choices', async (userId) => {
    await oneByOne();
    await rewrite(userId, () => []);
  });

  return {
    async leavesOut(userId) {
      const meant = receivers(await read(userId));
      return (other) => !meant.has(other.userId);
    },

    settleIn: (person) =>
      ctx.db.transaction(async () => {
        await oneByOne();
        const { places, marked } = await read(person.userId);
        const isLimited = marked.size > 0 || places.some(({ choice }) => choice?.people);
        if (isLimited) await freeze(places, marked, marked);
      }),

    opensAt,

    async choice(member) {
      await mustBeOpen();
      const picture = await read(member.userId);
      const place = placeOf(picture, member);
      const { here, contacts, choice } = place;
      const meant = receivers(picture);
      const getIt = here.filter((other) => meant.has(other.userId));
      const isAll = getIt.length === here.length && choice?.toFamily !== false;
      const on = contactsIn(place);
      const theirs = await numbersOf(picture.marked);
      const isTheirs = (contact: Contact) => hasPhone(theirs, (find(on, contact) ?? contact).phone);
      const gone = [...goneFrom(place), ...on.filter((one) => !find(contacts, one))];
      return {
        to: isAll ? 'family' : getIt.map(({ id }) => id),
        contacts:
          choice && (choice.people || !choice.allContacts)
            ? contacts.filter((contact) => find(on, contact)).map(({ id }) => id)
            : 'all',
        sameNumber: contacts.filter(isTheirs).map(({ id }) => id),
        gone: gone.map(({ name }) => ({ name })),
      };
    },

    choose: (member, { to, contacts, sameNumber = [] }) =>
      ctx.db.transaction(async (tx) => {
        await mustBeOpen();
        await oneByOne();
        const { id: memberId, userId } = member;
        const before = await read(userId);
        const { here, contacts: listed } = placeOf(before, member);
        if (contacts !== 'all' && contacts.some((id) => !find(listed, { id })))
          throw new AppError('not_found');
        const asked = to === 'family' ? here : await ctx.access.members(member, to);
        const people = asked.filter(({ id }) => id !== memberId);

        const marked = new Set(before.marked);
        for (const other of here) {
          if (findPerson(people, other)) marked.delete(other.userId);
          else marked.add(other.userId);
        }
        await tx.delete(silentSosLeftOut).where(eq(silentSosLeftOut.userId, userId));
        if (marked.size > 0) {
          await tx.insert(silentSosLeftOut).values([...marked].map((otherId) => ({ userId, otherId })));
        }

        const isNotMeant = ({ id }: Contact) => contacts !== 'all' && !contacts.includes(id);
        for (const id of [...marked, ...listed.filter(isNotMeant).map((contact) => contact.id)]) {
          await ctx.markers.set('leftOut', userId, id);
        }

        const page: Page = { memberId, people, toFamily: to === 'family', contacts, sameNumber };
        const isElsewhere = ({ person, choice }: Place) =>
          person.id !== memberId && choice?.toFamily === false;
        const isLimited = marked.size > 0 || !page.toFamily || before.places.some(isElsewhere);
        if (isLimited) await freeze(before.places, before.marked, marked, page);
        else await loosen(before.places, page);

        const after = await read(userId);
        const isReached = (place: Place) =>
          contactsIn(place).length > 0 ||
          peopleIn(place, marked).some((one) => one.phone !== null || findPerson(place.here, one));
        // Otherwise the person would not know that nobody hears them.
        if (!page.toFamily && !after.places.some(isReached)) {
          throw new AppError('invalid_request', { text: { key: 'common.nobodyChosen' } });
        }
        await ctx.deviceConfig.touch([userId]);
      }),

    leaveOut: (userId, ids) =>
      ctx.db.transaction(async (tx) => {
        await oneByOne();
        const { places, marked: before } = await read(userId);
        const known = await tx.select({ id: users.id }).from(users).where(inArray(users.id, ids));
        const marked = new Set([...before, ...known.map(({ id }) => id)]);
        const values = [...marked].map((otherId) => ({ userId, otherId }));
        if (values.length > 0) await tx.insert(silentSosLeftOut).values(values).onConflictDoNothing();
        await freeze(places, before, marked);
        for (const { person, choice } of (await read(userId)).places) {
          const contacts = choice?.contacts.filter(({ id }) => !ids.includes(id)) ?? [];
          if (choice && contacts.length < choice.contacts.length) {
            await save(person.id, { ...choice, allContacts: false, contacts });
          }
        }
        await ctx.deviceConfig.touch([userId]);
      }),

    async smsRecipients(userId, options) {
      const { places, marked } = await read(userId, options);
      const others = places.flatMap(({ here, departed }) => [...here, ...departed]);
      return {
        all: onceEach([
          ...withPhone(others.map(toPerson)),
          ...withPhone(places.flatMap(({ contacts }) => contacts)),
        ]),
        silent: onceEach([
          ...withPhone(places.flatMap((place) => peopleIn(place, marked))),
          ...withPhone(places.flatMap(contactsIn)),
        ]),
      };
    },

    async contacts(person) {
      const rows = await contactsOf([person.id]);
      return rows.map(({ id, name, phone, relation }) => ({ id, name, phone, relation }));
    },

    setContacts: (person, contacts, by) =>
      ctx.db.transaction(async (tx) => {
        await oneByOne();
        const before = await contactsOf([person.id]);
        const ids = contacts.map(({ id }) => id);
        const isTheirs = eq(emergencyContacts.memberId, person.id);
        await tx.delete(emergencyContacts).where(and(isTheirs, notInArray(emergencyContacts.id, ids)));
        for (const [position, { id, name, phone, relation }] of contacts.entries()) {
          const values = { name, phone, relation, position };
          const { rowCount } = await tx
            .insert(emergencyContacts)
            .values({ id, memberId: person.id, ...values })
            .onConflictDoUpdate({ target: emergencyContacts.id, set: values, setWhere: isTheirs });
          // The id belongs to a contact of somebody else.
          if (!rowCount) throw new AppError('conflict');
        }
        if (by.id === person.id) {
          const isNews = ({ id, phone }: Contact) => before.find((one) => one.id === id)?.phone !== phone;
          const news = {
            changed: contacts.filter(isNews).map(({ id }) => id),
            removed: before.map(({ id }) => id).filter((id) => !ids.includes(id)),
          };
          const device = askedBy();
          await (device ? followFrom(device, person, news) : follow(person, news));
        }
        await ctx.deviceConfig.touch([person.userId]);
      }),

    ownNumberChanged: (userId, { phone, familyId }) =>
      ctx.db.transaction(async (tx) => {
        await oneByOne();
        const [own] = await tx.select({ phone: users.phone }).from(users).where(eq(users.id, userId));
        await rewrite(userId, (one) => [{ ...one, phone: phone ?? own?.phone ?? null }], familyId);
      }),
  };
}
