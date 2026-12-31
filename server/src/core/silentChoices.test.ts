import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { emergencyContacts, members, silentSosChoices } from '../db/schema/index.ts';
import { join } from '../modules/families/membership.ts';
import { createKit, type TestMember } from '../testing/kit.ts';
import { joinLater, leave } from '../testing/later.ts';
import type { Contact, SilentChoice } from './silentChoices.ts';

const kit = await createKit();
const { ctx, clock } = kit;
await ctx.cleanup.start();

/** In a family of the kit the first member has number 1, and so on. */
const number = (last: number) => `+90 555 000 00 ${String(last).padStart(2, '0')}`;
const outside = (name: string, phone: string): Contact => ({ id: randomUUID(), name, phone, relation: null });

const home = () => kit.family({ members: { kemal: 'owner', ayse: 'admin', zeynep: 'adult', can: 'child' } });
const otherHome = () =>
  kit.family({
    name: 'Kaya',
    members: { mehmet: { role: 'owner', phone: number(11) }, elif: { role: 'adult', phone: number(12) } },
  });
const ids = (people: TestMember[]) => people.map((one) => one.id);

const choose = async (who: TestMember, to: TestMember[] | 'family', more: Partial<SilentChoice> = {}) =>
  ctx.emergencies.choose(await who.me(), {
    to: to === 'family' ? to : ids(to),
    contacts: 'all',
    ...more,
  });
const page = async (who: TestMember) => ctx.emergencies.choice(await who.me());
const enters = async (by: TestMember, whose: TestMember, contacts: Contact[]) =>
  ctx.emergencies.setContacts(await whose.me(), contacts, await by.me());
/** Whoever gets the SMS of a silent SOS, with the number it goes to. */
const reached = async (who: TestMember) =>
  (await ctx.emergencies.smsRecipients(who.userId, { evenLeft: true })).silent.map(
    ({ name, phone }) => `${name} ${phone.slice(-2)}`,
  );
const names = async (who: TestMember) =>
  (await ctx.emergencies.smsRecipients(who.userId, { evenLeft: true })).silent.map(({ name }) => name);

/** The family sees the person here as a member of another family as well. */
async function joins(who: TestMember, host: TestMember): Promise<TestMember> {
  const { familyId } = host;
  const seat = { familyId, userId: who.userId, displayName: who.name, role: 'adult' } as const;
  const { id } = await join(ctx, { ...seat, mode: 'precise' });
  await kit.settle();
  return { ...who, id, familyId, me: () => ctx.access.membership(who.userId, familyId) };
}

describe('who gets a silent SOS', () => {
  test('is the whole family and all contacts until the person says otherwise', async () => {
    const { kemal, ayse, zeynep, can } = await home();
    const elif = outside('Elif', number(9));
    const work = outside('Work', number(8));
    await enters(kemal, can, [elif, work]);
    const everybody = { to: 'family', contacts: 'all', sameNumber: [], gone: [] };
    expect(await page(can)).toEqual(everybody);
    expect(await names(can)).toEqual(['Kemal', 'Ayşe', 'Zeynep', 'Elif', 'Work']);

    await choose(can, [ayse, can, ayse], { contacts: [elif.id] });
    expect(await page(can)).toEqual({ to: [ayse.id], contacts: [elif.id], sameNumber: [], gone: [] });
    expect(await names(can)).toEqual(['Ayşe', 'Elif']);
    // Everybody is told when it is a loud one.
    expect((await ctx.emergencies.smsRecipients(can.userId, { evenLeft: true })).all).toHaveLength(5);

    await choose(can, 'family');
    expect(await page(can)).toEqual(everybody);
    expect(await names(can)).toEqual(['Kemal', 'Ayşe', 'Zeynep', 'Elif', 'Work']);
    expect(await names(zeynep)).toEqual(['Kemal', 'Ayşe', 'Can']);
  });

  test('cannot be nobody, and only people of the family and contacts of one’s own', async () => {
    const { ayse, can } = await home();
    const stranger = (await home()).ayse;
    const theirs = outside('Nermin', number(9));
    await enters(ayse, ayse, [theirs]);
    await expect(choose(can, [])).rejects.toMatchObject({ code: 'invalid_request' });
    await expect(choose(can, [stranger])).rejects.toMatchObject({ code: 'not_found' });
    await expect(choose(can, [ayse], { contacts: [theirs.id] })).rejects.toMatchObject({ code: 'not_found' });
    expect(await page(can)).toMatchObject({ to: 'family' });

    await enters(can, can, [outside('Elif', number(8))]);
    await choose(can, []);
    expect(await names(can)).toEqual(['Elif']);
  });

  test('is not the second entry of somebody who is left out, unless the person wants just that', async () => {
    const { ayse, zeynep, can } = await home();
    const elif = outside('Elif', number(9));
    // The same phone as Kemal’s, typed in another way.
    const work = outside('Work', '+90 0555 000 00 01');
    const mum = outside('Mum', number(2));
    await enters(can, can, [elif, work, mum]);

    await choose(can, [ayse, zeynep]);
    expect(await names(can)).toEqual(['Ayşe', 'Zeynep', 'Elif']);
    const off = {
      to: ids([ayse, zeynep]),
      contacts: [elif.id, mum.id],
      sameNumber: [work.id],
      gone: [],
    };
    expect(await page(can)).toEqual(off);
    // Without knowing, however often it is said.
    const contacts = [elif.id, work.id, mum.id];
    for (let i = 0; i < 2; i += 1) await choose(can, [ayse, zeynep], { contacts });
    expect(await page(can)).toEqual(off);

    await choose(can, [ayse, zeynep], { contacts, sameNumber: [work.id] });
    expect(await page(can)).toEqual({ ...off, contacts });
    expect(await names(can)).toEqual(['Ayşe', 'Zeynep', 'Elif', 'Work']);

    // Now Ayşe is left out as well, and with her the contact with her number.
    await choose(can, [zeynep], { contacts, sameNumber: [work.id] });
    expect(await names(can)).toEqual(['Zeynep', 'Elif', 'Work']);
  });

  test('can be somebody with the number of a person who is left out: then only through the app', async () => {
    const { kemal, ayse, can } = await home();
    await ctx.db
      .update(members)
      .set({ phone: number(1) })
      .where(eq(members.id, ayse.id));
    await choose(can, [ayse]);
    expect(await names(can)).toEqual([]);
    expect(await page(can)).toMatchObject({ to: [ayse.id] });
    await ctx.emergencies.ownNumberChanged(ayse.userId, { phone: number(7) });
    expect(await reached(can)).toEqual(['Ayşe 07']);
    await ctx.emergencies.ownNumberChanged(kemal.userId, { phone: number(6) });
    expect(await reached(can)).toEqual(['Ayşe 07']);
  });
});

describe('whoever is left out changes nothing about it afterwards', () => {
  test('neither the contacts, nor the numbers, nor who is in the family', async () => {
    const { kemal, ayse, can } = await home();
    const elif = outside('Elif', number(9));
    const nermin = outside('Nermin', number(8));
    await enters(can, can, [elif, nermin]);
    await choose(can, [ayse]);
    const before = ['Ayşe 02', 'Elif 09', 'Nermin 08'];
    expect(await reached(can)).toEqual(before);

    // The number of her sister as his own, his own as that of the friend, one more contact, and one less.
    const setPhone = (id: string, phone: string) =>
      ctx.db.update(members).set({ phone }).where(eq(members.id, id));
    await setPhone(kemal.id, number(2));
    await ctx.emergencies.ownNumberChanged(kemal.userId, { phone: number(2), familyId: kemal.familyId });
    await setPhone(ayse.id, number(1));
    await enters(kemal, can, [{ ...elif, phone: number(1) }, outside('Mum', number(1))]);
    expect(await reached(can)).toEqual(before);
    expect(await page(can)).toMatchObject({ contacts: [elif.id], gone: [{ name: 'Nermin' }] });

    await ctx.accounts.leave(await ayse.me(), { removed: true });
    expect(await reached(can)).toEqual(before);
    expect(await page(can)).toMatchObject({ to: [], gone: [{ name: 'Ayşe' }, { name: 'Nermin' }] });
  });

  test('and somebody new is not told, in none of the families of the person', async () => {
    const { kemal, ayse, can } = await home();
    const other = await otherHome();
    const canThere = await joins(can, other.mehmet);
    await choose(can, [ayse]);
    expect(await page(canThere)).toMatchObject({ to: 'family' });

    // For example the second phone of whoever is left out.
    const uncle = await joinLater(kit, kemal, 'Uncle', 'adult');
    const aunt = await joinLater(kit, other.mehmet, 'Aunt', 'adult');
    expect(await names(can)).toEqual(['Ayşe', 'Mehmet', 'Elif']);
    expect(await page(can)).toMatchObject({ to: [ayse.id] });
    expect(await page(canThere)).toMatchObject({ to: ids([other.mehmet, other.elif]) });

    // The person sees them on the page and includes one of them, who then joins the first family as well.
    await choose(canThere, 'family');
    const auntHere = await joins(aunt, kemal);
    expect(await page(canThere)).toMatchObject({ to: 'family' });
    expect(await page(can)).toMatchObject({ to: ids([ayse, auntHere]) });
    expect(ids([ayse, auntHere])).not.toContain(uncle.id);
  });

  test('not even when they meet again in another family', async () => {
    const { kemal, ayse, zeynep, can } = await home();
    await choose(can, [ayse, zeynep]);
    await ctx.accounts.deleteFamily(can.familyId);

    const other = await otherHome();
    await joins(kemal, other.mehmet);
    const canThere = await joins(can, other.mehmet);
    expect(await page(canThere)).toMatchObject({ to: ids([other.mehmet, other.elif]) });
    expect(await names(can)).toEqual(['Mehmet', 'Elif']);
  });
});

describe('the person changes it', () => {
  test('by changing the contacts themselves', async () => {
    const { kemal, ayse, can } = await home();
    const elif = outside('Elif', number(9));
    const nermin = outside('Nermin', number(8));
    await enters(can, can, [elif, nermin]);
    await choose(can, [ayse]);

    const mum = outside('Mum', number(7));
    const work = outside('Work', number(1));
    const list = [{ ...elif, name: 'Elif A.', phone: number(6) }, mum, work];
    for (let i = 0; i < 2; i += 1) await enters(can, can, list);
    expect(await reached(can)).toEqual(['Ayşe 02', 'Elif A. 06', 'Mum 07']);
    expect(await page(can)).toMatchObject({ contacts: [elif.id, mum.id], sameNumber: [work.id], gone: [] });

    // What the person has switched off stays off, and nothing comes on that they have not chosen one by one.
    await choose(can, [ayse], { contacts: [mum.id] });
    await enters(can, can, [...list, nermin]);
    expect(await reached(can)).toEqual(['Ayşe 02', 'Mum 07']);
    expect(await ctx.emergencies.contacts(await can.me())).toEqual([...list, nermin]);
    await expect(enters(kemal, kemal, [mum])).rejects.toMatchObject({ code: 'conflict' });
  });

  test('and once nobody is left out any more everything counts as it is', async () => {
    const { kemal, ayse, zeynep, can } = await home();
    const other = await otherHome();
    const canThere = await joins(can, other.mehmet);
    const [mum, nermin] = [outside('Mum', number(9)), outside('Nermin', number(8))];
    await enters(can, can, [mum]);
    await choose(can, [ayse, zeynep]);
    await enters(kemal, can, [mum, nermin]);
    const aunt = await joinLater(kit, other.mehmet, 'Aunt', 'adult');
    await ctx.db
      .update(members)
      .set({ phone: number(13) })
      .where(eq(members.id, aunt.id));
    expect(await names(can)).toEqual(['Ayşe', 'Zeynep', 'Mehmet', 'Elif', 'Mum']);

    await choose(can, 'family');
    const all = ['Kemal', 'Ayşe', 'Zeynep', 'Mehmet', 'Elif', 'Aunt', 'Mum', 'Nermin'];
    expect(await names(can)).toEqual(all);
    expect(await page(canThere)).toEqual({ to: 'family', contacts: 'all', sameNumber: [], gone: [] });
    expect(await ctx.db.select().from(silentSosChoices)).not.toContainEqual(
      expect.objectContaining({ memberId: canThere.id }),
    );
  });
});

describe('what is stored about somebody', () => {
  test('goes with their account, and the choice with the membership', async () => {
    const { ayse, zeynep, can } = await home();
    await enters(can, can, [outside('Elif', number(9))]);
    await choose(can, [ayse, zeynep]);
    await ctx.accounts.delete(zeynep.userId);
    expect(await names(can)).toEqual(['Ayşe', 'Elif']);
    expect(await page(can)).toMatchObject({ to: [ayse.id], gone: [] });

    const { sosId } = await ctx.emergencies.start({
      sosId: randomUUID(),
      userId: can.userId,
      deviceId: can.phone.deviceId,
      kind: 'silent',
      at: clock.now(),
      point: null,
    });
    await kit.settle();
    await leave(kit, can);
    // Help must still know whom to call.
    expect(await names(can)).toEqual(['Ayşe', 'Elif']);
    await ctx.emergencies.end(sosId);
    await clock.advance('1h');
    expect(await names(can)).toEqual([]);
    const theirs = eq(emergencyContacts.memberId, can.id);
    expect(await ctx.db.select().from(emergencyContacts).where(theirs)).toEqual([]);
  });
});
