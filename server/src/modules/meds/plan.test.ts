import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { users } from '../../db/schema/index.ts';
import type { Json, TestMember } from '../../testing/kit.ts';
import { createStories, states } from './story.ts';

const { kit, day, at, agree, family, home, add, doses, answer, ringing } = await createStories();

describe('another time zone', () => {
  const travel = async (person: TestMember, timezone: string) => {
    await kit.ctx.db.update(users).set({ timezone }).where(eq(users.id, person.userId));
    await kit.ctx.bus.emit('person.timezone', { userId: person.userId, timezone });
    await kit.settle();
  };
  const table = (all: Json[]) => all.map((dose) => [dose.time, dose.state, dose.dueAt]);

  // The first story of the file, because the calendar matters here: it is 1 March 2027.
  test('summer time: the reminders of the phone already know', async () => {
    const { john } = await family({
      members: { john: { role: 'owner', lang: 'en', timezone: 'Europe/Berlin' } },
    });
    await agree(john);
    await add(john, john, { times: ['09:00'] });
    await john.phone.offline();
    await kit.clock.to('2027-03-26T12:00:00Z');
    const { reminders } = await john.phone.get('/config');
    expect(reminders.slice(0, 4).map((one: Json) => one.at)).toEqual([
      // Nobody has answered this one yet.
      '2027-03-26T08:00:00.000Z',
      '2027-03-27T08:00:00.000Z',
      '2027-03-28T07:00:00.000Z',
      '2027-03-29T07:00:00.000Z',
    ]);
  });

  test('to the west: nine is when it is nine there, and nothing comes twice', async () => {
    const { nermin } = await home();
    await add(nermin, nermin, { times: ['13:00', '21:00'] });
    await kit.clock.to(at('13:05'));
    const [dose] = await doses(nermin);
    await answer(nermin, dose, 'taken');

    // Seven hours behind Istanbul in summer.
    await travel(nermin, 'America/New_York');
    expect(table(await doses(nermin))).toEqual([
      ['13:00', 'taken', at('13:00').toISOString()],
      ['21:00', 'upcoming', at('04:00', 1).toISOString()],
    ]);
    const { reminders } = await nermin.phone.get('/config');
    expect(reminders[0].at).toBe(at('04:00', 1).toISOString());
  });

  test('to the east: of what was jumped over only the last is due now', async () => {
    const { nermin } = await home();
    await add(nermin, nermin, { times: ['13:00', '15:00', '23:00'] });
    kit.clear();
    // Noon in Istanbul is six in the evening in Tokyo.
    await travel(nermin, 'Asia/Tokyo');
    expect(table(await doses(nermin))).toEqual([
      ['13:00', 'skipped', at('07:00').toISOString()],
      ['15:00', 'due', at('12:00').toISOString()],
      ['23:00', 'upcoming', at('17:00').toISOString()],
    ]);
    expect(nermin.phone.received).toMatchObject([{ type: 'config.changed' }]);
    expect(kit.events(nermin, 'med.changed')).toHaveLength(1);
  });

  test('home from Phoenix: no second tablet two hours after the one on the plane', async () => {
    const { ayse, nermin } = await home();
    await add(nermin, nermin, { times: ['09:00', '21:00'] });
    await travel(nermin, 'America/Phoenix');
    // On the plane, without internet: nine in the evening in Phoenix is seven in the morning at home.
    await nermin.phone.offline();
    const tablet = (await nermin.phone.get('/config')).reminders.find(
      (one: Json) => one.at === at('07:00', 1).toISOString(),
    );
    await kit.clock.to(at('09:20', 1));
    kit.clear();
    await travel(nermin, 'Europe/Istanbul');
    const both = () => doses(nermin, nermin, day(), day(1));
    expect((await both()).map((dose) => [dose.time, dose.state, dose.at, dose.by])).toEqual([
      ['21:00', 'missed', null, null],
      // Nobody has answered it, the journey has taken it out of the day.
      ['09:00', 'skipped', null, null],
      ['21:00', 'upcoming', null, null],
    ]);
    // Whoever slept through it on the plane is still asked for that one, and for nothing else.
    const { reminders } = await nermin.phone.get('/config');
    expect(reminders.slice(0, 2).map((one: Json) => one.at)).toEqual([
      at('07:00', 1).toISOString(),
      at('21:00', 1).toISOString(),
    ]);
    expect(reminders[0].expiresAt).toBe(at('19:00', 1).toISOString());

    // And the answer from the plane arrives with its own time.
    await nermin.phone.post('/actions', { token: tablet.actions[0].token, at: at('07:02', 1) });
    await kit.clock.to(at('12:00', 1));
    expect(states(await both())).toEqual(['21:00 taken', '09:00 skipped', '21:00 upcoming']);
    expect(kit.pushes(ayse).map((push) => push.title)).toEqual(['Nermin ilacını zamanında almış']);
  });

  test('a phone that was wrong about the clock for ten minutes loses no dose', async () => {
    const { nermin } = await home();
    await add(nermin, nermin, { times: ['09:00', '13:00', '17:00', '21:00'] });
    await kit.clock.to(at('13:02'));
    const [first] = await doses(nermin);
    await answer(nermin, first, 'taken');
    const before = table(await doses(nermin));
    // In Tokyo it is seven in the evening. Both that are left of the day would come too soon after this one.
    await travel(nermin, 'Asia/Tokyo');
    expect(states(await doses(nermin))).toEqual(['17:00 skipped', '13:00 taken', '21:00 skipped']);
    await kit.clock.advance('10m');
    await travel(nermin, 'Europe/Istanbul');
    expect(table(await doses(nermin))).toEqual(before);
  });

  test('without dates everybody reads the last week and the next, on the calendar of the person', async () => {
    const { ayse, nermin } = await home();
    await add(nermin, nermin);
    await kit.clock.advance('8d');
    const days = async () => (await ayse.get('/doses')).items.map((dose: Json) => dose.day);
    const fortnight = (from: number) => Array.from({ length: 14 }, (_, i) => day(from + i));
    expect(await days()).toEqual(fortnight(2));

    // Noon in Istanbul is still the evening before in Honolulu.
    await travel(nermin, 'Pacific/Honolulu');
    expect(await days()).toEqual(fortnight(1));
  });
});

describe('a changed plan', () => {
  test('touches the future only', async () => {
    const { nermin } = await home();
    const med = await add(nermin, nermin, { times: ['12:30', '20:00'] });
    await kit.clock.to(at('12:40'));
    const [dose] = await doses(nermin);
    await answer(nermin, dose, 'taken');

    await nermin.patch(`/meds/${med.id}`, { times: ['14:00', '21:00'] });
    expect(states(await doses(nermin))).toEqual(['12:30 taken', '21:00 upcoming']);
    expect(states(await doses(nermin, nermin, day(1)))).toEqual(['14:00 upcoming', '21:00 upcoming']);

    // The coming days are written once, not again with every round of the clock.
    await kit.clock.advance('1d');
    expect(states(await doses(nermin))).toEqual(['12:30 taken', '21:00 missed']);
    const nextDay = ['14:00 upcoming', '21:00 upcoming'];
    expect(states(await doses(nermin, nermin, day(1), day(2)))).toEqual([...nextDay, ...nextDay]);
  });

  test('moves the reminder of today with it', async () => {
    const { nermin } = await home();
    const med = await add(nermin, nermin);
    await nermin.patch(`/meds/${med.id}`, { times: ['15:00'] });
    await expect(ringing(nermin, '13:00')).rejects.toThrow('Nothing rings');
    expect((await ringing(nermin, '15:00')).reminder.title).toBe('Tansiyon ilacı');
  });

  test('that is stopped asks for nothing more, and goes on when it is started again', async () => {
    const { ayse, nermin } = await home();
    const med = await add(nermin, nermin, { times: ['12:30', '20:00'] });
    await kit.clock.to(at('12:40'));
    await nermin.patch(`/meds/${med.id}`, { active: false });
    await kit.clock.to(at('21:00'));
    expect(await doses(nermin)).toEqual([]);
    expect((await nermin.phone.get('/config')).reminders).toEqual([]);
    expect(kit.pushes(ayse)).toEqual([]);

    await kit.clock.to(at('09:00', 1));
    await nermin.patch(`/meds/${med.id}`, { active: true });
    expect(states(await doses(nermin, nermin, day(1)))).toEqual(['12:30 upcoming', '20:00 upcoming']);
  });

  test('deleted: what was taken stays, with its name', async () => {
    const { ayse, nermin } = await home();
    const med = await add(nermin, nermin, { times: ['12:30', '20:00'] });
    await kit.clock.to(at('12:35'));
    const [dose] = await doses(nermin);
    await answer(nermin, dose, 'taken');
    await nermin.delete(`/meds/${med.id}`);
    expect((await nermin.get('/meds')).items).toEqual([]);
    expect(await doses(nermin)).toMatchObject([{ name: 'Tansiyon ilacı', state: 'taken' }]);
    await kit.clock.to(at('21:00'));
    expect(kit.pushes(ayse)).toEqual([]);
    await nermin.patch(`/meds/${med.id}`, { name: 'Yeni' }).fails('not_found');
  });

  test('has to make sense', async () => {
    const { nermin } = await home();
    const med = await add(nermin, nermin, { times: ['21:00', '09:00', '21:00'] });
    expect(med.times).toEqual(['09:00', '21:00']);
    const problem = await nermin.patch(`/meds/${med.id}`, { endDate: day(-1) }).fails('invalid_request');
    expect(problem.message).toBe('Son gün, ilk günden önce olamaz.');
    await add(nermin, nermin, { times: [] }).fails('invalid_request');
    await add(nermin, nermin, { days: { kind: 'weekdays', list: [8] } }).fails('invalid_request');
    await add(nermin, nermin, { name: '  ' }).fails('invalid_request');
  });

  test('added twice by the same request is one medicine', async () => {
    const { ayse, nermin } = await home();
    const id = randomUUID();
    const first = await add(nermin, nermin, { id });
    expect(await add(nermin, nermin, { id })).toEqual(first);
    expect((await nermin.get('/meds')).items).toHaveLength(1);
    expect(await doses(nermin)).toHaveLength(1);
    await add(ayse, nermin, { id }).fails('conflict');
  });
});

describe('the box', () => {
  const stockOf = async (person: TestMember) => (await person.get('/meds')).items[0].stock.left;

  test('empties with what is taken, not with what is skipped or taken back', async () => {
    const { nermin } = await home();
    await add(nermin, nermin, {
      times: ['12:30', '13:30', '14:30'],
      stock: { left: 20, perDose: 1.5 },
    });
    await kit.clock.to(at('14:35'));
    const [first, second, third] = await doses(nermin);
    await answer(nermin, first, 'taken');
    expect(await stockOf(nermin)).toBe(18.5);
    await answer(nermin, second, 'skipped');
    expect(await stockOf(nermin)).toBe(18.5);
    await answer(nermin, third, 'taken');
    expect(await stockOf(nermin)).toBe(17);
    await kit.clock.advance('1m');
    await answer(nermin, third, 'skipped');
    expect(await stockOf(nermin)).toBe(18.5);
    await answer(nermin, first, 'due');
    expect(await stockOf(nermin)).toBe(20);
  });

  test('never holds less than nothing, and gets back exactly what was taken', async () => {
    const { nermin } = await home();
    await add(nermin, nermin, { times: ['12:30'], stock: { left: 0.5, perDose: 1 } });
    await kit.clock.to(at('12:31'));
    const [dose] = await doses(nermin);
    await answer(nermin, dose, 'taken');
    expect(await stockOf(nermin)).toBe(0);
    await answer(nermin, dose, 'due');
    expect(await stockOf(nermin)).toBe(0.5);
  });

  test('is mentioned when it covers five more days, and once more at the last', async () => {
    const { ayse, nermin } = await home();
    const med = await add(nermin, nermin, { stock: { left: 7, perDose: 1 } });
    const takeOn = async (days: number) => {
      await kit.clock.to(at('13:05', days));
      const [dose] = await doses(nermin, nermin, day(days));
      await answer(nermin, dose, 'taken');
      await kit.clock.advance('5m');
    };
    await takeOn(0);
    expect(kit.pushes(nermin, 'med.low')).toEqual([]);
    await takeOn(1);
    expect(kit.pushes(nermin, 'med.low')).toMatchObject([
      {
        title: 'Tansiyon ilacı azalıyor',
        body: 'Kutu 5 gün daha yeter. Yeni kutu almayı unutma.',
        notify: { link: `/meds/${med.id}` },
      },
    ]);
    expect(kit.pushes(ayse, 'med.low')).toMatchObject([
      { title: 'Nermin: Tansiyon ilacı azalıyor', body: 'Kutu 5 gün daha yeter. Yeni kutu gerekiyor.' },
    ]);
    kit.clear();
    for (const days of [2, 3, 4]) await takeOn(days);
    expect(kit.pushes(nermin, 'med.low')).toEqual([]);
    await takeOn(5);
    expect(kit.pushes(nermin, 'med.low')).toMatchObject([
      { body: 'Kutu 1 gün daha yeter. Yeni kutu almayı unutma.' },
    ]);
    await takeOn(6);
    expect(kit.pushes(nermin, 'med.low')).toHaveLength(1);
    expect((await ayse.get('/feed')).items).toMatchObject([
      { type: 'med.low', data: { medId: med.id, daysLeft: 1 } },
      { type: 'med.low', data: { medId: med.id, daysLeft: 5 } },
    ]);
  });

  test('that is found nearly empty at night waits for the morning', async () => {
    const { nermin } = await home();
    await add(nermin, nermin, { times: ['23:00'], stock: { left: 6, perDose: 1 } });
    await kit.clock.to(at('23:01'));
    const [dose] = await doses(nermin);
    await answer(nermin, dose, 'taken');
    await kit.clock.to(at('09:59', 1));
    expect(kit.pushes(nermin, 'med.low')).toEqual([]);
    await kit.clock.to(at('10:01', 1));
    expect(kit.pushes(nermin, 'med.low')).toHaveLength(1);
  });

  test('is new: that counts once, and the next one is mentioned again', async () => {
    const { ayse, nermin } = await home();
    const med = await add(nermin, nermin, { stock: { left: 3, perDose: 1 } });
    await kit.clock.to(at('10:05', 1));
    expect(kit.pushes(nermin, 'med.low')).toHaveLength(1);

    const refill = { id: randomUUID(), add: 30 };
    const path = `/meds/${med.id}/restock`;
    expect(await ayse.post(path, refill)).toMatchObject({ stock: { left: 33, box: 30 } });
    expect(await ayse.post(path, refill)).toMatchObject({ stock: { left: 33 } });
    kit.clear();
    await kit.clock.to(at('10:05', 2));
    expect(kit.pushes(nermin, 'med.low')).toEqual([]);

    // Somebody counts, and there is less than thought.
    await nermin.patch(`/meds/${med.id}`, { stock: { left: 4, perDose: 1 } });
    await kit.clock.to(at('10:05', 3));
    expect(kit.pushes(nermin, 'med.low')).toMatchObject([{ body: expect.stringContaining('4 gün') }]);
  });

  test('that lasts to the end of the plan is enough', async () => {
    const { nermin } = await home();
    await add(nermin, nermin, { endDate: day(2), stock: { left: 3, perDose: 1 } });
    await kit.clock.advance('4d');
    expect(kit.pushes(nermin, 'med.low')).toEqual([]);
  });

  test('that nobody counts cannot be refilled', async () => {
    const { nermin } = await home();
    const med = await add(nermin, nermin);
    const problem = await nermin.post(`/meds/${med.id}/restock`, { add: 30 }).fails('conflict');
    expect(problem.message).toContain('Önce kutuda kaç tane olduğunu yaz.');
  });

  test('of several medicines is one message', async () => {
    const { nermin } = await home();
    await add(nermin, nermin, { name: 'Antibiyotik', stock: { left: 4, perDose: 1 } });
    await add(nermin, nermin, { name: 'Magnezyum', stock: { left: 3, perDose: 1 } });
    await kit.clock.to(at('10:05', 1));
    expect(kit.pushes(nermin, 'med.low')).toMatchObject([
      {
        title: 'Antibiyotik ve Magnezyum azalıyor',
        body: 'İlk kutu 3 gün daha yeter. Yeni kutu almayı unutma.',
      },
    ]);
  });
});
