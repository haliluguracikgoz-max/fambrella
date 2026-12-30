import { asc, eq, inArray } from 'drizzle-orm';
import { isDeepStrictEqual } from 'node:util';
import { pickCloseContacts, type Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import type { Contact } from '../../core/silentChoices.ts';
import { closeContacts } from '../../db/schema/index.ts';
import { contactsOn, keepContacts } from '../review/contacts.ts';
import { tellCloseContacts, tellEmergencyContacts } from './messages.ts';
import { personIn, refreshPhones, refreshScreens } from './people.ts';

/** Who hears first when something is wrong, in this order. With nobody chosen it is the owner. */
export async function setCloseContacts(
  ctx: Ctx,
  me: Member,
  memberId: string,
  wanted: string[],
): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const person = await personIn(ctx, me, memberId);
    ctx.access.require(me, 'contacts.edit', person);
    const ids = (await ctx.access.members(me, wanted)).map((contact) => contact.id);
    if (ids.includes(person.id)) throw new AppError('invalid_request');
    const theirs = eq(closeContacts.memberId, person.id);
    const before = await tx.select().from(closeContacts).where(theirs).orderBy(asc(closeContacts.position));
    const chosen = before.map((row) => row.contactId);
    if (isDeepStrictEqual(chosen, ids)) return;
    await tx.delete(closeContacts).where(theirs);
    const rows = ids.map((contactId, position) => ({ memberId: person.id, contactId, position }));
    if (rows.length > 0) await tx.insert(closeContacts).values(rows);
    if (person.userId !== null) {
      const self = await ctx.access.member(me, person.id);
      const now = pickCloseContacts(self, await ctx.access.family(me.familyId), ids);
      if (me.id !== person.id) await tellCloseContacts(ctx, me, person, now);
      await refreshPhones(ctx, me.familyId);
    }
    await refreshScreens(ctx, me.familyId, person.id);
  });
}

/** Everybody who has chosen this member as a close contact, with all whom they have chosen, in their order. */
export async function whoReliesOn(ctx: Ctx, { id }: Pick<Member, 'id'>): Promise<Map<string, string[]>> {
  const relying = ctx.db
    .select({ id: closeContacts.memberId })
    .from(closeContacts)
    .where(eq(closeContacts.contactId, id));
  const rows = await ctx.db
    .select()
    .from(closeContacts)
    .where(inArray(closeContacts.memberId, relying))
    .orderBy(asc(closeContacts.position));
  const chosen = new Map<string, string[]>();
  for (const { memberId, contactId } of rows)
    chosen.set(memberId, [...(chosen.get(memberId) ?? []), contactId]);
  return chosen;
}

/** Whoever may change them may see them, and nobody else. `deviceId`: the device of whoever asks. */
export async function emergencyContactsOf(
  ctx: Ctx,
  me: Member,
  memberId: string,
  deviceId: string,
): Promise<Contact[]> {
  const person = await ctx.access.member(me, memberId);
  ctx.access.require(me, 'emergencyContacts.edit', person);
  if (await ctx.accounts.isReview(me.userId)) return contactsOn(ctx, deviceId, person.id);
  return ctx.emergencies.contacts(person);
}

export async function setEmergencyContacts(
  ctx: Ctx,
  me: Member,
  memberId: string,
  deviceId: string,
  wanted: Contact[],
): Promise<void> {
  await ctx.db.transaction(async () => {
    const before = await emergencyContactsOf(ctx, me, memberId, deviceId);
    // Many testers share one account, so what one of them enters stays on that phone.
    if (await ctx.accounts.isReview(me.userId)) {
      return keepContacts(ctx, { deviceId, memberId, userId: me.userId }, wanted);
    }
    if (isDeepStrictEqual(before, wanted)) return;
    const person = await ctx.access.member(me, memberId);
    await ctx.emergencies.setContacts(person, wanted, me);
    if (me.id !== person.id) await tellEmergencyContacts(ctx, me, person, wanted);
    const family = await ctx.access.family(me.familyId);
    const readers = family.filter((other) => ctx.access.can(other, 'emergencyContacts.edit', person));
    ctx.ws.toMembers(
      readers.map((reader) => reader.id),
      { type: 'member.changed', familyId: me.familyId, data: { memberId } },
    );
  });
}
