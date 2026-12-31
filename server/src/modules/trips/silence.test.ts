import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import type { Point } from '../../core/shapes.ts';
import { plus } from '../../core/time.ts';
import { placeBeliefs } from '../../db/schema/index.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { join } from '../families/membership.ts';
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
    // Two at the same moment have no order.
    visits: (await mehmet.get('/place-events', { memberId: zeynep.id })).items
      .map(({ kind, placeId, at }: Record<string, string>) => `${at} ${kind} ${names.get(placeId ?? '')}`)
      .toSorted(),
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
    const before = await compare();
    await end();
    await lost.zeynep.phone.online();
    await first?.();
    for (const { phone } of both) await phone.beat();
    // The phones are there again, and nobody knows yet where they are.
    const { visits, position, presence } = await compare();
    expect(visits).toEqual(before.visits);
    expect(position).toEqual(before.position);
    expect(presence?.place).toEqual(before.presence?.place);
    const backAt = clock.now().toISOString();
    await clock.advance('4s');
    for (const { phone } of both) await phone.at(at);
    for (const { phone } of both) await phone.beat();
    await compare();
    return backAt;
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
    expect(late.visits).toEqual([expect.stringContaining('exit home')]);

    await comeBack(end, SCHOOL);
    const at = clock.now().toISOString();
    await go(both, [lie(900)], SCHOOL);
    const after = await compare();
    expect(after.trips).toMatchObject([{ status: 'arrived', endedAt: at }]);
    expect(after.pushes.at(-1)).toMatchObject({ title: 'Zeynep okula vardı' });
    expect(after.presence).toMatchObject({ place: { name: 'Okul', since: at } });
    expect(after.visits.at(-1)).toBe(`${at} enter school`);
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
    expect(after.visits).toHaveLength(1);
    expect(after.pushes.filter(({ title }) => title.includes('okul') && title.includes('vardı'))).toEqual([]);
  });

  test('also when she leaves home and comes back, or stays away', async () => {
    const { sos, lost, both, compare, comeBack } = await twice();
    let end = await call(sos);
    await lost.zeynep.phone.offline();
    // Longer than the server believes a phone at rest to be still there.
    await go([sos.zeynep], [walk(900, 0), walk(0, 0), lie(3000)], HOME);
    await compare();
    await comeBack(end, HOME);
    await go(both, [lie(600)], HOME);
    const same = await compare();
    expect(same.presence).toMatchObject({ place: { name: 'Ev' } });
    expect(same.visits).toEqual([]);

    end = await call(sos);
    await lost.zeynep.phone.offline();
    await go([sos.zeynep], [walk(900, 0), lie(3000)], HOME);
    await compare();
    await comeBack(end, moved(HOME, 900, 0));
    const at = clock.now().toISOString();
    await go(both, [walk(60, 0), lie(600)], moved(HOME, 900, 0));
    const after = await compare();
    expect(after.visits).toEqual([`${at} exit home`]);
    expect(after.pushes.at(-1)).toMatchObject({ title: 'Zeynep evden çıktı' });
  });

  test('also when she is somewhere else afterwards: he hears of it as from any phone that is back', async () => {
    const { sos, lost, both, compare, comeBack } = await twice();
    const end = await call(sos);
    await lost.zeynep.phone.offline();
    await go([sos.zeynep], [drive(1800, 0), lie(3000)], HOME);
    // Whoever knows of the SOS hears of everything at once.
    const titles = (who: TestMember) => kit.pushes(who, 'place.event').map(({ title }) => title);
    expect((await sos.ayse.get('/place-events')).items).toHaveLength(2);
    expect(titles(sos.mehmet)).toEqual([]);

    await comeBack(end, SCHOOL);
    const at = clock.now().toISOString();
    const first = await compare();
    expect(first.visits).toEqual([`${at} exit home`]);
    // That she stays there nobody can know from one position.
    expect(first.presence).toMatchObject({ place: null });
    for (const seconds of [40, 40, 40, 600]) {
      await go(both, [lie(seconds)], SCHOOL);
      await compare();
    }
    const after = await compare();
    expect(after.visits).toEqual([`${at} enter school`, `${at} exit home`]);
    expect(after.presence).toMatchObject({ place: { name: 'Okul', since: at } });
    expect(titles(sos.mehmet)).toEqual(['Zeynep evden çıktı', 'Zeynep okula vardı']);

    // Once she goes on, everybody knows the same again.
    const beliefs = () => ctx.db.select().from(placeBeliefs).where(eq(placeBeliefs.memberId, sos.zeynep.id));
    // He, and all of her devices but the phone that called.
    const believers = [sos.mehmet.id, sos.zeynep.id];
    expect((await beliefs()).map(({ viewerId }) => viewerId).toSorted()).toEqual(believers.toSorted());
    await go(both, [drive(900, 0), lie(300)], SCHOOL);
    expect((await compare()).presence).toMatchObject({ place: null });
    expect(titles(sos.mehmet).at(-1)).toBe('Zeynep okuldan çıktı');
    expect(await beliefs()).toEqual([]);
  });

  test('also when it begins just as she comes in', async () => {
    const { sos, lost, both, compare, comeBack } = await twice();
    await go(both, [walk(1760, 0)], HOME);
    expect((await compare()).presence).toMatchObject({ place: null });
    const end = await call(sos);
    await lost.zeynep.phone.offline();
    await clock.advance('5m');
    // Whoever walks in and is not heard any more is behind thick walls.
    const inside = await compare();
    expect(inside.presence).toMatchObject({ place: { name: 'Okul' } });
    expect(inside.pushes.at(-1)).toMatchObject({ title: 'Zeynep okula vardı' });
    await go([sos.zeynep], [lie(300), walk(900, 0)], moved(HOME, 1760, 0));
    expect(await compare()).toEqual(inside);
    await comeBack(end, moved(HOME, 2660, 0));
    await go(both, [walk(100, 0), lie(60)], moved(HOME, 2660, 0));
    expect((await compare()).pushes.at(-1)).toMatchObject({ title: 'Zeynep okuldan çıktı' });
  });

  test('also when the places change meanwhile', async () => {
    const { sos, lost, both, compare, comeBack } = await twice();
    const end = await call(sos);
    await lost.zeynep.phone.offline();
    const park = moved(HOME, 600, 0);
    await go([sos.zeynep], [walk(600, 0), lie(3000)], HOME);
    const placeNow = async () => (await compare()).presence?.place?.name;
    for (const { mehmet, home } of [sos, lost]) await mehmet.patch(`/places/${home.id}`, { name: 'Yuva' });
    expect(await placeNow()).toBe('Yuva');
    for (const { mehmet } of [sos, lost]) {
      await mehmet.post('/places', { name: 'Park', kind: 'other', ...park, radiusM: 150 });
      await mehmet.post('/places', { name: 'Mahalle', kind: 'other', ...HOME, radiusM: 400 });
    }
    expect(await placeNow()).toBe('Yuva');
    for (const { mehmet, home } of [sos, lost]) await mehmet.delete(`/places/${home.id}`);
    expect(await placeNow()).toBe('Mahalle');
    await comeBack(end, park);
    expect(await placeNow()).toBeUndefined();
    await go(both, [lie(600)], park);
    expect(await placeNow()).toBe('Park');
  });

  test('also for somebody who comes into the family meanwhile', async () => {
    const { sos, lost, both } = await twice();
    const end = await call(sos);
    await lost.zeynep.phone.offline();
    await go([sos.zeynep], [drive(1800, 0), lie(3000)], HOME);
    const newcomers = new Map<string, string>();
    for (const { zeynep } of [sos, lost]) {
      const { id: userId } = await kit.user('Elif');
      const newcomer = {
        familyId: zeynep.familyId,
        userId,
        displayName: 'Elif',
        role: 'adult',
        mode: 'precise',
      } as const;
      newcomers.set(zeynep.familyId, (await join(ctx, newcomer)).id);
      await kit.settle();
    }
    const placesSeen = async () => {
      const seen: (string | undefined)[] = [];
      for (const { zeynep } of [sos, lost]) {
        const [viewer] = await ctx.access.members(zeynep, [newcomers.get(zeynep.familyId) ?? '']);
        const presence = viewer && (await ctx.presence.of(viewer, [await zeynep.me()])).get(zeynep.id);
        seen.push(presence?.place?.name);
      }
      return seen;
    };
    expect(await placesSeen()).toEqual(['Ev', 'Ev']);
    await clock.advance('1m');
    await end();
    await lost.zeynep.phone.online();
    expect(await placesSeen()).toEqual(['Ev', 'Ev']);
    for (const { phone } of both) await phone.at(SCHOOL);
    await kit.settle();
    expect(await placesSeen()).toEqual([undefined, undefined]);
    await go(both, [lie(600)], SCHOOL);
    expect(await placesSeen()).toEqual(['Okul', 'Okul']);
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

    const first = () => lost.zeynep.post(`/trips/${theirs.id}/end`);
    const endedAt = await comeBack(end, moved(HOME, 700, 0), first);
    const over = await compare();
    expect(over.trips).toMatchObject([{ status: 'ended', endedAt }]);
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

describe('one that begins and becomes late during a silent SOS raises no question whoever is left out could read', () => {
  const questions = async (who: TestMember) => (await who.get('/checkins', { state: 'recent' })).items;
  const lateInSilence = async (more: Record<string, unknown> = {}) => {
    const one = await family();
    const { zeynep, ayse, mehmet, school } = one;
    await go([zeynep], [lie(600)], HOME);
    const end = await call(one);
    kit.clear();
    const { id } = await zeynep.post('/trips', {
      dest: { placeId: school.id },
      followerIds: [ayse.id, mehmet.id],
      ...more,
    });
    await clock.advance('2h');
    expect(await ayse.get(`/trips/${id}`)).toMatchObject({ status: 'late', checkinId: null });
    for (const who of [ayse, mehmet]) expect(await questions(who)).toEqual([]);
    expect(kit.events(mehmet, 'checkin.changed')).toEqual([]);
    await end();
    return { ...one, id };
  };
  const asked = { kind: 'trip_late', state: 'open' };

  test('and for them she is not late when she sets off', async () => {
    const { zeynep, mehmet, id } = await lateInSilence();
    const setsOff = { status: 'active', startedAt: clock.now().toISOString(), awaitedAt: null, etaAt: null };
    expect(await mehmet.get(`/trips/${id}`)).toMatchObject(setsOff);
    expect(kit.pushes(mehmet, 'trip.news')).toMatchObject([{ title: 'Zeynep yola çıktı' }]);
    expect(await questions(mehmet)).toEqual([]);

    // From her next position on she is expected as always.
    await clock.advance('1m');
    await zeynep.phone.at(moved(HOME, 700, 0));
    const { awaitedAt } = await mehmet.get(`/trips/${id}`);
    expect(new Date(awaitedAt).getTime()).toBeGreaterThan(clock.now().getTime());
    await clock.advance('2h');
    expect(await questions(mehmet)).toMatchObject([asked]);
  });

  test('and a time she has chosen herself is asked about when it is over', async () => {
    const { mehmet, id } = await lateInSilence({ dueAt: plus(clock.now(), '1h').toISOString() });
    expect(await questions(mehmet)).toMatchObject([asked]);
    expect(await mehmet.get(`/trips/${id}`)).toMatchObject({ status: 'late' });
  });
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
  expect(await mehmet.get('/place-events', { memberId: zeynep.id })).toMatchObject({
    items: [{ kind: 'exit' }],
  });
  // With the first position her phone says after that.
  const at = plus(clock.now(), '1s').toISOString();
  await go([zeynep], [lie(600)], SCHOOL);
  expect(kit.pushes(mehmet, 'trip.news').at(-1)).toMatchObject({ title: 'Zeynep okula vardı' });
  const { items } = await mehmet.get('/place-events', { memberId: zeynep.id });
  expect(items[0]).toMatchObject({ placeId: school.id, kind: 'enter', at });
});
