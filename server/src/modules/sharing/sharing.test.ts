import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { grants, type Role } from '../../db/schema/index.ts';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { joinLater } from '../../testing/later.ts';

// Every test begins a little later than the one before, on Monday, 1 March 2027.
const kit = await createKit();
const home = { lat: 40.9836, lng: 29.0268 };
const school = { lat: 41.0025, lng: 29.0447 };

const locations = (viewer: TestMember) => viewer.get('/locations');
const sightOf = async (viewer: TestMember, person: TestMember) => {
  const { items, hidden } = await locations(viewer);
  const isPerson = ({ memberId }: Json) => memberId === person.id;
  return items.find(isPerson)?.point ?? hidden.find(isPerson)?.reason;
};
const shareWith = async (me: TestMember, other: TestMember) =>
  (await me.get('/shares')).items.find(({ memberId }: Json) => memberId === other.id);
const inSome = (minutes: number) => new Date(kit.clock.now().getTime() + minutes * 60_000).toISOString();

describe('who sees whom', () => {
  test('two people see each other while both sides are on', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'admin', can: 'child' },
    });
    await ayse.phone.at(home);
    await mehmet.phone.at(school);
    expect(await sightOf(ayse, mehmet)).toMatchObject(school);
    expect(await sightOf(mehmet, ayse)).toMatchObject(home);
    expect(await sightOf(ayse, ayse)).toMatchObject(home);
    expect(await sightOf(ayse, can)).toBe('no_data');

    const answer = await mehmet.put(`/shares/${ayse.id}`, { mode: 'off' });

    expect(answer).toEqual({
      memberId: ayse.id,
      mine: { mode: 'off', chosen: true, temp: null },
      theirs: { mode: 'precise' },
      visible: false,
    });
    expect(await shareWith(ayse, mehmet)).toMatchObject({ theirs: { mode: 'off' }, visible: false });
    expect(await sightOf(ayse, mehmet)).toBe('them');
    expect(await sightOf(mehmet, ayse)).toBe('me');
    expect(await sightOf(can, mehmet)).toMatchObject(school);
    // Nobody is told, only what is on the screen changes.
    expect(kit.pushes(ayse)).toEqual([]);
    expect(kit.events(ayse, 'share.changed')).toHaveLength(1);
    expect(kit.events(can, 'share.changed')).toEqual([]);
  });

  test('nothing from a time when it was off is ever shown, only the last point before', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    await can.phone.at(home);
    await can.put(`/shares/${ayse.id}`, { mode: 'off' });
    await kit.clock.advance('10m');
    kit.clear();
    await can.phone.at(school);
    await kit.clock.advance('10m');
    await can.put(`/shares/${ayse.id}`, { mode: 'precise' });

    // If his phone dies now, it is all that his family has.
    const before = new Date(kit.clock.now().getTime() - 20 * 60_000).toISOString();
    expect(await sightOf(ayse, can)).toMatchObject({ ...home, at: before });
    expect(kit.events(ayse, 'location.updated')).toEqual([]);

    await can.phone.at(school);
    expect(await sightOf(ayse, can)).toMatchObject(school);
    expect(kit.events(ayse, 'location.updated')).toMatchObject([
      { data: { memberId: can.id, approximate: false, point: school } },
    ]);
  });

  test('one switch for everybody', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'admin', can: 'child' },
    });
    const { items } = await ayse.put('/shares', { mode: 'approximate' });
    expect(items).toMatchObject([
      { memberId: mehmet.id, mine: { mode: 'approximate' } },
      { memberId: can.id, mine: { mode: 'approximate' } },
    ]);
    expect(await shareWith(can, ayse)).toMatchObject({
      mine: { mode: 'precise' },
      theirs: { mode: 'approximate' },
    });
  });

  test('the last known position stays for thirty days after a phone was switched off', async () => {
    const { ayse, nermin } = await kit.family({ members: { ayse: 'owner', nermin: 'elder' } });
    await nermin.phone.at(home);
    await nermin.phone.offline();
    await kit.ctx.cleanup.start();
    await kit.clock.jump('29d');
    expect(await sightOf(ayse, nermin)).toMatchObject(home);
    await kit.clock.jump('2d');
    expect(await sightOf(ayse, nermin)).toBe('no_data');
  });

  test('nobody changes it for somebody else, for a stranger or for themselves', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const { kemal } = await kit.family({ name: 'Demir', members: { kemal: 'owner' } });

    await ayse.put(`/shares/${kemal.id}`, { mode: 'off' }).fails('not_found');
    await ayse.put(`/shares/${ayse.id}`, { mode: 'off' }).fails('invalid_request');
    const theirs = `/families/${ayse.familyId}`;
    await kemal.user.put(`${theirs}/shares/${can.id}`, { mode: 'off' }).fails('not_found');
    await kemal.user.put(`${theirs}/shares`, { mode: 'off' }).fails('not_found');
    await kemal.user.get(`${theirs}/shares`).fails('not_found');
    await kemal.user.get(`${theirs}/locations`).fails('not_found');

    await ayse.put(`/shares/${can.id}`, {}).fails('invalid_request');
    await ayse.put(`/shares/${can.id}`, { mode: 'sometimes' }).fails('invalid_request');
    expect(await shareWith(ayse, can)).toMatchObject({
      mine: { mode: 'precise', temp: null },
      visible: true,
    });
  });
});

describe('for a while', () => {
  test('it comes back by itself, to the minute, also when the server was restarted in between', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'admin' } });
    await mehmet.phone.at(home);
    const until = inSome(60);

    const answer = await mehmet.put(`/shares/${ayse.id}`, { temp: { mode: 'off', until } });

    expect(answer).toMatchObject({ mine: { mode: 'precise', temp: { mode: 'off', until } }, visible: false });
    expect(await sightOf(ayse, mehmet)).toBe('them');

    await kit.clock.advance('30m');
    await kit.restart();
    await kit.clock.advance('29m');
    expect(await sightOf(ayse, mehmet)).toBe('them');
    kit.clear();
    await kit.clock.advance('1m');

    expect(kit.events(ayse, 'share.changed')).toHaveLength(1);
    expect(kit.events(mehmet, 'share.changed')).toHaveLength(1);
    expect(await shareWith(mehmet, ayse)).toMatchObject({
      mine: { mode: 'precise', temp: null },
      visible: true,
    });
    await mehmet.phone.at(school);
    expect(await sightOf(ayse, mehmet)).toMatchObject(school);
  });

  test('exact for an hour, then approximate again', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'admin' } });
    await mehmet.put(`/shares/${ayse.id}`, { mode: 'approximate' });
    await mehmet.put(`/shares/${ayse.id}`, { temp: { mode: 'precise', until: inSome(60) } });
    await mehmet.phone.at(home);
    expect(await sightOf(ayse, mehmet)).toMatchObject(home);

    await kit.clock.advance('61m');
    await mehmet.phone.at(home);
    const { items } = await locations(ayse);
    expect(items).toMatchObject([{ memberId: mehmet.id, approximate: true, radiusM: 1500 }]);
    expect(items[0].point).not.toMatchObject(home);
  });

  test('somebody who joins during a pause finds it like the others, and it ends for them as well', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'admin', can: 'child' },
    });
    await mehmet.put('/shares', { temp: { mode: 'off', until: inSome(60) } });
    // Can shows less to Ayşe alone, and for longer than Mehmet.
    const until = inSome(90);
    await can.put(`/shares/${ayse.id}`, { temp: { mode: 'approximate', until } });
    await kit.clock.advance('20m');

    const kemal = await joinLater(kit, ayse, 'Kemal', 'elder');

    expect(await sightOf(kemal, mehmet)).toBe('them');
    expect(await shareWith(mehmet, kemal)).toMatchObject({
      mine: { mode: 'precise', chosen: false, temp: { mode: 'off' } },
    });
    expect(await shareWith(can, kemal)).toMatchObject({
      mine: { mode: 'precise', chosen: false, temp: { mode: 'approximate', until } },
    });

    await kit.clock.advance('39m');
    expect(await sightOf(kemal, mehmet)).toBe('them');
    kit.clear();
    await kit.clock.advance('1m');
    expect(kit.events(kemal, 'share.changed')).toHaveLength(1);
    await mehmet.phone.at(school);
    expect(await sightOf(kemal, mehmet)).toMatchObject(school);
  });

  test('what is open for an hour is not open to somebody who joins in that hour, nor afterwards', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'admin' } });
    await mehmet.put('/shares', { mode: 'off' });
    await mehmet.put('/shares', { temp: { mode: 'precise', until: inSome(60) } });
    const kemal = await joinLater(kit, ayse, 'Kemal', 'elder');
    await mehmet.phone.at(school);

    expect(await sightOf(ayse, mehmet)).toMatchObject(school);
    expect(await sightOf(kemal, mehmet)).toBe('them');
    await kit.clock.advance('61m');
    expect(await sightOf(kemal, mehmet)).toBe('them');
  });

  test('it can be ended early, and an end that has passed is refused', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'admin' } });
    await mehmet.put(`/shares/${ayse.id}`, { temp: { mode: 'off', until: inSome(60) } });
    const ended = await mehmet.put(`/shares/${ayse.id}`, { temp: null });
    expect(ended).toMatchObject({ mine: { mode: 'precise', temp: null }, visible: true });

    const late = { temp: { mode: 'off', until: inSome(-1) } };
    const problem = await mehmet.put(`/shares/${ayse.id}`, late).fails('invalid_request');
    expect(problem.message).toBe('Bu saat geçti. İleri bir saat seç.');
  });
});

describe('approximately', () => {
  test('everybody sees the same circle, and I see beforehand which one it will be', async () => {
    const { ayse, mehmet, elif, nermin } = await kit.family({
      members: { ayse: 'owner', mehmet: 'admin', elif: 'adult', nermin: 'elder' },
    });
    expect((await nermin.get('/shares')).myCircle).toBeNull();
    await nermin.phone.at(home);

    const { myCircle } = await nermin.get('/shares');
    expect(myCircle).toEqual({ lat: expect.any(Number), lng: expect.any(Number), radiusM: 1500 });
    expect(myCircle).not.toMatchObject(home);

    for (const other of [ayse, mehmet]) await nermin.put(`/shares/${other.id}`, { mode: 'approximate' });
    await kit.clock.advance('10s');
    await nermin.phone.at(home);
    const [first] = (await locations(ayse)).items;
    const { lat, lng } = first.point;
    expect({ lat, lng, radiusM: first.radiusM }).toEqual(myCircle);
    expect(first).toMatchObject({ memberId: nermin.id, approximate: true });
    expect(await sightOf(mehmet, nermin)).toEqual(first.point);
    // Exact for Elif, as before. My own circle is nobody else's business.
    expect(await sightOf(elif, nermin)).toMatchObject(home);
    expect((await ayse.get('/shares')).myCircle).toBeNull();
  });

  test('nothing in any answer or message tells more than the circle', async () => {
    const { ayse, nermin } = await kit.family({ members: { ayse: 'owner', nermin: 'elder' } });
    await nermin.put(`/shares/${ayse.id}`, { mode: 'approximate' });
    kit.clear();
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(kit.clock.now());
    const circles = new Set<string>();
    // An hour of housework: all over the flat, the garden and the street.
    for (let i = 0; i < 12; i += 1) {
      await kit.clock.advance('5m');
      const spot = { lat: home.lat + (i % 4) * 0.0004, lng: home.lng + (i % 3) * 0.0005 };
      await nermin.phone.at(spot, { accuracy: 7, speed: 1.2, heading: 80, motion: 'walking' });
      const { point, approximate, radiusM } = (await locations(ayse)).items[0];
      circles.add(`${point.lat} ${point.lng}`);
      expect({ approximate, radiusM }).toEqual({ approximate: true, radiusM: 1500 });
      expect(point).toMatchObject({
        accuracy: 1500,
        speed: null,
        heading: null,
        altitude: null,
        motion: 'unknown',
      });
      expect(Date.parse(point.at) % (5 * 60_000)).toBe(0);
    }
    expect(circles.size).toBe(1);
    const told = kit.events(ayse);
    expect(told.filter(({ type }) => type === 'location.updated')).toHaveLength(1);
    const everything = JSON.stringify([
      told,
      (await ayse.get('/')).members,
      await ayse.get(`/members/${nermin.id}/history`, { day }),
      (await ayse.get('/feed')).items,
    ]);
    // Whatever looks like a coordinate anywhere near is the middle of the circle.
    const near = (value: number) => Math.abs(value - home.lat) < 0.1 || Math.abs(value - home.lng) < 0.1;
    const numbers = new Set((everything.match(/\d+\.\d+/g) ?? []).map(Number).filter(near));
    expect([...numbers].map(String).toSorted()).toEqual([...circles].flatMap((c) => c.split(' ')).toSorted());
  });
});

test('a phone says at once where it is when somebody sees it in another way, and nobody waits before an empty map', async () => {
  const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
  await can.phone.at(home);
  const asked = () => can.phone.received.filter(({ type }) => type === 'live.start').length;
  const change = async (body: Json) => {
    await kit.clock.advance('2m');
    kit.clear();
    await can.put(`/shares/${ayse.id}`, body);
    const before = asked();
    await kit.clock.advance('10s');
    await can.phone.at(home);
    return before;
  };
  expect(await change({ mode: 'approximate' })).toBe(1);
  expect(await sightOf(ayse, can)).toMatchObject({ accuracy: 1500 });
  expect(await change({ mode: 'precise' })).toBe(1);
  expect(await sightOf(ayse, can)).toMatchObject(home);

  // Off for half an hour. Then the setting returns by itself, and so does the picture.
  expect(await change({ temp: { mode: 'off', until: inSome(30) } })).toBe(0);
  await kit.clock.advance('27m');
  expect(asked()).toBe(0);
  await kit.clock.advance('1m');
  expect(asked()).toBe(1);
  expect(ayse.phone.received.filter(({ type }) => type === 'live.start')).toHaveLength(1);
});

describe('an open map', () => {
  const watch = (who: TestMember, on: boolean) =>
    who.screen.say({ type: 'watch', familyId: who.familyId, on });

  test('asks the phone to report every few seconds, once for twelve people, and lets it rest again', async () => {
    const adults = [
      'Mehmet',
      'Zeynep',
      'Nermin',
      'Kemal',
      'Elif',
      'John',
      'Deniz',
      'Umut',
      'İpek',
      'Selin',
      'Ali',
    ];
    const members: Record<string, Role> = Object.fromEntries(adults.map((name) => [name, 'adult']));
    const { ayse, can, ...others } = await kit.family({
      members: { ayse: 'owner', can: 'child', ...members },
    });
    const twelve = [ayse, ...Object.values<TestMember>(others)];
    expect(twelve).toHaveLength(12);
    const starts = () => can.phone.received.filter(({ type }) => type === 'live.start');

    // Each of them says every thirty seconds that somebody is still looking.
    for (let i = 0; i < 4; i += 1) {
      for (const one of twelve) await watch(one, true);
      await kit.clock.advance('30s');
    }
    expect(starts()).toMatchObject([{ data: { intervalSec: 8 } }]);
    expect((await can.phone.beat()).live).not.toBeNull();

    // Eleven look at something else. The app of the last one dies and cannot say so.
    for (const one of twelve.slice(1)) await watch(one, false);
    await watch(ayse, true);
    await kit.clock.advance('59s');
    expect((await can.phone.beat()).live).not.toBeNull();
    await kit.clock.advance('1s');
    expect((await can.phone.beat()).live).toBeNull();
  });

  test('of somebody who sees only the circle asks for nothing', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    await can.put(`/shares/${ayse.id}`, { mode: 'approximate' });
    await kit.clock.advance('2m');
    kit.clear();
    await watch(ayse, true);
    expect(can.phone.received.filter(({ type }) => type === 'live.start')).toEqual([]);
    expect((await can.phone.beat()).live).toBeNull();
  });
});

describe('a child', () => {
  test('may switch an admin off, and every admin hears of it in their own words', async () => {
    const { ayse, mehmet, john, elif, can } = await kit.family({
      members: {
        ayse: 'owner',
        mehmet: 'admin',
        john: { role: 'admin', lang: 'en' },
        elif: 'adult',
        can: 'child',
      },
    });

    await can.put(`/shares/${mehmet.id}`, { mode: 'off' });

    expect(kit.pushes(mehmet)).toMatchObject([
      {
        type: 'share.limited',
        title: 'Can konumunu kapattı',
        body: 'Nerede olduğunu göremiyorsun.',
        priority: 'normal',
        data: { memberId: can.id },
        notify: { link: `/member/${can.id}`, face: { name: 'Can' } },
      },
    ]);
    expect(kit.pushes(ayse)).toMatchObject([
      {
        title: 'Can konum paylaşımını sınırladı',
        body: 'Mehmet nerede olduğunu göremiyor.',
      },
    ]);
    expect(kit.pushes(john)).toMatchObject([
      { title: 'Can limited location sharing', body: "Mehmet can't see where Can is." },
    ]);
    expect([...kit.pushes(elif), ...kit.pushes(can)]).toEqual([]);
    // It is between the child and the admins, not news for the whole family.
    expect((await elif.get('/feed')).items).toEqual([]);
  });

  test('approximate and for a while is said as it is', async () => {
    const { ayse, john, can } = await kit.family({
      members: {
        ayse: 'owner',
        john: { role: 'admin', lang: 'en', timezone: 'Europe/London' },
        can: 'child',
      },
    });
    const until = inSome(120);
    const clock = (timeZone: string) =>
      new Date(until).toLocaleTimeString('de', { timeZone, hour: '2-digit', minute: '2-digit' });

    await can.put('/shares', { temp: { mode: 'approximate', until } });

    expect(kit.pushes(ayse)).toMatchObject([
      {
        title: 'Can yaklaşık konum paylaşıyor',
        body: `Tam yerini değil, yalnızca bulunduğu bölgeyi görüyorsun. ${clock('Europe/Istanbul')} olunca kendiliğinden eski hâline döner.`,
      },
    ]);
    expect(kit.pushes(john)).toMatchObject([
      {
        title: 'Can shares an approximate location',
        body: `You see only the area, not the exact spot. It goes back by itself after ${clock('Europe/London')}.`,
      },
    ]);
    // When it comes back by itself there is nothing to say.
    kit.clear();
    await kit.clock.advance('3h');
    expect(kit.pushes(ayse, 'share.limited')).toEqual([]);
  });

  test('cannot hide a change in a setting that begins later', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const limited = () => kit.pushes(ayse, 'share.limited').map(({ body }) => body);

    await can.put(`/shares/${ayse.id}`, { mode: 'off', temp: { mode: 'precise', until: inSome(1) } });
    expect(limited()).toEqual(['Nerede olduğunu göremiyorsun.']);

    // Back on, off until an hour from now, and then for good after all: she was told that it comes back.
    await can.put(`/shares/${ayse.id}`, { mode: 'precise' });
    await can.put(`/shares/${ayse.id}`, { temp: { mode: 'off', until: inSome(60) } });
    kit.clear();
    await can.put(`/shares/${ayse.id}`, { mode: 'off' });
    expect(limited()).toEqual(['Nerede olduğunu göremiyorsun.']);

    // What is left for good counts, not the little more there is before.
    await can.put(`/shares/${ayse.id}`, { mode: 'precise' });
    kit.clear();
    await can.put(`/shares/${ayse.id}`, { mode: 'off', temp: { mode: 'approximate', until: inSome(1) } });
    expect(limited()).toEqual(['Nerede olduğunu göremiyorsun.']);
  });

  test('who has just joined is known to share nothing yet, and the admins hear what it answers', async () => {
    const { ayse, mehmet, john } = await kit.family({
      members: { ayse: 'owner', mehmet: 'admin', john: 'admin' },
    });
    const can = await joinLater(kit, ayse, 'Can', 'child', 'off');
    const heard = (admin: TestMember) =>
      kit.pushes(admin, 'share.limited').map(({ title, body }) => `${title}. ${body}`);
    const answer = async (admin: TestMember, mode: string) => can.put(`/shares/${admin.id}`, { mode });

    // Can closes the app before answering. The map says that nothing is shared, and that is all.
    await kit.clock.advance('1h');
    expect(await sightOf(ayse, can)).toBe('them');
    expect(await shareWith(can, ayse)).toMatchObject({ mine: { mode: 'off', chosen: false } });
    expect([ayse, mehmet, john].flatMap(heard)).toEqual([]);

    // Then the answers come one after the other. No for Ayşe is no change, and yet she hears of it.
    await answer(ayse, 'off');
    await answer(mehmet, 'precise');
    await answer(john, 'approximate');
    expect(heard(ayse)).toEqual([
      'Can konumunu kapattı. Nerede olduğunu göremiyorsun.',
      'Can konum paylaşımını sınırladı. John yalnızca bulunduğu bölgeyi görüyor.',
    ]);
    expect(heard(mehmet)).toEqual([
      'Can konum paylaşımını sınırladı. Ayşe nerede olduğunu göremiyor.',
      'Can konum paylaşımını sınırladı. John yalnızca bulunduğu bölgeyi görüyor.',
    ]);
    expect(heard(john)).toEqual([
      'Can konum paylaşımını sınırladı. Ayşe nerede olduğunu göremiyor.',
      'Can yaklaşık konum paylaşıyor. Tam yerini değil, yalnızca bulunduğu bölgeyi görüyorsun.',
    ]);
    // The second does not take the place of the first on the phone.
    expect(new Set(kit.pushes(ayse, 'share.limited').map(({ notify }) => notify?.tag)).size).toBe(2);

    // The same once more, because the app did not hear that it had arrived.
    kit.clear();
    await answer(ayse, 'off');
    await answer(mehmet, 'precise');
    await answer(john, 'approximate');
    expect([ayse, mehmet, john].flatMap(heard)).toEqual([]);
  });

  test('an answer for everybody at once is the first one too, and "for an hour" is none', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const can = await joinLater(kit, ayse, 'Can', 'child', 'off');
    await can.put(`/shares/${ayse.id}`, { temp: { mode: 'approximate', until: inSome(60) } });
    expect(await sightOf(ayse, can)).not.toBe('them');
    await kit.clock.advance('2h');
    expect(await sightOf(ayse, can)).toBe('them');
    expect(kit.pushes(ayse, 'share.limited')).toEqual([]);

    await can.put('/shares', { mode: 'off' });
    await can.put('/shares', { mode: 'off' });
    expect(kit.pushes(ayse, 'share.limited')).toMatchObject([{ body: 'Nerede olduğunu göremiyorsun.' }]);
  });

  test('in a silent SOS: an admin who was left out hears of no change', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'admin', can: 'child' },
    });
    const { emergencies } = kit.ctx;
    await emergencies.choose(await can.me(), { to: [ayse.id], contacts: 'all' });
    const { userId, phone } = can;
    const now = { at: kit.clock.now(), point: null };
    const sosId = randomUUID();
    await emergencies.start({ sosId, userId, deviceId: phone.deviceId, kind: 'silent', ...now });
    kit.clear();

    await can.put(`/shares/${mehmet.id}`, { mode: 'off' });

    expect(kit.pushes(mehmet)).toEqual([]);
    expect(kit.pushes(ayse, 'share.limited')).toHaveLength(1);
    // Neither does Can's own screen say that anybody sees more than the switches allow.
    expect(await shareWith(can, mehmet)).toMatchObject({ mine: { mode: 'off' }, visible: false });
    await emergencies.end(sosId);
  });

  test('showing more, or limiting a brother, is nobody else’s business; nor is what a grown-up does', async () => {
    const { ayse, zeynep, can, nermin } = await kit.family({
      members: { ayse: 'owner', zeynep: 'child', can: 'child', nermin: 'elder' },
    });
    await can.put(`/shares/${zeynep.id}`, { mode: 'off' });
    await nermin.put(`/shares/${ayse.id}`, { mode: 'off' });
    await nermin.put(`/shares/${ayse.id}`, { mode: 'approximate' });
    expect(kit.pushes(ayse)).toEqual([]);

    await can.put(`/shares/${ayse.id}`, { mode: 'off' });
    await can.put(`/shares/${ayse.id}`, { mode: 'off' });
    expect(kit.pushes(ayse)).toHaveLength(1);
    await can.put(`/shares/${ayse.id}`, { mode: 'approximate' });
    await can.put(`/shares/${ayse.id}`, { temp: { mode: 'precise', until: inSome(60) } });
    await kit.clock.advance('2h');
    expect(kit.pushes(ayse, 'share.limited')).toHaveLength(1);
  });
});

describe('what is kept', () => {
  test('an old permission is forgotten once no position of its time can arrive any more', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const until = new Date(kit.clock.now().getTime() + 600_000);
    await kit.ctx.grants.give({ subjectId: can.id, viewerIds: [ayse.id], reason: 'trip:1', until });
    await kit.ctx.cleanup.start();
    const stored = async () =>
      (await kit.ctx.db.select().from(grants)).filter((row) => row.subjectId === can.id);
    await kit.clock.jump('47h');
    expect(await stored()).toHaveLength(1);
    await kit.clock.jump('3h');
    expect(await stored()).toEqual([]);
  });

  test('the export holds my own switches, and not who may see more for a while', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const until = inSome(30);
    await can.put(`/shares/${ayse.id}`, { mode: 'approximate', temp: { mode: 'precise', until } });
    const grant = { subjectId: can.id, viewerIds: [ayse.id], reason: 'sos:1', until: new Date(until) };
    await kit.ctx.grants.give({ ...grant, secret: true });
    const { sharing } = await kit.ctx.privacy.export(can.userId);
    expect(sharing).toEqual([
      {
        family: 'Yılmaz',
        with: 'Ayşe',
        mode: 'approximate',
        tempMode: 'precise',
        tempUntil: new Date(until),
      },
    ]);
  });
});
