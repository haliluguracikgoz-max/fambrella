import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { plus } from '../../core/time.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { moved } from '../places/geo.ts';
import { record } from '../places/testing/tracks.ts';
import { drive, HOME, leave, lie, SCHOOL, toSchool, travel, walk } from '../places/testing/travel.ts';

const kit = await createKit();

const clock = (at: Date | string) =>
  new Date(at).toLocaleTimeString('tr', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });

/** Zeynep goes to school, Ayşe and Mehmet follow her. Can is not asked. Nobody may see her otherwise. */
async function onTheWay(more: Record<string, unknown> = {}) {
  const family = await kit.family({
    members: { ayse: 'owner', mehmet: 'adult', zeynep: 'child', can: 'child' },
  });
  const { ayse, mehmet, zeynep, can } = family;
  const school = await ayse.post('/places', { name: 'Okul', kind: 'school', ...SCHOOL, radiusM: 150 });
  await zeynep.share([ayse, mehmet, can], { mode: 'off' });
  kit.clear();
  const trip = await zeynep.post('/trips', {
    id: randomUUID(),
    dest: { placeId: school.id },
    followerIds: [ayse.id, mehmet.id],
    ...more,
  });
  // Nobody could see her until now, so her phone says only now where it is.
  expect(trip).toMatchObject({ etaAt: null, remainingM: null });
  await zeynep.phone.at(HOME);
  return { ...family, school, trip: await zeynep.get(`/trips/${trip.id}`) };
}

const news = (who: TestMember) => kit.pushes(who, 'trip.news').map(({ title, body }) => `${title} | ${body}`);
const loud = (who: TestMember) =>
  kit.pushes(who, 'trip.news').filter((push) => push.notify?.sound !== 'none').length;
const positionOf = async (viewer: TestMember, subject: TestMember) =>
  (await kit.ctx.positions.current(await viewer.me(), [await subject.me()])).items[0]?.point ?? null;

describe('starting a trip', () => {
  test('tells the followers and opens the position to them, and to nobody else', async () => {
    const { john } = await kit.family({ members: { john: 'owner' } });
    const { ayse, mehmet, zeynep, can, school, trip } = await onTheWay();
    expect(trip).toMatchObject({
      memberId: zeynep.id,
      dest: { placeId: school.id, name: 'Okul', kind: 'school', ...SCHOOL, radiusM: 150 },
      status: 'active',
      dueAt: null,
      endedAt: null,
    });
    expect(new Set(trip.followerIds)).toEqual(new Set([ayse.id, mehmet.id]));
    expect(trip.remainingM).toBeGreaterThan(2000);
    expect(trip.remainingM).toBeLessThan(2700);

    for (const who of [ayse, mehmet]) {
      expect(news(who)).toEqual([
        'Zeynep yola çıktı | Okul',
        expect.stringMatching(/^Zeynep yola çıktı \| Okul, yaklaşık \d\d:\d[05]$/),
      ]);
      expect(loud(who)).toBe(1);
      expect(kit.pushes(who)[0]).toMatchObject({
        notify: { channel: 'arrivals', tag: `trip:${trip.id}`, link: `/trips/${trip.id}` },
        data: { tripId: trip.id, memberId: zeynep.id },
      });
      expect(await who.get(`/trips/${trip.id}`)).toEqual(trip);
      expect(await who.get('/trips', { status: 'active' })).toEqual({ items: [trip], nextBefore: null });
      expect(await positionOf(who, zeynep)).toMatchObject(HOME);
      expect((await who.get('/today')).trips).toEqual([trip]);
    }
    expect(kit.pushes(zeynep, 'trip.own')).toMatchObject([
      {
        title: 'Yolculuk: Okul',
        body: 'Takip edenler: Ayşe ve Mehmet',
        notify: { ongoing: true, sound: 'none' },
      },
    ]);
    expect((await zeynep.phone.get('/config')).tracking).toMatchObject({ enabled: true });

    expect(await positionOf(can, zeynep)).toBeNull();
    expect(kit.pushes(can)).toEqual([]);
    expect(kit.events(can, 'trip.changed')).toEqual([]);
    expect(kit.events(can, 'feed.added')).toEqual([]);
    expect(await can.get('/trips')).toEqual({ items: [], nextBefore: null });
    expect((await can.get('/today')).trips).toEqual([]);
    await can.get(`/trips/${trip.id}`).fails('not_found');
    await can.post(`/trips/${trip.id}/end`).fails('not_found');
    await john.get(`/trips/${trip.id}`).fails('not_found');
  });

  test('needs somebody who follows, a place that exists and a time that makes sense', async () => {
    const { ayse, zeynep } = await kit.family({ members: { ayse: 'owner', zeynep: 'child' } });
    const { john } = await kit.family({ members: { john: 'owner' } });
    const theirs = await john.post('/places', { name: 'Home', kind: 'home', ...HOME });
    const dest = { name: 'Kuzenim', ...SCHOOL };
    const start = (more: object) => zeynep.post('/trips', { dest, followerIds: [ayse.id], ...more });
    await start({ followerIds: [] }).fails('invalid_request');
    expect((await start({ followerIds: [zeynep.id] }).fails('invalid_request')).message).toContain(
      'en az bir',
    );
    await start({ followerIds: [ayse.id, john.id] }).fails('not_found');
    await start({ dest: { placeId: theirs.id } }).fails('not_found');
    await start({ dest: { placeId: theirs.id, ...dest } }).fails('invalid_request');
    await start({ dueAt: plus(kit.clock.now(), '-1m') }).fails('invalid_request');
    await start({ dueAt: plus(kit.clock.now(), '13h') }).fails('invalid_request');
    expect(kit.pushes(ayse)).toEqual([]);
    expect(await positionOf(ayse, zeynep)).toBeNull();
  });

  test('twice is one trip, and there is one at a time', async () => {
    const { ayse, zeynep, can, trip } = await onTheWay();
    const again = { id: trip.id, dest: { name: 'Sinema', ...HOME }, followerIds: [can.id] };
    expect(await zeynep.post('/trips', again)).toEqual(trip);
    expect(loud(ayse)).toBe(1);
    expect(await can.get('/trips')).toMatchObject({ items: [] });

    const { message, details } = await zeynep
      .post('/trips', { ...again, id: randomUUID() })
      .fails('conflict');
    expect(message).toBe('Zaten bir yolculuktasın. Önce onu bitir.');
    expect(details).toEqual({ tripId: trip.id });
    await can.post('/trips', { ...again, followerIds: [ayse.id] }).fails('not_found');
  });
});

describe('on the way', () => {
  test('the followers see how far it is and when she will be there, until she has arrived', async () => {
    const { ayse, mehmet, zeynep, can, school, trip } = await onTheWay();
    await ayse.put(`/places/${school.id}/alerts`, {
      items: [{ memberId: zeynep.id, onArrive: true, onLeave: true }],
    });
    kit.clear();
    const start = kit.clock.now();
    await travel(kit, zeynep, toSchool.slice(0, 1));
    await travel(kit, zeynep, [drive(900, 0)], { start: moved(HOME, 60, 0) });
    const halfway = await ayse.get(`/trips/${trip.id}`);
    expect(halfway.remainingM).toBeLessThan(trip.remainingM * 0.7);
    expect(new Date(halfway.etaAt).getTime()).toBeGreaterThan(kit.clock.now().getTime());
    expect(await positionOf(ayse, zeynep)).not.toBeNull();
    expect(kit.events(ayse, 'trip.changed').length).toBeGreaterThan(0);

    await travel(kit, zeynep, [drive(800, 0), walk(840, 0), lie(600)], { start: moved(HOME, 960, 0) });
    const over = await ayse.get(`/trips/${trip.id}`);
    expect(over).toMatchObject({ status: 'arrived', remainingM: null, etaAt: null });
    const minutes = (new Date(over.endedAt).getTime() - start.getTime()) / 60_000;
    expect(minutes).toBeGreaterThan(3);
    expect(minutes).toBeLessThan(6);

    for (const who of [ayse, mehmet]) {
      expect(news(who)).toEqual([`Zeynep okula vardı | Saat ${clock(over.endedAt)}`]);
      expect(loud(who)).toBe(1);
      // Not a second time from the place, although Ayşe asked for that.
      expect(kit.pushes(who, 'place.event')).toEqual([]);
      const feed = kit.events(who, 'feed.added').map(({ data }) => data.entry.type);
      expect(feed).toEqual(['trip.arrived']);
      expect(await positionOf(who, zeynep)).toBeNull();
    }
    expect(kit.pushes(zeynep, 'trip.own')).toMatchObject([
      { title: 'Vardığın haber verildi', body: 'Yolculuk bitti. Haber alanlar: Ayşe ve Mehmet' },
    ]);
    expect((await zeynep.phone.get('/config')).tracking.enabled).toBe(false);
    expect(await ayse.get('/trips', { status: 'active' })).toMatchObject({ items: [] });
    expect(kit.events(can)).toEqual([]);
  });

  test('a new time is told without a sound, and only when it is worth it', async () => {
    const { ayse, zeynep } = await onTheWay();
    kit.clear();
    // The bus stands in a traffic jam.
    await travel(kit, zeynep, [walk(60, 0), drive(500, 0), drive(1500, 0, 0.8)]);
    const told = news(ayse);
    expect(told.length).toBeGreaterThan(0);
    expect(told.length).toBeLessThan(4);
    expect(loud(ayse)).toBe(0);
    expect(told[0]).toMatch(/^Zeynep yola çıktı \| Okul, yaklaşık/);
    expect(kit.events(ayse, 'notification.added')).toEqual([]);
  });

  test('to a point on the map', async () => {
    const { ayse, zeynep } = await kit.family({ members: { ayse: 'owner', zeynep: 'child' } });
    await zeynep.phone.at(HOME);
    const cousin = moved(HOME, 700, 200);
    const trip = await zeynep.post('/trips', {
      dest: { name: 'Kuzenim', ...cousin },
      followerIds: [ayse.id],
    });
    expect(trip.dest).toEqual({ placeId: null, name: 'Kuzenim', kind: 'other', ...cousin, radiusM: 100 });
    await travel(kit, zeynep, [walk(700, 0), walk(700, 200), lie(300)]);
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'arrived' });
    expect(news(ayse).at(-1)).toMatch(/^Zeynep vardı \| Kuzenim, saat \d\d:\d\d$/);
  });

  test('a walk with the dog that ends where it began', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const home = await ayse.post('/places', { name: 'Ev', kind: 'home', ...HOME });
    await travel(kit, mehmet, [lie(900)]);
    kit.clear();
    const trip = await mehmet.post('/trips', { dest: { placeId: home.id }, followerIds: [ayse.id] });
    expect(trip).toMatchObject({ etaAt: null, remainingM: null });
    expect(news(ayse)).toEqual(['Mehmet yola çıktı | Ev']);
    await travel(kit, mehmet, [lie(400), walk(600, 0)]);
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({
      status: 'active',
      etaAt: expect.any(String),
    });
    await travel(kit, mehmet, [walk(-600, 0), lie(300)], { start: moved(HOME, 600, 0) });
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'arrived' });
    expect(news(ayse).at(-1)).toMatch(/^Mehmet eve vardı/);
  });

  test('a phone without internet tells of the arrival later, with its own time', async () => {
    const { ayse, zeynep, trip } = await onTheWay();
    kit.clear();
    const start = kit.clock.now();
    const track = record([...toSchool, lie(1500), walk(1000, 0)], { start: HOME, at: start });
    await kit.clock.to(plus(track.at(-1)?.at ?? start, '1m'));
    await zeynep.phone.post('/locations', { points: track, battery: null });
    const over = await ayse.get(`/trips/${trip.id}`);
    expect(over.status).toBe('arrived');
    expect(new Date(over.endedAt).getTime() - start.getTime()).toBeLessThan(6 * 60_000);
    expect(news(ayse).at(-1)).toBe(`Zeynep okula vardı | Saat ${clock(over.endedAt)}`);
  });
});

describe('ending it', () => {
  test('is for the traveller alone', async () => {
    const { ayse, mehmet, zeynep, trip } = await onTheWay();
    await ayse.post(`/trips/${trip.id}/end`).fails('forbidden');
    kit.clear();
    const over = await zeynep.post(`/trips/${trip.id}/end`);
    expect(over).toMatchObject({ status: 'ended', endedAt: kit.clock.now().toISOString() });
    for (const who of [ayse, mehmet]) {
      expect(news(who)).toEqual(['Zeynep yolculuğu bitirdi | Okul']);
      expect(loud(who)).toBe(0);
      expect(await positionOf(who, zeynep)).toBeNull();
    }
    expect(await zeynep.post(`/trips/${trip.id}/end`)).toEqual(over);
    expect(news(ayse)).toHaveLength(1);
    await kit.clock.advance('5h');
    expect(news(ayse)).toHaveLength(1);
    await zeynep.post('/trips', { dest: { name: 'Park', ...SCHOOL }, followerIds: [ayse.id] });
  });

  test('from the notification', async () => {
    const { ayse, zeynep, trip } = await onTheWay();
    const [push] = kit.pushes(zeynep, 'trip.own');
    if (!push) throw new Error('no notification');
    expect(await zeynep.phone.press(push, 'end')).toBe('Yolculuk bitti, artık kimse takip etmiyor');
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'ended' });
  });

  test('happens by itself three hours after she was awaited, because it would show for ever where she is', async () => {
    const { ayse, zeynep, trip } = await onTheWay({ dueAt: plus(kit.clock.now(), '30m') });
    kit.clear();
    await kit.clock.advance('40m');
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'active' });
    await kit.clock.advance('6m');
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'late' });
    expect(await ayse.get('/trips', { status: 'active' })).toMatchObject({ items: [{ status: 'late' }] });
    expect(news(ayse).at(-1)).toMatch(/^Zeynep gecikiyor \| Telefondan haber yok. Son konum/);
    expect(loud(ayse)).toBe(0);

    await kit.clock.advance('2h');
    await zeynep.phone.at(moved(HOME, 500, 0));
    expect(await positionOf(ayse, zeynep)).not.toBeNull();
    await kit.clock.advance('45m');
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'ended' });
    expect(await positionOf(ayse, zeynep)).toBeNull();
    expect(news(ayse).at(-1)).toMatch(
      /^Zeynep: varış haberi gelmedi, yolculuk kendiliğinden bitti \| Okul. Son konum/,
    );
    expect(loud(ayse)).toBe(1);
    expect(kit.pushes(zeynep, 'trip.own').at(-1)).toMatchObject({ title: 'Yolculuk kendiliğinden bitti' });
    expect((await zeynep.phone.get('/config')).tracking.enabled).toBe(false);
  });

  test('twelve hours after the start when the phone never said where it is', async () => {
    const { ayse, zeynep } = await kit.family({ members: { ayse: 'owner', zeynep: 'child' } });
    const trip = await zeynep.post('/trips', { dest: { name: 'Kamp', ...SCHOOL }, followerIds: [ayse.id] });
    expect(trip).toMatchObject({ etaAt: null, remainingM: null });
    expect(news(ayse)).toEqual(['Zeynep yola çıktı | Kamp']);
    await kit.clock.advance('11m');
    expect(news(ayse).at(-1)).toBe('Zeynep yola çıktı | Telefondan haber yok. Henüz konum gelmedi');
    await kit.clock.advance('11h');
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'active' });
    await kit.clock.advance('50m');
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'ended' });
  });
});

describe('being late', () => {
  test('is announced once, with everybody who follows, and arriving ends it', async () => {
    const late: unknown[] = [];
    kit.ctx.bus.on('trip.late', (event) => void late.push(event));
    const { ayse, mehmet, zeynep, trip } = await onTheWay({ dueAt: plus(kit.clock.now(), '5m') });
    await travel(kit, zeynep, [walk(200, 0), lie(1500)]);
    expect(late).toMatchObject([
      { tripId: trip.id, memberId: zeynep.id, destName: 'Okul', dueAt: new Date(trip.dueAt) },
    ]);
    expect(new Set((late[0] as { followerIds: string[] }).followerIds)).toEqual(
      new Set([ayse.id, mehmet.id]),
    );
    expect(news(ayse).at(-1)).toMatch(/^Zeynep gecikiyor \| Okul, yaklaşık/);
    await travel(kit, zeynep, [walk(1600, 0), lie(300)], { start: moved(HOME, 200, 0) });
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'arrived' });
    expect(late).toHaveLength(1);
  });

  test('without a time of her own it counts from what was expected in the first minutes', async () => {
    const { ayse, zeynep, trip } = await onTheWay();
    // She walks, which nobody could know when she started.
    await travel(kit, zeynep, [walk(800, 0)]);
    const { etaAt } = await ayse.get(`/trips/${trip.id}`);
    const left = (at: string) => (new Date(at).getTime() - kit.clock.now().getTime()) / 60_000;
    expect(left(etaAt)).toBeGreaterThan(left(trip.etaAt) + 5);
    await travel(kit, zeynep, [walk(980, 0), lie(300)], { start: moved(HOME, 800, 0) });
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'arrived' });
    expect(news(ayse).filter((one) => one.includes('gecikiyor'))).toEqual([]);
  });
});

describe('a phone that is switched off on the way', () => {
  test('is said as such, once, and so is its return', async () => {
    const { ayse, zeynep, trip } = await onTheWay();
    await travel(kit, zeynep, [walk(60, 0), drive(700, 0)]);
    const last = kit.clock.now();
    kit.clear();
    zeynep.phone.vanish();
    await kit.clock.advance('14m');
    expect(news(ayse)).toEqual([
      expect.stringMatching(/^Zeynep yola çıktı \| Telefondan haber yok. Son konum/),
    ]);
    expect(kit.pushes(ayse)[0]?.body).toContain(clock(last));
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'active' });

    kit.clear();
    await travel(kit, zeynep, [drive(300, 0)], { start: moved(HOME, 700, 0) });
    expect(news(ayse)[0]).toMatch(/^Zeynep yola çıktı \| Okul, yaklaşık/);
    expect(loud(ayse)).toBe(0);
  });
});

describe('whoever leaves the family', () => {
  test('follows nobody any more, and without anybody the trip is over', async () => {
    const { ayse, mehmet, zeynep, trip } = await onTheWay();
    kit.clear();
    await leave(kit, mehmet);
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ followerIds: [ayse.id], status: 'active' });
    expect(kit.pushes(zeynep, 'trip.own')).toMatchObject([{ body: 'Takip edenler: Ayşe' }]);
    await mehmet.get(`/trips/${trip.id}`).fails('not_found');
    await kit.clock.advance('1m');
    await zeynep.phone.at(moved(HOME, 400, 0));
    expect(await positionOf(ayse, zeynep)).toMatchObject(moved(HOME, 400, 0));
    expect(kit.events(mehmet, 'trip.changed')).toEqual([]);

    await leave(kit, ayse);
    expect(await zeynep.get(`/trips/${trip.id}`)).toMatchObject({ status: 'ended', followerIds: [] });
    expect(kit.pushes(zeynep, 'trip.own').at(-1)).toMatchObject({
      title: 'Yolculuk bitti',
      body: 'Takip eden kimse kalmadı',
    });
  });

  test('is followed by nobody any more', async () => {
    const { ayse, zeynep, trip } = await onTheWay();
    kit.clear();
    await leave(kit, zeynep);
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'ended' });
    expect(news(ayse)).toEqual([]);
    const taken = ayse.phone.received.filter((push) => push.type === 'cancel');
    expect(taken).toMatchObject([{ data: { tag: `trip:${trip.id}` } }]);
    await kit.clock.advance('4h');
    expect(news(ayse)).toEqual([]);
  });
});

test('trips are kept for 90 days, and the export holds one’s own', async () => {
  const { ayse, zeynep, trip } = await onTheWay();
  await zeynep.post(`/trips/${trip.id}/end`);
  expect((await kit.ctx.privacy.export(zeynep.userId)).trips).toMatchObject([
    { to: 'Okul', status: 'ended' },
  ]);
  expect((await kit.ctx.privacy.export(ayse.userId)).trips).toEqual([]);
  expect(await ayse.get('/trips')).toMatchObject({ items: [{ id: trip.id }] });
  await kit.clock.jump('91d');
  await kit.ctx.cleanup.start();
  await kit.clock.advance('1m');
  expect(await ayse.get('/trips')).toMatchObject({ items: [] });
});
