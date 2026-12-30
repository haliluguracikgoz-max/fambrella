import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, test } from 'vitest';
import { plus } from '../../core/time.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { fix, HOME, north, stories } from './testing.ts';

/**
 * Emergencies when nobody has a licence any more, as they are meant to work (`LICENCE_ALARMS=open`). The other choice
 * stands in `licenceClosed.test.ts`.
 */
const kit = await createKit();
const { clock } = kit;
const { alarms, end, help, reach } = stories(kit);

const trial = (role: 'owner' | 'admin' | 'adult' | 'child') => ({ role, licence: 'trial' as const });

const people: TestMember[] = [];
/** Ayşe runs the family, Can is a child, Selin is a friend of Zeynep. The free days of all four are over, and nobody has paid. */
const unpaid = async () => {
  const all = await kit.family({
    members: { ayse: trial('owner'), mehmet: trial('adult'), zeynep: trial('adult'), can: trial('child') },
  });
  people.push(...Object.values(all));
  const selin = { id: randomUUID(), name: 'Selin', phone: '+90 555 000 00 09', relation: null };
  await all.zeynep.put(`/members/${all.zeynep.id}/emergency-contacts`, { items: [selin] });
  await clock.jump('8d');
  for (const { phone } of Object.values(all)) await phone.beat();
  kit.clear();
  return { ...all, selin };
};
/** Kemal of another family, who does not pay either. `and` is a member there too. */
const stranger = async (and?: TestMember) => {
  const all = await kit.family({
    name: 'Demir',
    members: { kemal: trial('owner'), ...(and && { nermin: { role: 'adult', user: and.user } }) },
  });
  people.push(all.kemal);
  await clock.jump('8d');
  await all.kemal.phone.beat();
  kit.clear();
  return all;
};
// Otherwise the phones of every earlier story would be asked every few minutes whether they are still there.
afterEach(async () => {
  for (const { phone } of people.splice(0)) await phone.offline();
});

describe('nobody in the family pays', () => {
  test('an SOS reaches everybody, and they follow it to its end', async () => {
    const { ayse, mehmet, zeynep, can } = await unpaid();
    expect(await zeynep.phone.get('/config')).toMatchObject({ off: true, alarms: true });
    const { id, items } = await help(zeynep, { point: fix(HOME) });
    expect(items[0].responses).toHaveLength(3);
    for (const other of [ayse, mehmet, can]) expect(alarms(other)).toHaveLength(1);

    await clock.advance('10s');
    await mehmet.post(`/sos/${id}/respond`, { state: 'coming' });
    expect(reach(zeynep)).toMatchObject({ sosId: id, coming: [mehmet.id] });
    await zeynep.phone.at(north(300));
    const { items: open } = await ayse.user.get('/me/sos');
    expect(open).toMatchObject([{ id, point: { lat: north(300).lat } }]);

    await end(zeynep, id);
    for (const other of [ayse, mehmet, can]) expect(kit.pushes(other, 'sos.end')).toHaveLength(1);
  });

  test('the phone knows whom it has to write to when the server is silent', async () => {
    const { zeynep } = await unpaid();
    const { sos } = await zeynep.phone.get('/config');
    expect(sos.smsRecipients).toContainEqual(expect.objectContaining({ name: 'Selin' }));
    expect(sos.silentSmsRecipients).toContainEqual(expect.objectContaining({ name: 'Selin' }));
  });

  test('a call from before the end, held back by a phone without internet, is taken too', async () => {
    const { ayse, zeynep } = await unpaid();
    await help(zeynep, { at: plus(clock.now(), '-20m').toISOString(), point: fix(HOME) });
    expect(alarms(ayse)).toHaveLength(1);
  });

  test('a silent one reaches only those who were chosen', async () => {
    const { ayse, mehmet, zeynep, can } = await unpaid();
    await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: [ayse.id], contacts: [] });
    kit.clear();
    const { id } = await help(zeynep, { kind: 'silent', point: fix(HOME) });
    expect(alarms(ayse)).toHaveLength(1);
    for (const other of [mehmet, can]) {
      expect(other.phone.received).toEqual([]);
      expect(kit.events(other)).toEqual([]);
      expect(await other.user.get('/me/sos')).toEqual({ items: [] });
    }
    await end(zeynep, id);
  });

  test('the owner of the family ends the SOS of a child', async () => {
    const { ayse, mehmet, can } = await unpaid();
    const { id } = await help(can);
    await ayse.post(`/sos/${id}/end`, { reason: 'helped' });
    expect(kit.pushes(mehmet, 'sos.end')).toHaveLength(1);
    expect(kit.pushes(can, 'sos.end')).toHaveLength(1);
  });

  test('whoever is in two families is heard in both', async () => {
    const { ayse, zeynep } = await unpaid();
    const { kemal } = await stranger(zeynep);
    const { items } = await help(zeynep);
    expect(items).toHaveLength(2);
    for (const other of [ayse, kemal]) expect(alarms(other)).toHaveLength(1);
  });
});

test('the page that says who hears a silent SOS shows the people outside the family as well', async () => {
  const { ayse, zeynep, selin } = await unpaid();
  const contacts = `/members/${zeynep.id}/emergency-contacts`;
  expect(await zeynep.get(`/members/${zeynep.id}/silent-sos`)).toMatchObject({
    to: 'family',
    contacts: 'all',
  });
  expect(await zeynep.get(contacts)).toMatchObject({ items: [{ id: selin.id, name: 'Selin' }] });
  await ayse.get(contacts).fails('forbidden');
  // To change them belongs to the app that is closed.
  await zeynep.put(contacts, { items: [] }).fails('licence_required');

  // Whoever is off learns no more about another family than before.
  const { kemal } = await stranger();
  expect(await kemal.phone.get('/config')).toMatchObject({ off: true });
  await kemal.user.get(`/families/${zeynep.familyId}${contacts}`).fails('not_found');
});
