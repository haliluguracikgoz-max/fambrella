import { eq } from 'drizzle-orm';
import { expect, test } from 'vitest';
import { events } from '../../db/schema/index.ts';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';

// Time passes here from test to test. It begins on Monday, 1 March 2027, at noon in Istanbul.
const kit = await createKit();
const ISTANBUL = 'Europe/Istanbul';

/** `istanbul('03-02 15:30')` */
const istanbul = (text: string) => new Date(`2027-${text.replace(' ', 'T')}:00+03:00`).toISOString();
const itIs = (text: string) =>
  kit.clock.jump(`${(Date.parse(istanbul(text)) - kit.clock.now().getTime()) / 1000}s`);

const local = (moment: string, timezone: string) =>
  new Intl.DateTimeFormat('sv', { dateStyle: 'short', timeStyle: 'short', timeZone: timezone })
    .format(new Date(moment))
    .slice(5);

/** What the phone of somebody rings for: when, title and text. */
const rings = async (who: TestMember, timezone = ISTANBUL): Promise<string[]> =>
  (await who.phone.get('/config')).reminders.map(
    (one: Json) => `${local(one.at, timezone)} ${one.title}: ${one.body}`,
  );

test('"Yarın" is not said any more after midnight, and what is past is not caught up on', async () => {
  const { ayse } = await kit.family({ members: { ayse: 'owner' } });
  const dentist = { title: 'Diş hekimi', kind: 'appointment', startsAt: istanbul('03-04 15:30') };
  await ayse.post('/events', dentist);
  const [tomorrow, today] = ['03-03 15:30 Diş hekimi: Yarın 15:30', '03-04 14:30 Diş hekimi: Bugün 15:30'];
  await itIs('03-03 20:00');
  // It rang at half past three and stays until it is seen or the day is over.
  expect(await rings(ayse)).toEqual([tomorrow, today]);
  await itIs('03-04 00:00');
  expect(await rings(ayse)).toEqual([today]);
  // Added at a quarter to three, an hour's notice would be too late.
  await itIs('03-04 14:45');
  await ayse.post('/events', { ...dentist, title: 'Eczane' });
  expect(await rings(ayse)).toEqual([today]);
  await itIs('03-04 16:30');
  expect(await rings(ayse)).toEqual([]);
});

test('a weekly call keeps its time in Istanbul when New York changes its clocks', async () => {
  await itIs('03-05 12:00');
  const { ayse, john } = await kit.family({
    members: { ayse: 'owner', john: { role: 'adult', lang: 'en', timezone: 'America/New_York' } },
  });
  await ayse.post('/events', {
    title: 'Görüntülü arama',
    kind: 'appointment',
    startsAt: istanbul('03-10 20:00'),
    memberIds: [ayse.id, john.id],
    repeat: { every: 'week' },
  });
  // New York changes to summer time on 14 March.
  const { items } = await john.get('/events', { from: '2027-03-01', to: '2027-03-31' });
  expect(items.map((event: Json) => local(event.startsAt, 'America/New_York'))).toEqual([
    '03-10 12:00',
    '03-17 13:00',
    '03-24 13:00',
    '03-31 13:00',
  ]);
  expect(kit.pushes(john).map(({ body }) => body)).toEqual([
    'Wednesday, March 10 at 12:00 · every week · added by Ayşe',
  ]);
  await itIs('03-12 12:00');
  expect(await rings(john, 'America/New_York')).toEqual([
    '03-16 13:00 Görüntülü arama: Tomorrow at 13:00',
    '03-17 12:00 Görüntülü arama: Today at 13:00',
  ]);
});

test('a daily one rings at the same hour when the clocks change', async () => {
  const zone = 'America/New_York';
  const { john } = await kit.family({ members: { john: { role: 'owner', lang: 'en', timezone: zone } } });
  // It is five in the morning of 12 March there, and at two on the 14th it becomes three.
  await john.post('/events', {
    title: 'Run',
    startsAt: '2027-03-12T08:00:00-05:00',
    remindMin: [60],
    repeat: { every: 'day' },
  });
  expect((await rings(john, zone)).slice(0, 4)).toEqual([
    '03-12 07:00 Run: Today at 08:00',
    '03-13 07:00 Run: Today at 08:00',
    '03-14 07:00 Run: Today at 08:00',
    '03-15 07:00 Run: Today at 08:00',
  ]);
});

test('something in three weeks rings when its week comes', async () => {
  await itIs('03-15 12:00');
  const { ayse } = await kit.family({ members: { ayse: 'owner' } });
  await ayse.post('/events', { title: 'Karne', startsAt: istanbul('04-05 10:00'), remindMin: [1440] });
  expect(await rings(ayse)).toEqual([]);
  expect(ayse.phone.received).toEqual([]);
  await itIs('03-29 12:00');
  expect(await rings(ayse)).toEqual(['04-04 10:00 Karne: Yarın 10:00']);
});

test('one occurrence rings differently from the others', async () => {
  await itIs('04-01 12:00');
  const { ayse } = await kit.family({ members: { ayse: 'owner' } });
  const { id } = await ayse.post('/events', {
    title: 'Yüzme',
    startsAt: istanbul('04-06 17:00'),
    remindMin: [60],
    repeat: { every: 'week' },
  });
  const path = `/events/${id}?scope=one&occurrence=2027-04-06`;
  await ayse.patch(path, { startsAt: istanbul('04-07 12:00'), remindMin: [30] });
  expect(await rings(ayse)).toEqual(['04-07 11:30 Yüzme: Bugün 12:00']);
  const { reminders } = await ayse.phone.get('/config');
  expect(reminders[0].link).toBe(`/calendar/${id}_2027-04-06?family=${ayse.familyId}`);
  await itIs('04-08 12:00');
  expect(await rings(ayse)).toEqual(['04-13 16:00 Yüzme: Bugün 17:00']);
});

test('deleted events are really gone after a month', async () => {
  await kit.ctx.cleanup.start();
  const { ayse } = await kit.family({ members: { ayse: 'owner' } });
  const { id } = await ayse.post('/events', { title: 'Yüzme', startsAt: istanbul('05-01 12:00') });
  await ayse.delete(`/events/${id}`);
  const stored = () => kit.ctx.db.select({ id: events.id }).from(events).where(eq(events.id, id));
  await kit.clock.jump('29d');
  expect(await stored()).toHaveLength(1);
  await kit.clock.jump('25h');
  expect(await stored()).toHaveLength(0);
});
