import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, test } from 'vitest';
import { z } from 'zod';
import {
  approximatePositions,
  closeContacts,
  devices,
  families,
  invites,
  media,
  members,
  positions,
  users,
} from '../db/schema/index.ts';
import { join } from '../modules/families/membership.ts';
import { createKit, type TestMember, type TestUser } from '../testing/kit.ts';
import type { BusEvents } from './bus.ts';
import type { FbModule } from './ctx.ts';
import { familyRoutes } from './http.ts';
import { plus } from './time.ts';

/** Two routes as the module `sos` has them: only the first one also answers whoever left while an SOS is theirs. */
const probe: FbModule = {
  name: 'probe',
  async register(app, ctx) {
    const schema = { response: { 200: z.object({ hasLeft: z.boolean() }) } };
    const answers = (path: string, options = {}) =>
      familyRoutes(
        app,
        ctx,
        (family) => void family.get(path, { schema }, ({ me }) => ({ hasLeft: me.hasLeft })),
        options,
      );
    await answers('/probe/sos', { evenAfterLeaving: true });
    await answers('/probe');
    ctx.actions.handle('test.press', async ({ payload }) => void pressed.push(payload.value));
    ctx.actions.handle('sos.test', async ({ payload }) => void pressed.push(payload.value));
    ctx.media.kind('test', { types: ['image/png'], maxBytes: 1000, mayRead: async () => true });
  },
};
let pressed: string[] = [];

const kit = await createKit({ modules: [probe] });
const { ctx, clock } = kit;
let departures: BusEvents['member.left'][] = [];
ctx.bus.on('member.left', (event) => void departures.push(event));
beforeEach(() => {
  pressed = [];
  departures = [];
});

const home = () => kit.family({ members: { ayse: 'owner', mehmet: 'adult', can: 'child' } });
const tabletOf = (who: TestMember) => kit.user(who.name, { email: who.email, kind: 'tablet' });
const listOf = async ({ userId }: { userId: string }) =>
  (await ctx.phones.all(userId)).map(({ device }) => device.id);
const mainOf = async ({ userId }: { userId: string }) =>
  (await ctx.phones.main([userId])).get(userId)?.device.id;

const startSos = async (who: TestMember, kind: 'sos' | 'silent', phone = who.phone) => {
  const call = { sosId: randomUUID(), userId: who.userId, deviceId: phone.deviceId, kind, at: clock.now() };
  const { sosId } = await ctx.emergencies.start({ ...call, point: null });
  await kit.settle();
  return sosId;
};
const endSos = async (sosId: string) => {
  await ctx.emergencies.end(sosId);
  await kit.settle();
};
const removed = async (who: TestMember) => {
  await ctx.accounts.leave(await who.me(), { removed: true });
  await kit.settle();
};
/** One message with a button. */
const tell = async (to: TestMember, title: string, type: 'test' | 'sos' = 'test') => {
  const action = type === 'sos' ? ('sos.test' as const) : ('test.press' as const);
  await ctx.notify({
    type: type === 'sos' ? 'sos.test' : 'test.note',
    familyId: to.familyId,
    to: [to.id],
    channel: 'family',
    title,
    body: '',
    tag: title,
    buttons: [{ id: 'ok', label: { key: 'common.buttonExpired' }, action, payload: { value: title } }],
    data: {},
  });
  await kit.settle();
};
const titles = (who: { phone: TestMember['phone'] }) => kit.pushes(who).map((push) => push.title);
const press = async (who: TestMember, title: string) => {
  const push = kit.pushes(who).find((one) => one.title === title);
  if (!push) throw new Error(`${who.name} has not got ${title}`);
  await who.phone.press(push, 'ok');
};
const where = async (viewer: TestMember, subject: TestMember) => {
  const { items } = await ctx.positions.current(await viewer.me(), [await subject.me()]);
  return items[0]?.point;
};

describe('signing out a device', () => {
  test('from elsewhere ends everything on it at once, and what is left becomes the main one', async () => {
    const { can } = await home();
    const tablet = await tabletOf(can);
    expect(await listOf(can)).toEqual([can.phone.deviceId, tablet.phone.deviceId]);

    await ctx.accounts.endDevices([can.phone.deviceId]);
    await kit.settle();
    expect(can.phone.closeCode).toBe(4401);
    expect(can.screen.connected).toBe(false);
    await can.get('/probe').fails('unauthorized');
    await can.phone.get('/config').fails('unauthorized');
    expect(await listOf(can)).toEqual([tablet.phone.deviceId]);
    expect(await mainOf(can)).toBe(tablet.phone.deviceId);
    expect(tablet.phone.connected && tablet.screen.connected).toBe(true);
    // Once more does no harm.
    await ctx.accounts.endDevices([can.phone.deviceId]);
  });

  test('from which an SOS reports looks the same, but it goes on until that is over', async () => {
    const { ayse, mehmet, can } = await home();
    const tablet = await tabletOf(can);
    await can.phone.offline();
    await tell(can, 'Dinner is ready');
    await can.phone.online();
    await ctx.emergencies.choose(await can.me(), { to: [ayse.id], contacts: 'all' });
    const sosId = await startSos(can, 'silent');
    kit.clear();

    await ctx.accounts.endDevices([can.phone.deviceId]);
    await kit.settle();
    // What somebody can see who holds the tablet, or the phone itself.
    expect(await listOf(can)).toEqual([tablet.phone.deviceId]);
    expect(await mainOf(can)).toBe(tablet.phone.deviceId);
    expect(can.screen.connected).toBe(false);
    await can.get('/probe').fails('unauthorized');
    const config = await can.phone.get('/config');
    expect(config).toMatchObject({ owner: { families: [] }, summary: null, healthCard: null, reminders: [] });
    // What really happens.
    expect(can.phone.connected).toBe(true);
    expect(config.sos).toMatchObject({ activeId: sosId, silentSmsRecipients: [{ name: 'Ayşe' }] });
    expect(config.tracking).toMatchObject({ enabled: true, live: { intervalSec: 8 } });
    await clock.advance('1m');
    await can.phone.at({ lat: 41.02, lng: 29 });
    expect(await where(ayse, can)).toMatchObject({ lat: 41.02 });
    expect(await where(mehmet, can)).toBeUndefined();

    await endSos(sosId);
    expect(can.phone.connected).toBe(true);
    await clock.advance('1m');
    expect(can.phone.closeCode).toBe(4401);
    await can.phone.get('/config').fails('unauthorized');
    expect(titles(can)).toEqual([]);
  });

  test('during a loud SOS brings it no other messages any more, not even those that waited', async () => {
    const { can } = await home();
    const tablet = await tabletOf(can);
    await startSos(can, 'sos');
    await can.phone.offline();
    await tell(can, 'Dinner is ready');
    await ctx.accounts.endDevices([can.phone.deviceId]);
    await tell(can, 'Where are you?');
    await tell(can, 'Ayşe is coming', 'sos');
    await can.phone.online();
    expect(titles(can)).toEqual(['Ayşe is coming']);
    expect(titles(tablet)).toEqual(['Dinner is ready', 'Where are you?', 'Ayşe is coming']);
  });

  test('on the phone itself does not end one’s own SOS, and “Güvendeyim” there still reaches everybody', async () => {
    const { ayse, mehmet } = await home();
    const id = randomUUID();
    const point = { at: clock.now(), lat: 41, lng: 29, accuracyM: 10, source: 'sos' };
    await mehmet.phone.post('/sos', { id, kind: 'sos', at: clock.now(), point });

    // Whoever holds the phone, for the app it looks like on any other day.
    await mehmet.user.post('/auth/logout', { refreshToken: mehmet.user.tokens.refreshToken });
    await mehmet.get('/probe').fails('unauthorized');
    expect(await listOf(mehmet)).toEqual([]);
    expect(mehmet.phone.connected).toBe(true);
    await clock.advance('1m');
    await mehmet.phone.at({ lat: 41.02, lng: 29 });
    expect(await where(ayse, mehmet)).toMatchObject({ lat: 41.02 });

    kit.clear();
    await mehmet.phone.post(`/sos/${id}/end`, { reason: 'safe' });
    expect(kit.pushes(ayse)).toHaveLength(1);
    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ endedBy: mehmet.id, reason: 'safe' });
    await clock.advance('1m');
    expect(mehmet.phone.closeCode).toBe(4401);
    await mehmet.phone.get('/config').fails('unauthorized');
  });

  test('because somebody else has signed in on it ends it at once, also during an SOS', async () => {
    const { can } = await home();
    const sosId = await startSos(can, 'sos');
    await ctx.accounts.endDevices([can.phone.deviceId], { takenOver: true });
    await kit.settle();
    expect(can.phone.closeCode).toBe(4401);
    expect(await ctx.emergencies.running(can.userId)).toMatchObject({ sosId });
  });

  test('ends it too when the SOS goes on from another one', async () => {
    const { can } = await home();
    const tablet = await tabletOf(can);
    await startSos(can, 'sos');
    await ctx.accounts.endDevices([can.phone.deviceId]);
    await startSos(can, 'sos', tablet.phone);
    await clock.advance('1m');
    expect(can.phone.closeCode).toBe(4401);
    expect(tablet.phone.connected).toBe(true);
  });

  test('and signing in on it again makes it an ordinary one', async () => {
    const { can } = await home();
    const sosId = await startSos(can, 'sos');
    await ctx.accounts.endDevices([can.phone.deviceId]);
    // As signing in does it.
    await ctx.phones.startAfresh(can.phone.deviceId);
    expect(await listOf(can)).toEqual([can.phone.deviceId]);
    await endSos(sosId);
    await clock.advance('2m');
    expect(can.phone.connected).toBe(true);
  });
});

describe('leaving a family', () => {
  test('ends messages, buttons, close contacts and the live connection at once, and everybody sees it', async () => {
    const { ayse, mehmet, can } = await home();
    await ctx.db.insert(closeContacts).values([
      { memberId: can.id, contactId: mehmet.id, position: 0 },
      { memberId: mehmet.id, contactId: ayse.id, position: 0 },
    ]);
    await tell(mehmet, 'Dinner is ready');
    await mehmet.phone.offline();
    await tell(mehmet, 'Where are you?');
    const [button] = kit.pushes(mehmet);

    await ctx.accounts.leave(await mehmet.me(), { removed: false });
    await kit.settle();
    await mehmet.get('/probe').fails('not_found');
    await mehmet.get('/probe/sos').fails('not_found');
    for (const who of [ayse, mehmet, can]) expect(kit.events(who, 'family.changed')).toHaveLength(1);
    expect(departures).toEqual([
      { familyId: mehmet.familyId, memberId: mehmet.id, userId: mehmet.userId, gone: false },
    ]);
    const close = await ctx.access.closeContacts(await can.me());
    expect(close.map((member) => member.displayName)).toEqual(['Ayşe']);
    kit.clear();

    await mehmet.phone.online();
    await tell(mehmet, 'Still there?');
    ctx.ws.toMembers([mehmet.id, ayse.id], {
      type: 'member.changed',
      familyId: ayse.familyId,
      data: { memberId: ayse.id },
    });
    await kit.settle();
    // Not even a last word: they have done it themselves.
    expect(titles(mehmet)).toEqual([]);
    expect(kit.events(mehmet)).toEqual([]);
    expect(kit.events(ayse, 'member.changed')).toHaveLength(1);
    if (!button) throw new Error('no message');
    await expect(mehmet.phone.press(button, 'ok')).rejects.toThrow('gone');
    expect(pressed).toEqual([]);
  });

  test('that somebody else decided is said to the person, also when their phone is off for a month', async () => {
    const { can } = await home();
    const elif = await kit.user('Elif', { lang: 'en' });
    const { elif: here } = await kit.family({
      name: 'Kaya',
      members: { kemal: 'owner', elif: { role: 'adult', user: elif } },
    });
    await kit.family({ name: 'Demir', members: { elif: { role: 'owner', user: elif } } });
    for (const who of [can, here]) {
      await who.phone.offline();
      const me = await who.me();
      await ctx.accounts.leave(me, { removed: true });
      // The admin pressed twice.
      await ctx.accounts.leave(me, { removed: true });
    }
    expect(departures).toHaveLength(2);
    await clock.jump('29d');
    for (const who of [can, here]) await who.phone.online();
    expect(kit.pushes(can)).toMatchObject([
      {
        type: 'family.over',
        familyId: null,
        title: 'Yılmaz ailesinden çıkarıldın',
        body: 'SOS artık kimseye ulaşmıyor. Yeniden korunmak için bir aileye katıl ya da kendi aileni kur.',
        notify: { link: '/home', channel: 'family' },
      },
    ]);
    // There is still another family, so an SOS does not go unheard.
    expect(kit.pushes(here)).toMatchObject([
      { title: 'You were removed from Kaya', body: 'An SOS no longer reaches anybody in this family.' },
    ]);
  });

  test('during an SOS takes it from nobody who got it, until it is over', async () => {
    const { ayse, mehmet, can } = await home();
    const sosId = await startSos(can, 'sos');
    await tell(mehmet, 'Dinner is ready');
    await tell(mehmet, 'Can needs help', 'sos');
    await mehmet.phone.offline();
    await tell(mehmet, 'Can still needs help', 'sos');
    // What waits for a phone stands in the order of time.
    await clock.advance('1s');
    await removed(mehmet);
    kit.clear();

    expect(await mehmet.get('/probe/sos')).toEqual({ hasLeft: true });
    await mehmet.get('/probe').fails('not_found');
    await mehmet.phone.online();
    await tell(mehmet, 'Can is at the bridge', 'sos');
    await tell(mehmet, 'Dinner is over');
    expect(titles(mehmet)).toEqual([
      'Can still needs help',
      'Yılmaz ailesinden çıkarıldın',
      'Can is at the bridge',
    ]);
    await press(mehmet, 'Can still needs help');
    expect(pressed).toEqual(['Can still needs help']);
    await clock.advance('1m');
    await can.phone.at({ lat: 41, lng: 29 });
    expect(kit.events(mehmet, 'location.updated')).toMatchObject([{ familyId: can.familyId }]);
    // What else happens in the family is none of his business any more.
    await ayse.phone.at({ lat: 41, lng: 29 });
    await ayse.phone.beat({ battery: { pct: 4, charging: false } });
    expect(kit.events(mehmet, 'location.updated')).toHaveLength(1);
    expect(kit.events(mehmet, 'presence.changed')).toEqual([]);

    // The last thing the open app hears is that it is over.
    const { familyId } = can;
    const presence = (await ctx.presence.of(await ayse.me(), [await can.me()])).get(can.id);
    if (!presence) throw new Error('no state');
    await ctx.db.transaction(async () => {
      await ctx.emergencies.end(sosId);
      const data = { memberId: can.id, presence };
      ctx.ws.toMembers([mehmet.id], { type: 'presence.changed', familyId, data });
    });
    await kit.settle();
    expect(kit.events(mehmet, 'presence.changed')).toHaveLength(1);
    await mehmet.get('/probe/sos').fails('not_found');
    await expect(press(mehmet, 'Can is at the bridge')).rejects.toThrow('gone');
    kit.clear();
    await can.phone.beat({ battery: { pct: 4, charging: false } });
    expect(kit.events(mehmet)).toEqual([]);
    expect(kit.events(ayse, 'presence.changed')).toHaveLength(1);
  });

  test('does not end one’s own SOS, but of a silent one nothing is to be seen', async () => {
    const { can } = await home();
    const { mehmet } = await home();
    await startSos(can, 'sos');
    await startSos(mehmet, 'silent');
    await removed(can);
    await removed(mehmet);
    expect(await can.get('/probe/sos')).toEqual({ hasLeft: true });
    await mehmet.get('/probe/sos').fails('not_found');
    await can.get('/probe').fails('not_found');
  });

  test('and coming back: a silent SOS one had got is still there, once, and one’s own is not for oneself', async () => {
    const { ayse, mehmet, can } = await home();
    await ctx.emergencies.choose(await can.me(), { to: [mehmet.id], contacts: 'all' });
    const sosId = await startSos(can, 'silent');
    const since = clock.now();
    await clock.advance('1m');
    for (const who of [mehmet, can]) await removed(who);
    const again = async ({ userId, name, familyId }: TestMember) => {
      const back = { familyId, userId, displayName: name, role: 'adult', mode: 'off' } as const;
      const member = await join(ctx, back);
      await kit.settle();
      return member;
    };
    const [mehmetAgain, canAgain] = [await again(mehmet), await again(can)];

    expect(await ctx.emergencies.since(mehmetAgain, sosId)).toEqual(since);
    const [family] = await ctx.emergencies.viewers(sosId);
    expect(family?.receivers.map(({ member }) => member.id)).toEqual([mehmetAgain.id]);
    await can.phone.at({ lat: 41, lng: 29 });
    const { items } = await ctx.positions.current(mehmetAgain, [family?.person ?? canAgain]);
    expect(items[0]?.point).toMatchObject({ lat: 41 });
    expect(await ctx.emergencies.since(await ayse.me(), sosId)).toBeNull();
    expect(await ctx.emergencies.since(canAgain, sosId)).toBeNull();
  });
});

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const file = async (owner: { userId: string }, familyId?: string) => {
  const { id } = await ctx.media.store({
    kind: 'test',
    bytes: PNG,
    ownerId: owner.userId,
    ...(familyId && { familyId }),
  });
  await ctx.media.keep(id);
  return id;
};
const invite = async ({ id, familyId }: TestMember) => {
  const now = clock.now();
  const [prepared] = await ctx.db
    .insert(members)
    .values({
      familyId,
      status: 'invited',
      displayName: 'Elif',
      role: 'adult',
      colorIndex: 5,
      createdAt: now,
    })
    .returning();
  await ctx.db.insert(invites).values(
    [prepared?.id ?? null, null].map((memberId) => ({
      familyId,
      memberId,
      code: randomUUID(),
      role: 'adult' as const,
      createdBy: id,
      createdAt: now,
      expiresAt: plus(now, '48h'),
    })),
  );
};
const waiting = (familyId: string) => ctx.db.select().from(invites).where(eq(invites.familyId, familyId));
const row = async (familyId: string) =>
  (await ctx.db.select().from(families).where(eq(families.id, familyId)))[0];

describe('deleting a family', () => {
  test('tells everybody, and everything of it goes', async () => {
    const { ayse, mehmet, can } = await home();
    const { familyId } = ayse;
    await invite(ayse);
    const [shared, own] = [await file(can, familyId), await file(can)];
    await ctx.accounts.deleteFamily(familyId);
    // The owner pressed twice.
    await ctx.accounts.deleteFamily(familyId);
    await kit.settle();

    for (const who of [ayse, mehmet, can]) {
      expect(titles(who)).toEqual(['Yılmaz ailesi silindi']);
      await who.get('/probe').fails('not_found');
    }
    expect(departures.map(({ gone }) => gone)).toEqual([true, true, true]);
    expect(await row(familyId)).toBeUndefined();
    await expect(ctx.media.read(shared, can.userId)).rejects.toMatchObject({ code: 'not_found' });
    expect(await ctx.db.select().from(media).where(eq(media.id, shared))).toEqual([]);
    expect(await ctx.media.read(own, can.userId)).toMatchObject({ mime: 'image/png' });
  });

  test('with an open SOS in it: nobody comes in any more, whoever got it keeps it, then everything goes', async () => {
    const { ayse, mehmet, can } = await home();
    const { familyId } = ayse;
    await invite(ayse);
    await ctx.emergencies.choose(await can.me(), { to: [mehmet.id], contacts: 'all' });
    const sosId = await startSos(can, 'silent');
    const person = await can.me();
    await ctx.accounts.deleteFamily(familyId);
    await kit.settle();

    expect(await waiting(familyId)).toEqual([]);
    expect(titles(ayse)).toEqual(['Yılmaz ailesi silindi']);
    // The phone in danger keeps quiet about everything.
    expect(titles(can)).toEqual([]);
    await ayse.get('/probe/sos').fails('not_found');
    await can.get('/probe/sos').fails('not_found');
    expect(await mehmet.get('/probe/sos')).toEqual({ hasLeft: true });
    await clock.advance('1m');
    await can.phone.at({ lat: 41, lng: 29 });
    const [viewer] = (await ctx.emergencies.viewers(sosId))[0]?.receivers ?? [];
    if (!viewer) throw new Error('nobody got it');
    const { items } = await ctx.positions.current(viewer.member, [person]);
    expect(items[0]?.point).toMatchObject({ lat: 41 });
    const { all, silent } = await ctx.emergencies.smsRecipients(can.userId, { evenLeft: true });
    expect(silent.map(({ name }) => name)).toEqual(['Mehmet']);
    expect(all).toEqual(silent);

    await mehmet.phone.offline();
    await tell(mehmet, 'Can is safe', 'sos');
    await endSos(sosId);
    expect(titles(can)).toEqual(['Yılmaz ailesi silindi']);
    await clock.advance('1m');
    expect(await row(familyId)).toBeUndefined();
    await mehmet.phone.online();
    expect(titles(mehmet)).toEqual(['Yılmaz ailesi silindi', 'Can is safe']);
    expect(await ctx.emergencies.smsRecipients(can.userId, { evenLeft: true })).toEqual({
      all: [],
      silent: [],
    });
  });
});

const personOf = async ({ userId }: { userId: string }) =>
  (await ctx.db.select().from(users).where(eq(users.id, userId)))[0];

describe('deleting an account', () => {
  test('takes everything of the person along, and a family nobody else is in', async () => {
    const { ayse, mehmet } = await home();
    const { mehmet: alone } = await kit.family({
      name: 'Kaya',
      members: { mehmet: { role: 'owner', user: mehmet.user } },
    });
    const photo = await file(mehmet);
    await mehmet.share([ayse], { mode: 'approximate' });
    await mehmet.phone.at({ lat: 41, lng: 29 });
    const whereabouts = async () => [
      ...(await ctx.db.select().from(positions).where(eq(positions.userId, mehmet.userId))),
      ...(await ctx.db
        .select()
        .from(approximatePositions)
        .where(eq(approximatePositions.userId, mehmet.userId))),
    ];
    expect(await whereabouts()).toHaveLength(2);
    await ctx.accounts.delete(mehmet.userId);
    await ctx.accounts.delete(mehmet.userId);
    await kit.settle();

    expect(await personOf(mehmet)).toBeUndefined();
    expect(await whereabouts()).toEqual([]);
    expect(await row(alone.familyId)).toBeUndefined();
    expect(await ctx.db.select().from(media).where(eq(media.id, photo))).toEqual([]);
    expect(mehmet.phone.closeCode).toBe(4401);
    expect(mehmet.screen.connected).toBe(false);
    await mehmet.phone.get('/config').fails('unauthorized');
    expect((await ctx.access.family(ayse.familyId)).map((one) => one.displayName)).toEqual(['Ayşe', 'Can']);
    expect(kit.events(ayse, 'family.changed')).toHaveLength(1);
    expect(departures).toMatchObject([{ gone: true }, { gone: true }]);
    // The same address again is somebody new.
    expect((await kit.user('Mehmet', { email: mehmet.email })).id).not.toBe(mehmet.userId);
  });

  test('during an SOS of the person looks done, and is when that is over', async () => {
    const { ayse, can } = await home();
    const sosId = await startSos(can, 'sos');
    const person = await can.me();
    await ctx.accounts.delete(can.userId);
    await kit.settle();
    // For whoever did it everything is gone, and the address can be used again.
    await can.get('/probe').fails('unauthorized');
    expect(await listOf(can)).toEqual([]);
    const again: TestUser = await kit.user('Can', { email: can.email });
    expect(again.id).not.toBe(can.userId);
    // But help is on its way.
    await clock.advance('1m');
    await can.phone.at({ lat: 41, lng: 29 });
    const { items } = await ctx.positions.current(await ayse.me(), [person]);
    expect(items[0]?.point).toMatchObject({ lat: 41 });
    expect((await ctx.emergencies.smsRecipients(can.userId, { evenLeft: true })).all).toHaveLength(2);

    await endSos(sosId);
    expect(await personOf(can)).toBeDefined();
    await clock.advance('1m');
    expect(await personOf(can)).toBeUndefined();
    expect(can.phone.closeCode).toBe(4401);
    expect(await personOf({ userId: again.id })).toBeDefined();
  });

  test('that could not be finished after the SOS is finished with the next clean-up', async () => {
    const { can } = await home();
    const sosId = await startSos(can, 'sos');
    await ctx.accounts.delete(can.userId);
    await endSos(sosId);
    await ctx.jobs.cancel('accounts:finish');
    await ctx.cleanup.start();
    await kit.settle();
    expect(await personOf(can)).toBeUndefined();
    expect(await ctx.db.select().from(devices).where(eq(devices.userId, can.userId))).toEqual([]);
  });
});

test('a suspended account keeps its protection and is refused with a sentence that says so', async () => {
  const { ayse, mehmet } = await home();
  await ayse.phone.at({ lat: 41, lng: 29 });
  ctx.access.requireNotSuspended(await ayse.me());
  await ctx.accounts.suspend(ayse.userId);
  const me = await ayse.me();
  expect(() => ctx.access.requireNotSuspended(me)).toThrow(
    expect.objectContaining({ code: 'forbidden', text: { key: 'common.suspended' } }),
  );
  expect(await where(mehmet, ayse)).toMatchObject({ lat: 41 });
  expect(await startSos(ayse, 'sos')).toBeDefined();
  await ctx.accounts.restore(ayse.userId);
  ctx.access.requireNotSuspended(await ayse.me());
});
