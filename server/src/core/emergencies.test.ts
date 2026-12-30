import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { emergencyContacts, members, users } from '../db/schema/index.ts';
import { createKit, type TestMember, type TestUser } from '../testing/kit.ts';
import type { NewSos } from './emergencies.ts';
import type { LocPoint, Point } from './shapes.ts';
import { plus } from './time.ts';

const kit = await createKit();
const { ctx, clock } = kit;

const HOME = { lat: 41.0082, lng: 28.9784 };
/** So many metres north of there. */
const north = (metres: number): Point => ({ lat: HOME.lat + metres / 111_320, lng: HOME.lng });

const point = (where: Point, at = clock.now()): LocPoint => ({
  at,
  ...where,
  accuracy: 10,
  speed: null,
  heading: null,
  altitude: null,
  motion: 'still',
  source: 'sos',
  mock: false,
});

const start = async (who: TestMember, kind: NewSos['kind'], more: Partial<NewSos> = {}) => {
  const started = await ctx.emergencies.start({
    sosId: randomUUID(),
    userId: who.userId,
    deviceId: who.phone.deviceId,
    kind,
    at: clock.now(),
    point: null,
    ...more,
  });
  await kit.settle();
  return started;
};
const end = async (sosId: string, familyId?: string) => {
  await ctx.emergencies.end(sosId, familyId);
  await kit.settle();
};
const meant = async (who: TestMember, to: TestMember[]) =>
  ctx.emergencies.choose(await who.me(), { to: to.map((one) => one.id), contacts: 'all' });

const stateOf = async (viewer: TestMember, subject: TestMember) => {
  const people = await ctx.access.everybody(subject.familyId);
  const person = people.find((member) => member.id === subject.id);
  if (!person) throw new Error('nobody');
  return (await ctx.presence.of(await viewer.me(), [person])).get(subject.id);
};
const whereIs = async (viewer: TestMember, subject: TestMember) => {
  const { items, hidden } = await ctx.positions.current(await viewer.me(), [await subject.me()]);
  return items[0]?.point ?? hidden[0]?.reason;
};
const told = (families: Awaited<ReturnType<typeof start>>['families']) =>
  families.map(({ receivers }) => receivers.map(({ member }) => member.displayName).toSorted());

const home = () => kit.family({ members: { ayse: 'owner', mehmet: 'adult', zeynep: 'adult', can: 'child' } });

describe('an SOS', () => {
  test('is for everybody in every family of the person, whatever the switches say, and only while it runs', async () => {
    const { ayse, nermin } = await kit.family({ members: { ayse: 'owner', nermin: 'elder' } });
    const other = await kit.family({
      name: 'Kaya',
      members: { kemal: 'owner', mother: { role: 'elder', user: nermin.user } },
    });
    await nermin.share([ayse], { mode: 'off' });
    await other.mother.share([other.kemal], { mode: 'off' });
    await nermin.phone.at(north(0));
    expect(await whereIs(ayse, nermin)).toBe('them');

    const { sosId, news, families } = await start(nermin, 'sos', { point: point(north(50)) });
    expect(news).toBe('started');
    expect(told(families)).toEqual([['Ayşe'], ['Kemal']]);
    expect(await whereIs(ayse, nermin)).toMatchObject({ ...north(50), source: 'live' });
    expect(await whereIs(other.kemal, other.mother)).toMatchObject(north(50));
    expect(await stateOf(ayse, nermin)).toMatchObject({ state: 'sos' });

    await clock.advance('1m');
    await nermin.phone.at(north(80));
    expect(await whereIs(ayse, nermin)).toMatchObject(north(80));
    await end(sosId);
    expect(await whereIs(ayse, nermin)).toBe('them');
    expect(await stateOf(ayse, nermin)).toMatchObject({ state: 'ok' });
    await clock.advance('1m');
    await nermin.phone.at(north(500));
    expect(await whereIs(ayse, nermin)).toBe('them');
  });

  test('shows the last position before the start, but nothing older than a quarter of an hour before', async () => {
    const { ayse, can } = await home();
    await can.share([ayse], { mode: 'off' });
    await can.share([ayse], { mode: 'precise' });
    await can.phone.at(north(0));
    await clock.advance('20m');
    await can.share([ayse], { mode: 'off' });
    await can.phone.at(north(100));
    await clock.advance('10m');

    const fix = point(north(100), plus(clock.now(), '-10m'));
    await start(can, 'sos', { point: fix });
    const trail = await ctx.positions.trail(
      await ayse.me(),
      await can.me(),
      plus(clock.now(), '-20m'),
      plus(clock.now(), '1m'),
    );
    expect(trail.map(({ lat }) => lat)).toEqual([north(100).lat]);
  });

  test('has one id: a repetition changes nothing, one that comes after the end neither', async () => {
    const { can, mehmet } = await home();
    const { sosId } = await start(can, 'sos');
    expect(await start(can, 'sos', { sosId })).toMatchObject({ sosId, news: 'again' });
    // Pressed again on the watch: the same emergency under the id it already has.
    expect(await start(can, 'crash')).toMatchObject({ sosId, news: 'again' });
    await end(sosId);
    expect(await start(can, 'sos', { sosId })).toEqual({ sosId, news: 'over', families: [] });
    await expect(start(mehmet, 'sos', { sosId })).rejects.toMatchObject({ code: 'conflict' });
    expect(await start(can, 'sos')).toMatchObject({ news: 'started' });
  });

  test('that was reported hours late opens the way since it was pressed', async () => {
    const { ayse, can } = await home();
    await can.share([ayse], { mode: 'off' });
    const at = clock.now();
    await can.phone.offline();
    await clock.advance('3h');
    const { sosId } = await start(can, 'sos', { at });
    await ctx.positions.record({ id: can.phone.deviceId, userId: can.userId }, [
      point(north(10), plus(at, '-30m')),
      point(north(20), plus(at, '30m')),
      point(north(30), plus(at, '2h')),
    ]);
    const trail = await ctx.positions.trail(await ayse.me(), await can.me(), plus(at, '-1h'), plus(at, '4h'));
    expect(trail.map(({ lat }) => lat)).toEqual([north(20).lat, north(30).lat]);
    expect(await ctx.emergencies.since(await ayse.me(), sosId)).toEqual(at);
  });

  test('is reported by the device it was started on, also when that is not the main one', async () => {
    const { ayse, can } = await home();
    const tablet = await kit.user('Can', { email: can.email, kind: 'tablet' });
    kit.clear();
    await start(can, 'sos');
    const types = (who: { phone: TestMember['phone'] }) => who.phone.received.map((push) => push.type);
    expect(types(can)).toContain('live.start');

    // The phone is broken, so the person goes on with the tablet.
    const { sosId } = (await ctx.emergencies.running(can.userId)) ?? {};
    kit.clear();
    const again = await start(can, 'sos', { deviceId: tablet.phone.deviceId });
    expect(again.news).toBe('again');
    expect(types(tablet)).toContain('live.start');
    expect(types(can)).toContain('live.end');
    await tablet.phone.at(north(5));
    await clock.advance('1s');
    await can.phone.at(north(900));
    expect(await whereIs(ayse, can)).toMatchObject(north(5));

    // The answer to the first call was lost, so the phone sends it once more. That is not a new press.
    kit.clear();
    expect(await start(can, 'sos', { sosId })).toMatchObject({ sosId, news: 'again' });
    expect(types(can)).not.toContain('live.start');
    await tablet.phone.at(north(6));
    expect(await whereIs(ayse, can)).toMatchObject(north(6));
  });

  test('is also for somebody who joins while it runs, from then on', async () => {
    const { ayse, can } = await home();
    const { sosId } = await start(can, 'sos', { point: point(north(1)) });
    await clock.advance('5m');
    const elif = await kit.user('Elif');
    const { join } = await import('../modules/families/membership.ts');
    const { familyId } = ayse;
    const joining = {
      familyId,
      userId: elif.id,
      displayName: 'Elif',
      role: 'caregiver',
      mode: 'off',
    } as const;
    const me = await join(ctx, joining);
    await kit.settle();

    expect(await ctx.emergencies.since(me, sosId)).toEqual(clock.now());
    expect(told(await ctx.emergencies.viewers(sosId))).toEqual([['Ayşe', 'Elif', 'Mehmet', 'Zeynep']]);
    await clock.advance('1s');
    await can.phone.at(north(2));
    const [seen] = (await ctx.positions.current(me, [await can.me()])).items;
    expect(seen?.point).toMatchObject(north(2));
    const trail = await ctx.positions.trail(me, await can.me(), plus(clock.now(), '-1h'), clock.now());
    expect(trail).toEqual([]);
  });

  test('two people of one family press it in the same second', async () => {
    const { ayse, mehmet, zeynep, can } = await home();
    for (let round = 0; round < 5; round += 1) {
      const all = await Promise.all([ayse, mehmet, zeynep, can].map((one) => start(one, 'sos')));
      expect(all.map(({ news }) => news)).toEqual(['started', 'started', 'started', 'started']);
      await Promise.all(all.map(({ sosId }) => end(sosId)));
    }
  });

  test('the same phone reports it over both ways at once', async () => {
    const { can } = await home();
    const sosId = randomUUID();
    const both = await Promise.all([start(can, 'sos', { sosId }), start(can, 'sos', { sosId })]);
    expect(both.map(({ news }) => news).toSorted()).toEqual(['again', 'started']);
  });

  test('that ends in one family goes on in the other', async () => {
    const { ayse, nermin } = await kit.family({ members: { ayse: 'owner', nermin: 'elder' } });
    const other = await kit.family({
      name: 'Kaya',
      members: { kemal: 'owner', mother: { role: 'elder', user: nermin.user } },
    });
    const { sosId } = await start(nermin, 'sos');
    await end(sosId, nermin.familyId);
    expect(await stateOf(ayse, nermin)).toMatchObject({ state: 'ok' });
    expect(await stateOf(other.kemal, other.mother)).toMatchObject({ state: 'sos' });
    expect(await ctx.emergencies.running(nermin.userId)).toMatchObject({ sosId });
    await end(sosId);
    expect(await ctx.emergencies.running(nermin.userId)).toBeNull();
  });
});

describe('leaving does not end it', () => {
  const remove = async (who: TestMember) => {
    await ctx.db.update(members).set({ status: 'left' }).where(eq(members.id, who.id));
    await ctx.shares.forget(who.id);
    await kit.settle();
  };

  test('for the person in danger', async () => {
    const { ayse, can } = await home();
    const { sosId } = await start(can, 'sos', { point: point(north(1)) });
    const person = await can.me();
    await remove(can);

    await clock.advance('1m');
    await can.phone.at(north(2));
    const { items } = await ctx.positions.current(await ayse.me(), [person]);
    expect(items[0]?.point).toMatchObject(north(2));
    const families = await ctx.emergencies.viewers(sosId);
    expect(told(families)).toEqual([['Ayşe', 'Mehmet', 'Zeynep']]);
    expect(families[0]?.person).toMatchObject({ displayName: 'Can', hasLeft: true });
    expect(await start(can, 'sos', { sosId })).toMatchObject({ news: 'again' });

    await end(sosId);
    await clock.advance('1m');
    await can.phone.at(north(3));
    const after = await ctx.positions.current(await ayse.me(), [person]);
    expect(after.items).toEqual([]);
  });

  test('for whoever got it: they keep it until it is over', async () => {
    const { mehmet, can } = await home();
    const { sosId } = await start(can, 'sos', { point: point(north(1)) });
    const viewer = await mehmet.me();
    await remove(mehmet);
    const gone = { ...viewer, hasLeft: true };

    await clock.advance('1m');
    await can.phone.at(north(2));
    expect(await ctx.emergencies.since(gone, sosId)).toBeInstanceOf(Date);
    expect(told(await ctx.emergencies.viewers(sosId))).toEqual([['Ayşe', 'Mehmet', 'Zeynep']]);
    const seen = await ctx.positions.current(gone, [await can.me()]);
    expect(seen.items[0]?.point).toMatchObject(north(2));

    await end(sosId);
    expect(await ctx.emergencies.since(gone, sosId)).toBeNull();
    expect(told(await ctx.emergencies.viewers(sosId))).toEqual([['Ayşe', 'Zeynep']]);
    await clock.advance('1m');
    await can.phone.at(north(3));
    expect((await ctx.positions.current(gone, [await can.me()])).items).toEqual([]);
  });
});

/** Everything the viewer can find out about the person, with names instead of ids. */
async function everythingAbout(viewer: TestMember, person: TestMember, since: Date) {
  const me = await viewer.me();
  const subject = await person.me();
  const device = {
    id: viewer.phone.deviceId,
    userId: viewer.userId,
    lang: 'tr',
    timezone: 'Europe/Istanbul',
  } as const;
  const { summary, version } = await ctx.deviceConfig.build(device);
  const found = {
    state: (await ctx.presence.of(me, [subject])).get(subject.id),
    protection: await ctx.presence.protection(me, subject),
    position: await ctx.positions.current(me, [subject]),
    trail: await ctx.positions.trail(me, subject, since, plus(clock.now(), '1m')),
    summary: { ...summary, updatedAt: null },
    version,
    pushes: viewer.phone.received.map(({ type, data }) => ({ type, data })),
    events: viewer.screen.events.map(({ type, at, data }) => ({ type, at, data })),
  };
  viewer.phone.received.length = 0;
  viewer.screen.events.length = 0;
  return found;
}

describe('a silent SOS', () => {
  test('looks to whoever is left out exactly like a phone that lost its connection', async () => {
    // Two families in which the same things happen: in one Can calls for help, in the other his battery comes loose.
    const family = () =>
      kit.family({
        members: { ayse: 'owner', mehmet: 'admin', elif: 'adult', can: 'child' },
      });
    const [sos, lost] = [await family(), await family()];
    const both = [sos, lost];
    const names = both.flatMap((one) =>
      Object.entries(one).flatMap(([name, { id, userId, familyId }]) => [
        [id, name],
        [userId, name],
        [familyId, 'family'],
      ]),
    );
    const plain = (value: unknown) => {
      let text = JSON.stringify(value);
      for (const [id = '', name = ''] of names) text = text.replaceAll(id, name);
      return JSON.parse(text);
    };
    const events: Record<'sos' | 'lost', unknown[]> = { sos: [], lost: [] };
    for (const event of ['device.unreachable', 'device.back'] as const) {
      ctx.bus.on(event, ({ userId, seenBy }) => {
        const which = userId === sos.can.userId ? 'sos' : userId === lost.can.userId ? 'lost' : null;
        if (!which) return;
        const { mehmet, elif } = which === 'sos' ? sos : lost;
        const seen = [mehmet, elif].map(({ id }) => seenBy === null || seenBy.includes(id));
        if (seen.some(Boolean)) events[which].push([event, clock.now().toISOString(), ...seen]);
      });
    }

    // Everybody has their own grid for approximate positions, which would be the one difference.
    await ctx.db
      .update(users)
      .set({ gridSecret: 'the same' })
      .where(
        inArray(
          users.id,
          both.map((one) => one.can.userId),
        ),
      );

    // Mehmet, an admin, may see where Can is, Elif only roughly.
    const begin = clock.now();
    // So that all phones are pinged at the same moments.
    for (const { phone } of both.flatMap((one) => Object.values(one))) {
      await phone.offline();
      await phone.online();
      await phone.beat();
    }
    for (const { can, elif } of both) await can.share([elif], { mode: 'approximate' });
    const beat = { battery: { pct: 80, charging: false }, protection: { location: 'ok', sound: 'missing' } };
    for (const { can } of both) {
      await can.phone.at(north(0));
      await can.phone.beat(beat);
    }
    await meant(sos.can, [sos.ayse]);
    const compare = async () => {
      for (const name of ['mehmet', 'elif'] as const) {
        const [inSos, inLost] = await Promise.all(
          both.map((one) => everythingAbout(one[name], one.can, begin).then(plain)),
        );
        expect(inSos).toEqual(inLost);
      }
    };
    await compare();

    const { sosId } = await start(sos.can, 'silent', { point: point(north(40)) });
    await lost.can.phone.offline();
    await compare();

    // Can runs away with his phone, whose battery gets low, while the other phone says nothing more.
    for (let i = 1; i <= 24; i += 1) {
      await clock.advance('5m');
      await sos.can.phone.at(north(i * 300), { motion: 'walking' });
      await sos.can.phone.beat({ battery: { pct: 64 - 2 * i, charging: false }, ringer: 'silent' });
      await compare();
    }
    expect(events.sos).toEqual([['device.unreachable', expect.any(String), true, true]]);
    expect(await whereIs(sos.ayse, sos.can)).toMatchObject(north(24 * 300));
    expect(await stateOf(sos.ayse, sos.can)).toMatchObject({ state: 'sos', battery: { pct: 16 } });

    // Both phones are there again.
    await clock.advance('1m');
    await sos.can.phone.beat(beat);
    await end(sosId);
    await lost.can.phone.online();
    await lost.can.phone.beat(beat);
    await sos.can.phone.beat(beat);
    for (const { can } of both) await can.phone.at(north(9000));
    await compare();
    expect(events.sos).toEqual(events.lost);
    expect(events.sos).toHaveLength(2);

    // Points that were waiting on the phone all the time.
    const device = { id: sos.can.phone.deviceId, userId: sos.can.userId };
    await ctx.positions.record(device, [point(north(77), plus(begin, '30m'))]);
    await clock.advance('1h');
    for (const { can } of both) await can.phone.beat(beat);
    await compare();
  });

  test('is not even mentioned to the person', async () => {
    const { ayse, can } = await home();
    const { sosId } = await start(can, 'silent');
    expect(await ctx.emergencies.known(await can.me(), [await can.me()])).toEqual(new Map());
    expect(await stateOf(can, can)).toMatchObject({ state: 'ok' });
    expect((await ctx.emergencies.known(await ayse.me(), [await can.me()])).get(can.id)).toMatchObject({
      sosId,
      kind: 'silent',
    });
    expect(kit.events(can, 'presence.changed')).toEqual([]);
  });

  test('refuses sirens and questions of those left out as if nobody could be reached', async () => {
    const { ayse, mehmet, can } = await home();
    await meant(can, [ayse]);
    const ask = async (asker: TestMember) => ctx.emergencies.refusal(await asker.me(), await can.me());
    expect(await ask(mehmet)).toBeNull();
    const { sosId } = await start(can, 'silent');
    expect(await ask(mehmet)).toBe('unreachable');
    expect(await ask(ayse)).toBe('not_allowed');
    expect(await ctx.emergencies.cutOffSince(await mehmet.me(), await can.me())).toEqual(clock.now());
    expect(await ctx.emergencies.cutOffSince(await ayse.me(), await can.me())).toBeNull();
    await end(sosId);
    expect(await ask(mehmet)).toBeNull();
    expect(await ctx.emergencies.cutOffSince(await mehmet.me(), await can.me())).toBeNull();
  });

  test('counts for the person: whoever is left out in one family hears of it through no other', async () => {
    const { ayse, mehmet, can } = await home();
    const other = await kit.family({
      name: 'Kaya',
      members: {
        kemal: 'owner',
        can: { role: 'child', user: can.user },
        uncle: { role: 'adult', user: mehmet.user },
      },
    });
    await meant(can, [ayse]);
    const { sosId, families } = await start(can, 'silent');
    expect(told(families)).toEqual([['Ayşe'], ['Kemal']]);
    expect(await ctx.emergencies.since(await other.uncle.me(), sosId)).toBeNull();
    expect(await stateOf(other.uncle, other.can)).toMatchObject({ state: 'ok' });
    const cutOff = await ctx.emergencies.cutOff(can.userId);
    expect(cutOff.has(mehmet.id) && cutOff.has(other.uncle.id)).toBe(true);
    expect(cutOff.has(other.kemal.id) || cutOff.has(ayse.id)).toBe(false);
  });

  test('news about the person does not reach whoever is left out, neither on the phone nor in the feed', async () => {
    const { ayse, mehmet, can } = await home();
    await meant(can, [ayse]);
    await start(can, 'silent');
    kit.clear();
    const { familyId } = can;
    const news = async (title: string, more: { evenFrozen?: boolean } = {}) => {
      const to = [ayse.id, mehmet.id];
      const note = { type: 'test.note', channel: 'family', body: '', tag: title, data: {} } as const;
      await ctx.notify({ ...note, familyId, to, about: can.id, title, ...more });
      const data = { title };
      await ctx.feed.add({
        type: 'test.entry',
        familyId,
        subjectId: can.id,
        data,
        visibleTo: to,
        ...more,
      });
    };
    await news('Can is at school');
    await news('Can cannot be reached', { evenFrozen: true });
    await kit.settle();
    const heardBy = (who: TestMember) => {
      const added = kit.events(who, 'feed.added') as { data: { entry: { data: { title: string } } } }[];
      return {
        pushes: kit.pushes(who).map((push) => push.title),
        entries: added.map(({ data }) => data.entry.data.title),
      };
    };
    const both = ['Can is at school', 'Can cannot be reached'];
    expect(heardBy(ayse)).toEqual({ pushes: both, entries: both });
    const one = ['Can cannot be reached'];
    expect(heardBy(mehmet)).toEqual({ pushes: one, entries: one });
  });

  test('says when it is over to whom something may be told again, and since when they heard nothing', async () => {
    const { ayse, mehmet, can } = await home();
    const over: unknown[] = [];
    ctx.bus.on('silence.over', (silence) => {
      if (silence.userId === can.userId) over.push(silence);
    });
    await can.phone.beat();
    const lastWord = clock.now();
    await clock.advance('3m');
    const [first, person] = [await mehmet.me(), await can.me()];
    const known = async (at: Date) => ctx.emergencies.knownFrom(first, person, at);

    // Nobody is left out: nothing has been kept from anybody.
    await end((await start(can, 'silent')).sosId);
    expect(over).toEqual([]);
    expect(await ctx.live.current(can.userId)).toBeNull();

    await meant(can, [ayse]);
    await can.phone.beat();
    await clock.advance('3m');
    const { sosId } = await start(can, 'silent');
    await clock.advance('10m');
    const during = clock.now();
    expect(await known(lastWord)).toEqual(lastWord);
    expect(await known(during)).toBeNull();
    expect(await ctx.emergencies.knownFrom(await ayse.me(), person, during)).toEqual(during);
    expect(await ctx.emergencies.knownFrom(person, person, during)).toEqual(during);
    await end(sosId);
    const at = clock.now();
    expect(await known(during)).toEqual(at);
    expect(over).toHaveLength(1);
    expect(over[0]).toMatchObject({ at, from: expect.any(Date) });
    expect(new Set((over[0] as { memberIds: string[] }).memberIds)).toContain(mehmet.id);
    expect((over[0] as { memberIds: string[] }).memberIds).not.toContain(ayse.id);
    // Until it speaks the map shows them the place from before, and what is told now would not fit to it.
    expect(await ctx.live.current(can.userId)).toEqual({ until: plus(at, '60s'), intervalSec: 10 });

    // Made loud it is news for them at that moment, and its end is not another one.
    await clock.advance('1m');
    const again = await start(can, 'silent');
    await clock.advance('1m');
    await start(can, 'sos', { sosId: again.sosId });
    expect(over).toHaveLength(2);
    await end(again.sosId);
    expect(over).toHaveLength(2);
  });

  test('keeps the phones of the person quiet until it is over', async () => {
    const { ayse, can } = await home();
    const tablet = await kit.user('Can', { email: can.email, kind: 'tablet' });
    kit.clear();
    const write = (title: string) =>
      ctx.notify({
        type: 'test.note',
        familyId: can.familyId,
        to: [can.id],
        priority: 'critical',
        channel: 'siren',
        title,
        body: '',
        tag: title,
        data: {},
      });
    await meant(can, [ayse]);
    const { sosId } = await start(can, 'silent');
    await write('one');
    await kit.settle();
    await can.phone.offline();
    await write('two');
    await can.phone.online();
    await ctx.link.withdraw([can.id], 'one');
    await kit.settle();
    for (const { phone } of [can, tablet]) {
      expect(phone.received.filter((push) => push.notify)).toEqual([]);
      expect((await phone.beat()).envelopes.filter((one: { notify: unknown }) => one.notify)).toEqual([]);
    }
    expect(can.phone.received.map((push) => push.type)).toContain('live.start');
    expect(kit.pushes(tablet)).toEqual([]);

    await end(sosId);
    for (const { phone } of [can, tablet]) {
      expect(phone.received.filter((push) => push.notify).map((push) => push.title)).toEqual(['two']);
    }
  });

  test('made loud it begins at that moment for whoever was left out', async () => {
    const { ayse, mehmet, can } = await home();
    await meant(can, [ayse]);
    const at = clock.now();
    const { sosId } = await start(can, 'silent', { point: point(north(1)) });
    await clock.advance('10m');
    await can.phone.at(north(2));
    await clock.advance('10m');

    // An impact alone does not decide it.
    expect(await start(can, 'crash')).toMatchObject({ news: 'again' });
    expect(await ctx.emergencies.since(await mehmet.me(), sosId)).toBeNull();
    const loud = await start(can, 'sos');
    expect(loud).toMatchObject({ sosId, news: 'loud' });
    expect(told(loud.families)).toEqual([['Ayşe', 'Mehmet', 'Zeynep']]);

    const known = (await ctx.emergencies.known(await mehmet.me(), [await can.me()])).get(can.id);
    expect(known).toEqual({ sosId, kind: 'sos', startedAt: clock.now() });
    expect(await ctx.emergencies.since(await ayse.me(), sosId)).toEqual(at);
    await clock.advance('1s');
    await can.phone.at(north(3));
    const trail = async (viewer: TestMember) =>
      (await ctx.positions.trail(await viewer.me(), await can.me(), at, plus(clock.now(), '1s'))).map(
        ({ lat }) => lat,
      );
    expect(await trail(mehmet)).toEqual([north(3).lat]);
    expect(await trail(ayse)).toEqual([1, 2, 3].map((metres) => north(metres).lat));
    expect(await ctx.access.locationView(await mehmet.me(), await can.me(), plus(at, '5m'))).toBe('none');
    expect(await ctx.access.locationView(await mehmet.me(), await can.me())).toBe('precise');
  });

  test('of somebody who had stopped the protection: they stay stopped for whoever is left out', async () => {
    const { ayse, mehmet, can } = await home();
    await can.phone.post('/pause', { at: clock.now(), paused: true });
    expect(await stateOf(mehmet, can)).toMatchObject({ state: 'paused' });
    expect(await ctx.link.reachable(can.userId)).toMatchObject({ now: false });
    await meant(can, [ayse]);
    const { sosId } = await start(can, 'silent', { point: point(north(1)) });
    await clock.advance('2h');
    await can.phone.at(north(2));
    expect(await stateOf(mehmet, can)).toMatchObject({ state: 'paused' });
    expect(await stateOf(ayse, can)).toMatchObject({ state: 'sos' });
    expect(await whereIs(ayse, can)).toMatchObject(north(2));
    expect(await ctx.link.reachable(can.userId)).toMatchObject({ now: true });

    await end(sosId);
    for (const viewer of [ayse, mehmet])
      expect(await stateOf(viewer, can)).toMatchObject({ state: 'paused' });
    expect(await ctx.link.reachable(can.userId)).toMatchObject({ now: false });
  });

  test('somebody who joins meanwhile is left out', async () => {
    const { ayse, can } = await home();
    const { sosId } = await start(can, 'silent');
    const { join } = await import('../modules/families/membership.ts');
    const elif = await kit.user('Elif');
    const { familyId } = ayse;
    const me = await join(ctx, {
      familyId,
      userId: elif.id,
      displayName: 'Elif',
      role: 'adult',
      mode: 'off',
    });
    expect(await ctx.emergencies.since(me, sosId)).toBeNull();
    expect((await ctx.emergencies.cutOff(can.userId)).has(me.id)).toBe(true);
    await can.phone.at(north(1));
    expect((await ctx.positions.current(me, [await can.me()])).items).toEqual([]);
  });
});

describe('close by', () => {
  const quiet = async (who: TestMember, kind: NewSos['kind'] = 'silent') => {
    const { sosId } = await start(who, kind, { point: point(north(0)) });
    const [family] = await ctx.emergencies.viewers(sosId);
    await end(sosId);
    return family?.receivers.filter((one) => one.quiet).map((one) => one.member.displayName);
  };

  test('whoever is there gets a silent one without a sound, as long as their phone is heard from', async () => {
    const { ayse, mehmet, zeynep, can } = await home();
    await ayse.phone.at(north(150));
    await mehmet.phone.at(north(400));
    // Zeynep's phone lies on the table: it says that it is there, but no position any more. Of Mehmet we know it is far.
    await zeynep.phone.at(north(20));
    for (let i = 0; i < 20; i += 1) {
      await clock.advance('15m');
      await zeynep.phone.beat();
      await mehmet.phone.beat();
    }
    await ayse.phone.at(north(150));
    expect(await quiet(can)).toEqual(['Ayşe', 'Zeynep']);
    expect(await quiet(can, 'sos')).toEqual([]);

    await zeynep.phone.offline();
    await ayse.phone.offline();
    await clock.advance('31m');
    expect(await quiet(can)).toEqual([]);
  });

  test('is judged anew at every alert', async () => {
    const { ayse, can } = await home();
    await ayse.phone.at(north(5000));
    const { sosId, families } = await start(can, 'silent', { point: point(north(0)) });
    const isQuiet = (found: typeof families) =>
      found[0]?.receivers.find(({ member }) => member.id === ayse.id)?.quiet;
    expect(isQuiet(families)).toBe(false);
    await clock.advance('1m');
    await ayse.phone.at(north(100));
    expect(isQuiet(await ctx.emergencies.viewers(sosId))).toBe(true);
  });
});

describe('the choice', () => {
  let position = 0;
  const contact = async (who: TestMember, name: string, phone: string) => {
    position += 1;
    const [row] = await ctx.db
      .insert(emergencyContacts)
      .values({ memberId: who.id, name, phone, relation: null, position })
      .returning();
    if (!row) throw new Error('no contact');
    return row.id;
  };

  test('is the whole family and all contacts until the person says otherwise', async () => {
    const { ayse, can } = await home();
    expect(await ctx.emergencies.choice(await can.me())).toEqual({ to: 'family', contacts: 'all', gone: [] });
    const elif = await contact(can, 'Elif', '+90 555 000 00 09');
    await ctx.emergencies.choose(await can.me(), { to: [ayse.id, can.id, ayse.id], contacts: [elif] });
    expect(await ctx.emergencies.choice(await can.me())).toEqual({
      to: [ayse.id],
      contacts: [elif],
      gone: [],
    });
  });

  test('cannot be nobody, and knows only people of the family and contacts of one’s own', async () => {
    const { ayse, can } = await home();
    const stranger = (await home()).ayse;
    const theirs = await contact(ayse, 'Kemal', '+90 555 000 00 08');
    const choose = async (to: string[], contacts: 'all' | string[]) =>
      ctx.emergencies.choose(await can.me(), { to, contacts });
    await expect(choose([], 'all')).rejects.toMatchObject({ code: 'invalid_request' });
    await expect(choose([stranger.id], 'all')).rejects.toMatchObject({ code: 'not_found' });
    await expect(choose([ayse.id], [theirs])).rejects.toMatchObject({ code: 'not_found' });
    await contact(can, 'Elif', '+90 555 000 00 09');
    await choose([], 'all');
  });

  test('decides who gets an SMS, and every number gets it once', async () => {
    const { ayse, mehmet, zeynep, can } = await home();
    await contact(can, 'Elif', '+90 555 000 00 09');
    // The same phone as Mehmet's, typed in another way: he must not hear of it like that.
    await contact(can, 'Work', '+90 0555 000 00 02');
    await contact(can, 'Mum', '+90 555 000 00 01');
    const names = async (list: 'all' | 'silent') =>
      (await ctx.emergencies.smsRecipients(can.userId))[list].map(({ name }) => name);
    expect(await names('all')).toEqual(['Ayşe', 'Mehmet', 'Zeynep', 'Elif', 'Work']);
    expect(await names('silent')).toEqual(await names('all'));

    await meant(can, [ayse, zeynep]);
    expect(await names('all')).toEqual(['Ayşe', 'Mehmet', 'Zeynep', 'Elif', 'Work']);
    expect(await names('silent')).toEqual(['Ayşe', 'Zeynep', 'Elif']);

    // Somebody who was chosen is removed: their number stays, and the person can read it on the page of the choice.
    await ctx.db.update(members).set({ status: 'left' }).where(eq(members.id, zeynep.id));
    expect(await names('silent')).toEqual(['Ayşe', 'Zeynep', 'Elif']);
    expect(await ctx.emergencies.choice(await can.me())).toEqual({
      to: [ayse.id],
      contacts: 'all',
      gone: [{ id: zeynep.id, name: 'Zeynep' }],
    });
    expect((await ctx.emergencies.smsRecipients(mehmet.userId)).silent).toHaveLength(2);
  });
});

test('somebody without a family starts one that nobody gets', async () => {
  const kemal: TestUser = await kit.user('Kemal');
  const { sosId, news, families } = await ctx.emergencies.start({
    sosId: randomUUID(),
    userId: kemal.id,
    deviceId: kemal.phone.deviceId,
    kind: 'sos',
    at: clock.now(),
    point: null,
  });
  expect({ news, families }).toEqual({ news: 'started', families: [] });
  expect(await ctx.emergencies.viewers(sosId)).toEqual([]);
  await ctx.emergencies.end(sosId);
});
