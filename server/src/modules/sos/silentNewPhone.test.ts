import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember, type TestUser } from '../../testing/kit.ts';

/**
 * Whoever reads somebody's mails can sign in as them. For seven days such a phone tells and changes nothing about who
 * gets a silent SOS, and what it says is the same whether there is anything to tell or not.
 */
const kit = await createKit();

const pageOf = ({ familyId, id }: TestMember) => `/families/${familyId}/members/${id}/silent-sos`;
const aunt = { id: randomUUID(), name: 'Elif', phone: '+905550000007', relation: null };
/** The new number of the aunt, and the one of somebody nobody knows. */
const [HERS, HIS] = ['+905550000008', '+905550000009'];

/** Zeynep has left Kemal out, Nermin has never chosen anything. Weeks later somebody signs in as each of them. */
async function later() {
  const people = { kemal: 'owner', ayse: 'admin', zeynep: 'adult', nermin: 'adult' } as const;
  const { kemal, ayse, zeynep, nermin } = await kit.family({ members: people });
  await zeynep.put(`/members/${zeynep.id}/emergency-contacts`, { items: [{ ...aunt, id: randomUUID() }] });
  await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: [ayse.id], contacts: 'all' });
  await kit.clock.jump('20d');
  const signIn = (who: TestMember) => kit.user('Pixel', { email: who.email });
  return { kemal, ayse, zeynep, nermin, signIn };
}
/** Everything somebody can try there, as it goes over the wire. */
async function tries(phone: TestUser, person: TestMember, others: string[]) {
  const answers = [];
  for (const call of [
    phone.get(pageOf(person)),
    phone.put(pageOf(person), { to: 'family', contacts: 'all' }),
    phone.put(pageOf(person), { to: others, contacts: [] }),
    phone.put(pageOf(person), { to: [], contacts: 'all' }),
    phone.put(pageOf(person), { to: [randomUUID()], contacts: [randomUUID()] }),
    phone.get(pageOf(person)),
  ]) {
    const { statusCode, headers, body } = await call.raw();
    answers.push({ statusCode, size: headers['content-length'], body });
  }
  return answers;
}
const texted = async (who: { phone: TestUser['phone'] }): Promise<string[]> =>
  (await who.phone.get('/config')).sos.silentSmsRecipients.map((one: Json) => one.phone);

test('a phone that was just signed in on says the same whether there is a choice or not, and changes none', async () => {
  const { kemal, ayse, zeynep, nermin, signIn } = await later();
  const before = await zeynep.get(`/members/${zeynep.id}/silent-sos`);
  const asZeynep = await signIn(zeynep);
  const asNermin = await signIn(nermin);
  const others = [kemal.id, ayse.id];

  const [hers, theirs] = [await tries(asZeynep, zeynep, others), await tries(asNermin, nermin, others)];
  expect(hers).toEqual(theirs);
  expect(new Set(hers.map((answer) => JSON.stringify(answer))).size).toBe(1);
  expect(hers[0]).toMatchObject({ statusCode: 403 });
  expect(JSON.parse(hers[0]!.body).error.message).toMatch(
    /^Bu telefona yeni giriş yapıldı\. Bu liste burada .+ açılır\.$/,
  );
  // The phone she has had all the time goes on as before.
  expect(await zeynep.get(`/members/${zeynep.id}/silent-sos`)).toEqual(before);
});

test('it opens after seven days, and the app knows when', async () => {
  const { zeynep, signIn } = await later();
  const phone = await signIn(zeynep);
  const from = new Date(kit.clock.now().getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
  expect(await phone.get('/me')).toMatchObject({ silentSosFrom: from });
  expect(await zeynep.user.get('/me')).toMatchObject({ silentSosFrom: null });
  await kit.clock.jump('6d');
  await phone.get(pageOf(zeynep)).fails('forbidden');
  await kit.clock.jump('1d');
  expect(await phone.get('/me')).toMatchObject({ silentSosFrom: null });
  expect(await phone.get(pageOf(zeynep))).toEqual(await zeynep.get(`/members/${zeynep.id}/silent-sos`));
});

test('nobody waits on the phone on which the account was made', async () => {
  const zeynep = await kit.user('Zeynep');
  expect(await zeynep.get('/me')).toMatchObject({ silentSosFrom: null });
});

test('an emergency contact changed there reaches the silent SOS only when it is open', async () => {
  const { zeynep, signIn } = await later();
  const phone = await signIn(zeynep);
  const path = `/families/${zeynep.familyId}/members/${zeynep.id}/emergency-contacts`;
  const [known] = (await phone.get(path)).items;
  const stranger = { ...aunt, id: randomUUID(), name: 'Selin', phone: HIS };
  const kept = await texted(zeynep);
  await phone.put(path, { items: [{ ...known, phone: HERS }, stranger] });
  // A loud SOS goes to them at once, and nothing says that the other one does not.
  expect(await phone.get(path)).toEqual({ items: [{ ...known, phone: HERS }, stranger] });
  expect(await texted(zeynep)).toEqual(kept);
  await kit.clock.jump('7d');
  expect(await texted(zeynep)).toEqual([...kept.filter((one) => one !== known.phone), HERS, HIS]);
});

test('and never when the person has signed that phone out by then', async () => {
  const { zeynep, signIn } = await later();
  const phone = await signIn(zeynep);
  const path = `/families/${zeynep.familyId}/members/${zeynep.id}/emergency-contacts`;
  const kept = await texted(zeynep);
  await phone.put(path, { items: [{ ...aunt, id: randomUUID(), phone: HIS }] });
  await zeynep.user.delete('/me/devices');
  await kit.clock.jump('8d');
  expect(await texted(zeynep)).toEqual(kept);
});
