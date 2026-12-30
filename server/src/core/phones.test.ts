import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { devices } from '../db/schema/index.ts';
import { revokeDevices } from '../modules/auth/accounts.ts';
import { createKit, type TestMember } from '../testing/kit.ts';
import type { BusEvents } from './bus.ts';

const kit = await createKit();
const { ctx, clock } = kit;

const heard: { event: string; userId: string; seenBy?: string[] | null }[] = [];
for (const event of ['device.heartbeat', 'device.powerOff', 'device.paused', 'device.unreachable'] as const) {
  ctx.bus.on(event, ({ userId }: BusEvents[typeof event]) => void heard.push({ event, userId }));
}
ctx.bus.on('device.back', ({ userId }) => void heard.push({ event: 'device.back', userId }));
const eventsOf = ({ userId }: { userId: string }) =>
  heard.filter((one) => one.userId === userId).map(({ event }) => event);

const home = () => kit.family({ members: { ayse: 'owner', can: 'child' } });
const tabletOf = (who: TestMember) => kit.user(who.name, { email: who.email, kind: 'tablet' });
const mainOf = async ({ userId }: { userId: string }) =>
  (await ctx.phones.main([userId])).get(userId)?.device.id;
const stateSeenBy = async (viewer: TestMember, subject: TestMember) =>
  (await ctx.presence.of(await viewer.me(), [await subject.me()])).get(subject.id);

describe('the main device', () => {
  test('is the phone signed in on last, the tablet only without a phone, or the chosen one until the next sign-in', async () => {
    const { can } = await home();
    expect(await mainOf(can)).toBe(can.phone.deviceId);
    const tablet = await tabletOf(can);
    expect(await mainOf(can)).toBe(can.phone.deviceId);
    await clock.advance('1m');
    const second = await kit.user('Can', { email: can.email });
    expect(await mainOf(can)).toBe(second.phone.deviceId);

    const { main } = await ctx.phones.reassign(can.userId, () =>
      ctx.db.update(devices).set({ chosenAt: clock.now() }).where(eq(devices.id, tablet.phone.deviceId)),
    );
    expect(main?.id).toBe(tablet.phone.deviceId);
    expect(await mainOf(can)).toBe(tablet.phone.deviceId);

    await clock.advance('1m');
    const third = await kit.user('Can', { email: can.email });
    expect(await mainOf(can)).toBe(third.phone.deviceId);
    await revokeDevices(ctx, [third.phone.deviceId, second.phone.deviceId, can.phone.deviceId]);
    expect(await mainOf(can)).toBe(tablet.phone.deviceId);
  });

  test('alone decides where somebody is, how they are and what is asked of the phone', async () => {
    const { ayse, can } = await home();
    const tablet = await tabletOf(can);
    kit.clear();
    await can.phone.at({ lat: 41, lng: 29 });
    await clock.advance('1m');
    await tablet.phone.at({ lat: 42, lng: 30 });
    await tablet.phone.beat({ battery: { pct: 3, charging: false } });
    const { items } = await ctx.positions.current(await ayse.me(), [await can.me()]);
    expect(items[0]?.point).toMatchObject({ lat: 41, lng: 29 });
    expect(await stateSeenBy(ayse, can)).toMatchObject({ state: 'ok', battery: { pct: 80 } });
    expect(eventsOf(can)).toEqual([]);

    const [onPhone, onTablet] = [await can.phone.get('/config'), await tablet.phone.get('/config')];
    expect(onPhone.tracking.enabled).toBe(true);
    expect(onTablet.tracking.enabled).toBe(false);
    await ctx.live.request(can.userId, { reason: 'test:1', until: new Date('2030-01-01'), intervalSec: 8 });
    await kit.settle();
    expect(can.phone.received.map((push) => push.type)).toContain('live.start');
    expect(tablet.phone.received.map((push) => push.type)).not.toContain('live.start');
    expect((await can.phone.beat()).live).toMatchObject({ intervalSec: 8 });
    expect((await tablet.phone.beat()).live).toBeNull();
  });

  test('of somebody who is signed in nowhere is missing: they are unreachable from that moment', async () => {
    const { ayse, can } = await home();
    kit.clear();
    await revokeDevices(ctx, [can.phone.deviceId]);
    await kit.settle();
    expect(await stateSeenBy(ayse, can)).toMatchObject({ state: 'unreachable', lastSeenAt: null });
    expect(kit.events(ayse, 'presence.changed')).toMatchObject([
      { data: { memberId: can.id, presence: { state: 'unreachable' } } },
    ]);
    expect(eventsOf(can)).toEqual(['device.unreachable']);
    expect(await ctx.link.reachable(can.userId)).toEqual({ now: false, lastSeenAt: null });

    await kit.user('Can', { email: can.email });
    expect(await stateSeenBy(ayse, can)).toMatchObject({ state: 'ok' });
    expect(eventsOf(can)).toEqual(['device.unreachable', 'device.back']);
  });
});

describe('a phone that says nothing', () => {
  test('is unreachable after 45 minutes and back with its next word, each said once', async () => {
    const { ayse, can } = await home();
    await can.phone.offline();
    kit.clear();
    await clock.advance('44m');
    expect(await stateSeenBy(ayse, can)).toMatchObject({ state: 'ok' });
    await clock.advance('1m');
    expect(await stateSeenBy(ayse, can)).toMatchObject({ state: 'unreachable' });
    await clock.advance('5h');
    expect(eventsOf(can)).toEqual(['device.unreachable']);
    expect(kit.events(ayse, 'presence.changed')).toHaveLength(1);

    await can.phone.online();
    expect(await stateSeenBy(ayse, can)).toMatchObject({ state: 'ok' });
    expect(eventsOf(can)).toEqual(['device.unreachable', 'device.back']);
  });

  test('because it was switched off is not a surprise', async () => {
    const { ayse, can } = await home();
    const off = { at: clock.now(), battery: { pct: 2, charging: false } };
    await can.phone.post('/power-off', off);
    await can.phone.offline();
    // The phone did not hear the answer and says it again.
    await can.phone.post('/power-off', off);
    await clock.advance('2h');
    expect(await stateSeenBy(ayse, can)).toMatchObject({ state: 'off' });
    expect(eventsOf(can)).toEqual(['device.powerOff']);
  });
});

describe('a person who stops the protection', () => {
  test('is shown like that, cannot be rung, and nobody is alarmed however long it lasts', async () => {
    const { ayse, can } = await home();
    await can.phone.post('/pause', { at: clock.now(), paused: true });
    await can.phone.offline();
    await clock.advance('26h');
    expect(await stateSeenBy(ayse, can)).toMatchObject({ state: 'paused' });
    expect(eventsOf(can)).toEqual(['device.paused']);

    // Once a day the phone fetches its configuration; that alone changes nothing.
    await can.phone.get('/config');
    expect(await stateSeenBy(ayse, can)).toMatchObject({ state: 'paused' });
    await can.phone.online();
    expect(await ctx.link.reachable(can.userId)).toMatchObject({ now: false });

    await can.phone.post('/pause', { at: clock.now(), paused: false });
    expect(await stateSeenBy(ayse, can)).toMatchObject({ state: 'ok' });
    expect(await ctx.link.reachable(can.userId)).toMatchObject({ now: true });
    expect(eventsOf(can)).toEqual(['device.paused', 'device.paused']);
    await can.phone.offline();
    await clock.advance('45m');
    expect(await stateSeenBy(ayse, can)).toMatchObject({ state: 'unreachable' });
  });

  test('and calls that arrive in the wrong order: the later one counts', async () => {
    const { ayse, can } = await home();
    const stopped = clock.now();
    await clock.advance('1m');
    await can.phone.post('/pause', { at: clock.now(), paused: false });
    await can.phone.post('/pause', { at: stopped, paused: true });
    expect(await stateSeenBy(ayse, can)).toMatchObject({ state: 'ok' });
  });

  test('on a device that is not the main one, nobody notices', async () => {
    const { ayse, can } = await home();
    const tablet = await tabletOf(can);
    await tablet.phone.post('/pause', { at: clock.now(), paused: true });
    expect(await stateSeenBy(ayse, can)).toMatchObject({ state: 'ok' });
    expect(eventsOf(can)).toEqual([]);
  });
});

test('a time from the future counts as now', async () => {
  const { ayse, can } = await home();
  const at = new Date(clock.now().getTime() + 3_600_000);
  await can.phone.at({ lat: 41, lng: 29 }, { at });
  await can.phone.post('/activity', { at, kind: 'unlock' });
  const { items } = await ctx.positions.current(await ayse.me(), [await can.me()]);
  expect(items[0]?.point.at).toEqual(clock.now());
  expect((await ctx.phones.state({ id: can.phone.deviceId }))?.lastActivityAt).toEqual(clock.now());
});
