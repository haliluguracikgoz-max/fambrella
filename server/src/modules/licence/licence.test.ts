import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, test } from 'vitest';
import { localDay, plus, type Duration } from '../../core/time.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { BEHIND_PROXY, createPhones } from '../auth/testing.ts';
import { openWith, say } from '../chat/testing.ts';
import { stories as questions } from '../checkins/testing.ts';
import { HOME, north, stories } from '../sos/testing.ts';

const kit = await createKit({ env: BEHIND_PROXY });
const { ctx, clock } = kit;
const { newPhone, screens } = createPhones(kit);
const { help, end } = stories(kit);
const { set } = questions(kit);

const iso = (at: Date) => at.toISOString();
const inTime = (wait: Duration) => iso(plus(clock.now(), wait));
const types = (who: TestMember) =>
  who.phone.received.map(({ type }) => type).filter((type) => type !== 'config.changed');
const configOf = (who: TestMember) => who.phone.get('/config');
/** How somebody looks to somebody else in the family. */
const seen = async (viewer: TestMember, other: TestMember) => {
  const { members } = await viewer.get('/');
  return members.find((member: { id: string }) => member.id === other.id).presence;
};
/** Days in which nothing happens, except that the phones say that they are there. */
const pass = async (wait: Duration, ...people: TestMember[]) => {
  await clock.jump(wait);
  for (const { phone } of people) await phone.beat();
};
/** One hour is left. */
const lastHour = async (...people: TestMember[]) => {
  await pass('6d', ...people);
  await pass('23h', ...people);
};
const buy = (who: TestMember) => ctx.licence.grant(who.email);

/** A new phone with nobody's family on it. */
const signIn = async (email: string) => {
  const result = await newPhone().signIn(email);
  return { user: result.user, app: screens(result) };
};

const people: { phone: TestMember['phone'] }[] = [];
/** Ayşe pays, Mehmet has just begun. Zeynep has paid as well. */
const family = async () => {
  const { ayse, mehmet, zeynep } = await kit.family({
    members: { ayse: 'owner', mehmet: { role: 'adult', licence: 'trial' }, zeynep: 'adult' },
  });
  people.push(ayse, mehmet, zeynep);
  for (const { user } of [ayse, mehmet]) await user.put('/me/consents/health', { version: '1', given: true });
  await mehmet.phone.at(HOME);
  return { ayse, mehmet, zeynep };
};
const alone = async (name: string) => {
  const person = await kit.user(name, { licence: 'trial' });
  people.push(person);
  return person;
};
// Otherwise the phones of every earlier story would be asked every few minutes whether they are still there.
afterEach(async () => {
  for (const { phone } of people.splice(0)) await phone.offline();
});

describe('seven days', () => {
  test('begin with the first sign-in and are the same on every device', async () => {
    const until = inTime('7d');
    const { app, user } = await signIn('Selin@Example.com');
    const licence = {
      state: 'trial',
      until,
      renews: false,
      kind: null,
      store: null,
      alarms: true,
      alarmsWhenOff: true,
    };
    const me = await app.get('/me');
    expect(me.licence).toEqual({ ...licence, licenceId: expect.any(String) });
    expect(await app.get('/me/licence')).toEqual(me.licence);
    expect(JSON.stringify(me.licence)).not.toContain(user.id);

    await clock.jump('2d');
    const tablet = await signIn('selin@example.com');
    expect((await tablet.app.get('/me')).licence).toEqual(me.licence);
    const { licence: another } = await (await signIn('deniz@example.com')).app.get('/me');
    expect(another).toMatchObject({ state: 'trial', until: inTime('7d') });
    expect(another.licenceId).not.toBe(me.licence.licenceId);
  });

  test('are not there a second time for whoever deletes the account and comes back', async () => {
    const first = await signIn('kemal@example.com');
    const { licence } = await first.app.get('/me');
    await clock.jump('5d');
    await (await signIn('kemal@example.com')).app.delete('/me', { confirm: true });
    await clock.jump('1d');
    const again = await signIn('kemal@example.com');
    expect(again.user.id).not.toBe(first.user.id);
    expect((await again.app.get('/me')).licence).toEqual(licence);

    await again.app.delete('/me', { confirm: true });
    await clock.jump('1d');
    const { app } = await signIn('kemal@example.com');
    expect((await app.get('/me')).licence).toEqual({ ...licence, state: 'ended' });
    await app.post('/families', { name: 'Yılmaz' }).fails('licence_required');
  });

  test('end to the second, and the open app hears it', async () => {
    const selin = await alone('Selin');
    const { until } = await selin.get('/me/licence');
    await clock.jump('6d');
    await clock.jump('23h');
    await clock.to(plus(new Date(until), '-1s'));
    expect(await selin.get('/notifications')).toMatchObject({ items: [] });
    kit.clear();
    await clock.advance('1s');
    await selin.get('/notifications').fails('licence_required');
    const ended = { state: 'ended', until, renews: false, kind: null, store: null, alarms: true };
    expect(await selin.get('/me/licence')).toMatchObject(ended);
    expect(kit.events(selin, 'licence.changed')).toMatchObject([{ familyId: null, data: ended }]);
    expect(kit.pushes(selin)).toMatchObject([
      { type: 'licence.ended', title: 'Fambrella bu telefonda kapalı', notify: { link: '/licence' } },
    ]);
  });

  test('are nobody else’s business', async () => {
    const { ayse, mehmet } = await family();
    expect(JSON.stringify(await ayse.get('/'))).not.toMatch(/licence|trial/);
    expect((await kit.app.inject({ method: 'GET', url: '/v1/me/licence' })).statusCode).toBe(401);
    expect(await ctx.privacy.export(mehmet.userId)).toMatchObject({ licence: { state: 'trial' } });
  });
});

describe('when it has ended', () => {
  test('the family is told once, sees that the app is off, and nothing of the phone any more', async () => {
    const { ayse, mehmet, zeynep } = await family();
    expect(await seen(ayse, mehmet)).toMatchObject({ state: 'ok', off: false });
    await lastHour(ayse, mehmet, zeynep);
    await mehmet.phone.at(HOME);
    kit.clear();
    await clock.advance('1h');
    for (const other of [ayse, zeynep]) {
      expect(kit.pushes(other)).toMatchObject([
        {
          type: 'member.off',
          title: 'Mehmet: Fambrella kapalı',
          data: { memberId: mehmet.id },
          notify: { link: `/member/${mehmet.id}` },
        },
      ]);
      const presence = kit.events(other, 'presence.changed').at(-1)?.data;
      expect(presence).toMatchObject({ memberId: mehmet.id, presence: { state: 'paused', off: true } });
    }
    const { lastSeenAt, ...rest } = await seen(ayse, mehmet);
    expect(rest).toEqual({ state: 'paused', off: true, battery: null, ringer: null, place: null });

    // The phone goes on saying that it is there, because it has to hear when the app is on again.
    kit.clear();
    await clock.advance('1h');
    await mehmet.phone.beat({ battery: { pct: 3, charging: false } });
    await mehmet.phone.at(north(500));
    expect(await seen(ayse, mehmet)).toEqual({ ...rest, lastSeenAt });
    expect(await ayse.get(`/members/${mehmet.id}/protection`)).toMatchObject({
      off: true,
      guards: {},
      link: { connected: false },
    });
    await pass('2d', ayse, mehmet, zeynep);
    expect([...types(ayse), ...types(zeynep)]).toEqual([]);
    expect(kit.events(ayse, 'location.updated')).toEqual([]);
  });

  test('the phone knows that it is off: no places, no sensors, no reminders, no list of the others', async () => {
    const { ayse, mehmet } = await family();
    await lastHour(ayse, mehmet);
    await mehmet.post('/meds', {
      memberId: mehmet.id,
      name: 'Ventolin',
      dose: '1 puf',
      times: ['12:30'],
      days: { kind: 'daily' },
    });
    await set(mehmet, mehmet, { inactivity: { enabled: true } });
    const before = await configOf(mehmet);
    expect(before).toMatchObject({ off: false, inactivity: { enabled: true } });
    expect(before.reminders.length).toBeGreaterThan(0);

    await clock.advance('1h');
    const config = await configOf(mehmet);
    expect(config.version).toBeGreaterThan(before.version);
    expect(config).toMatchObject({
      off: true,
      alarms: true,
      tracking: { enabled: false, viewerCount: 0, live: null },
      reminders: [],
      geofences: [],
      inactivity: { enabled: false },
      crash: { enabled: false },
      summary: null,
    });
    // Ayşe’s phone shows it too, and does not say that one more person sees her.
    const { summary, tracking } = await configOf(ayse);
    expect(tracking.viewerCount).toBe(1);
    expect(summary.members.find((one: { memberId: string }) => one.memberId === mehmet.id)).toMatchObject({
      state: 'paused',
      off: true,
    });
  });

  test('nobody asks whether they are fine, neither the family nor the server', async () => {
    const { ayse, mehmet, zeynep } = await family();
    await set(mehmet, mehmet, { inactivity: { enabled: true, hours: 6 } });
    await pass('7d', ayse, mehmet, zeynep);
    kit.clear();
    const { message } = await ayse.post('/checkins', { memberIds: [mehmet.id] }).fails('conflict');
    expect(message).toBe('Mehmet: Fambrella telefonunda kapalı, sorun ulaşmaz. Ara.');
    // Of several people the others are asked.
    const { items } = await ayse.post('/checkins', { memberIds: [mehmet.id, zeynep.id] });
    expect(items).toHaveLength(1);
    await zeynep.post(`/checkins/${items[0].id}/answer`, { answer: 'ok' });
    await pass('3d', ayse, mehmet, zeynep);
    expect(types(mehmet)).toEqual([]);
    expect(await ayse.get('/checkins', { state: 'recent' })).toMatchObject({ items: [{ toId: zeynep.id }] });
  });

  test('they hear nothing of the family, and see nobody', async () => {
    const { ayse, mehmet, zeynep } = await family();
    const chat = await openWith(ayse, mehmet);
    await pass('7d', ayse, mehmet, zeynep);
    kit.clear();
    await say(ayse, chat, 'Akşam yemeği 7’de');
    await ayse.phone.at(north(900));
    await ayse.put('/mood', { day: localDay(clock.now(), 'Europe/Istanbul'), level: 2 });
    await zeynep.phone.beat({ battery: { pct: 2, charging: false } });
    await clock.advance('1h');
    expect(types(mehmet)).toEqual([]);
    expect(kit.events(mehmet)).toEqual([]);
    // To leave the family, or to hand it over, they still have to see who is in it.
    const { members } = await mehmet.get('/');
    expect(members).toHaveLength(3);
    expect(members.filter((one: { presence: unknown }) => one.presence !== null)).toMatchObject([
      { id: mehmet.id, presence: { off: true } },
    ]);
    await mehmet.post('/leave');
    expect(await mehmet.user.get('/me')).toMatchObject({ memberships: [] });
  });

  test('a button from before does nothing any more, but one of an emergency does', async () => {
    const { ayse, mehmet } = await family();
    const chat = await openWith(ayse, mehmet);
    await lastHour(ayse, mehmet);
    await say(ayse, chat, 'Neredesin?');
    const [message] = kit.pushes(mehmet, 'chat.message');
    await clock.advance('1h');
    if (!message) throw new Error('No message');
    const reply = message.notify?.actions.find((action) => action.id === 'reply');
    await expect(mehmet.phone.press(message, reply?.id ?? 'reply', 'Yoldayım')).rejects.toThrow('402');

    const { id } = await help(ayse);
    const [alarm] = kit.pushes(mehmet, 'sos.start');
    if (!alarm) throw new Error('No alarm');
    await mehmet.phone.press(alarm, 'coming');
    const { responses } = await ayse.user.get(`/me/sos/${id}`);
    expect(responses).toContainEqual(
      expect.objectContaining({ memberId: mehmet.id, comingAt: iso(clock.now()) }),
    );
    await end(ayse, id);
  });

  test('a licence opens everything again, and nobody is asked for the days without it', async () => {
    const { ayse, mehmet, zeynep } = await family();
    await set(mehmet, mehmet, { inactivity: { enabled: true, hours: 6 } });
    await pass('9d', ayse, mehmet, zeynep);
    kit.clear();
    await buy(mehmet);
    await kit.settle();
    expect(kit.events(mehmet, 'licence.changed')).toMatchObject([{ data: { state: 'active', until: null } }]);
    expect(kit.events(ayse, 'presence.changed').at(-1)?.data.presence).toMatchObject({ off: false });
    // What the family was told is not true any more, so it goes away.
    expect(ayse.phone.received).toContainEqual(
      expect.objectContaining({ type: 'cancel', data: expect.objectContaining({ tag: expect.any(String) }) }),
    );
    expect(await configOf(mehmet)).toMatchObject({ off: false, tracking: { viewerCount: 2 } });
    await mehmet.phone.at(HOME);
    expect(kit.events(zeynep, 'location.updated')).toHaveLength(1);
    await clock.advance('5h');
    expect(types(mehmet).filter((type) => type.startsWith('checkin'))).toEqual([]);
  });
});

describe('an emergency costs nothing', () => {
  test('whoever is off calls for help, and is seen until it is over', async () => {
    const { ayse, mehmet, zeynep } = await family();
    await pass('8d', ayse, mehmet, zeynep);
    kit.clear();
    expect((await configOf(mehmet)).sos.smsRecipients.length).toBeGreaterThan(0);
    const { id } = await help(mehmet, { point: null });
    for (const other of [ayse, zeynep]) expect(kit.pushes(other, 'sos.start')).toHaveLength(1);
    await mehmet.phone.beat({ battery: { pct: 41, charging: false } });
    await mehmet.phone.at(north(300));
    expect(await seen(ayse, mehmet)).toMatchObject({ state: 'sos', off: true, battery: { pct: 41 } });
    expect(kit.events(ayse, 'location.updated').at(-1)?.data).toMatchObject({ memberId: mehmet.id });
    expect((await configOf(mehmet)).tracking.live).not.toBeNull();

    await end(mehmet, id);
    await clock.advance('1m');
    kit.clear();
    await mehmet.phone.at(north(600));
    expect(await seen(ayse, mehmet)).toMatchObject({ state: 'paused', off: true, battery: null });
    expect(kit.events(ayse, 'location.updated')).toEqual([]);
  });

  test('they hear a call for help, see where the person is, and hear that it is over', async () => {
    const { ayse, mehmet } = await family();
    await pass('8d', ayse, mehmet);
    kit.clear();
    const { id } = await help(ayse);
    expect(kit.pushes(mehmet, 'sos.start')).toHaveLength(1);
    await ayse.phone.at(north(200));
    expect(kit.events(mehmet, 'location.updated')).toHaveLength(1);
    expect(await mehmet.user.get(`/me/sos/${id}`)).toMatchObject({ id });
    await mehmet.post(`/sos/${id}/respond`, { state: 'coming' });
    await end(ayse, id);
    expect(types(mehmet)).toContain('sos.end');
    kit.clear();
    await ayse.phone.at(north(400));
    expect(kit.events(mehmet, 'location.updated')).toEqual([]);
  });

  test('a siren rings, and the last step of an alarm reaches them, not the first', async () => {
    const { ayse, mehmet, zeynep } = await family();
    await zeynep.put(`/members/${zeynep.id}/close-contacts`, { memberIds: [mehmet.id] });
    await pass('8d', ayse, mehmet, zeynep);
    kit.clear();
    const siren = await ayse.post('/sirens', { id: randomUUID(), memberIds: [mehmet.id] });
    expect(kit.pushes(mehmet, 'siren.start')).toHaveLength(1);
    expect(siren.targets).toMatchObject([{ memberId: mehmet.id }]);
    await ayse.post(`/sirens/${siren.id}/stop`);

    kit.clear();
    const { id } = await zeynep.post('/timers', { minutes: 15, alertIds: [mehmet.id, ayse.id] });
    // Ayşe’s phone is in total silence, so somebody else has to hear it.
    ayse.phone.canRing = false;
    await clock.advance('17m');
    expect([ayse, mehmet].map((who) => kit.pushes(who, 'timer.alert').length)).toEqual([1, 0]);
    await clock.advance('1m');
    expect(kit.pushes(mehmet, 'timer.alert')).toHaveLength(1);
    expect(await mehmet.get(`/timers/${id}`)).toMatchObject({ status: 'alerted' });
  });

  test('of a silent call for help nobody who is left out notices anything', async () => {
    const { ayse, mehmet, zeynep } = await family();
    await mehmet.put(`/members/${mehmet.id}/silent-sos`, { to: [ayse.id], contacts: 'all' });
    await lastHour(ayse, mehmet, zeynep);
    const { id } = await help(mehmet, { kind: 'silent' });
    kit.clear();
    await clock.advance('1h');
    // It ends as on any other phone, to the second.
    expect(types(zeynep)).toEqual(['member.off']);
    expect(await seen(zeynep, mehmet)).toMatchObject({ state: 'paused', off: true, battery: null });
    expect(await seen(ayse, mehmet)).toMatchObject({ state: 'sos' });
    kit.clear();
    await mehmet.phone.at(north(700));
    expect(kit.events(ayse, 'location.updated')).toHaveLength(1);
    expect(kit.events(zeynep)).toEqual([]);
    await end(mehmet, id);
    await clock.advance('1h');
    expect(types(zeynep)).toEqual([]);
  });

  test('they decide who hears a silent one, and end it so that somebody does not see them any more', async () => {
    const { ayse, mehmet, zeynep } = await family();
    await pass('8d', ayse, mehmet, zeynep);
    const choice = `/members/${mehmet.id}/silent-sos`;
    await mehmet.put(choice, { to: [ayse.id], contacts: 'all' });
    const { id } = await help(mehmet, { kind: 'silent' });
    expect(kit.pushes(ayse, 'sos.start')).toHaveLength(1);
    expect(await mehmet.get(choice)).toMatchObject({ to: [ayse.id] });
    await mehmet.put(`/shares/${zeynep.id}`, { mode: 'off' });
    await end(mehmet, id);
    await buy(mehmet);
    kit.clear();
    await mehmet.phone.at(north(500));
    expect(kit.events(ayse, 'location.updated')).toHaveLength(1);
    expect(kit.events(zeynep, 'location.updated')).toEqual([]);
  });
});

describe('whatever runs at the end runs on', () => {
  test('a timer, and the app is off within a minute after it', async () => {
    const { ayse, mehmet } = await family();
    await lastHour(ayse, mehmet);
    const timer = await mehmet.post('/timers', { minutes: 90, alertIds: [ayse.id] });
    kit.clear();
    await clock.advance('1h');
    expect(await mehmet.user.get('/me/licence')).toMatchObject({ state: 'ended' });
    expect(kit.events(mehmet, 'licence.changed')).toHaveLength(1);
    expect(types(ayse)).toEqual([]);
    expect(await seen(ayse, mehmet)).toMatchObject({ state: 'ok', off: false });
    expect((await configOf(mehmet)).reminders).toMatchObject([
      { kind: 'timer', sound: 'soft' },
      { kind: 'timer', sound: 'urgent' },
    ]);
    await mehmet.post('/timers', { minutes: 15, alertIds: [ayse.id] }).fails('licence_required');
    await clock.advance('10m');
    await mehmet.post(`/timers/${timer.id}/done`);
    await clock.advance('1m');
    expect(types(ayse)).toEqual(['member.off']);
    expect(await configOf(mehmet)).toMatchObject({ off: true, reminders: [] });
  });

  test('a question, for whoever was asked and for whoever asked', async () => {
    const { ayse, mehmet, zeynep } = await family();
    await lastHour(ayse, mehmet, zeynep);
    await clock.advance('55m');
    const { items: toMehmet } = await ayse.post('/checkins', { memberIds: [mehmet.id] });
    const { items: byMehmet } = await mehmet.post('/checkins', { memberIds: [zeynep.id] });
    await clock.advance('6m');
    expect(await seen(ayse, mehmet)).toMatchObject({ off: false });
    await mehmet.post(`/checkins/${toMehmet[0].id}/answer`, { answer: 'ok' });
    await clock.advance('1m');
    expect(await seen(ayse, mehmet)).toMatchObject({ off: false });
    const { items: another } = await ayse.post('/checkins', { memberIds: [mehmet.id] });
    kit.clear();
    await zeynep.post(`/checkins/${byMehmet[0].id}/answer`, { answer: 'ok' });
    expect(types(mehmet).some((type) => type.startsWith('checkin'))).toBe(true);
    await clock.advance('1m');
    expect(await seen(ayse, mehmet)).toMatchObject({ off: false });
    await mehmet.post(`/checkins/${another[0].id}/answer`, { answer: 'ok' });
    await clock.advance('1m');
    expect(await seen(ayse, mehmet)).toMatchObject({ off: true });
  });

  test('a trip, for whoever is on the way and for whoever sees them on it', async () => {
    const { ayse, mehmet, zeynep } = await family();
    const go = (who: TestMember, follower: TestMember) =>
      who.post('/trips', {
        id: randomUUID(),
        dest: { ...north(3000), name: 'Durak' },
        followerIds: [follower.id],
      });
    await lastHour(ayse, mehmet, zeynep);
    await clock.advance('55m');
    const [own, followed] = [await go(mehmet, ayse), await go(zeynep, mehmet)];
    await clock.advance('10m');
    expect(await mehmet.get(`/trips/${followed.id}`)).toMatchObject({ status: 'active' });
    await mehmet.post(`/trips/${own.id}/end`);
    await clock.advance('1m');
    expect(await seen(ayse, mehmet)).toMatchObject({ off: false });
    kit.clear();
    await zeynep.post(`/trips/${followed.id}/end`);
    expect(types(mehmet).some((type) => type.startsWith('trip'))).toBe(true);
    await clock.advance('1m');
    expect(await seen(ayse, mehmet)).toMatchObject({ off: true });
    // Nobody relies on somebody who does not see them.
    const { message } = await go(zeynep, mehmet).fails('conflict');
    expect(message).toBe('Mehmet: Fambrella bu telefonda kapalı. Başka birini seç.');
  });

  test('a siren, as long as it rings', async () => {
    const { ayse, mehmet } = await family();
    await lastHour(ayse, mehmet);
    await clock.advance('58m');
    await ayse.post('/sirens', { id: randomUUID(), memberIds: [mehmet.id] });
    await clock.advance('5m');
    expect(await seen(ayse, mehmet)).toMatchObject({ off: false });
    await clock.advance('10m');
    expect(await seen(ayse, mehmet)).toMatchObject({ off: true });
  });

  test('a loud call for help', async () => {
    const { ayse, mehmet } = await family();
    await lastHour(ayse, mehmet);
    const { id } = await help(mehmet);
    kit.clear();
    await clock.advance('2h');
    expect(types(ayse).filter((type) => type === 'member.off')).toEqual([]);
    expect(await seen(ayse, mehmet)).toMatchObject({ state: 'sos', off: false });
    await end(mehmet, id);
    await clock.advance('1m');
    expect(await seen(ayse, mehmet)).toMatchObject({ state: 'paused', off: true });
  });
});
