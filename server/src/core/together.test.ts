import { randomUUID } from 'node:crypto';
import { expect, test, vi } from 'vitest';
import { stories as people } from '../modules/checkins/testing.ts';
import { stories } from '../modules/sos/testing.ts';
import { createKit } from '../testing/kit.ts';

// Two things that go wrong at the same time. One of them alone is told beside each feature, and a broken database in
// `broken.test.ts`. The rule is the same everywhere: no alarm ends with nobody, nobody reads what is not true, and
// whoever called for help sees what really happened.

vi.setConfig({ testTimeout: 60_000 });
const kit = await createKit();
const { alarms, end, help, reach, received } = stories(kit);
const { ask, at, home, leave, reads } = people(kit);

test('the server starts anew while the phone in danger has no internet: the SOS that waited there comes as it was', async () => {
  const { ayse, mehmet, can } = await home();
  await can.phone.offline();
  await mehmet.phone.offline();
  const pressed = kit.clock.now().toISOString();
  await kit.clock.advance('2m');
  await kit.restart();
  await kit.clock.advance('3m');

  await can.phone.online();
  const { id } = await help(can, { at: pressed });
  expect(alarms(ayse)).toMatchObject([{ data: { sosId: id, startedAt: pressed } }]);
  await kit.clock.advance('11s');
  expect(reach(can).unreached).toMatchObject([{ memberId: mehmet.id }]);
  await mehmet.phone.online();
  expect(alarms(mehmet)).toHaveLength(1);
  await kit.clock.advance('11s');
  expect(reach(can).unreached).toEqual([]);
});

test('every phone is off and no mail gets through: nobody counts as reached, and all of it is made up for', async () => {
  const { ayse, mehmet, can, nermin, kemal } = await home();
  const others = [ayse, mehmet, nermin, kemal];
  for (const { phone } of others) await phone.offline();
  kit.mailProblem = 'the mail service is down';
  await help(can);
  await kit.clock.advance('30s');
  expect(reach(can)).toMatchObject({ reached: [], seen: [], coming: [] });
  expect(reach(can).unreached).toHaveLength(4);

  kit.mailProblem = null;
  kit.errors();
  await ayse.phone.online();
  await kit.clock.advance('2m');
  expect(alarms(ayse).length).toBeGreaterThan(0);
  expect(reach(can).reached).toEqual([ayse.id]);
  for (const { email } of others) expect(kit.mails(email)).toHaveLength(1);
});

test('two people call for help and the server starts anew: each is heard, and each ends for themselves', async () => {
  const { ayse, mehmet, can } = await home();
  const [first, second] = await Promise.all([help(can), help(mehmet)]);
  await kit.restart();
  await end(can, first.id);
  const heard = received(ayse).filter(({ type }) => type.startsWith('sos.'));
  expect(new Set(heard.filter(({ type }) => type === 'sos.start').map(({ data }) => data.sosId))).toEqual(
    new Set([first.id, second.id]),
  );
  expect(heard.filter(({ type }) => type === 'sos.end').map(({ data }) => data.sosId)).toEqual([first.id]);
  expect(await ayse.user.get(`/me/sos/${second.id}`)).toMatchObject({ endedAt: null });
  expect(await mehmet.user.get(`/me/sos/${second.id}`)).toMatchObject({ endedAt: null });
});

test('the account is deleted during the SOS and the server starts anew: it goes on, ends, and only then all is gone', async () => {
  const { ayse, can } = await home();
  const { id } = await help(can);
  await can.user.delete('/me', { confirm: true });
  await kit.restart();
  expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ endedAt: null });
  await end(can, id);
  await kit.clock.advance('5m');
  expect(received(ayse).filter(({ type }) => type === 'sos.end')).toHaveLength(1);
  expect((await ayse.get('/')).members.map((member: { id: string }) => member.id)).not.toContain(can.id);
});

test('the only close contact is off and leaves the family while a question waits: the family hears it all the same', async () => {
  const { ayse, mehmet, nermin, kemal } = await home();
  await kemal.phone.offline();
  await ask(mehmet, nermin);
  await kit.clock.advance('8m');
  await leave(kemal);
  await kit.clock.advance('4m');
  // Without anybody chosen the owner is the first.
  expect(reads(ayse).join()).toContain('Nermin');
  await kit.clock.advance('10m');
  expect(
    kit
      .pushes(mehmet)
      .map(({ title }) => title)
      .join(),
  ).toContain('Nermin');
  await kemal.phone.online();
  expect(reads(kemal).join()).not.toContain('Nermin yanıt vermiyor');
});

test('a timer runs out while the server is away, and whoever was chosen has left: the owner hears of it', async () => {
  const { ayse, mehmet, can } = await home();
  await can.post('/timers', { id: randomUUID(), minutes: 30, alertIds: [mehmet.id] });
  await leave(mehmet);
  await can.phone.offline();
  await kit.clock.to(at('09:20'));
  kit.clear();
  await kit.clock.jump('40m');
  await kit.restart();
  await kit.clock.advance('5m');
  expect(kit.pushes(ayse, 'timer.alert')).toHaveLength(1);
  expect(kit.pushes(mehmet)).toEqual([]);
});

test('a low battery is told once, although the server starts anew before the phone goes off', async () => {
  const { nermin, kemal } = await home();
  await nermin.phone.beat({ battery: { pct: 12, charging: false } });
  await kit.restart();
  await nermin.phone.beat({ battery: { pct: 11, charging: false } });
  expect(kit.pushes(kemal)).toHaveLength(1);
  const battery = { pct: 2, charging: false };
  await nermin.phone.post('/power-off', { at: kit.clock.now(), battery });
  await nermin.phone.offline();
  await kit.restart();
  // It may be on again without our knowing, so it gets the twenty minutes of every phone after a start.
  await kit.clock.advance('19m');
  expect(kit.pushes(kemal)).toHaveLength(1);
  await kit.clock.advance('20m');
  // Now they know that it is off, and why. Neither comes a second time.
  expect(kit.pushes(kemal)).toHaveLength(2);
  expect(reads(kemal).at(-1)).toContain('Nermin: telefonu kapandı');
});
