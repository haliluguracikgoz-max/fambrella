import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember, type TestUser } from '../../testing/kit.ts';

const kit = await createKit();
const { ctx, clock } = kit;

const SCHOOL = { lat: 40.98309, lng: 29.02721 };
const HOME = { lat: 41.01, lng: 28.97 };

/** Ayşe carries a phone and has a tablet at home. Mehmet sees where she is. */
async function ayseWithTablet() {
  const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
  const tablet = await kit.user('Ayşe', { email: ayse.email, kind: 'tablet' });
  kit.clear();
  return { ayse, mehmet, phone: ayse.user, tablet };
}
const list = async (who: TestUser): Promise<Json[]> => (await who.get('/me/devices')).items;
const at = (who: TestUser) => `/me/devices/${who.phone.deviceId}`;
const whereIs = async (viewer: TestMember, person: TestMember) =>
  (await ctx.positions.current(await viewer.me(), [await person.me()])).items[0]?.point;

describe('the devices of a person', () => {
  test('are listed with the main one first, and each sees which one it is itself', async () => {
    const { phone, tablet } = await ayseWithTablet();
    const common = { platform: 'android', model: 'Pixel 9', appVersion: '1.0.0' };
    const first = { id: phone.phone.deviceId, kind: 'phone', main: true, ...common };
    const second = { id: tablet.phone.deviceId, kind: 'tablet', main: false, ...common };
    const when = { signedInAt: expect.any(String), lastSeenAt: expect.any(String) };
    expect(await list(phone)).toEqual([
      { ...first, ...when, current: true },
      { ...second, ...when, current: false },
    ]);
    expect(await list(tablet)).toMatchObject([
      { ...first, current: false },
      { ...second, current: true },
    ]);
  });

  test('one can be made the main one: the family sees that place, and the others are told', async () => {
    const { ayse, mehmet, phone, tablet } = await ayseWithTablet();
    await phone.phone.at(SCHOOL);
    expect(await whereIs(mehmet, ayse)).toMatchObject(SCHOOL);

    const choose = () => tablet.patch(at(tablet), { main: true });
    expect(await choose()).toMatchObject({ id: tablet.phone.deviceId, main: true, current: true });
    expect(await choose()).toMatchObject({ main: true });
    await clock.advance('1m');
    await tablet.phone.at(HOME);
    await phone.phone.at(SCHOOL);
    expect(await whereIs(mehmet, ayse)).toMatchObject(HOME);

    // Whoever holds the tablet knows. The phone in her pocket says so, once.
    expect(kit.pushes(tablet)).toEqual([]);
    expect(kit.pushes(phone)).toMatchObject([
      {
        type: 'device.main',
        title: 'Ana cihazın değişti',
        body: 'Konumun artık Pixel 9 tabletinden paylaşılıyor. Bunu sen yapmadıysan cihazlarına bak.',
        notify: { link: '/devices' },
      },
    ]);
  });

  test('the choice lasts until the next sign-in, because that is the phone they carry now', async () => {
    const { ayse, tablet } = await ayseWithTablet();
    await tablet.patch(at(tablet), { main: true });
    const newPhone = await kit.user('Ayşe', { email: ayse.email });
    expect((await list(tablet)).map(({ id, main }) => [id, main])).toEqual([
      [newPhone.phone.deviceId, true],
      [ayse.phone.deviceId, false],
      [tablet.phone.deviceId, false],
    ]);
  });

  test('two that are chosen at the same moment leave one main device', async () => {
    const { phone, tablet } = await ayseWithTablet();
    await Promise.all([
      phone.patch(at(tablet), { main: true }),
      tablet.patch(at(phone), { main: true }),
      phone.patch(at(tablet), { main: true }),
    ]);
    const devices = await list(phone);
    expect(devices.map(({ main }) => main)).toEqual([true, false]);
    expect(await ctx.phones.isMain({ id: devices[0].id, userId: phone.id })).toBe(true);
  });

  test('one can be signed out from another, and once more does no harm', async () => {
    const { phone, tablet } = await ayseWithTablet();
    await tablet.delete(at(phone));
    await tablet.delete(at(phone));
    expect(phone.phone.closeCode).toBe(4401);
    expect(phone.screen.connected).toBe(false);
    await phone.get('/me').fails('unauthorized');
    await phone.phone.get('/config').fails('unauthorized');
    expect(await list(tablet)).toMatchObject([{ id: tablet.phone.deviceId, main: true }]);
    await tablet.patch(at(phone), { main: true }).fails('not_found');

    await tablet.delete(at(tablet));
    await tablet.get('/me').fails('unauthorized');
  });

  test('are nobody else’s business', async () => {
    const { mehmet, phone, tablet } = await ayseWithTablet();
    for (const path of [at(phone), `/me/devices/${randomUUID()}`, '/me/devices/phone']) {
      await mehmet.user.patch(path, { main: true }).fails('not_found');
      await mehmet.user.delete(path).fails('not_found');
    }
    await phone.patch(at(tablet), { main: false }).fails('invalid_request');
    expect(await list(phone)).toHaveLength(2);
  });

  test('all others are signed out with one call, except a phone an open SOS reports from', async () => {
    const { ayse, mehmet, phone, tablet } = await ayseWithTablet();
    const third = await kit.user('Ayşe', { email: ayse.email });
    const call = { sosId: randomUUID(), userId: ayse.userId, deviceId: phone.phone.deviceId };
    await ctx.emergencies.start({ ...call, kind: 'sos', at: clock.now(), point: null });
    await kit.settle();

    await tablet.delete('/me/devices');
    await tablet.delete('/me/devices');
    await third.get('/me').fails('unauthorized');
    expect(third.phone.closeCode).toBe(4401);
    expect(await list(tablet)).toMatchObject([{ id: tablet.phone.deviceId, main: true, current: true }]);
    await mehmet.user.get('/me');

    expect(phone.phone.closeCode).not.toBe(4401);
    await ctx.emergencies.end(call.sosId);
    await clock.advance('2m');
    expect(phone.phone.closeCode).toBe(4401);
  });

  test('whoever holds a second one cannot end an SOS with it, and does not learn of it', async () => {
    const { ayse, mehmet, phone, tablet } = await ayseWithTablet();
    const call = { sosId: randomUUID(), userId: ayse.userId, deviceId: phone.phone.deviceId };
    await ctx.emergencies.start({ ...call, kind: 'silent', at: clock.now(), point: null });
    await kit.settle();
    await tablet.delete(at(phone));
    await tablet.delete(at(phone));
    expect(await list(tablet)).toMatchObject([{ id: tablet.phone.deviceId, main: true }]);
    await tablet.patch(at(phone), { main: true }).fails('not_found');
    expect(kit.pushes(tablet)).toEqual([]);

    await clock.advance('1m');
    await phone.phone.at(SCHOOL);
    expect(await whereIs(mehmet, ayse)).toMatchObject(SCHOOL);
    await ctx.emergencies.end(call.sosId);
    await clock.advance('2m');
    expect(phone.phone.closeCode).toBe(4401);
  });
});
