import { expect, test } from 'vitest';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { FAR, fix, HOME, north, stories } from './testing.ts';

const kit = await createKit();
const { addPlaces, end, from, help } = stories(kit);

const subjects = (who: TestMember) => kit.mails(who.email).map(({ subject }) => subject);

test('whoever has no phone at hand reads it in their mail, and later that it is over', async () => {
  const { ayse, john, zeynep } = await kit.family({
    members: { ayse: 'owner', john: { role: 'adult', lang: 'en' }, zeynep: 'child' },
  });
  await addPlaces(ayse);
  const at = from();
  const { id } = await help(zeynep, { point: fix(north(-1200)), note: 'Bileğimi burktum' });

  const [mail] = kit.mails(ayse.email);
  expect(mail?.subject).toBe('Zeynep yardım istiyor');
  expect(mail?.text).toContain('Evden 1,2 km · “Bileğimi burktum”');
  expect(mail?.text).toContain(at.local());
  expect(mail?.text).toContain('+90 555 000 00 03');
  expect(mail?.text).toContain('Hemen ara ya da Fambrella’da geldiğini bildir.');
  // Works on any computer, also where nobody is signed in.
  expect(mail?.text).toContain('https://maps.google.com/?q=40.96811,29.03500');
  expect(subjects(john)).toEqual(['Zeynep needs help']);
  expect(subjects(zeynep)).toEqual([]);

  // Telling everybody a second time does not fill their mailbox.
  await kit.clock.advance('5m');
  expect(subjects(ayse)).toHaveLength(1);
  await end(zeynep, id);
  expect(subjects(ayse)).toEqual(['Zeynep yardım istiyor', 'Zeynep güvende']);
  expect(subjects(john)).toEqual(['Zeynep needs help', 'Zeynep is safe']);
});

test('where the family has not entered its home, the mail says that the position is known, with the way to it', async () => {
  const { ayse, john, zeynep } = await kit.family({
    members: { ayse: 'owner', john: { role: 'adult', lang: 'en' }, zeynep: 'child' },
  });
  await help(zeynep, { point: fix(north(-1200)) });
  const [mine, his] = [kit.mails(ayse.email)[0]?.text, kit.mails(john.email)[0]?.text];
  expect(mine).toContain('Konumu haritada');
  expect(mine).not.toContain('bilinmiyor');
  expect(his).toContain('Location on the map');
  for (const text of [mine, his]) expect(text).toContain('https://maps.google.com/?q=40.96811,29.03500');
});

test('without a position the mail leads to the app', async () => {
  const { ayse, zeynep } = await kit.family({ members: { ayse: 'owner', zeynep: 'child' } });
  const { id } = await help(zeynep);
  const text = kit.mails(ayse.email)[0]?.text;
  expect(text).toContain(`/sos/${id}`);
  expect(text).toContain('Konumu henüz bilinmiyor');
});

test('mails that do not get through are sent later, once each, and only while they are news', async () => {
  const { ayse, mehmet, zeynep } = await kit.family({
    members: { ayse: 'owner', mehmet: 'adult', zeynep: 'child' },
  });
  kit.mailProblem = 'the mail service is down';
  const first = await help(zeynep);
  kit.mailProblem = null;
  expect(kit.errors().length).toBeGreaterThan(0);
  await kit.clock.advance('1m');
  for (const member of [ayse, mehmet]) expect(subjects(member)).toEqual(['Zeynep yardım istiyor']);
  await end(zeynep, first.id);
  kit.clear();

  kit.mailProblem = 'the mail service is down';
  const second = await help(zeynep);
  await end(zeynep, second.id);
  kit.mailProblem = null;
  expect(kit.errors().length).toBeGreaterThan(0);
  await kit.clock.advance('1h');
  // Nobody reads hours later of an alarm that is over, nor of the end of one they never heard of.
  for (const member of [ayse, mehmet]) expect(subjects(member)).toEqual([]);
});

test('a silent one: only to whoever is meant to know, and to nobody who may be sharing a screen with the danger', async () => {
  const { kemal, ayse, zeynep, can } = await kit.family({
    members: { kemal: 'owner', ayse: 'admin', zeynep: 'adult', can: 'child' },
  });
  for (const member of [kemal, zeynep, can]) await member.phone.at(HOME);
  await ayse.phone.at(FAR);
  await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: [ayse.id, can.id], contacts: 'all' });
  const { id } = await help(zeynep, { kind: 'silent', point: fix(HOME) });

  const [mail] = kit.mails(ayse.email);
  expect(mail?.subject).toBe('Arama, mesaj atma: Zeynep sessizce yardım istiyor');
  expect(mail?.text).toContain('Bu e-postayı kimseye gösterme.');
  expect(mail?.text).not.toContain('+90 555 000 00 03');
  expect(subjects(kemal)).toEqual([]);
  expect(subjects(can)).toEqual([]);

  await end(zeynep, id);
  expect(kit.mails(ayse.email).at(-1)?.text).toContain('Başka kimseye söyleme.');
  expect(subjects(kemal)).toEqual([]);
  expect(subjects(can)).toEqual([]);

  // Ayşe has gone there. The mail that it is over would say all of it on a phone next to the danger.
  kit.clear();
  const { id: another } = await help(zeynep, { kind: 'silent', point: fix(HOME) });
  await kit.clock.advance('1m');
  await ayse.phone.at(HOME);
  await end(zeynep, another);
  expect(subjects(ayse)).toEqual(['Arama, mesaj atma: Zeynep sessizce yardım istiyor']);
  await kit.clock.advance('1m');
  await ayse.phone.at(FAR);

  // Made loud it is news for everybody, also for whoever has read of the silent one.
  kit.clear();
  const next = await help(zeynep, { kind: 'silent', point: fix(HOME) });
  await help(zeynep, { id: next.id, kind: 'sos', point: fix(HOME) });
  expect(subjects(kemal)).toEqual(['Zeynep yardım istiyor']);
  expect(subjects(ayse)).toEqual([
    'Arama, mesaj atma: Zeynep sessizce yardım istiyor',
    'Zeynep yardım istiyor',
  ]);
});
