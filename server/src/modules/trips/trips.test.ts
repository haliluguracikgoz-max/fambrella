import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { plus } from '../../core/time.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { moved, record } from '../places/testing/tracks.ts';
import { drive, HOME, leave, lie, SCHOOL, toSchool, travel, walk } from '../places/testing/travel.ts';

const kit = await createKit();

const clock = (at: Date | string) =>
  new Date(at).toLocaleTimeString('tr', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });
const NOTHING = { etaAt: null, remainingM: null };

/** Zeynep goes to school, Ayşe and Mehmet may see her until she is there. Can may not, and nobody otherwise. */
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
  expect(trip).toMatchObject(NOTHING);
  await zeynep.phone.at(HOME);
  return { ...family, school, trip: await zeynep.get(`/trips/${trip.id}`) };
}

const news = (who: TestMember) => kit.pushes(who, 'trip.news').map(({ title, body }) => `${title} | ${body}`);
const loud = (who: TestMember) =>
  kit.pushes(who, 'trip.news').filter((push) => push.notify?.sound !== 'none').length;
const feedOf = (who: TestMember) => kit.events(who, 'feed.added').map(({ data }) => data.entry.type);
const positionOf = async (viewer: TestMember, subject: TestMember) =>
  (await kit.ctx.positions.current(await viewer.me(), [await subject.me()])).items[0]?.point ?? null;

describe('starting a trip', () => {
  test('tells the chosen ones and opens the position to them, and to nobody else', async () => {
    const { john } = await kit.family({ members: { john: 'owner' } });
    const { ayse, mehmet, zeynep, can, school, trip } = await onTheWay();
    expect(trip).toMatchObject({
      memberId: zeynep.id,
      dest: { placeId: school.id, name: 'Okul', kind: 'school', ...SCHOOL, radiusM: 150 },
      status: 'active',
      dueAt: null,
      awaitedAt: trip.etaAt,
      remainingM: 2500,
      silentSince: null,
      checkinId: null,
      endedAt: null,
      endedBy: null,
    });
    expect(new Set(trip.followerIds)).toEqual(new Set([ayse.id, mehmet.id]));

    for (const who of [ayse, mehmet]) {
      expect(news(who)).toEqual([
        'Zeynep yola çıktı | Okul',
        `Zeynep ${clock(trip.etaAt)} gibi okulda | Yolda`,
      ]);
      expect(loud(who)).toBe(1);
      expect(kit.pushes(who)[0]).toMatchObject({
        notify: { channel: 'arrivals', tag: `trip:${trip.id}`, link: `/trips/${trip.id}` },
        data: { tripId: trip.id, memberId: zeynep.id },
      });
      expect(feedOf(who)).toEqual(['trip.started']);
      expect(await who.get(`/trips/${trip.id}`)).toEqual(trip);
      expect(await who.get('/trips', { status: 'active' })).toEqual({ items: [trip], nextBefore: null });
      expect(await positionOf(who, zeynep)).toMatchObject(HOME);
      expect((await who.get('/today')).trips).toEqual([trip]);
    }
    expect(kit.pushes(zeynep, 'trip.own')).toMatchObject([
      {
        title: 'Ayşe ve Mehmet seni görüyor',
        body: 'Okula varana kadar',
        notify: { ongoing: true, sound: 'none' },
      },
    ]);
    expect((await zeynep.phone.get('/config')).tracking).toMatchObject({ enabled: true });

    expect(await positionOf(can, zeynep)).toBeNull();
    expect(kit.pushes(can)).toEqual([]);
    expect(kit.events(can, 'trip.changed')).toEqual([]);
    expect(feedOf(can)).toEqual([]);
    expect(await can.get('/trips')).toEqual({ items: [], nextBefore: null });
    expect(await can.get('/trips', { memberId: zeynep.id })).toEqual({ items: [], nextBefore: null });
    expect((await can.get('/today')).trips).toEqual([]);
    await can.get(`/trips/${trip.id}`).fails('not_found');
    await can.get(`/trips/${trip.id}/way`).fails('not_found');
    await can.post(`/trips/${trip.id}/end`).fails('not_found');
    await john.get(`/trips/${trip.id}`).fails('not_found');
    await john.get(`/trips/${trip.id}/way`).fails('not_found');
  });

  test('says beforehand when one would be there, and then the same', async () => {
    const { ayse, zeynep } = await kit.family({ members: { ayse: 'owner', zeynep: 'child' } });
    const { john } = await kit.family({ members: { john: 'owner' } });
    const school = await ayse.post('/places', { name: 'Okul', kind: 'school', ...SCHOOL });
    const estimate = (who: TestMember, dest: object) => who.post('/trips/estimate', { dest });
    expect(await estimate(zeynep, { placeId: school.id })).toEqual(NOTHING);
    await zeynep.phone.at(HOME, { mock: true });
    expect(await estimate(zeynep, { placeId: school.id })).toEqual(NOTHING);
    await kit.clock.advance('1m');
    await zeynep.phone.at(HOME);
    await kit.clock.advance('4m');

    const soon = await estimate(zeynep, { placeId: school.id });
    expect(soon).toEqual({ etaAt: expect.stringMatching(/:[0-5][05]:00\.000Z$/), remainingM: 2500 });
    const minutes = (new Date(soon.etaAt).getTime() - kit.clock.now().getTime()) / 60_000;
    expect(minutes).toBeGreaterThan(8);
    expect(minutes).toBeLessThan(35);
    expect(await estimate(zeynep, SCHOOL)).toEqual(soon);
    // Where she is stays with her: Ayşe has not said where she is herself.
    expect(await estimate(ayse, SCHOOL)).toEqual(NOTHING);
    await estimate(john, { placeId: school.id }).fails('not_found');
    await estimate(zeynep, { lat: 40 }).fails('invalid_request');

    kit.clear();
    const started = await zeynep.post('/trips', { dest: { placeId: school.id }, followerIds: [ayse.id] });
    expect(started).toMatchObject({ ...soon, awaitedAt: soon.etaAt });
    expect(news(ayse)).toEqual([`Zeynep yola çıktı | ${clock(soon.etaAt)} gibi okulda`]);
    await zeynep.post(`/trips/${started.id}/end`);
    zeynep.phone.vanish();
    await kit.clock.advance('61m');
    expect(await estimate(zeynep, SCHOOL)).toEqual(NOTHING);
  });

  test('needs somebody who sees it, a place that exists and a time that makes sense', async () => {
    const { ayse, zeynep } = await kit.family({ members: { ayse: 'owner', zeynep: 'child' } });
    const { john } = await kit.family({ members: { john: 'owner' } });
    const theirs = await john.post('/places', { name: 'Home', kind: 'home', ...HOME });
    const dest = { name: 'Kuzenim', ...SCHOOL };
    const start = (more: object) => zeynep.post('/trips', { dest, followerIds: [ayse.id], ...more });
    await start({ followerIds: [] }).fails('invalid_request');
    expect((await start({ followerIds: [zeynep.id] }).fails('invalid_request')).message).toBe(
      'Seni görecek en az bir kişi seç.',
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
    expect(message).toBe('Zaten yoldasın. Önce o yolculuğu bitir.');
    expect(details).toEqual({ tripId: trip.id });
    await can.post('/trips', { ...again, followerIds: [ayse.id] }).fails('not_found');
  });
});

describe('on the way', () => {
  test('everybody chosen sees how far it is and when she will be there, until she has arrived', async () => {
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
    const { points } = await ayse.get(`/trips/${trip.id}/way`);
    expect(points.length).toBeGreaterThan(3);
    expect(points[0][0] * 1000).toBeGreaterThanOrEqual(new Date(trip.startedAt).getTime() - 1000);

    await travel(kit, zeynep, [drive(800, 0), walk(840, 0), lie(600)], { start: moved(HOME, 960, 0) });
    const over = await ayse.get(`/trips/${trip.id}`);
    expect(over).toMatchObject({ status: 'arrived', ...NOTHING, endedBy: null });
    const minutes = (new Date(over.endedAt).getTime() - start.getTime()) / 60_000;
    expect(minutes).toBeGreaterThan(3);
    expect(minutes).toBeLessThan(6);

    for (const who of [ayse, mehmet]) {
      expect(news(who).at(-1)).toBe(`Zeynep okula vardı | Saat ${clock(over.endedAt)}`);
      expect(loud(who)).toBe(1);
      // Not a second time from the place, although Ayşe asked for that.
      expect(kit.pushes(who, 'place.event')).toEqual([]);
      expect(feedOf(who)).toEqual(['trip.arrived']);
      expect(await positionOf(who, zeynep)).toBeNull();
    }
    expect(kit.pushes(zeynep, 'trip.own')).toMatchObject([
      { title: 'Vardın', body: 'Ayşe ve Mehmet haber aldı' },
    ]);
    expect((await zeynep.phone.get('/config')).tracking.enabled).toBe(false);
    expect(await ayse.get('/trips', { status: 'active' })).toMatchObject({ items: [] });
    // Of all this Can hears only what everybody does: how her battery is.
    expect(new Set(kit.events(can).map(({ type }) => type))).toEqual(new Set(['presence.changed']));
    expect(kit.events(can).every(({ data }) => data.presence.place === null)).toBe(true);
  });

  test('by car it is over soon after parking, and not at a stop on the way in', async () => {
    const inCar = { measuresSec: 15 };
    const wait = (seconds: number) => ({ wait: seconds, motion: 'vehicle' as const });
    const { ayse, zeynep, trip } = await onTheWay();
    await travel(kit, zeynep, [drive(1700, 0), wait(90), drive(1790, 0), wait(100)], inCar);
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'active' });
    await kit.clock.advance('45s');
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'arrived' });
  });

  test.each([250, 90_000, -90_000])(
    'with a clock that is %i ms ahead she arrives as well',
    async (aheadMs) => {
      const { ayse, zeynep, trip } = await onTheWay();
      await travel(kit, zeynep, [...toSchool, lie(180)], { aheadMs });
      expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'arrived' });
      expect(news(ayse).at(-1)).toMatch(/^Zeynep okula vardı/);
    },
  );

  test('a new time is told without a sound, and only when it is worth it', async () => {
    const { ayse, zeynep, trip } = await onTheWay({ dueAt: plus(kit.clock.now(), '10m') });
    kit.clear();
    // The bus stands in a traffic jam.
    await travel(kit, zeynep, [walk(60, 0), drive(500, 0), drive(1500, 0, 0.8)]);
    const { etaAt, awaitedAt, status } = await ayse.get(`/trips/${trip.id}`);
    expect({ awaitedAt, status }).toEqual({ awaitedAt: trip.dueAt, status: 'active' });
    const told = news(ayse);
    expect(told.length).toBeGreaterThan(0);
    expect(told.length).toBeLessThan(4);
    expect(loud(ayse)).toBe(0);
    const minutes = (new Date(etaAt).getTime() - new Date(awaitedAt).getTime()) / 60_000;
    expect(minutes).toBeGreaterThanOrEqual(10);
    expect(told.at(-1)).toMatch(/^Zeynep \d\d:\d[05] gibi okulda \| \d+ dk gecikecek$/);
    expect(kit.events(ayse, 'notification.added')).toEqual([]);
  });

  test('to a point on the map, with or without a name', async () => {
    const { ayse, zeynep, john } = await kit.family({
      members: { ayse: 'owner', zeynep: 'child', john: { role: 'adult', lang: 'en' } },
    });
    await zeynep.phone.at(HOME);
    const cousin = moved(HOME, 700, 200);
    const followerIds = [ayse.id, john.id];
    const trip = await zeynep.post('/trips', { dest: { name: 'Kuzenim', ...cousin }, followerIds });
    expect(trip.dest).toEqual({ placeId: null, name: 'Kuzenim', kind: 'other', ...cousin, radiusM: 100 });
    expect(news(ayse)).toEqual([`Zeynep yola çıktı | Kuzenim, ${clock(trip.etaAt)} gibi`]);
    await travel(kit, zeynep, [walk(700, 0), walk(700, 200), lie(300)]);
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'arrived' });
    expect(news(ayse).at(-1)).toMatch(/^Zeynep vardı \| Kuzenim, saat \d\d:\d\d$/);

    kit.clear();
    const dest = moved(HOME, 700, 1200);
    const somewhere = await zeynep.post('/trips', { dest, followerIds });
    expect(somewhere.dest.name).toBe('Haritadan seçilen yer');
    expect((await john.get(`/trips/${somewhere.id}`)).dest.name).toBe('A point on the map');
    await ayse.post('/places', { name: 'Ev', kind: 'home', ...HOME });
    expect((await zeynep.get(`/trips/${somewhere.id}`)).dest.name).toBe('Evden 1,4 km');
    expect((await john.get(`/trips/${somewhere.id}`)).dest.name).toBe('1.4 km from home');
    kit.clear();
    await zeynep.post(`/trips/${somewhere.id}/end`);
    expect(news(ayse)).toEqual(['Zeynep yolculuğu bitirdi | Evden 1,4 km, 1,4 km kala']);
    expect(news(john)).toEqual(['Zeynep ended the trip | 1.4 km from home, 1.4 km to go']);
    const entry = kit.events(ayse, 'feed.added')[0]?.data.entry;
    expect(entry).toMatchObject({ type: 'trip.ended', data: { name: null, by: 'traveller' } });
  });

  test('a walk with the dog that ends where it began', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const home = await ayse.post('/places', { name: 'Ev', kind: 'home', ...HOME });
    await travel(kit, mehmet, [lie(900)]);
    kit.clear();
    const trip = await mehmet.post('/trips', { dest: { placeId: home.id }, followerIds: [ayse.id] });
    expect(trip).toMatchObject(NOTHING);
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

  test('a phone without internet tells of the arrival later, and only the traveller sees what came after', async () => {
    const { ayse, zeynep, school, trip } = await onTheWay();
    await ayse.put(`/places/${school.id}/alerts`, {
      items: [{ memberId: zeynep.id, onArrive: true, onLeave: true }],
    });
    kit.clear();
    const start = kit.clock.now();
    // Afterwards she goes somewhere else, which is nobody's business.
    const track = record([...toSchool, lie(1500), walk(1000, 0)], { start: HOME, at: start });
    await kit.clock.to(plus(track.at(-1)?.at ?? start, '1m'));
    await zeynep.phone.post('/locations', { points: track, battery: null });
    const over = await ayse.get(`/trips/${trip.id}`);
    expect(over.status).toBe('arrived');
    expect(new Date(over.endedAt).getTime() - start.getTime()).toBeLessThan(6 * 60_000);
    expect(news(ayse).at(-1)).toBe(`Zeynep okula vardı | Saat ${clock(over.endedAt)}`);
    expect(feedOf(ayse).filter((type) => type.startsWith('trip.'))).toEqual(['trip.arrived']);
    expect(kit.events(ayse, 'feed.added').at(-1)?.data.entry.at).toBe(over.endedAt);

    expect(kit.pushes(ayse, 'place.event')).toEqual([]);
    const kinds = async (who: TestMember) =>
      (await who.get('/place-events', { memberId: zeynep.id })).items.map(
        (one: { kind: string }) => one.kind,
      );
    expect(await kinds(ayse)).toEqual([]);
    expect(await kinds(zeynep)).toEqual(['exit', 'enter']);
    const seen = async (who: TestMember) => {
      const [viewer, person] = [await who.me(), await zeynep.me()];
      return kit.ctx.positions.trail(viewer, person, start, kit.clock.now());
    };
    const theirs = await seen(ayse);
    expect(theirs.length).toBeGreaterThan(5);
    expect(theirs.every(({ at }) => at.getTime() < new Date(over.endedAt).getTime())).toBe(true);
    expect((await seen(zeynep)).length).toBe(track.length);
  });

  test('a phone that was off for hours tells of the arrival after the trip was closed', async () => {
    const { ayse, zeynep, trip } = await onTheWay({ dueAt: plus(kit.clock.now(), '30m') });
    const start = kit.clock.now();
    const track = record([...toSchool, lie(1500)], { start: HOME, at: start });
    await kit.clock.jump('4h');
    await kit.clock.advance('1m');
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'ended', endedBy: 'time' });
    kit.clear();
    await zeynep.phone.at(moved(HOME, 500, 0));
    expect(news(ayse)).toEqual([]);
    expect(await positionOf(ayse, zeynep)).toBeNull();

    await zeynep.phone.post('/locations', { points: track, battery: null });
    const over = await ayse.get(`/trips/${trip.id}`);
    expect(over).toMatchObject({ status: 'arrived', endedBy: null });
    expect(new Date(over.endedAt).getTime() - start.getTime()).toBeLessThan(6 * 60_000);
    expect(news(ayse)).toEqual([`Zeynep okula vardı | Saat ${clock(over.endedAt)}`]);
    expect((await ayse.get(`/trips/${trip.id}/way`)).points.length).toBeGreaterThan(5);
    await zeynep.phone.post('/locations', { points: track, battery: null });
    expect(news(ayse)).toHaveLength(1);
  });
});

describe('ending it', () => {
  test('is for the traveller alone', async () => {
    const { ayse, mehmet, zeynep, trip } = await onTheWay();
    await ayse.post(`/trips/${trip.id}/end`).fails('forbidden');
    kit.clear();
    const over = await zeynep.post(`/trips/${trip.id}/end`);
    expect(over).toMatchObject({
      status: 'ended',
      endedAt: kit.clock.now().toISOString(),
      endedBy: 'traveller',
      etaAt: null,
      remainingM: 2500,
    });
    for (const who of [ayse, mehmet]) {
      expect(await who.get(`/trips/${trip.id}`)).toEqual(over);
      expect(news(who)).toEqual(['Zeynep yolculuğu bitirdi | Okul, 2,5 km kala']);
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
    expect(await zeynep.phone.press(push, 'end')).toBe('Yolculuk bitti');
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'ended' });
  });

  test('happens by itself three hours after she was awaited, because it would show for ever where she is', async () => {
    const { ayse, zeynep, trip } = await onTheWay({ dueAt: plus(kit.clock.now(), '30m') });
    expect(news(ayse)[0]).toBe(`Zeynep yola çıktı | Okul, en geç ${clock(trip.dueAt)}`);
    expect(trip.awaitedAt).toBe(trip.dueAt);
    kit.clear();
    await kit.clock.advance('40m');
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'active' });
    await kit.clock.advance('6m');
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'late' });
    expect(await ayse.get('/trips', { status: 'active' })).toMatchObject({ items: [{ status: 'late' }] });
    expect(news(ayse).at(-1)).toBe(`Zeynep gecikti | Ulaşılamıyor, son konum ${clock(trip.startedAt)}`);
    expect(loud(ayse)).toBe(0);

    await kit.clock.advance('2h');
    await zeynep.phone.at(moved(HOME, 500, 0));
    expect(await positionOf(ayse, zeynep)).not.toBeNull();
    await kit.clock.advance('45m');
    const over = await ayse.get(`/trips/${trip.id}`);
    expect(over).toMatchObject({ status: 'ended', endedBy: 'time' });
    expect(await positionOf(ayse, zeynep)).toBeNull();
    expect(news(ayse).at(-1)).toBe(
      `Zeynep | Yolculuk ${clock(over.endedAt)} olunca kapandı, varış görülmedi`,
    );
    expect(loud(ayse)).toBe(1);
    expect(kit.pushes(zeynep, 'trip.own').at(-1)).toMatchObject({
      title: 'Yolculuk kapandı',
      body: 'Varışın görülmedi, Ayşe ve Mehmet haber aldı',
    });
    expect((await zeynep.phone.get('/config')).tracking.enabled).toBe(false);
  });

  test('twelve hours after the start when the phone never said where it is', async () => {
    const { ayse, zeynep } = await kit.family({ members: { ayse: 'owner', zeynep: 'child' } });
    const trip = await zeynep.post('/trips', { dest: { name: 'Kamp', ...SCHOOL }, followerIds: [ayse.id] });
    expect(trip).toMatchObject({ ...NOTHING, awaitedAt: null });
    expect(news(ayse)).toEqual(['Zeynep yola çıktı | Kamp']);
    await kit.clock.advance('11m');
    expect(news(ayse).at(-1)).toBe('Zeynep | Ulaşılamıyor');
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ silentSince: trip.startedAt });
    await kit.clock.jump('11h');
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'active' });
    await kit.clock.advance('50m');
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'ended', endedBy: 'time' });
  });
});

describe('being late', () => {
  test('is announced once, with everybody who sees the trip, and arriving ends it', async () => {
    const late: unknown[] = [];
    kit.ctx.bus.on('trip.late', (event) => void late.push(event));
    const { ayse, mehmet, zeynep, can, trip } = await onTheWay({ dueAt: plus(kit.clock.now(), '5m') });
    await travel(kit, zeynep, [walk(200, 0), lie(1500)]);
    expect(late).toMatchObject([
      { tripId: trip.id, memberId: zeynep.id, destName: 'Okul', dueAt: new Date(trip.dueAt) },
    ]);
    expect(new Set((late[0] as { followerIds: string[] }).followerIds)).toEqual(
      new Set([ayse.id, mehmet.id]),
    );

    // She is asked whether she is OK, and whoever sees the trip can see what becomes of it.
    const { checkinId } = await ayse.get(`/trips/${trip.id}`);
    for (const who of [ayse, mehmet]) {
      expect(news(who).slice(-2)).toEqual([
        `Zeynep gecikti | ${clock(trip.dueAt)} gibi bekleniyordu`,
        'Zeynep gecikti | İyi olup olmadığını sorduk',
      ]);
      expect(loud(who)).toBe(1);
      expect(await who.get(`/checkins/${checkinId}`)).toMatchObject({ kind: 'trip_late', state: 'open' });
    }
    await can.get(`/checkins/${checkinId}`).fails('not_found');
    expect(kit.events(can, 'trip.changed')).toEqual([]);

    kit.clear();
    await travel(kit, zeynep, [walk(1600, 0), lie(300)], { start: moved(HOME, 200, 0) });
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'arrived', checkinId });
    expect(await ayse.get(`/checkins/${checkinId}`)).toMatchObject({ state: 'ok', endedBy: 'arrival' });
    expect(news(ayse).at(-1)).toMatch(/^Zeynep okula vardı/);
    expect(late).toHaveLength(1);
  });

  test('ends also when her phone has not said a word since she set off', async () => {
    const { ayse, zeynep, trip } = await onTheWay({ dueAt: plus(kit.clock.now(), '20m') });
    for (let i = 0; i < 23; i++) await kit.clock.advance('2m');
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'late' });
    await zeynep.phone.at(SCHOOL);
    for (let i = 0; i < 4; i++) await kit.clock.advance('30s');
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'arrived' });
  });

  test('is no longer what the followers read once she has said that she is fine', async () => {
    const { ayse, zeynep, trip } = await onTheWay({ dueAt: plus(kit.clock.now(), '5m') });
    await travel(kit, zeynep, [walk(200, 0), lie(1080)]);
    const { checkinId } = await ayse.get(`/trips/${trip.id}`);
    kit.clear();
    await zeynep.post(`/checkins/${checkinId}/answer`, { answer: 'ok' });
    const fine = `Zeynep iyi | ${clock(kit.clock.now())} yanıt verdi`;
    expect(news(ayse)).toEqual([fine]);
    expect(loud(ayse)).toBe(0);
    await travel(kit, zeynep, [walk(1000, 0)], { start: moved(HOME, 200, 0) });
    expect(new Set(news(ayse))).toEqual(new Set([fine]));

    // The answer is older than the silence.
    zeynep.phone.vanish();
    await kit.clock.advance('14m');
    expect(news(ayse).at(-1)).toMatch(/^Zeynep gecikti \| Ulaşılamıyor, son konum \d\d:\d\d$/);
  });

  test('without a time of her own it counts from what was expected in the first minutes', async () => {
    const { ayse, zeynep, trip } = await onTheWay();
    // She walks, which nobody could know when she started.
    await travel(kit, zeynep, [walk(800, 0)]);
    const { etaAt, awaitedAt } = await ayse.get(`/trips/${trip.id}`);
    const left = (at: string) => (new Date(at).getTime() - kit.clock.now().getTime()) / 60_000;
    expect(left(etaAt)).toBeGreaterThan(left(trip.etaAt) + 5);
    expect(awaitedAt).toBe(etaAt);
    await travel(kit, zeynep, [walk(980, 0), lie(300)], { start: moved(HOME, 800, 0) });
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ status: 'arrived', awaitedAt });
    expect(news(ayse).filter((one) => one.includes('gecik'))).toEqual([]);
  });
});

describe('a phone that is switched off on the way', () => {
  test('is said as such, once, and so is its return', async () => {
    const { ayse, zeynep, trip } = await onTheWay();
    await travel(kit, zeynep, [walk(60, 0), drive(700, 0)]);
    const before = await ayse.get(`/trips/${trip.id}`);
    expect(before.silentSince).toBeNull();
    kit.clear();
    zeynep.phone.vanish();
    await kit.clock.advance('14m');
    const { silentSince, ...rest } = await ayse.get(`/trips/${trip.id}`);
    expect({ ...rest, silentSince: null }).toEqual(before);
    expect(news(ayse)).toEqual([`Zeynep | Ulaşılamıyor, son konum ${clock(silentSince)}`]);
    expect(loud(ayse)).toBe(0);
    expect(kit.events(ayse, 'trip.changed')).toHaveLength(1);
    // Her own phone does not tell her that it is out of reach.
    expect(await zeynep.get(`/trips/${trip.id}`)).toEqual(before);

    kit.clear();
    await travel(kit, zeynep, [drive(300, 0)], { start: moved(HOME, 700, 0) });
    expect(news(ayse)[0]).toMatch(/^Zeynep \d\d:\d[05] gibi okulda \|/);
    expect(loud(ayse)).toBe(0);
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ silentSince: null });
  });
});

/** What was taken away from this phone. */
const taken = (who: TestMember) =>
  who.phone.received.filter((push) => push.type === 'cancel').map((push) => push.data.tag);
const remove = async (_: typeof kit, who: TestMember) => {
  await kit.ctx.accounts.leave(await who.me(), { removed: true });
  await kit.settle();
};

describe('whoever leaves the family', () => {
  test('sees nobody any more, and without anybody the trip is over', async () => {
    const { ayse, mehmet, zeynep, trip } = await onTheWay();
    kit.clear();
    await leave(kit, mehmet);
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ followerIds: [ayse.id], status: 'active' });
    // Nor does his phone go on saying that he does.
    expect(taken(mehmet)).toEqual([`trip:${trip.id}`]);
    expect(kit.pushes(zeynep, 'trip.own')).toMatchObject([{ title: 'Ayşe seni görüyor' }]);
    await mehmet.get(`/trips/${trip.id}`).fails('not_found');
    await kit.clock.advance('1m');
    await zeynep.phone.at(moved(HOME, 400, 0));
    expect(await positionOf(ayse, zeynep)).toMatchObject(moved(HOME, 400, 0));
    expect(kit.events(mehmet, 'trip.changed')).toEqual([]);

    await leave(kit, ayse);
    expect(await zeynep.get(`/trips/${trip.id}`)).toMatchObject({
      status: 'ended',
      endedBy: 'nobody',
      followerIds: [],
    });
    expect(kit.pushes(zeynep, 'trip.own').at(-1)).toMatchObject({
      title: 'Yolculuk bitti',
      body: 'Seni görecek kimse kalmadı',
    });
  });

  test('is seen by nobody any more, and both sides are told, whoever has decided it', async () => {
    for (const goes of [leave, remove]) {
      const { ayse, mehmet, zeynep, trip } = await onTheWay();
      await ayse.phone.offline();
      kit.clear();
      await goes(kit, zeynep);
      expect(await mehmet.get(`/trips/${trip.id}`)).toMatchObject({ status: 'ended', endedBy: 'traveller' });
      await ayse.phone.online();
      for (const one of [ayse, mehmet]) {
        expect(news(one)).toEqual([
          'Zeynep artık Fambrella ailende değil | Yolculuğu bitti, konumunu artık görmüyorsun.',
        ]);
      }
      expect(kit.pushes(zeynep, 'trip.own')).toMatchObject([
        { title: 'Yolculuk bitti', body: 'Seni görecek kimse kalmadı', notify: { link: '/home' } },
      ]);
      expect((await zeynep.phone.get('/config')).tracking.enabled).toBe(false);
      await kit.clock.advance('4h');
      expect(news(ayse)).toHaveLength(1);
    }
  });

  test('together with the account leaves no trace, and whoever stays knows who still sees them', async () => {
    const { ayse, mehmet, zeynep, trip } = await onTheWay();
    const back = await mehmet.post('/trips', { dest: { name: 'Park', ...SCHOOL }, followerIds: [zeynep.id] });
    kit.clear();
    await kit.ctx.accounts.delete(mehmet.userId);
    await kit.settle();
    expect(kit.pushes(zeynep, 'trip.own')).toMatchObject([{ title: 'Ayşe seni görüyor' }]);
    await zeynep.get(`/trips/${back.id}`).fails('not_found');
    expect(news(zeynep)).toEqual([
      'Mehmet artık Fambrella ailende değil | Yolculuğu bitti, konumunu artık görmüyorsun.',
    ]);
    expect(await ayse.get(`/trips/${trip.id}`)).toMatchObject({ followerIds: [ayse.id], status: 'active' });
  });

  test('ends the trips of a family that is deleted, and only the traveller has something to hear', async () => {
    const { ayse, zeynep, trip } = await onTheWay();
    kit.clear();
    await kit.ctx.accounts.deleteFamily(ayse.familyId);
    await kit.settle();
    await kit.clock.advance('4h');
    expect(news(ayse)).toEqual([]);
    expect(taken(ayse)).toEqual([`trip:${trip.id}`]);
    expect(kit.pushes(zeynep, 'trip.own')).toMatchObject([{ body: 'Seni görecek kimse kalmadı' }]);
    expect((await zeynep.phone.get('/config')).tracking.enabled).toBe(false);
  });
});

test('whoever we have suspended can be seen on the way, but not write to the others that way', async () => {
  const { ayse, zeynep } = await kit.family({ members: { ayse: 'owner', zeynep: 'child' } });
  await kit.ctx.accounts.suspend(zeynep.userId);
  const followerIds = [ayse.id];
  await zeynep
    .post('/trips', { dest: { name: 'Pişman olacaksın', ...SCHOOL }, followerIds })
    .fails('forbidden');
  expect(news(ayse)).toEqual([]);
  await zeynep.post('/trips', { dest: SCHOOL, followerIds });
  expect(news(ayse)).toEqual(['Zeynep yola çıktı | Haritadan seçilen yer']);
});

test('the trips of one person are listed for whoever could see them, newest first', async () => {
  const { ayse, mehmet, zeynep, can, trip } = await onTheWay();
  await zeynep.post(`/trips/${trip.id}/end`);
  await kit.clock.advance('1h');
  const dest = { name: 'Park', ...SCHOOL };
  const own = await mehmet.post('/trips', { dest, followerIds: [ayse.id, zeynep.id] });
  const back = await zeynep.post('/trips', { dest, followerIds: [ayse.id, can.id] });
  const ids = async (who: TestMember, query = {}) =>
    (await who.get('/trips', query)).items.map((one: { id: string }) => one.id);
  expect(await ids(ayse)).toEqual(expect.arrayContaining([trip.id, own.id, back.id]));
  expect(await ids(ayse, { memberId: zeynep.id })).toEqual([back.id, trip.id]);
  expect(await ids(zeynep, { memberId: zeynep.id })).toEqual([back.id, trip.id]);
  expect(await ids(mehmet, { memberId: zeynep.id })).toEqual([trip.id]);
  expect(await ids(can)).toEqual([back.id]);
  const first = await ayse.get('/trips', { memberId: zeynep.id, limit: 1 });
  expect(first).toMatchObject({ items: [{ id: back.id }], nextBefore: expect.any(String) });
  expect(await ids(ayse, { memberId: zeynep.id, before: first.nextBefore })).toEqual([trip.id]);
});

test('trips are kept for 30 days, and the export holds one’s own', async () => {
  const { ayse, zeynep, trip } = await onTheWay();
  await zeynep.post(`/trips/${trip.id}/end`);
  expect((await kit.ctx.privacy.export(zeynep.userId)).trips).toMatchObject([
    { to: 'Okul', status: 'ended' },
  ]);
  expect((await kit.ctx.privacy.export(ayse.userId)).trips).toEqual([]);
  expect(await ayse.get('/trips')).toMatchObject({ items: [{ id: trip.id }] });
  await kit.clock.jump('31d');
  await kit.ctx.cleanup.start();
  await kit.clock.advance('1m');
  expect(await ayse.get('/trips')).toMatchObject({ items: [] });
});
