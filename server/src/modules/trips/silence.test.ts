import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import type { Point } from '../../core/shapes.ts';
import { plus } from '../../core/time.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { lasts, moved, record, type Leg } from '../places/testing/tracks.ts';
import { drive, HOME, lie, SCHOOL, walk } from '../places/testing/travel.ts';

/**
 * A silent SOS leaves out the danger. Whoever is left out must find no trace of it in places and trips, neither
 * meanwhile nor afterwards: everything has to look as if the phone had been switched off.
 */

const kit = await createKit();
const { clock, ctx } = kit;

/** Zeynep at home. Mehmet, an admin, hears when she comes and goes, and she lets him and Ayşe see her on the way. */
async function family() {
  const { ayse, mehmet, zeynep } = await kit.family({
    members: { ayse: 'owner', mehmet: 'admin', zeynep: 'adult' },
  });
  const home = await ayse.post('/places', { name: 'Ev', kind: 'home', ...HOME, radiusM: 150 });
  const school = await ayse.post('/places', { name: 'Okul', kind: 'school', ...SCHOOL, radiusM: 150 });
  for (const { id } of [home, school]) {
    const items = [{ memberId: zeynep.id, onArrive: true, onLeave: true }];
    await mehmet.put(`/places/${id}/alerts`, { items });
  }
  return { ayse, mehmet, zeynep, home, school };
}
type Family = Awaited<ReturnType<typeof family>>;

/** They all move in the same way. */
async function go(who: TestMember[], legs: Leg[], start: Point): Promise<void> {
  // A phone does not say two things at the same moment.
  const from = plus(clock.now(), '1s');
  for (const fix of record(legs, { start, at: from })) {
    await clock.to(fix.at);
    for (const { phone } of who) await phone.post('/locations', { points: [fix], battery: null });
  }
  await clock.to(plus(from, `${lasts(legs)}s`));
  // Whatever pings they answered in between, now they have all been heard at the same moment.
  for (const { phone } of who) await phone.beat();
}

const setOff = ({ zeynep, ayse, mehmet, school }: Family) =>
  zeynep.post('/trips', { dest: { placeId: school.id }, followerIds: [ayse.id, mehmet.id] });

async function call({ zeynep, ayse }: Family): Promise<() => Promise<void>> {
  await ctx.emergencies.choose(await zeynep.me(), { to: [ayse.id], contacts: 'all' });
  const { sosId } = await ctx.emergencies.start({
    sosId: randomUUID(),
    userId: zeynep.userId,
    deviceId: zeynep.phone.deviceId,
    kind: 'silent',
    at: clock.now(),
    point: null,
  });
  await kit.settle();
  return async () => {
    await ctx.emergencies.end(sosId);
    await kit.settle();
  };
}

/**
 * Lists of people stand in the order of their ids, which are random. So are the seconds until a phone is heard that
 * was spared, and `checkins/silence.test.ts` looks at those.
 */
const byName = (key: string, value: unknown) =>
  key === 'reachedAt'
    ? undefined
    : ['followerIds', 'firstIds', 'told'].includes(key) && Array.isArray(value)
      ? value.map((person) => JSON.stringify(person)).toSorted()
      : value;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

/** Everything Mehmet can find out about Zeynep, with names instead of ids. */
async function found({ mehmet, zeynep, ayse, home, school }: Family) {
  const names = new Map(
    Object.entries({ mehmet, zeynep, ayse, home, school }).flatMap(([name, { id, userId }]) => [
      [id, name],
      [userId, name],
    ]),
  );
  const plain = <T>(value: T): T =>
    JSON.parse(
      JSON.stringify(value).replaceAll(UUID, (id) => names.get(id) ?? 'id'),
      byName,
    );
  const { items: trips } = await mehmet.get('/trips');
  const ways: unknown[] = [];
  for (const { id } of trips) ways.push(await mehmet.get(`/trips/${id}/way`));
  const [viewer, person] = [await mehmet.me(), await zeynep.me()];
  const events = kit
    .events(mehmet)
    // What they lead to is compared below. How often a question changes also depends on Ayşe's phone.
    .filter(({ type }) => type !== 'presence.changed' && type !== 'checkin.changed')
    .map(({ type, data }) => JSON.stringify(plain({ type, data })));
  return plain({
    trips,
    ways,
    active: await mehmet.get('/trips', { status: 'active' }),
    today: (await mehmet.get('/today')).trips,
    questions: (await mehmet.get('/checkins', { state: 'recent' })).items,
    visits: await mehmet.get('/place-events', { memberId: zeynep.id }),
    presence: (await ctx.presence.of(viewer, [person])).get(zeynep.id),
    position: await ctx.positions.current(viewer, [person]),
    way: await ctx.positions.trail(viewer, person, new Date(0), clock.now()),
    pushes: kit.pushes(mehmet).map(({ title, body, notify }) => ({ title, body, tag: notify?.tag })),
    woken: mehmet.phone.received.map(({ type }) => type),
    events: events.toSorted(),
  });
}
type Found = Awaited<ReturnType<typeof found>>;

/** The same twice: in one family Zeynep calls for help and leaves Mehmet out, in the other her battery is empty. */
async function twice() {
  const [sos, lost] = [await family(), await family()];
  const both = [sos.zeynep, lost.zeynep];
  // So that all phones are pinged at the same moments.
  for (const { phone } of [sos, lost].flatMap(({ ayse, mehmet, zeynep }) => [ayse, mehmet, zeynep])) {
    await phone.offline();
    await phone.online();
    await phone.beat();
  }
  await go(both, [lie(1300)], HOME);
  kit.clear();
  const compare = async (): Promise<Found> => {
    const inSos = await found(sos);
    expect(inSos).toEqual(await found(lost));
    return inSos;
  };
  /** `first`: what the other Zeynep does as soon as her phone is on again. */
  const comeBack = async (end: () => Promise<void>, at: Point, first?: () => PromiseLike<unknown>) => {
    await clock.advance('1m');
    await end();
    await lost.zeynep.phone.online();
    await first?.();
    for (const { phone } of both) await phone.at(at);
    for (const { phone } of both) await phone.beat();
  };
  return { sos, lost, both, compare, comeBack };
}

describe('a silent SOS on the way looks to whoever is left out like a phone that is switched off', () => {
  test('also when she arrives meanwhile and is still there afterwards', async () => {
    const { sos, lost, both, compare, comeBack } = await twice();
    for (const one of [sos, lost]) await setOff(one);
    await go(both, [walk(60, 0), drive(700, 0)], HOME);
    const before = await compare();
    expect(before.trips).toMatchObject([{ status: 'active', silentSince: null }]);
    expect(before.pushes.map(({ title }) => title)).toContain('Zeynep evden çıktı');

    const end = await call(sos);
    await lost.zeynep.phone.offline();
    await compare();
    await go([sos.zeynep], [drive(1100, 0), lie(600)], moved(HOME, 700, 0));
    // Ayşe knows, and for her the phone is there. The way to the school she sees where the SOS is shown.
    expect(await sos.ayse.get('/trips', { status: 'active' })).toMatchObject({
      items: [{ status: 'active', silentSince: null }],
    });
    expect((await compare()).trips).toMatchObject([{ status: 'active', silentSince: expect.any(String) }]);
    await go([sos.zeynep], [lie(1500)], SCHOOL);
    const late = await compare();
    expect(late.trips).toMatchObject([{ status: 'late' }]);
    expect(late.pushes.at(-1)).toMatchObject({ title: 'Zeynep gecikti' });
    expect(late.visits.items.map(({ kind }: { kind: string }) => kind)).toEqual(['exit']);

    await comeBack(end, SCHOOL);
    const at = clock.now().toISOString();
    await go(both, [lie(900)], SCHOOL);
    const after = await compare();
    expect(after.trips).toMatchObject([{ status: 'arrived', endedAt: at }]);
    expect(after.pushes.at(-1)).toMatchObject({ title: 'Zeynep okula vardı' });
    expect(after.presence).toMatchObject({ place: { name: 'Okul', since: at } });
    expect(after.visits.items[0]).toMatchObject({ kind: 'enter', at });
    // She herself reads the truth, and once.
    const { items } = await sos.zeynep.get('/place-events', { memberId: sos.zeynep.id });
    expect(items.map(({ kind }: { kind: string }) => kind)).toEqual(['enter', 'exit']);
    expect(new Date(items[0].at).getTime()).toBeLessThan(new Date(at).getTime() - 30 * 60_000);
  });

  test('also when she was there and has left again, which nobody learns', async () => {
    const { sos, lost, both, compare, comeBack } = await twice();
    for (const one of [sos, lost]) await setOff(one);
    await go(both, [walk(60, 0), drive(700, 0)], HOME);
    const end = await call(sos);
    await lost.zeynep.phone.offline();
    await go([sos.zeynep], [drive(1100, 0), lie(900), drive(1100, 2500)], moved(HOME, 700, 0));
    await compare();
    const park = moved(SCHOOL, 0, 2500);
    await comeBack(end, park);
    await go(both, [lie(900)], park);
    const after = await compare();
    expect(after.trips).toMatchObject([{ status: expect.stringMatching(/active|late/) }]);
    expect(after.visits.items).toHaveLength(1);
    expect(after.pushes.filter(({ title }) => title.includes('okul') && title.includes('vardı'))).toEqual([]);
  });

  test('also when she leaves home and comes back, or stays away', async () => {
    const { sos, lost, both, compare, comeBack } = await twice();
    let end = await call(sos);
    await lost.zeynep.phone.offline();
    await go([sos.zeynep], [walk(900, 0), walk(0, 0), lie(300)], HOME);
    await compare();
    await comeBack(end, HOME);
    await go(both, [lie(600)], HOME);
    const same = await compare();
    expect(same.presence).toMatchObject({ place: { name: 'Ev' } });
    expect(same.visits.items).toEqual([]);

    end = await call(sos);
    await lost.zeynep.phone.offline();
    await go([sos.zeynep], [walk(900, 0)], HOME);
    await compare();
    await comeBack(end, moved(HOME, 900, 0));
    const at = clock.now().toISOString();
    await go(both, [walk(60, 0), lie(600)], moved(HOME, 900, 0));
    const after = await compare();
    expect(after.visits.items).toMatchObject([{ kind: 'exit', at }]);
    expect(after.pushes.at(-1)).toMatchObject({ title: 'Zeynep evden çıktı' });
  });

  test('also when she ends the trip meanwhile: he hears of it afterwards', async () => {
    const { sos, lost, both, compare, comeBack } = await twice();
    const trips = [await setOff(sos), await setOff(lost)];
    await go(both, [walk(60, 0), drive(700, 0)], HOME);
    const end = await call(sos);
    await lost.zeynep.phone.offline();
    await go([sos.zeynep], [lie(300)], moved(HOME, 700, 0));
    const [mine, theirs] = trips;
    expect(await sos.zeynep.post(`/trips/${mine.id}/end`)).toMatchObject({ status: 'ended' });
    expect((await sos.zeynep.get('/today')).trips).toEqual([]);
    expect(await sos.ayse.get(`/trips/${mine.id}`)).toMatchObject({ status: 'ended' });
    expect(kit.pushes(sos.ayse, 'trip.news').at(-1)).toMatchObject({ title: 'Zeynep yolculuğu bitirdi' });
    for (const minutes of [10, 20, 15] as const) {
      await go([sos.zeynep], [lie(minutes * 60)], moved(HOME, 700, 0));
      await compare();
    }

    await comeBack(end, moved(HOME, 700, 0), () => lost.zeynep.post(`/trips/${theirs.id}/end`));
    const over = await compare();
    expect(over.trips).toMatchObject([{ status: 'ended', endedAt: clock.now().toISOString() }]);
    expect(over.pushes.filter(({ title }) => title === 'Zeynep yolculuğu bitirdi')).toHaveLength(1);
    await clock.advance('5h');
    for (const { phone } of both) await phone.beat();
    await compare();
  });

  test('also when it takes so long that the trip closes by itself', async () => {
    const { sos, lost, both, compare, comeBack } = await twice();
    const trips = [await setOff(sos), await setOff(lost)];
    await go(both, [walk(60, 0), drive(700, 0)], HOME);
    const end = await call(sos);
    await lost.zeynep.phone.offline();
    await clock.advance('10m');
    await sos.zeynep.post(`/trips/${trips[0].id}/end`);
    for (let i = 0; i < 8; i += 1) {
      await clock.advance('30m');
      await sos.zeynep.phone.at(moved(HOME, 700, 100 * i));
      await compare();
    }
    const closed = await compare();
    expect(closed.trips).toMatchObject([{ status: 'ended', endedBy: 'time' }]);
    expect(closed.pushes.at(-1)?.body).toMatch(/olunca kapandı, varış görülmedi$/);
    await comeBack(end, HOME);
    await go(both, [lie(600)], HOME);
    expect((await compare()).trips).toEqual(closed.trips);
  });
});

test('a trip that begins during a silent SOS is news for whoever is left out only when that is over', async () => {
  const one = await family();
  const { zeynep, ayse, mehmet } = one;
  await go([zeynep], [lie(600)], HOME);
  const end = await call(one);
  kit.clear();
  const trip = await setOff(one);
  expect(kit.pushes(ayse, 'trip.news')).toMatchObject([{ title: 'Zeynep yola çıktı' }]);
  await go([zeynep], [walk(60, 0), drive(700, 0), lie(3600)], HOME);
  await mehmet.get(`/trips/${trip.id}`).fails('not_found');
  await mehmet.get(`/trips/${trip.id}/way`).fails('not_found');
  expect(await mehmet.get('/trips')).toMatchObject({ items: [] });
  expect(kit.pushes(mehmet, 'trip.news')).toEqual([]);
  expect(kit.events(mehmet, 'trip.changed')).toEqual([]);
  expect(kit.events(mehmet, 'share.changed')).toEqual([]);

  await end();
  const startedAt = clock.now().toISOString();
  expect(await mehmet.get(`/trips/${trip.id}`)).toMatchObject({ startedAt });
  expect(await zeynep.get(`/trips/${trip.id}`)).toMatchObject({ startedAt: trip.startedAt });
  expect(kit.pushes(mehmet, 'trip.news')).toMatchObject([{ title: 'Zeynep yola çıktı' }]);
  await clock.advance('1m');
  await zeynep.phone.at(moved(HOME, 700, 0));
  const { points } = await mehmet.get(`/trips/${trip.id}/way`);
  expect(points.map(([sec]: number[]) => sec)).toEqual([Math.floor(clock.now().getTime() / 1000)]);

  // One that is over by then never happened for him.
  await zeynep.post(`/trips/${trip.id}/end`);
  const again = await call(one);
  kit.clear();
  const second = await setOff(one);
  await clock.advance('5m');
  await zeynep.post(`/trips/${second.id}/end`);
  await again();
  await clock.advance('5h');
  expect(kit.pushes(mehmet, 'trip.news')).toEqual([]);
  expect(await mehmet.get('/trips')).toMatchObject({ items: [{ id: trip.id }] });
});

test('made loud, it lets whoever was left out hear of her again', async () => {
  const one = await family();
  const { zeynep, mehmet, school } = one;
  await go([zeynep], [lie(1300)], HOME);
  await setOff(one);
  await go([zeynep], [walk(60, 0), drive(700, 0)], HOME);
  await call(one);
  kit.clear();
  await go([zeynep], [drive(1100, 0), lie(900)], moved(HOME, 700, 0));
  expect(kit.pushes(mehmet, 'trip.news').map(({ title }) => title)).toEqual(['Zeynep']);
  const running = await ctx.emergencies.running(zeynep.userId);
  await ctx.emergencies.start({
    sosId: running?.sosId ?? '',
    userId: zeynep.userId,
    deviceId: zeynep.phone.deviceId,
    kind: 'sos',
    at: clock.now(),
    point: null,
  });
  await kit.settle();
  const at = clock.now().toISOString();
  await go([zeynep], [lie(600)], SCHOOL);
  expect(kit.pushes(mehmet, 'trip.news').at(-1)).toMatchObject({ title: 'Zeynep okula vardı' });
  const { items } = await mehmet.get('/place-events', { memberId: zeynep.id });
  expect(items[0]).toMatchObject({ placeId: school.id, kind: 'enter', at });
});
