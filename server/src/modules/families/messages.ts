import { pickCloseContacts, type Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { Text, TextKey } from '../../core/i18n.ts';
import type { Contact } from '../../core/silentChoices.ts';
import { SHARE_MODES, type Role } from '../../db/schema/index.ts';
import type { Person } from './people.ts';
import type { MemberEdit } from './shapes.ts';

/**
 * Everything people read on their phones and in "Akış" from this module. All of it can be seen in the app at any time,
 * so it is said during a silent SOS as well: a message that is missing would give it away.
 */

const namesOf = (people: { displayName: string }[]) => ({ row: people.map((one) => one.displayName) });

/** Everybody hears who has joined, and in the same breath whether that person can see them. */
export async function tellJoined(ctx: Ctx, newcomer: Member): Promise<void> {
  const { id, familyId, displayName: name, role } = newcomer;
  await ctx.feed.add({
    type: 'member.joined',
    familyId,
    actorId: id,
    subjectId: id,
    data: { name, role },
    visibleTo: 'family',
    evenFrozen: true,
  });
  const settings = [...(await ctx.shares.settings(newcomer))];
  for (const mode of SHARE_MODES) {
    await ctx.notify({
      type: 'member.joined',
      familyId,
      to: settings.filter(([, { theirs }]) => theirs.mode === mode).map(([memberId]) => memberId),
      about: id,
      evenFrozen: true,
      channel: 'family',
      title: { key: 'families.joined', params: { name } },
      body: { key: 'families.seesYou', params: { mode } },
      tag: `member:${id}`,
      link: '/sharing',
      pref: 'family',
      data: { memberId: id },
    });
  }
}

/**
 * Those who are still there hear that somebody has gone, and who did it if it was not the person themselves.
 * `reliedOn`: who had chosen them to hear first when something is wrong, with everybody they had chosen. They would
 * believe so for ever, so they are told in any case and read who it is now.
 */
export async function tellLeft(
  ctx: Ctx,
  { id, displayName: name, role }: Member,
  by: Member,
  reliedOn: Map<string, string[]>,
): Promise<void> {
  const { familyId } = by;
  const family = await ctx.access.family(familyId);
  // Everybody has left together: the family is being deleted.
  if (family.length === 0) return;
  await ctx.feed.add({
    type: 'member.left',
    familyId,
    actorId: by.id,
    subjectId: id,
    data: { name, role },
    visibleTo: 'family',
    evenFrozen: true,
  });
  const wasRemoved = by.id !== id;
  const message = {
    type: 'member.left',
    familyId,
    about: id,
    evenFrozen: true,
    channel: 'family',
    title: { key: wasRemoved ? 'families.removed' : 'families.left', params: { name } },
    tag: `member:${id}`,
    data: { memberId: id },
  } as const;
  for (const person of family) {
    const chosen = reliedOn.get(person.id);
    if (!chosen) continue;
    const now = pickCloseContacts(person, family, chosen);
    await ctx.notify({
      ...message,
      to: [person.id],
      body: { key: 'families.reliedOn', params: { count: now.length, names: namesOf(now) } },
      link: `/family/person/${person.id}`,
    });
  }
  await ctx.notify({
    ...message,
    to: family.filter((member) => member.id !== by.id && !reliedOn.has(member.id)).map((member) => member.id),
    body: wasRemoved
      ? { key: 'families.removedBy', params: { name: by.displayName } }
      : { key: 'families.leftBody' },
    link: '/home',
    pref: 'family',
  });
}

/** The whole family sees who is what, because it says who may do what. */
export const tellRole = (ctx: Ctx, by: Member, memberId: string, role: Role) =>
  ctx.feed.add({
    type: 'member.role',
    familyId: by.familyId,
    actorId: by.id,
    subjectId: memberId,
    data: { role },
    visibleTo: 'family',
    evenFrozen: true,
  });

/** One thing somebody else has changed for a person, with the name of who did it. There is no switch for it. */
const tellPerson = (
  ctx: Ctx,
  by: Member,
  person: Pick<Person, 'id'>,
  what: string,
  title: TextKey,
  body: Text,
) =>
  ctx.notify({
    type: 'member.changed',
    familyId: by.familyId,
    to: [person.id],
    about: by.id,
    evenFrozen: true,
    channel: 'family',
    title: { key: title, params: { name: by.displayName } },
    body,
    tag: `${what}:${person.id}`,
    link: `/family/person/${person.id}`,
    data: { memberId: person.id },
  });

export const tellNewOwner = (ctx: Ctx, by: Member, ownerId: string) =>
  tellPerson(ctx, by, { id: ownerId }, 'role', 'families.handedOver', { key: 'families.youOwn' });

/** The one before is gone and has chosen nobody. So it names nobody, neither in words nor with a face. */
export const tellHeir = (ctx: Ctx, heir: Member) =>
  tellPerson(ctx, heir, heir, 'role', 'families.ownerNow', { key: 'families.ownerMay' });

/** `person` as they are now, `change` what is new about them. */
export async function tellChange(ctx: Ctx, by: Member, person: Person, change: MemberEdit): Promise<void> {
  const { role, phone, simpleMode } = change;
  if (role !== undefined) {
    const body: Text = { key: 'families.yourRole', params: { role } };
    await tellPerson(ctx, by, person, 'role', 'families.gaveRole', body);
  }
  if (phone !== undefined) {
    const now = person.phone ?? person.ownPhone;
    const body: Text = now
      ? { key: 'families.yourPhone', params: { phone: now } }
      : { key: 'families.noPhone' };
    await tellPerson(ctx, by, person, 'phone', 'families.changedPhone', body);
  }
  if (simpleMode !== undefined) {
    const title = simpleMode ? 'families.simpleOn' : 'families.simpleOff';
    await tellPerson(ctx, by, person, 'simple', title, { key: `${title}Body` });
  }
  if ('displayName' in change || 'relation' in change || 'colorIndex' in change) {
    const shown = { row: [person.displayName, person.relation].filter((word) => word !== null) };
    const body: Text = { key: 'families.youAppear', params: { shown } };
    await tellPerson(ctx, by, person, 'profile', 'families.changedProfile', body);
  }
}

export const tellCloseContacts = (ctx: Ctx, by: Member, person: Person, now: Member[]) =>
  tellPerson(ctx, by, person, 'contacts', 'families.changedClose', {
    key: 'families.nowFirst',
    params: { names: namesOf(now) },
  });

export const tellEmergencyContacts = (ctx: Ctx, by: Member, person: Member, now: Contact[]) =>
  tellPerson(ctx, by, person, 'outside', 'families.changedOutside', {
    key: 'families.nowOutside',
    params: { count: now.length, names: { row: now.map((contact) => contact.name) } },
  });
