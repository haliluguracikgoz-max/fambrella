import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import type { Member } from '../../core/access.ts';
import { addDays, localDay, momentOf } from '../../core/time.ts';
import { createToday } from '../../core/today.ts';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';

const kit = await createKit();
const ISTANBUL = 'Europe/Istanbul';
const today = () => localDay(kit.clock.now(), ISTANBUL);
const at = (time: string, day = today()) => momentOf(day, time, ISTANBUL);

/** The day of a person as they would read it. */
const dayOf = async (who: TestMember) => {
  const { doses, events, tasks, myMood } = await who.get('/today');
  return {
    doses: doses.map(({ name, time }: Json) => `${time} ${name}`),
    events: events.map(({ title }: Json) => title),
    tasks: tasks.map(({ text }: Json) => text),
    mood: myMood?.level ?? null,
  };
};
const takes = async (who: TestMember, name: string, times: string[]) => {
  await who.user.put('/me/consents/health', { version: '1', given: true });
  await who.post('/meds', { memberId: who.id, name, dose: '1 tablet', times, days: { kind: 'daily' } });
};
const toDo = async (by: TestMember, text: string, more: object) => {
  const { items } = await by.get('/lists');
  await by.post(`/lists/${items.find((list: Json) => list.kind === 'tasks').id}/items`, { text, ...more });
};

describe('"Bugün"', () => {
  test('a day with nothing in it', async () => {
    const { kemal } = await kit.family({ members: { ayse: 'owner', kemal: 'adult' } });
    expect(await kemal.get('/today')).toEqual({
      day: today(),
      doses: [],
      events: [],
      tasks: [],
      trips: [],
      timers: [],
      myMood: null,
    });
  });

  test('has the doses, the tasks and the mood of whoever asks, and what the family has planned', async () => {
    const { ayse, mehmet, nermin } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', nermin: 'elder' },
    });
    const day = today();
    await takes(nermin, 'Tansiyon ilacı', ['22:00', '14:00']);
    await takes(mehmet, 'D vitamini', ['20:00']);
    await ayse.post('/events', { title: 'Diş hekimi', startsAt: at('15:30'), memberIds: [nermin.id] });
    await ayse.post('/events', { title: 'Yüzme', startsAt: at('17:00', addDays(day, 1)) });
    await toDo(ayse, 'Reçeteyi al', { assigneeId: mehmet.id, dueAt: day });
    await toDo(ayse, 'Çöpü çıkar', { dueAt: day });
    await toDo(ayse, 'Camları sil', { dueAt: addDays(day, 1) });
    await nermin.put('/mood', { day, level: 4 });

    expect(await dayOf(nermin)).toEqual({
      doses: ['14:00 Tansiyon ilacı', '22:00 Tansiyon ilacı'],
      events: ['Diş hekimi'],
      tasks: ['Çöpü çıkar'],
      mood: 4,
    });
    expect(await dayOf(mehmet)).toEqual({
      doses: ['20:00 D vitamini'],
      events: ['Diş hekimi'],
      tasks: ['Reçeteyi al', 'Çöpü çıkar'],
      mood: null,
    });
    expect(await dayOf(ayse)).toEqual({
      doses: [],
      events: ['Diş hekimi'],
      tasks: ['Çöpü çıkar'],
      mood: null,
    });
  });

  test('is the day it is where the person is', async () => {
    const { ayse, john } = await kit.family({
      members: { ayse: 'owner', john: { role: 'adult', timezone: 'Pacific/Auckland' } },
    });
    const day = today();
    const tomorrow = addDays(day, 1);
    await kit.clock.to(at('16:00'));
    for (const { user } of [ayse, john]) await user.put('/me/consents/health', { version: '1', given: true });
    await ayse.put('/mood', { day, level: 4 });
    await john.put('/mood', { day: tomorrow, level: 5 });

    expect(await ayse.get('/today')).toMatchObject({ day, myMood: { day, level: 4 } });
    expect(await john.get('/today')).toMatchObject({ day: tomorrow, myMood: { day: tomorrow, level: 5 } });
  });

  test('of another family does not exist', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const { kemal } = await kit.family({ name: 'Demir', members: { kemal: 'owner' } });
    await kemal.user.get(`/families/${ayse.familyId}/today`).fails('not_found');
  });
});

describe('a part of the day', () => {
  const Line = z.object({ title: z.string() });
  const me = {} as Member;

  test('shows only what its module has promised to show', async () => {
    const day = createToday();
    day.contribute('doses', z.array(Line), async () => [{ title: 'D vitamini', secret: 'why' }]);
    expect(await day.of(me, '2027-03-01')).toEqual({ doses: [{ title: 'D vitamini' }] });
  });

  test('that cannot be read is no empty part: nobody may think there was nothing to take', async () => {
    const day = createToday();
    day.contribute('events', z.array(Line), async () => []);
    day.contribute('doses', z.array(Line), async () => {
      throw new Error('The medicines cannot be read');
    });
    await expect(day.of(me, '2027-03-01')).rejects.toThrow('cannot be read');
  });

  test('belongs to one module', () => {
    const day = createToday();
    day.contribute('doses', z.array(Line), async () => []);
    expect(() => day.contribute('doses', z.array(Line), async () => [])).toThrow('Today already has doses');
  });
});
