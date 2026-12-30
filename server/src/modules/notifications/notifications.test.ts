import { describe, expect, test } from 'vitest';
import type { Notification } from '../../core/notify.ts';
import { createKit, type Json, type TestMember } from '../../testing/kit.ts';
import { leave } from '../../testing/later.ts';

const kit = await createKit();
const { ctx, clock } = kit;

const ALL_ON = {
  arrivals: true,
  battery: true,
  moods: true,
  chat: true,
  calendar: true,
  lists: true,
  meds: true,
  family: true,
};

/** Can has two families, for example because his parents live apart. */
const twoHomes = async () => {
  const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
  const { mehmet, can: there } = await kit.family({
    name: 'Kaya',
    members: { mehmet: 'owner', can: { role: 'child', user: can.user } },
  });
  return { ayse, can, mehmet, there };
};
const tell = async (to: TestMember, title: string, more: Partial<Notification<'test.note'>> = {}) => {
  const words = { title, body: 'x', tag: title, link: '/today' };
  const { familyId, id } = to;
  await ctx.notify({ type: 'test.note', familyId, to: [id], channel: 'family', ...words, data: {}, ...more });
  await clock.advance('1m');
};
const listOf = async ({ user }: TestMember, query = {}): Promise<Json> => user.get('/notifications', query);
const titlesOf = async (who: TestMember) => (await listOf(who)).items.map(({ title }: Json) => title);
const heard = (who: TestMember) => kit.pushes(who).map(({ title }) => title);

describe('the list', () => {
  test('has what came from every family and about the person, newest first, page by page', async () => {
    const { ayse, can, there } = await twoHomes();
    const at = clock.now().toISOString();
    await tell(can, 'one', { about: ayse.id });
    await tell(there, 'two');
    const words = { title: 'three', body: 'x', tag: 'three' };
    await ctx.tellPerson(can.userId, { type: 'test.note', channel: 'family', ...words, data: {} });

    const { items, nextBefore } = await listOf(can, { limit: 2 });
    expect(items).toMatchObject([
      { title: 'three', familyId: null, subjectId: null, link: null },
      { title: 'two', familyId: there.familyId, subjectId: null },
    ]);
    expect(await listOf(can, { limit: 2, before: nextBefore })).toEqual({
      items: [
        {
          id: expect.any(String),
          at,
          familyId: can.familyId,
          type: 'test.note',
          subjectId: ayse.id,
          title: 'one',
          body: 'x',
          link: `/today?family=${can.familyId}`,
          read: false,
        },
      ],
      nextBefore: null,
    });
    expect(await titlesOf(ayse)).toEqual([]);
  });

  test('knows what was read, on every device', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    for (const who of [ayse, can]) for (const title of ['one', 'two', 'three']) await tell(who, title);
    const [, second] = (await listOf(can)).items;
    // Twice, because the first answer may get lost.
    for (const _ of [1, 2]) await can.user.post('/notifications/read', { upTo: second.at });

    const tablet = await kit.user('Can', { email: can.email, kind: 'tablet' });
    const { items } = await tablet.get('/notifications');
    expect(items.map(({ title, read }: Json) => [title, read])).toEqual([
      ['three', false],
      ['two', true],
      ['one', true],
    ]);
    expect((await listOf(ayse)).items.map(({ read }: Json) => read)).toEqual([false, false, false]);
  });

  test('forgets a family the person has left, and everything after ninety days', async () => {
    const { can, there } = await twoHomes();
    await tell(can, 'one');
    await tell(there, 'two');
    await leave(kit, there);
    expect(await titlesOf(can)).toEqual(['one']);

    await ctx.cleanup.start();
    await clock.jump('89d');
    expect(await titlesOf(can)).toEqual(['one']);
    await clock.jump('2d');
    expect(await titlesOf(can)).toEqual([]);
  });

  test('is in the file with one’s data, with the switches', async () => {
    const { can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const at = clock.now();
    await tell(can, 'one');
    await can.put('/notification-prefs', { moods: false });
    expect((await ctx.privacy.export(can.userId))['notifications']).toEqual({
      list: [{ at, title: 'one', body: 'x' }],
      switches: [{ familyId: can.familyId, ...ALL_ON, moods: false }],
    });
  });
});

describe('the switches', () => {
  test('are all on, change one by one, and count in one family only', async () => {
    const { can, there } = await twoHomes();
    expect(await can.get('/notification-prefs')).toEqual(ALL_ON);
    expect(await can.put('/notification-prefs', { lists: false })).toEqual({ ...ALL_ON, lists: false });
    expect(await can.put('/notification-prefs', { chat: false, lists: true })).toEqual({
      ...ALL_ON,
      chat: false,
    });
    expect(await can.put('/notification-prefs', {})).toEqual({ ...ALL_ON, chat: false });
    expect(await there.get('/notification-prefs')).toEqual(ALL_ON);

    await tell(can, 'here', { pref: 'chat' });
    await tell(there, 'there', { pref: 'chat' });
    await tell(can, 'something else', { pref: 'lists' });
    expect(heard(can)).toEqual(['there', 'something else']);
    expect(await titlesOf(can)).toEqual(['something else', 'there']);
  });

  test('do not hold back what is critical', async () => {
    const { can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    await can.put('/notification-prefs', { family: false });
    await tell(can, 'help', { pref: 'family', priority: 'critical' });
    expect(heard(can)).toEqual(['help']);
  });

  test('know only their own names, and nobody outside the family learns that it exists', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    await ayse.put('/notification-prefs', { lists: 'no' }).fails('invalid_request');
    const { kemal } = await kit.family({ name: 'Demir', members: { kemal: 'owner' } });
    const theirs = `/families/${ayse.familyId}/notification-prefs`;
    await kemal.user.get(theirs).fails('not_found');
    await kemal.user.put(theirs, { lists: false }).fails('not_found');
  });
});
