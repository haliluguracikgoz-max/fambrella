import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { HOME, north, stories } from '../sos/testing.ts';

/** Where the operator has decided that emergencies need a licence as well. */
const kit = await createKit({ env: { LICENCE_ALARMS: 'closed' } });
const { clock } = kit;
const { help, end } = stories(kit);

const configOf = (who: TestMember) => who.phone.get('/config');
const types = (who: TestMember) =>
  who.phone.received.map(({ type }) => type).filter((type) => type !== 'config.changed');
const family = async () => {
  const people = await kit.family({
    members: { ayse: 'owner', mehmet: { role: 'adult', licence: 'trial' }, zeynep: 'adult' },
  });
  await people.mehmet.phone.at(HOME);
  await clock.jump('6d');
  await clock.jump('23h');
  kit.clear();
  return people;
};

test('whoever is off neither calls nor is called, and everybody is told so', async () => {
  const { ayse, mehmet, zeynep } = await family();
  expect(await mehmet.user.get('/me/licence')).toMatchObject({ state: 'trial', alarms: true });
  // So Ayşe's phone does not promise that a siren or an SOS would still reach somebody who is off.
  expect(await ayse.user.get('/me/licence')).toMatchObject({ alarms: true, alarmsWhenOff: false });
  await clock.advance('1h');
  expect(await mehmet.user.get('/me/licence')).toMatchObject({ state: 'ended', alarms: false });
  expect(kit.pushes(mehmet, 'licence.ended')).toMatchObject([
    { body: expect.stringContaining('SOS çalışmıyor') },
  ]);
  expect(kit.pushes(ayse, 'member.off')).toMatchObject([
    { body: expect.stringContaining('sorular ve SOS ona ulaşmaz') },
  ]);
  const { off, alarms, sos } = await configOf(mehmet);
  expect({ off, alarms, smsRecipients: sos.smsRecipients }).toEqual({
    off: true,
    alarms: false,
    smsRecipients: [],
  });
  kit.clear();
  await mehmet.phone.post('/sos', { id: randomUUID(), kind: 'sos' }).fails('licence_required');

  const { id, items } = await help(ayse);
  expect(items[0].responses.map((one: { memberId: string }) => one.memberId)).toEqual([zeynep.id]);
  await ayse.phone.at(north(100));
  await end(ayse, id);
  const siren = await zeynep.post('/sirens', { id: randomUUID(), memberIds: [mehmet.id] });
  expect(siren.targets).toMatchObject([{ memberId: mehmet.id, state: 'unreachable' }]);
  await clock.advance('5m');
  expect(types(mehmet)).toEqual([]);
  expect(kit.events(mehmet)).toEqual([]);
});

test('an SOS from before goes on to its end, for whoever calls and for whoever was called', async () => {
  const { ayse, mehmet, zeynep } = await family();
  const { id } = await help(ayse);
  await clock.advance('2h');
  // Mehmet was called, so he keeps the app until it is over.
  expect(await configOf(mehmet)).toMatchObject({ off: false, alarms: true });
  kit.clear();
  await ayse.phone.at(north(100));
  expect(kit.events(mehmet, 'location.updated')).toHaveLength(1);
  await end(ayse, id);
  expect(types(mehmet)).toContain('sos.end');
  await clock.advance('1m');
  expect(await configOf(mehmet)).toMatchObject({ off: true, alarms: false });
  expect(types(zeynep)).toContain('member.off');
});

test('a silent one goes on as well, and only the phone in danger knows why', async () => {
  const { ayse, mehmet, zeynep } = await family();
  await mehmet.put(`/members/${mehmet.id}/silent-sos`, { to: [ayse.id], contacts: 'all' });
  const { id } = await help(mehmet, { kind: 'silent' });
  kit.clear();
  await clock.advance('1h');
  expect(types(zeynep)).toEqual(['member.off']);
  const during = await configOf(mehmet);
  expect(during).toMatchObject({ off: true, alarms: true });
  expect(during.sos.smsRecipients.length).toBeGreaterThan(0);
  await mehmet.phone.at(north(300));
  expect(kit.events(ayse, 'location.updated')).toHaveLength(1);

  kit.clear();
  await end(mehmet, id);
  expect(mehmet.phone.received.map(({ type }) => type)).toContain('config.changed');
  const { version, off, alarms } = await configOf(mehmet);
  expect({ off, alarms }).toEqual({ off: true, alarms: false });
  expect(version).toBeGreaterThan(during.version);
});
