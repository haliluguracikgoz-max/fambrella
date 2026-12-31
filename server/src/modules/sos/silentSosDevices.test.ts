import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember, type TestUser } from '../../testing/kit.ts';
import { openWith, say } from '../chat/testing.ts';
import { FAR, fix, HOME, north, stories } from './testing.ts';

/**
 * Zeynep hides with her phone, and Kemal, whom she has left out, holds her tablet. Everything he can look at there is
 * compared with a phone that is switched off in `silentSosOtherDevice.test.ts`. Here stands what still comes and goes on
 * it, and what the phone that called keeps.
 */
const kit = await createKit();
const { end, from, help } = stories(kit);

type Device = { user: TestUser; fid: string; zeynep: TestMember };
const on = ({ user, fid, zeynep }: Device) => {
  const get = (path: string, query?: Record<string, string>) => user.get(`/families/${fid}${path}`, query);
  return {
    get,
    post: (path: string, body?: Json) => user.post(`/families/${fid}${path}`, body),
    /** How many points of her way it shows today. */
    points: async (): Promise<number> => {
      const day = kit.clock.now().toISOString().slice(0, 10);
      return (await get(`/members/${zeynep.id}/history`, { day })).points.length;
    },
    /** How many are in the file she can download there. */
    exported: async (): Promise<number> => (await user.get('/me/export')).positions.length,
    lastSeen: async (): Promise<string> =>
      (await get('')).members.find((one: Json) => one.id === zeynep.id).presence.lastSeenAt,
  };
};
const came = (user: { phone: TestUser['phone'] }, type: string) =>
  user.phone.received.filter((message) => message.type === type);

async function family() {
  const all = await kit.family({ members: { kemal: 'owner', ayse: 'admin', zeynep: 'adult' } });
  const { kemal, ayse, zeynep } = all;
  const tablet = await kit.user('Zeynep', { email: zeynep.email, kind: 'tablet' });
  for (const member of [kemal, zeynep]) await member.phone.at(HOME);
  await ayse.phone.at(FAR);
  await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: [ayse.id], contacts: 'all' });
  const fid = zeynep.familyId;
  const views = { hers: on({ user: zeynep.user, fid, zeynep }), his: on({ user: tablet, fid, zeynep }) };
  kit.clear();
  return { ...all, tablet, ...views };
}
const silently = (who: { phone: TestMember['phone'] }) => help(who, { kind: 'silent', point: fix(HOME) });

describe('what the family sends her meanwhile', () => {
  test('a message is on the tablet at once and without a sound, and has arrived for Kemal as on any day', async () => {
    const { kemal, zeynep, tablet, his } = await family();
    const talk = await openWith(kemal, zeynep);
    const { id } = await silently(zeynep);
    await kit.clock.advance('1m');

    await say(kemal, talk, 'Neredesin?');
    expect(came(tablet, 'chat.message')).toMatchObject([
      { body: 'Neredesin?', notify: { sound: 'none' }, data: { quiet: true } },
    ]);
    expect(came(zeynep, 'chat.message')).toEqual([]);
    const [message] = (await kemal.get(`/conversations/${talk}/messages`)).items;
    expect(message).toMatchObject({ body: 'Neredesin?', deliveredTo: [zeynep.id], readBy: [] });

    // Whoever reads it on the tablet has read it, and her phone is not there for that.
    const before = await his.lastSeen();
    await his.post(`/conversations/${talk}/read`, { messageId: message.id });
    const [read] = (await kemal.get(`/conversations/${talk}/messages`)).items;
    expect(read.readBy).toEqual([zeynep.id]);
    expect(await his.lastSeen()).toBe(before);

    // What nobody has read there waits for her phone.
    await say(kemal, talk, 'Aç şunu');
    await end(zeynep, id);
    expect(came(zeynep, 'chat.message')).toMatchObject([{ body: 'Aç şunu' }]);
  });

  test('a siren shows its card there and does not ring, and for Kemal her phone cannot be reached', async () => {
    const { kemal, zeynep, tablet } = await family();
    await silently(zeynep);
    await kit.clock.advance('1m');
    const id = randomUUID();
    await kemal.post('/sirens', { id, memberIds: [zeynep.id] });
    const [siren] = came(tablet, 'siren.start');
    expect(siren).toMatchObject({ priority: 'critical', notify: { sound: 'none' }, data: { quiet: true } });
    expect(came(zeynep, 'siren.start')).toEqual([]);
    await kit.clock.advance('11s');
    const state = async () =>
      (await kemal.get('/sirens')).items.find((one: Json) => one.id === id).targets[0].state;
    expect(await state()).toBe('unreachable');

    // "Buradayım" on the tablet is an answer like on any other day.
    if (siren) await tablet.phone.press(siren, 'answer');
    expect(await state()).toBe('answered');
    expect(kit.pushes(kemal, 'siren.answered')).toMatchObject([{ title: 'Zeynep: Buradayım' }]);
  });

  test('reminders come there without a sound until it is over', async () => {
    const { ayse, zeynep, tablet, hers } = await family();
    await hers.post('/timers', { minutes: 60, alertIds: [ayse.id] });
    const sounds = async () =>
      (await tablet.phone.get('/config')).reminders.map(({ sound }: Json) => sound).toSorted();
    expect(await sounds()).toEqual(['soft', 'urgent']);
    const { id } = await silently(zeynep);
    expect(await sounds()).toEqual(['none', 'none']);
    await end(zeynep, id);
    expect(await sounds()).toEqual(['soft', 'urgent']);
  });
});

describe('what is done on the tablet', () => {
  test('everybody hears it as always, and nothing moves "seen last" of her phone', async () => {
    const { kemal, zeynep, tablet, his } = await family();
    await silently(zeynep);
    await kit.clock.advance('10m');
    const before = await his.lastSeen();
    const { items } = await kemal.post('/checkins', { memberIds: [zeynep.id] });
    const [question] = came(tablet, 'checkin.ask');
    expect(question).toMatchObject({ notify: { sound: 'none' }, data: { quiet: true } });
    expect(came(zeynep, 'checkin.ask')).toEqual([]);
    if (question) await tablet.phone.press(question, 'help');

    // "Yardım lazım" does not wait behind an SOS of which nobody may know there.
    expect(await his.get(`/checkins/${items[0].id}`)).toMatchObject({ state: 'help', endedBy: 'answer' });
    expect(kit.pushes(kemal, 'checkin.help')).toHaveLength(1);
    expect(await his.lastSeen()).toBe(before);
    const { members } = await kemal.get('/');
    expect(members.find((one: Json) => one.id === zeynep.id).presence.lastSeenAt).toBe(before);
  });

  test('a silent press there joins the one that runs, and from then on neither of the two shows where she is', async () => {
    const { zeynep, tablet, hers, his } = await family();
    const { id } = await silently(zeynep);
    await kit.clock.advance('5m');
    await zeynep.phone.at(north(500));
    const [phone, there] = [await hers.points(), await his.points()];
    expect(phone).toBeGreaterThan(there);

    expect((await silently(tablet)).id).toBe(id);
    await kit.clock.advance('5m');
    await zeynep.phone.at({ ...north(500), lng: 29.039 });
    await kit.clock.advance('5m');
    await zeynep.phone.at({ ...north(900), lng: 29.039 });
    // Nobody can say any more which of the two she is holding.
    expect(await his.points()).toBe(there);
    expect(await hers.points()).toBe(phone);
  });
});

describe('the phone that called', () => {
  test('has the whole way, also after a new start and a new link, and the tablet never gets it', async () => {
    const { zeynep, hers, his } = await family();
    const before = await his.points();
    const { id } = await silently(zeynep);
    // Round corners, because the line on the map leaves out what lies on a straight way.
    for (const [metres, lng] of [
      [300, 29.035],
      [300, 29.039],
      [600, 29.039],
    ] as const) {
      await kit.clock.advance('4m');
      await zeynep.phone.at({ ...north(metres), lng });
    }
    const whole = await hers.points();
    expect(whole).toBeGreaterThan(before + 2);
    expect(await his.points()).toBe(before);

    await zeynep.phone.offline();
    await zeynep.screen.close();
    await zeynep.phone.online();
    await zeynep.screen.open();
    expect(await hers.points()).toBe(whole);
    await end(zeynep, id);
    await kit.clock.advance('1h');
    expect(await hers.points()).toBe(whole);
    expect(await his.points()).toBe(before);
    expect(await hers.exported()).toBeGreaterThan((await his.exported()) + 2);
  });

  test('is the only one that hears of the SOS', async () => {
    const { zeynep, tablet } = await family();
    const { id } = await silently(zeynep);
    await kit.clock.advance('1m');
    await zeynep.phone.at(north(100));
    await end(zeynep, id);
    await kit.clock.advance('1m');

    const about = (who: { phone: TestMember['phone'] }) =>
      who.phone.received.filter(({ type }) => /^(sos|live)\./.test(type)).map(({ type }) => type);
    expect(about(zeynep)).toContain('sos.end');
    expect(about(tablet)).toEqual([]);
    expect((await tablet.get('/me/sos')).items).toEqual([]);
    await tablet.get(`/me/sos/${id}`).fails('not_found');
  });

  test('is the only one that mentions a trip from that time, also when the clock ends it', async () => {
    const { ayse, zeynep, tablet, hers, his } = await family();
    await silently(zeynep);
    await zeynep.post('/trips', {
      id: randomUUID(),
      dest: { name: 'Karakol', ...north(5000) },
      followerIds: [ayse.id],
      dueAt: from()('30m'),
    });
    await kit.clock.advance('4h');
    expect((await hers.get('/trips')).items).toMatchObject([{ status: 'ended', endedBy: 'time' }]);
    const shown = [
      tablet.screen.events,
      tablet.phone.received,
      await tablet.get('/notifications'),
      await his.get('/feed'),
      await his.get('/trips'),
    ];
    expect(JSON.stringify(shown)).not.toMatch(/trip|Karakol|Yolculuk/);
  });

  test('whatever the tablet shows of it, it also shows that the phone was there', async () => {
    const { kemal, ayse, zeynep, his } = await family();
    const apart = await openWith(ayse, zeynep);
    const at = from();
    await silently(zeynep);
    await kit.clock.advance('10m');
    await say(zeynep, apart, 'Birazdan ararım');
    const { items } = await his.get(`/conversations/${apart}/messages`);
    expect(items[0]).toMatchObject({ body: 'Birazdan ararım' });
    expect(await his.lastSeen()).toBe(at('10m'));
    // The two phones that lie next to each other say the same.
    const { members } = await kemal.get('/');
    expect(members.find((one: Json) => one.id === zeynep.id).presence.lastSeenAt).toBe(at('10m'));
  });
});

test('nobody is left out: her tablet shows her way, and still nothing of the SOS', async () => {
  const { zeynep, tablet, hers, his } = await family();
  await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: 'family', contacts: 'all' });
  const before = await his.points();
  await silently(zeynep);
  await kit.clock.advance('4m');
  await zeynep.phone.at(north(500));
  expect(await his.points()).toBeGreaterThan(before);
  expect(await his.points()).toBe(await hers.points());
  expect((await tablet.get('/me/sos')).items).toEqual([]);
  expect((await tablet.phone.get('/config')).sos.activeId).toBeNull();
});
