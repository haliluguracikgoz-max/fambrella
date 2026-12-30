import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, test } from 'vitest';
import { addDays, localDay, momentOf, plus } from '../../core/time.ts';
import { families, members, places } from '../../db/schema/index.ts';
import { createKit, type Json, type TestMember } from '../../testing/kit.ts';
import { beside, recording, type Recording } from './recording.ts';

const kit = await createKit();
const ISTANBUL = 'Europe/Istanbul';
const home = { lat: 40.9836, lng: 29.0268 };
const school = { lat: 41.0025, lng: 29.0447 };
const bus = { kmh: 28, stops: { every: 450, seconds: 25 } };

/** Every story has a day of its own and begins at noon in Istanbul. */
let today = '';
const time = (clock: string, day = today) => momentOf(day, clock, ISTANBUL).toISOString();
/** At rest a phone reports about four times an hour. */
const around = (clock: string, day = today) =>
  expect.toSatisfy((at: string) => Math.abs(Date.parse(at) - Date.parse(time(clock, day))) <= 15 * 60_000);
beforeEach(async () => {
  today = addDays(localDay(kit.clock.now(), ISTANBUL), 1);
  await goTo(plus(momentOf(today, '12:00', ISTANBUL), '-1m'));
});

const goTo = (moment: Date) => kit.clock.jump(`${(moment.getTime() - kit.clock.now().getTime()) / 1000}s`);

/** A phone that begins to record now. */
const begin = () => recording(kit.clock.now().toISOString(), home);

/** Goes to the end of what was recorded and sends what the server does not have yet. */
async function send({ phone }: TestMember, recorded: Recording): Promise<void> {
  await goTo(recorded.now);
  const more = { heading: null, altitude: null, source: 'moving', mock: false };
  const fixes = recorded.fixes.splice(0);
  for (let i = 0; i < fixes.length; i += 200) {
    const points = fixes.slice(i, i + 200).map((fix) => ({ ...fix, ...more }));
    await phone.post('/locations', { points, battery: null });
  }
}

async function addPlace(by: TestMember, name: string, kind: 'home' | 'school', at: typeof home) {
  const now = kit.clock.now();
  const row = { familyId: by.familyId, name, kind, ...at, createdBy: by.id, createdAt: now, updatedAt: now };
  const [place] = await kit.ctx.db.insert(places).values(row).returning();
  return { id: place?.id, name, kind };
}

/** What the server has about a person, as they get it when they ask for their data. */
const positionsOf = async ({ userId }: TestMember) => {
  const { positions } = await kit.ctx.privacy.export(userId);
  return positions as { at: Date }[];
};

const historyOf = (viewer: TestMember, person: TestMember, day = today) =>
  viewer.get(`/members/${person.id}/history`, { day });
const nothing = { points: [], stays: [], moves: [] };

describe('a day', () => {
  test('of a child: at home, on the way, at school', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const flat = await addPlace(ayse, 'Ev', 'home', home);
    const lessons = await addPlace(ayse, 'Okul', 'school', school);
    await send(can, begin().rest(110).go(school, bus).rest(200));

    const day = await historyOf(ayse, can);

    expect(day).toMatchObject({ day: today, availableFrom: today, limitedByPlan: false });
    expect(day.stays).toMatchObject([
      { from: time('12:00'), to: around('13:50'), place: flat },
      { from: around('13:57'), to: around('17:17'), place: lessons },
    ]);
    const [atHome, atSchool] = day.stays;
    expect(day.moves).toMatchObject([{ motion: 'vehicle', from: atHome.to, to: atSchool.from }]);
    expect(day.moves[0].distanceM).toBeGreaterThan(2300);
    expect(day.moves[0].distanceM).toBeLessThan(2800);
    // Whoever taps a stay or a way in the list finds its beginning on the line.
    const times = day.points.map(([at]: [number]) => at);
    expect(times).toEqual(times.toSorted((a: number, b: number) => a - b));
    expect(times).toEqual(
      expect.arrayContaining([atHome.from, atHome.to, atSchool.from].map((at) => Date.parse(at) / 1000)),
    );
  });

  test('is a day of the reader, like every time on their screen', async () => {
    const { ayse, john } = await kit.family({
      members: { ayse: 'owner', john: { role: 'adult', timezone: 'Asia/Tokyo' } },
    });
    // The next day begins in Tokyo while it is six in the evening in Istanbul.
    await send(john, begin().rest(10 * 60));
    const tomorrow = addDays(today, 1);

    expect(await historyOf(ayse, john)).toMatchObject({
      availableFrom: today,
      stays: [{ from: time('12:00'), to: around('22:00') }],
    });
    expect((await historyOf(john, john)).stays).toMatchObject([{ from: time('12:00'), to: time('18:00') }]);
    expect((await historyOf(john, john, tomorrow)).stays).toMatchObject([
      { from: time('18:00'), to: around('22:00') },
    ]);
  });

  test('at rest is one stay, although the phone says only that it is there', async () => {
    const { ayse, mehmet, nermin } = await kit.family({
      members: { ayse: 'owner', mehmet: 'admin', nermin: 'elder' },
    });
    await nermin.share([mehmet], { mode: 'approximate' });
    await send(nermin, begin().rest(30));
    let news = 0;
    kit.ctx.bus.on('location.received', ({ userId }) => {
      if (userId === nermin.userId) news += 1;
    });
    const beats = async (minutes: number, guards = {}) => {
      for (let i = 0; i < minutes; i += 15) {
        await goTo(plus(kit.clock.now(), '15m'));
        await nermin.phone.beat({ protection: guards });
      }
    };
    const seenAt = async (viewer: TestMember) =>
      Date.parse(
        (await viewer.get('/locations')).items.find((one: Json) => one.memberId === nermin.id).point.at,
      );
    await beats(8 * 60, { location: 'ok' });

    const { stays, moves } = await historyOf(ayse, nermin);
    expect(stays).toMatchObject([{ from: time('12:00'), to: time('20:30') }]);
    expect(moves).toEqual([]);
    // Whoever looks at the map sees that this is not an old position, also in the circle.
    expect(await seenAt(ayse)).toBe(Date.parse(time('20:30')));
    expect(await seenAt(mehmet)).toBe(Date.parse(time('20:30')));
    expect((await historyOf(mehmet, nermin)).stays).toEqual([]);
    // But nobody arrives or leaves because of it.
    expect(news).toBe(0);

    // From now on the phone may not look where it is. It could be anywhere.
    await beats(90, { location: 'missing' });
    expect((await historyOf(ayse, nermin)).stays).toEqual(stays);
  });

  test('without anything is empty and says so', async () => {
    const { ayse, nermin } = await kit.family({ members: { ayse: 'owner', nermin: 'elder' } });
    const empty = { ...nothing, limitedByPlan: false, availableFrom: today };
    expect(await historyOf(ayse, nermin)).toEqual({ day: today, ...empty });
    const later = addDays(today, 3);
    expect(await historyOf(ayse, nermin, later)).toEqual({ day: later, ...empty });
  });

  test('can be read by the person too', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    await send(can, begin().rest(120));
    const own = await historyOf(can, can);
    expect(own.stays).toMatchObject([{ from: time('12:00'), to: around('14:00'), place: null }]);
    expect(own).toEqual(await historyOf(ayse, can));
  });
});

describe('what was not shared', () => {
  test('stays hidden for ever, also when sharing is on again', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'admin', can: 'child' },
    });
    const phone = begin();
    await send(can, phone.rest(60));
    await can.share([ayse], { mode: 'off' });
    const off = kit.clock.now();
    await goTo(
      phone
        .go(beside(home, 4000, 0), { kmh: 30 })
        .rest(60)
        .go(home, { kmh: 30 }).now,
    );
    await can.share([ayse], { mode: 'precise' });
    const on = kit.clock.now();
    // The phone had no internet meanwhile. All of it arrives now, when sharing is on again.
    await send(can, phone.rest(60));

    const seen = await historyOf(ayse, can);

    expect(seen.stays).toMatchObject([{ from: time('12:00'), to: around('13:00') }, {}]);
    expect(Date.parse(seen.stays[0].to)).toBeLessThanOrEqual(off.getTime());
    expect(Date.parse(seen.stays[1].from)).toBeGreaterThanOrEqual(on.getTime());
    expect(seen.moves).toEqual([]);
    const isHidden = ([at]: [number]) => at > off.getTime() / 1000 && at < on.getTime() / 1000;
    expect(seen.points.filter(isHidden)).toEqual([]);
    // For the others nothing has changed.
    const mehmets = await historyOf(mehmet, can);
    expect(mehmets.stays).toHaveLength(3);
    expect(mehmets.points.filter(isHidden)).not.toEqual([]);
    expect(await historyOf(can, can)).toEqual(mehmets);
  });

  test('a short break leaves no trace that could be asked about', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const phone = begin();
    await send(can, phone.rest(60));
    await can.share([ayse], { mode: 'off' });
    await send(can, phone.rest(20, { every: 60 }));
    await can.share([ayse], { mode: 'precise' });
    await send(can, phone.rest(80));

    const { stays, moves, points } = await historyOf(ayse, can);

    expect(stays).toMatchObject([{ from: time('12:00'), to: around('14:40') }]);
    expect(moves).toEqual([]);
    const [from, to] = [time('13:00'), time('13:20')].map((at) => Date.parse(at) / 1000);
    expect(points.filter(([at]: [number]) => at > from! && at < to!)).toEqual([]);
  });

  test('hours seen only as a circle look like those of a phone that was off', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const other = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    await goTo(momentOf(today, '12:05', ISTANBUL));
    const [seen, silent] = [begin(), begin()];
    await send(can, seen.rest(60));
    await send(other.can, silent.rest(60));

    await can.share([ayse], { mode: 'approximate' });
    await send(can, seen.rest(120));
    silent.rest(120).fixes.splice(0);
    await can.share([ayse], { mode: 'precise' });
    await send(can, seen.rest(60));
    await send(other.can, silent.rest(60));

    const rough = await historyOf(ayse, can);
    expect(rough.stays).toHaveLength(2);
    expect(rough).toEqual(await historyOf(other.ayse, other.can));
  });

  test('whoever is left out of a silent SOS sees a phone that lost its connection, now and later', async () => {
    const { ayse, kemal, zeynep, can } = await kit.family({
      members: { ayse: 'owner', kemal: 'adult', zeynep: 'child', can: 'child' },
    });
    await goTo(momentOf(today, '12:05', ISTANBUL));
    const { emergencies } = kit.ctx;
    await emergencies.choose(await zeynep.me(), { to: [ayse.id], contacts: 'all' });
    // Brother and sister spend the day together, until his phone falls into the water and she calls for help.
    const [hers, his] = [begin(), begin()];
    for (const phone of [hers, his]) phone.rest(60).go(school, bus).rest(45);
    await send(zeynep, hers);
    await send(can, his);
    const lastWord = kit.clock.now();
    await kit.clock.jump('5m');
    const { userId, phone } = zeynep;
    const sosId = randomUUID();
    const sos = {
      sosId,
      userId,
      deviceId: phone.deviceId,
      kind: 'silent',
      at: kit.clock.now(),
      point: null,
    } as const;
    await emergencies.start(sos);
    const compare = async () => {
      const seen = await historyOf(kemal, zeynep);
      expect(seen).toEqual(await historyOf(kemal, can));
      return seen;
    };
    const before = await compare();
    expect(before.stays).toHaveLength(2);
    expect(Date.parse(before.stays[1].to)).toBeLessThanOrEqual(lastWord.getTime());

    const away = beside(school, 5000, 0);
    for (const one of [hers, his]) one.silent(5).go(away, { kmh: 40 }).rest(60);
    his.fixes.splice(0);
    await send(zeynep, hers);
    await kit.clock.jump('15m');
    await phone.beat();
    expect(await compare()).toEqual(before);
    expect((await historyOf(ayse, zeynep)).stays).toHaveLength(3);

    await emergencies.end(sosId);
    for (const one of [hers, his]) one.silent(20).rest(60);
    await send(zeynep, hers);
    await send(can, his);
    // Both are there again, at a spot nobody could have reached unseen, and nothing says how they came there.
    const after = await compare();
    expect(after.stays).toHaveLength(3);
    expect(after.moves).toHaveLength(1);
    await goTo(plus(momentOf(today, '12:00', ISTANBUL), '20h'));
    expect(await compare()).toEqual(after);
  });

  test('what was shared can still be read after it is switched off', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    await send(can, begin().rest(200));
    const before = await historyOf(ayse, can);
    expect(before.stays).toHaveLength(1);
    await can.share([ayse], { mode: 'off' });
    expect(await historyOf(ayse, can)).toEqual(before);
  });

  test('strangers and people who left learn nothing, not even that there is somebody', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const { kemal } = await kit.family({ name: 'Demir', members: { kemal: 'owner' } });
    await send(can, begin().rest(60));

    await historyOf(kemal, can).fails('not_found');
    await historyOf(ayse, kemal).fails('not_found');
    const path = `/families/${ayse.familyId}/members/${can.id}/history`;
    await kemal.user.get(path, { day: today }).fails('not_found');
    await historyOf(ayse, can, 'yesterday').fails('invalid_request');

    await kit.ctx.db.update(members).set({ status: 'left' }).where(eq(members.id, can.id));
    await historyOf(ayse, can).fails('not_found');
    await historyOf(can, ayse).fails('not_found');
  });
});

describe('the plan', () => {
  test('keeps today and yesterday for free and thirty days with Plus', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const phone = begin();
    await send(can, phone.rest(24 * 60));
    await send(can, phone.rest(24 * 60));
    const [first, second] = [today, addDays(today, 1)];

    expect(await historyOf(ayse, can, second)).toMatchObject({
      limitedByPlan: false,
      availableFrom: second,
      stays: [{ from: time('00:00', second), to: time('00:00', addDays(second, 1)) }],
    });
    expect(await historyOf(ayse, can, first)).toEqual({
      day: first,
      limitedByPlan: true,
      availableFrom: second,
      ...nothing,
    });

    await kit.ctx.db.update(families).set({ plan: 'plus' }).where(eq(families.id, ayse.familyId));
    expect(await historyOf(ayse, can, first)).toMatchObject({
      limitedByPlan: false,
      availableFrom: first,
      stays: [{ from: time('12:00', first), to: time('00:00', second) }],
    });
    // Thirty days end with the day after tomorrow; before that nothing was recorded.
    expect(await historyOf(ayse, can, addDays(first, -27))).toMatchObject({
      limitedByPlan: false,
      stays: [],
    });
    expect(await historyOf(ayse, can, addDays(first, -28))).toMatchObject({ limitedByPlan: true, stays: [] });
  });

  test('older positions are deleted, but the last known one stays', async () => {
    const { can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const other = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    await kit.ctx.db.update(families).set({ plan: 'plus' }).where(eq(families.id, other.ayse.familyId));
    const [free, paid] = [begin(), begin()];
    await send(can, free.rest(120).go(school, bus));
    await send(other.can, paid.rest(120).go(school, bus));
    const [last, kept] = [await positionsOf(can), await positionsOf(other.can)];
    await kit.ctx.cleanup.start();

    // Both phones are switched off from now on.
    await goTo(plus(kit.clock.now(), '3d'));
    expect(await positionsOf(can)).toEqual([last.at(-1)]);
    expect(await positionsOf(other.can)).toEqual(kept);
    expect((await historyOf(other.ayse, other.can)).stays).toHaveLength(1);

    // Plus has run out. Two days later there is still time to renew it.
    const ended = { planUntil: kit.clock.now() };
    await kit.ctx.db.update(families).set(ended).where(eq(families.id, other.ayse.familyId));
    await goTo(plus(kit.clock.now(), '2d'));
    expect(await positionsOf(other.can)).toEqual(kept);
    await goTo(plus(kit.clock.now(), '2d'));
    expect(await positionsOf(other.can)).toHaveLength(1);

    // After thirty days even the last one says nothing any more.
    await goTo(plus(kit.clock.now(), '24d'));
    expect(await positionsOf(can)).toEqual([]);
  });

  test('the export says where somebody was, and not who could see it', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    await send(can, begin().rest(30));
    const { positions } = await kit.ctx.privacy.export(can.userId);
    expect(positions).toHaveLength((await positionsOf(can)).length);
    expect(Object.keys((positions as object[])[0] ?? {})).toEqual(['at', 'lat', 'lng', 'accuracy', 'motion']);
    expect((await kit.ctx.privacy.export(ayse.userId)).positions).toEqual([]);
  });
});
