import { randomUUID } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { metresBetween } from '../../core/geo.ts';
import type { Point } from '../../core/shapes.ts';
import { plus } from '../../core/time.ts';
import { notificationPrefs, positions } from '../../db/schema/index.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { moved, record, type Leg } from './testing/tracks.ts';
import { drive, HOME, leave, lie, SCHOOL, toSchool, travel, walk } from './testing/travel.ts';

const kit = await createKit();

const home = { name: 'Ev', kind: 'home', ...HOME, radiusM: 150 };
const school = { name: 'Okul', kind: 'school', ...SCHOOL, radiusM: 150 };

/** As a reader in Istanbul sees it. */
const clock = (at: Date | string, timeZone = 'Europe/Istanbul') =>
  new Date(at).toLocaleTimeString('tr', { timeZone, hour: '2-digit', minute: '2-digit' });

/** A family with a home and a school, in which Ayşe and Mehmet want to hear of Zeynep. */
async function yilmaz() {
  const { ayse, mehmet, zeynep, can } = await kit.family({
    members: { ayse: 'owner', mehmet: 'adult', zeynep: 'child', can: 'child' },
  });
  const places = { home: await ayse.post('/places', home), school: await ayse.post('/places', school) };
  const both = { items: [{ memberId: zeynep.id, onArrive: true, onLeave: true }] };
  for (const { id } of [places.home, places.school]) {
    await ayse.put(`/places/${id}/alerts`, both);
    await mehmet.put(`/places/${id}/alerts`, both);
  }
  kit.clear();
  return { ayse, mehmet, zeynep, can, places };
}

const titles = (who: TestMember) => kit.pushes(who, 'place.event').map((push) => push.title);
const eventsOf = async (who: TestMember, query: Record<string, string> = {}) =>
  (await who.get('/place-events', query)).items.map((event: { kind: string }) => event.kind);
const placeOf = async (viewer: TestMember, subject: TestMember) =>
  (await kit.ctx.presence.of(await viewer.me(), [await subject.me()])).get(subject.id)?.place ?? null;

describe('the list of places', () => {
  test('grown-ups edit it, everybody reads it, nobody else knows it', async () => {
    const { ayse, mehmet, can, dede } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', can: 'child', dede: 'elder' },
    });
    const { john } = await kit.family({ members: { john: 'owner' } });

    const made = await mehmet.post('/places', { ...school, id: randomUUID(), name: '  Atatürk   İlkokulu ' });
    expect(made).toMatchObject({ name: 'Atatürk İlkokulu', kind: 'school', createdBy: mehmet.id });
    for (const who of [ayse, can, dede]) {
      expect(await who.get('/places')).toEqual({ items: [made] });
      expect(kit.events(who, 'place.changed')).toMatchObject([{ data: { id: made.id } }]);
      expect(kit.events(who, 'feed.added')).toMatchObject([
        { data: { entry: { type: 'place.added', actorId: mehmet.id, data: { name: 'Atatürk İlkokulu' } } } },
      ]);
    }
    for (const who of [can, dede]) {
      await who.post('/places', home).fails('forbidden');
      await who.patch(`/places/${made.id}`, { name: 'Ev' }).fails('forbidden');
      await who.delete(`/places/${made.id}`).fails('forbidden');
    }
    await john.patch(`/places/${made.id}`, { name: 'Ev' }).fails('not_found');
    await john.delete(`/places/${made.id}`).fails('not_found');
    await john.put(`/places/${made.id}/alerts`, { items: [] }).fails('not_found');
    expect(await john.get('/places')).toEqual({ items: [] });

    expect(await ayse.patch(`/places/${made.id}`, { name: 'Okul', radiusM: 300 })).toEqual({
      ...made,
      name: 'Okul',
      radiusM: 300,
    });
    await ayse.delete(`/places/${made.id}`);
    await ayse.delete(`/places/${made.id}`).fails('not_found');
    expect(await can.get('/places')).toEqual({ items: [] });
  });

  test('sending the same place twice makes one', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const { john } = await kit.family({ members: { john: 'owner' } });
    const id = randomUUID();
    const first = await ayse.post('/places', { ...home, id });
    expect(await ayse.post('/places', { ...home, id, name: 'Yuva' })).toEqual(first);
    expect(kit.events(can, 'feed.added')).toHaveLength(1);
    await john.post('/places', { ...home, id }).fails('not_found');

    // Also at the same moment, when the first answer is not there yet.
    const twin = { ...school, id: randomUUID() };
    const [one, other] = await Promise.all([ayse.post('/places', twin), ayse.post('/places', twin)]);
    expect(one).toMatchObject(twin);
    expect(other).toEqual(one);
    expect(kit.events(can, 'feed.added')).toHaveLength(2);
  });

  test('a circle that would miss arrivals, a place without a name and a fifty-first are refused', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    for (const wrong of [{ radiusM: 50 }, { radiusM: 1500 }, { name: ' ' }, { lat: 91 }, { kind: 'moon' }]) {
      await ayse.post('/places', { ...home, ...wrong }).fails('invalid_request');
    }
    for (let i = 0; i < 50; i += 1) await ayse.post('/places', { ...home, name: `Yer ${i}` });
    const { message } = await ayse.post('/places', home).fails('conflict');
    expect(message).toContain('50');
  });

  test('the phones watch the circles, the nearest first', async () => {
    const { ayse, zeynep } = await kit.family({ members: { ayse: 'owner', zeynep: 'child' } });
    await zeynep.phone.at(moved(SCHOOL, 400, 0));
    const near = await ayse.post('/places', school);
    const far = await ayse.post('/places', home);
    expect(kit.pushes(zeynep)).toEqual([]);
    expect((await zeynep.phone.get('/config')).geofences).toEqual([
      { placeId: near.id, ...SCHOOL, radiusM: 150 },
      { placeId: far.id, ...HOME, radiusM: 150 },
    ]);
    await ayse.delete(`/places/${near.id}`);
    expect((await zeynep.phone.get('/config')).geofences).toHaveLength(1);
  });
});

test('whoever we have suspended changes no places, but still hears of the others', async () => {
  const { ayse, mehmet, zeynep, places } = await yilmaz();
  await kit.ctx.accounts.suspend(mehmet.userId);
  await mehmet.post('/places', { ...home, name: 'Pişman olacaksın' }).fails('forbidden');
  await mehmet.patch(`/places/${places.home.id}`, { name: 'Pişman olacaksın' }).fails('forbidden');
  await mehmet.delete(`/places/${places.home.id}`).fails('forbidden');
  expect((await ayse.get('/places')).items).toHaveLength(2);
  const items = [{ memberId: zeynep.id, onArrive: true, onLeave: false }];
  await mehmet.put(`/places/${places.school.id}/alerts`, { items });
  await travel(kit, zeynep, [lie(60), ...toSchool, lie(300)]);
  expect(titles(mehmet)).toEqual(['Zeynep evden çıktı', 'Zeynep okula vardı']);
});

describe('who wants to hear what', () => {
  test('everybody chooses for themselves, and can read who hears of them', async () => {
    const { ayse, mehmet, zeynep, places } = await yilmaz();
    const wish = { memberId: zeynep.id, onArrive: true, onLeave: false };
    expect(await mehmet.put(`/places/${places.school.id}/alerts`, { items: [wish] })).toEqual({
      items: [wish],
    });

    const mine = await mehmet.get('/places/alerts');
    expect(mine.items).toHaveLength(2);
    expect(mine.items).toContainEqual({ placeId: places.school.id, ...wish });
    expect(mine.aboutMe).toEqual([]);

    const about = await zeynep.get('/places/alerts');
    expect(about.items).toEqual([]);
    expect(about.aboutMe).toHaveLength(4);
    expect(about.aboutMe).toContainEqual({
      placeId: places.school.id,
      fromMemberId: mehmet.id,
      onArrive: true,
      onLeave: false,
    });

    // Somebody who does not see her does not hear of her either.
    await zeynep.share([mehmet], { mode: 'approximate' });
    const { aboutMe } = await zeynep.get('/places/alerts');
    expect(new Set(aboutMe.map((one: { fromMemberId: string }) => one.fromMemberId))).toEqual(
      new Set([ayse.id]),
    );

    const nothing = { items: [{ memberId: zeynep.id, onArrive: false, onLeave: false }] };
    expect(await ayse.put(`/places/${places.home.id}/alerts`, nothing)).toEqual({ items: [] });
    expect((await ayse.get('/places/alerts')).items).toHaveLength(1);
  });

  test('not about oneself, and not about strangers', async () => {
    const { ayse, places } = await yilmaz();
    const { john } = await kit.family({ members: { john: 'owner' } });
    const about = (memberId: string) => ({ items: [{ memberId, onArrive: true, onLeave: true }] });
    await ayse.put(`/places/${places.home.id}/alerts`, about(ayse.id)).fails('invalid_request');
    await ayse.put(`/places/${places.home.id}/alerts`, about(john.id)).fails('not_found');
  });
});

describe('a school day', () => {
  test('is told once to those who asked, with the time it happened', async () => {
    const { ayse, mehmet, zeynep, can, places } = await yilmaz();
    await travel(kit, zeynep, [lie(1200)]);
    // She was at home already when the place was made or looked at first: that is no arrival.
    expect(titles(ayse)).toEqual([]);
    expect(await placeOf(ayse, zeynep)).toMatchObject({ id: places.home.id });

    const start = kit.clock.now();
    await travel(kit, zeynep, [...toSchool, lie(3600)]);

    for (const who of [ayse, mehmet]) {
      expect(titles(who)).toEqual(['Zeynep evden çıktı', 'Zeynep okula vardı']);
      expect(kit.pushes(who).at(-1)).toMatchObject({
        notify: {
          channel: 'arrivals',
          sound: 'arrive',
          tag: `place:${zeynep.id}`,
          link: `/member/${zeynep.id}`,
        },
        data: { placeId: places.school.id, memberId: zeynep.id, kind: 'arrive' },
      });
    }
    expect(kit.pushes(can)).toEqual([]);
    expect(kit.pushes(zeynep)).toEqual([]);

    // What is in the list happened when she came in, not when we were certain.
    const { items } = await ayse.get('/place-events', { memberId: zeynep.id });
    expect(items).toMatchObject([
      { placeId: places.school.id, memberId: zeynep.id, kind: 'enter' },
      { placeId: places.home.id, memberId: zeynep.id, kind: 'exit' },
    ]);
    const minutes = (at: string) => (new Date(at).getTime() - start.getTime()) / 60_000;
    expect(minutes(items[1].at)).toBeLessThan(2.5);
    expect(minutes(items[0].at)).toBeGreaterThan(3);
    expect(minutes(items[0].at)).toBeLessThan(5);
    expect(kit.pushes(ayse).at(-1)?.body).toBe(`Saat ${clock(items[0].at)}`);

    // Everybody who could see her has it in their list and feed, she herself too; the wish is only for the sound.
    for (const who of [mehmet, can, zeynep]) {
      expect(await eventsOf(who)).toEqual(['enter', 'exit']);
      expect(kit.events(who, 'place.event')).toHaveLength(2);
      const feed = kit.events(who, 'feed.added').map(({ data }) => data.entry);
      expect(feed).toMatchObject([
        {
          type: 'place.left',
          subjectId: zeynep.id,
          data: { placeId: places.home.id, name: 'Ev', kind: 'home' },
        },
        { type: 'place.arrived', subjectId: zeynep.id, data: { placeId: places.school.id, name: 'Okul' } },
      ]);
    }
    expect(await placeOf(can, zeynep)).toMatchObject({
      name: 'Okul',
      kind: 'school',
      since: new Date(items[0].at),
    });
    expect(await eventsOf(can, { placeId: places.home.id })).toEqual(['exit']);
  });

  test('in the words of the reader, and without a suffix after a name the family gave', async () => {
    const { ayse, john, zeynep } = await kit.family({
      members: {
        ayse: 'owner',
        john: { role: 'adult', lang: 'en', timezone: 'Europe/London' },
        zeynep: 'child',
      },
    });
    const work = await ayse.post('/places', { ...school, name: 'İş', kind: 'work' });
    const hall = await ayse.post('/places', { ...home, name: 'Spor salonu', kind: 'other' });
    for (const who of [ayse, john]) {
      for (const { id } of [work, hall]) {
        await who.put(`/places/${id}/alerts`, {
          items: [{ memberId: zeynep.id, onArrive: true, onLeave: true }],
        });
      }
    }
    await travel(kit, zeynep, [lie(60), ...toSchool, lie(300)]);
    expect(titles(ayse)).toEqual(['Zeynep çıktı', 'Zeynep işe vardı']);
    expect(titles(john)).toEqual(['Zeynep left', 'Zeynep arrived at work']);
    const [came, left] = (await ayse.get('/place-events')).items;
    expect(kit.pushes(ayse).map((push) => push.body)).toEqual([
      `Spor salonu, saat ${clock(left.at)}`,
      `Saat ${clock(came.at)}`,
    ]);
    expect(kit.pushes(john)[0]?.body).toBe(`Spor salonu, at ${clock(left.at, 'Europe/London')}`);
  });

  test('whoever switched arrivals off hears nothing, but can read it', async () => {
    const { ayse, mehmet, zeynep } = await yilmaz();
    await kit.ctx.db.insert(notificationPrefs).values({ memberId: ayse.id, arrivals: false });
    await travel(kit, zeynep, [lie(60), ...toSchool, lie(300)]);
    expect(titles(mehmet)).toHaveLength(2);
    expect(await eventsOf(ayse)).toEqual(['enter', 'exit']);
  });
});

describe('by car', () => {
  const inCar = { measuresSec: 15 };
  const toTheGate = drive(1780, 0);
  const wait = (seconds: number): Leg => ({ wait: seconds, motion: 'vehicle' });

  test('the family hears within two and a half minutes that somebody has parked', async () => {
    const { ayse, zeynep } = await yilmaz();
    await travel(kit, zeynep, [lie(60)]);
    await travel(kit, zeynep, [toTheGate, wait(100)], inCar);
    expect(titles(ayse)).toEqual(['Zeynep evden çıktı']);
    // Nothing more is said: the phone lies in the parked car, or its battery is empty.
    await kit.clock.advance('45s');
    expect(titles(ayse)).toEqual(['Zeynep evden çıktı', 'Zeynep okula vardı']);
  });

  test('whoever lets somebody out and drives on has not arrived', async () => {
    const { ayse, zeynep, places } = await yilmaz();
    await travel(kit, zeynep, [lie(60)]);
    await travel(kit, zeynep, [toTheGate, wait(90), drive(4000, 0), wait(900)], inCar);
    expect(titles(ayse)).toEqual(['Zeynep evden çıktı']);
    expect(await eventsOf(ayse, { placeId: places.school.id })).toEqual([]);
    expect(await placeOf(ayse, zeynep)).toBeNull();
  });
});

describe('what is not an arrival', () => {
  test('the bus past the school', async () => {
    const { ayse, zeynep, can } = await yilmaz();
    await travel(kit, zeynep, [
      lie(60),
      drive(1700, 60),
      { wait: 60, motion: 'vehicle' },
      drive(4000, 60),
      lie(900),
    ]);
    expect(titles(ayse)).toEqual(['Zeynep evden çıktı']);
    expect(await eventsOf(can)).toEqual(['exit']);
    expect(await placeOf(ayse, zeynep)).toBeNull();
  });

  test.each([250, 90_000, -90_000])(
    'a walk past the school with a clock that is %i ms ahead',
    async (aheadMs) => {
      const { ayse, zeynep } = await yilmaz();
      await travel(kit, zeynep, [lie(1200), walk(2300, 0)], { aheadMs });
      expect(titles(ayse)).toEqual(['Zeynep evden çıktı']);
      // The same phone, when she stays there.
      await travel(kit, zeynep, [walk(-500, 0), lie(300)], { start: moved(HOME, 2300, 0), aheadMs });
      expect(titles(ayse)).toEqual(['Zeynep evden çıktı', 'Zeynep okula vardı']);
    },
  );

  test('a night at the edge of the circle, with positions that jump', async () => {
    const { ayse, zeynep } = await yilmaz();
    await travel(kit, zeynep, [walk(135, 0), lie(8 * 3600)], { accuracy: 20 });
    await zeynep.phone.at(moved(HOME, 1900, 700), { accuracy: 1200 });
    await kit.clock.advance('15m');
    await zeynep.phone.at(moved(HOME, 500, 200), { accuracy: 70 });
    await kit.clock.advance('15m');
    await zeynep.phone.at(moved(HOME, 130, 0));
    expect(kit.pushes(ayse)).toEqual([]);
    expect(await placeOf(ayse, zeynep)).toMatchObject({ name: 'Ev' });
  });

  test('a position somebody made up', async () => {
    const { ayse, zeynep } = await yilmaz();
    await travel(kit, zeynep, [lie(60)]);
    await zeynep.phone.at(SCHOOL, { mock: true });
    await kit.clock.advance('10m');
    await zeynep.phone.at(SCHOOL, { mock: true });
    expect(kit.pushes(ayse)).toEqual([]);
  });
});

describe('messages of the phone about a circle', () => {
  const outside = moved(SCHOOL, -900, 0);
  const cross = (
    who: TestMember,
    placeId: string,
    kind: 'enter' | 'exit',
    at: Date,
    point: Point | null = null,
  ) =>
    who.phone.post('/geofence', {
      events: [
        {
          placeId,
          kind,
          at,
          point: point && {
            at,
            ...point,
            accuracy: 20,
            speed: null,
            heading: null,
            altitude: null,
            motion: 'unknown',
            source: 'geofence',
            mock: false,
          },
        },
      ],
    });

  test('one that comes ten minutes late, twice', async () => {
    const { ayse, zeynep, places } = await yilmaz();
    await zeynep.phone.at(outside);
    await kit.clock.advance('4m');
    const at = kit.clock.now();
    await kit.clock.advance('10m');
    for (let i = 0; i < 2; i += 1) await cross(zeynep, places.school.id, 'enter', at, moved(SCHOOL, 100, 0));
    await kit.clock.advance('2m');
    expect(titles(ayse)).toEqual(['Zeynep okula vardı']);
    expect(kit.pushes(ayse)[0]?.body).toBe(`Saat ${clock(at)}`);
    expect((await ayse.get('/place-events')).items).toMatchObject([{ kind: 'enter', at: at.toISOString() }]);
  });

  describe.each([
    ['with a position', true],
    ['without one', false],
  ])('after an hour offline, before everything that was recorded, %s', (_, hasPoint) => {
    type Circle = Point & { id: string; radiusM: number };
    /** The phone notices the edges on its way, and sends them first. */
    const tellLater = async (who: TestMember, legs: Leg[], start: Point, circles: Circle[]) => {
      await who.phone.offline();
      const track = record(legs, { start, at: plus(kit.clock.now(), '1s') });
      await kit.clock.advance('1h');
      kit.clear();
      await who.phone.online();
      const events = circles.flatMap((circle) => {
        const isIn = (fix: Point) => metresBetween(fix, circle) <= circle.radiusM;
        return track.flatMap((fix, i) => {
          const before = track[i - 1];
          if (!before || isIn(before) === isIn(fix)) return [];
          const kind: 'enter' | 'exit' = isIn(fix) ? 'enter' : 'exit';
          return [{ placeId: circle.id, kind, at: fix.at, point: hasPoint ? fix : null }];
        });
      });
      expect(events.length).toBeGreaterThan(0);
      events.sort((a, b) => a.at.getTime() - b.at.getTime());
      await who.phone.post('/geofence', { events });
      await who.phone.post('/locations', { points: track, battery: null });
      for (let i = 0; i < 3; i += 1) {
        await kit.clock.advance('5m');
        await who.phone.beat();
      }
    };

    test('she has left once and never arrived again', async () => {
      const { ayse, zeynep, places } = await yilmaz();
      await travel(kit, zeynep, [lie(60), ...toSchool, lie(1800)]);
      for (let i = 0; i < 2; i += 1) {
        await kit.clock.advance('15m');
        await zeynep.phone.beat();
      }
      await tellLater(zeynep, [lie(1500), walk(1200, 0), lie(600)], SCHOOL, [places.school]);
      expect(titles(ayse)).toEqual(['Zeynep okuldan çıktı']);
      expect(await eventsOf(ayse)).toEqual(['exit', 'enter', 'exit']);
      expect(await placeOf(ayse, zeynep)).toBeNull();
    });

    test('she has arrived once', async () => {
      const { ayse, zeynep, places } = await yilmaz();
      await travel(kit, zeynep, [lie(900)]);
      await tellLater(zeynep, [lie(300), ...toSchool, lie(1500)], HOME, [places.home, places.school]);
      // The edges come one after the other, so with a position the first one is news of its own.
      expect(titles(ayse)).toEqual([...(hasPoint ? ['Zeynep evden çıktı'] : []), 'Zeynep okula vardı']);
      expect(await eventsOf(ayse)).toEqual(['enter', 'exit']);
      expect(await placeOf(ayse, zeynep)).toMatchObject({ name: 'Okul' });
    });

    test('nobody hears of an arrival that is over', async () => {
      const { ayse, zeynep, places } = await yilmaz();
      await travel(kit, zeynep, [lie(900)]);
      const legs = [...toSchool, lie(1200), walk(1200, 0), lie(300)];
      await tellLater(zeynep, legs, HOME, [places.home, places.school]);
      expect(titles(ayse).filter((title) => title.includes('vardı'))).toEqual([]);
      expect((await eventsOf(ayse)).filter((kind: string) => kind === 'enter').length).toBeLessThanOrEqual(1);
      expect(await placeOf(ayse, zeynep)).toBeNull();
    });
  });

  test('without a position it counts as long as the phone can be reached', async () => {
    const { ayse, zeynep, places } = await yilmaz();
    await zeynep.phone.at(outside);
    await kit.clock.advance('4m');
    await cross(zeynep, places.school.id, 'enter', kit.clock.now());
    await kit.clock.advance('3m');
    expect(titles(ayse)).toEqual(['Zeynep okula vardı']);
  });

  test('late, after she was seen elsewhere, it is worth nothing', async () => {
    const { ayse, zeynep, places } = await yilmaz();
    await zeynep.phone.at(outside);
    const at = plus(kit.clock.now(), '1m');
    await kit.clock.advance('5m');
    await zeynep.phone.at(outside);
    await cross(zeynep, places.school.id, 'enter', at);
    await kit.clock.advance('10m');
    expect(kit.pushes(ayse)).toEqual([]);
  });

  test('with a position that somebody else is just looking at, she does not arrive a second time', async () => {
    const { ayse, mehmet, zeynep, places } = await yilmaz();
    await travel(kit, zeynep, [lie(60), ...toSchool, lie(300)]);
    // At rest the phone gives only signs of life, and with each of them her last position counts once more.
    for (let i = 0; i < 4; i += 1) {
      await kit.clock.advance('15m');
      await zeynep.phone.beat();
    }
    expect(titles(ayse)).toEqual(['Zeynep evden çıktı', 'Zeynep okula vardı']);
    kit.clear();

    // Two messages at the same moment: the position is stored, and the other one is first to look at it.
    await kit.clock.advance('1m');
    const at = kit.clock.now();
    const [last] = await kit.ctx.db
      .select()
      .from(positions)
      .where(eq(positions.userId, zeynep.userId))
      .orderBy(desc(positions.at))
      .limit(1);
    const { id: _, ...copy } = last!;
    await kit.ctx.db
      .insert(positions)
      .values({ ...copy, at, receivedAt: at, ...moved(SCHOOL, 600, 0), motion: 'walking', source: 'moving' });
    await cross(zeynep, places.school.id, 'exit', at, moved(SCHOOL, 600, 0));
    await kit.clock.advance('1m');
    await zeynep.phone.at(moved(SCHOOL, 700, 0), { motion: 'walking' });
    await kit.clock.advance('5m');
    for (const who of [ayse, mehmet]) {
      expect(titles(who)).toEqual(['Zeynep okuldan çıktı']);
      expect(await eventsOf(who, { placeId: places.school.id })).toEqual(['exit', 'enter']);
    }
  });

  test('in the wrong order', async () => {
    const { ayse, zeynep, places } = await yilmaz();
    await zeynep.phone.at(outside);
    const [came, went] = [plus(kit.clock.now(), '3m'), plus(kit.clock.now(), '5m')];
    await kit.clock.advance('6m');
    await cross(zeynep, places.school.id, 'exit', went);
    await cross(zeynep, places.school.id, 'enter', came);
    await kit.clock.advance('10m');
    expect(kit.pushes(ayse)).toEqual([]);
    expect(await placeOf(ayse, zeynep)).toBeNull();
  });

  test('from a phone she does not carry, or about somebody else’s place', async () => {
    const { ayse, zeynep, places } = await yilmaz();
    const other = await kit.family({ members: { john: 'owner' } });
    const theirs = await other.john.post('/places', school);
    await zeynep.phone.at(outside);
    const tablet = await kit.user('Zeynep', { email: zeynep.email });
    await kit.clock.advance('4m');
    await cross(zeynep, places.school.id, 'enter', kit.clock.now(), SCHOOL);
    await tablet.phone.post('/geofence', {
      events: [{ placeId: theirs.id, kind: 'enter', at: kit.clock.now(), point: null }],
    });
    await kit.clock.advance('10m');
    expect(kit.pushes(ayse)).toEqual([]);
    expect(kit.pushes(other.john)).toEqual([]);
  });
});

describe('sharing decides who may know', () => {
  test('switched off halfway for one, she arrives for the other only', async () => {
    const { ayse, mehmet, zeynep, can } = await yilmaz();
    await travel(kit, zeynep, [lie(60), walk(60, 0), drive(900, 0)]);
    expect(titles(ayse)).toEqual(['Zeynep evden çıktı']);
    await zeynep.share([ayse], { mode: 'off' });
    await zeynep.share([can], { mode: 'approximate' });
    kit.clear();

    await travel(kit, zeynep, [drive(860, 0), walk(900, 0), lie(1200)], { start: moved(HOME, 900, 0) });
    expect(titles(mehmet)).toEqual(['Zeynep okula vardı']);
    for (const who of [ayse, can]) {
      expect(kit.pushes(who)).toEqual([]);
      expect(kit.events(who, 'place.event')).toEqual([]);
      expect(kit.events(who, 'feed.added')).toEqual([]);
      expect(await eventsOf(who)).toEqual(['exit']);
      expect(await eventsOf(who, { memberId: zeynep.id })).toEqual(['exit']);
      expect(await placeOf(who, zeynep)).toBeNull();
    }

    // Switched on again she is simply there. Nothing is caught up, also not since when she has been.
    const again = kit.clock.now();
    await zeynep.share([ayse], { mode: 'precise' });
    await kit.clock.advance('1m');
    await zeynep.phone.at(SCHOOL);
    await kit.clock.advance('5m');
    expect(kit.pushes(ayse)).toEqual([]);
    expect(await eventsOf(ayse)).toEqual(['exit']);
    expect(await placeOf(ayse, zeynep)).toMatchObject({ name: 'Okul', since: again });
    expect((await placeOf(mehmet, zeynep))?.since.getTime()).toBeLessThan(again.getTime() - 60_000);
    await zeynep.phone.beat({ battery: { pct: 60, charging: false } });
    const told = (who: TestMember) => kit.events(who, 'presence.changed').at(-1)?.data.presence.place;
    expect(told(ayse)).toMatchObject({ name: 'Okul', since: again.toISOString() });
    expect(new Date(told(mehmet).since).getTime()).toBeLessThan(again.getTime() - 60_000);

    // But that she leaves, Ayşe sees like everybody else.
    kit.clear();
    await travel(kit, zeynep, [walk(600, 0), lie(300)], { start: SCHOOL });
    expect(titles(ayse)).toEqual(['Zeynep okuldan çıktı']);
  });

  test('switched off for everybody, nobody knows afterwards where she was meanwhile', async () => {
    const { ayse, mehmet, zeynep, can } = await yilmaz();
    await travel(kit, zeynep, [lie(600)]);
    expect(await placeOf(ayse, zeynep)).toMatchObject({ name: 'Ev' });
    await zeynep.share([ayse, mehmet, can], { mode: 'off' });
    kit.clear();
    await travel(kit, zeynep, [...toSchool, lie(3600)]);
    await zeynep.share([ayse, mehmet, can], { mode: 'precise' });
    const since = kit.clock.now();
    expect(await placeOf(ayse, zeynep)).toBeNull();
    await kit.clock.advance('10s');
    await zeynep.phone.at(SCHOOL);
    await kit.clock.advance('10m');
    expect(kit.pushes(ayse)).toEqual([]);
    expect(await eventsOf(ayse)).toEqual([]);
    const place = await placeOf(ayse, zeynep);
    expect(place?.name).toBe('Okul');
    expect(place?.since.getTime()).toBeGreaterThan(since.getTime());
  });

  test('a wish for somebody I may not see stays quiet until I may', async () => {
    const { ayse, mehmet, zeynep } = await yilmaz();
    await zeynep.share([mehmet], { mode: 'off' });
    kit.clear();
    await travel(kit, zeynep, [lie(60), ...toSchool, lie(300)]);
    expect(titles(ayse)).toHaveLength(2);
    expect(kit.pushes(mehmet)).toEqual([]);
    await zeynep.share([mehmet], { mode: 'precise' });
    await kit.clock.advance('1m');
    await zeynep.phone.at(SCHOOL);
    await kit.clock.advance('10m');
    expect(kit.pushes(mehmet)).toEqual([]);
    await travel(kit, zeynep, [walk(600, 0), lie(300)], { start: SCHOOL });
    expect(titles(mehmet)).toEqual(['Zeynep okuldan çıktı']);
  });

  test('she is a member of two families, each knows only its own places', async () => {
    const { ayse, zeynep } = await yilmaz();
    const { john } = await kit.family({
      members: { john: 'owner', zeynep: { role: 'child', user: zeynep.user } },
    });
    const { id } = await john.post('/places', { ...school, name: 'Tennis', kind: 'other' });
    const [me] = (await kit.ctx.access.family(john.familyId)).filter((one) => one.userId === zeynep.userId);
    await john.put(`/places/${id}/alerts`, { items: [{ memberId: me?.id, onArrive: true, onLeave: true }] });
    kit.clear();
    await travel(kit, zeynep, [lie(60), ...toSchool, lie(300)]);
    expect(titles(ayse)).toEqual(['Zeynep evden çıktı', 'Zeynep okula vardı']);
    expect(kit.pushes(john).map((push) => push.body)).toEqual([expect.stringMatching(/^Tennis, saat/)]);
    expect(await eventsOf(john)).toEqual(['enter']);
  });
});

describe('a phone without internet', () => {
  test('tells everything later: the list knows all of it, the notification only what is still true', async () => {
    const { ayse, zeynep, places } = await yilmaz();
    await travel(kit, zeynep, [lie(60)]);
    const track = record([...toSchool, lie(3 * 3600), walk(1200, 0), lie(1200)], {
      start: HOME,
      at: kit.clock.now(),
    });
    await kit.clock.to(plus(track.at(-1)?.at ?? kit.clock.now(), '5m'));
    kit.clear();
    await zeynep.phone.post('/locations', { points: track, battery: null });
    await kit.clock.advance('5m');
    expect(await eventsOf(ayse)).toEqual(['exit', 'enter', 'exit']);
    expect(titles(ayse)).toEqual(['Zeynep okuldan çıktı']);
    expect(kit.pushes(ayse)[0]?.data).toMatchObject({ placeId: places.school.id });

    // The same positions once more, and older ones, change nothing.
    kit.clear();
    await zeynep.phone.post('/locations', { points: track.slice(0, 40), battery: null });
    await zeynep.phone.at(SCHOOL, { at: plus(track.at(-1)?.at ?? new Date(0), '-30m') });
    await kit.clock.advance('10m');
    expect(kit.pushes(ayse)).toEqual([]);
    expect(await eventsOf(ayse)).toEqual(['exit', 'enter', 'exit']);
  });

  test('is not taken for one that has not moved, when its sign of life comes before what it recorded', async () => {
    const { ayse, zeynep } = await yilmaz();
    const whereabouts = async () => (await ayse.get('/locations')).items[0]?.point;
    await travel(kit, zeynep, [lie(60)]);
    await zeynep.phone.offline();
    const legs = [...toSchool, lie(600)];
    const track = record(legs, { start: HOME, at: plus(kit.clock.now(), '1s') });
    await kit.clock.advance('16m');
    kit.clear();

    await zeynep.phone.online();
    await zeynep.phone.beat();
    await zeynep.phone.post('/locations', { points: track, battery: null });
    expect(metresBetween(await whereabouts(), SCHOOL)).toBeLessThan(100);
    await kit.clock.advance('10m');
    await zeynep.phone.beat();
    expect(titles(ayse)).toEqual(['Zeynep okula vardı']);
    expect(await eventsOf(ayse)).toEqual(['enter', 'exit']);
    expect(await placeOf(ayse, zeynep)).toMatchObject({ name: 'Okul' });
    expect(metresBetween(await whereabouts(), SCHOOL)).toBeLessThan(100);

    // Reached again in the middle of the way back.
    await zeynep.phone.offline();
    const back = record([drive(-1000, 0, 1.2)], { start: SCHOOL, at: plus(kit.clock.now(), '1s') });
    await kit.clock.advance('14m');
    await zeynep.phone.online();
    await zeynep.phone.beat();
    await zeynep.phone.post('/locations', { points: back, battery: null });
    expect(await whereabouts()).toMatchObject({ at: back.at(-1)?.at.toISOString(), motion: 'vehicle' });
    expect(titles(ayse)).toEqual(['Zeynep okula vardı', 'Zeynep okuldan çıktı']);
  });
});

describe('places that change', () => {
  test('a new place knows who is there, and since when, without telling anybody', async () => {
    const { ayse, zeynep } = await kit.family({ members: { ayse: 'owner', zeynep: 'child' } });
    await travel(kit, zeynep, [walk(1800, 0), lie(3600)]);
    kit.clear();
    const { id } = await ayse.post('/places', school);
    const place = await placeOf(ayse, zeynep);
    expect(place).toMatchObject({ id, name: 'Okul' });
    expect(kit.clock.now().getTime() - (place?.since.getTime() ?? 0)).toBeGreaterThan(3500_000);
    expect(kit.events(ayse, 'presence.changed')).toMatchObject([{ data: { memberId: zeynep.id } }]);
    await kit.clock.advance('30m');
    expect(kit.pushes(ayse)).toEqual([]);
    expect(await eventsOf(ayse)).toEqual([]);
  });

  test('what a phone recorded before the place was made is no arrival there', async () => {
    const { ayse, zeynep } = await kit.family({ members: { ayse: 'owner', zeynep: 'child' } });
    await zeynep.phone.at(HOME);
    const track = record([...toSchool, lie(3600)], { start: HOME, at: kit.clock.now() });
    await kit.clock.advance('30m');
    const { id } = await ayse.post('/places', school);
    await ayse.put(`/places/${id}/alerts`, {
      items: [{ memberId: zeynep.id, onArrive: true, onLeave: true }],
    });
    expect(await placeOf(ayse, zeynep)).toBeNull();
    await kit.clock.advance('40m');
    kit.clear();
    await zeynep.phone.post('/locations', { points: track, battery: null });
    await kit.clock.advance('5m');
    expect(kit.pushes(ayse)).toEqual([]);
    expect(await eventsOf(ayse)).toEqual([]);
    expect(await placeOf(ayse, zeynep)).toMatchObject({ name: 'Okul' });
  });

  test('moved away, she is no longer there; moved back, she is again; deleted, it is as if it had never been', async () => {
    const { ayse, zeynep, places } = await yilmaz();
    await travel(kit, zeynep, [lie(3600)]);
    kit.clear();
    await ayse.patch(`/places/${places.home.id}`, moved(HOME, 3000, 0));
    expect(await placeOf(ayse, zeynep)).toBeNull();
    await ayse.patch(`/places/${places.home.id}`, HOME);
    expect(await placeOf(ayse, zeynep)).toMatchObject({ name: 'Ev' });
    await ayse.patch(`/places/${places.home.id}`, { name: 'Yuva' });
    expect(await placeOf(ayse, zeynep)).toMatchObject({ name: 'Yuva' });
    await ayse.delete(`/places/${places.home.id}`);
    expect(await placeOf(ayse, zeynep)).toBeNull();
    const news = kit.events(ayse, 'presence.changed').map(({ data }) => data.presence.place?.name ?? null);
    expect(news).toEqual([null, 'Ev', 'Yuva', null]);
    await kit.clock.advance('30m');
    expect(kit.pushes(ayse)).toEqual([]);
    expect(await eventsOf(ayse)).toEqual([]);
  });

  test('of two circles inside each other the smaller one says where she is', async () => {
    const { ayse, zeynep } = await yilmaz();
    await ayse.post('/places', { ...home, name: 'Mahalle', kind: 'other', radiusM: 900 });
    await travel(kit, zeynep, [lie(3600)]);
    expect(await placeOf(ayse, zeynep)).toMatchObject({ name: 'Ev' });
  });
});

describe('whoever leaves the family', () => {
  test('is not followed any more and hears nothing', async () => {
    const { ayse, mehmet, zeynep, can } = await yilmaz();
    await travel(kit, zeynep, [lie(60), walk(60, 0), drive(900, 0)]);
    await leave(kit, mehmet);
    kit.clear();
    await travel(kit, zeynep, [drive(860, 0), walk(900, 0), lie(600)], { start: moved(HOME, 900, 0) });
    expect(titles(ayse)).toEqual(['Zeynep okula vardı']);
    expect(kit.pushes(mehmet, 'place.event')).toEqual([]);
    expect(kit.events(mehmet, 'place.event')).toEqual([]);
    expect((await zeynep.get('/places/alerts')).aboutMe).toHaveLength(2);

    await leave(kit, zeynep);
    expect(await eventsOf(can)).toEqual([]);
    expect((await ayse.get('/places/alerts')).items).toEqual([]);
    await ayse.get('/place-events', { memberId: zeynep.id }).fails('not_found');
  });

  test('together with the account takes along where they were, and leaves the places', async () => {
    const { ayse, mehmet, zeynep, places } = await yilmaz();
    const work = await mehmet.post('/places', { ...home, name: 'İş', kind: 'work' });
    await travel(kit, zeynep, [lie(60), ...toSchool, lie(300)]);
    await kit.ctx.accounts.delete(zeynep.userId);
    await kit.ctx.accounts.delete(mehmet.userId);
    await kit.settle();
    expect(await eventsOf(ayse)).toEqual([]);
    expect((await ayse.get('/places/alerts')).items).toEqual([]);
    // Made in the same moment, so they stand in any order.
    const { items } = await ayse.get('/places');
    const makers = items.map((place: { id: string; createdBy: string | null }) => [
      place.id,
      place.createdBy,
    ]);
    expect(Object.fromEntries(makers)).toEqual({
      [places.home.id]: ayse.id,
      [places.school.id]: ayse.id,
      [work.id]: null,
    });
  });
});

test('arrivals are kept for 90 days', async () => {
  const { ayse, zeynep } = await yilmaz();
  await travel(kit, zeynep, [lie(60), ...toSchool, lie(300)]);
  await kit.clock.jump('89d');
  await kit.ctx.cleanup.start();
  await kit.clock.advance('1h');
  expect(await eventsOf(ayse)).toHaveLength(2);
  await kit.clock.jump('1d');
  await kit.clock.advance('1h');
  expect(await eventsOf(ayse)).toEqual([]);
});

test('the export holds the places somebody made and where they were', async () => {
  const { ayse, zeynep } = await yilmaz();
  await travel(kit, zeynep, [lie(60), ...toSchool, lie(300)]);
  expect((await kit.ctx.privacy.export(ayse.userId)).places).toMatchObject({
    created: [{ name: 'Ev' }, { name: 'Okul' }],
    visits: [],
  });
  expect((await kit.ctx.privacy.export(zeynep.userId)).places).toMatchObject({
    created: [],
    visits: [{ place: 'Ev' }, { place: 'Okul', to: null }],
  });
});
