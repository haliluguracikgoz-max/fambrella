import { expect, test } from 'vitest';
import { z } from 'zod';
import type { FbModule } from '../../core/ctx.ts';
import { addDays, localDay, momentOf } from '../../core/time.ts';
import { createKit } from '../../testing/kit.ts';
import { families } from '../families/index.ts';
import { mood } from '../mood/index.ts';
import { today } from './index.ts';

/** Stands in for the medicines, the calendar and the rest, which have their own tests. */
const others: FbModule = {
  name: 'others',
  register(_app, ctx) {
    const Line = z.object({ title: z.string(), day: z.string() });
    const forMe = async (memberId: string, day: string) => {
      const me = (await ctx.access.memberships(memberId))[0];
      return [{ title: `Dose of ${me?.displayName ?? 'nobody'}`, day, internal: 'never to be sent' }];
    };
    ctx.today.contribute('doses', z.array(Line), async (me, day) => {
      if (broken) throw new Error('The medicines cannot be read');
      return forMe(me.userId, day);
    });
    ctx.today.contribute('trips', z.array(Line), async () => []);
  },
};
let broken = false;

const kit = await createKit({ modules: [families, mood, today, others] });

test('a day with nothing in it', async () => {
  const { kemal } = await kit.family({ members: { ayse: 'owner', kemal: 'adult' } });
  const answer = await kemal.get('/today');
  expect(answer).toMatchObject({ events: [], tasks: [], trips: [], timers: [], myMood: null });
  expect(Object.keys(answer)).toEqual(['day', 'doses', 'events', 'tasks', 'trips', 'timers', 'myMood']);
});

test('every part is about the person who asks and about their own day', async () => {
  const { ayse, john } = await kit.family({
    members: { ayse: 'owner', john: { role: 'adult', timezone: 'Pacific/Auckland' } },
  });
  const day = localDay(kit.clock.now(), 'Europe/Istanbul');
  await kit.clock.to(momentOf(day, '16:00', 'Europe/Istanbul'));
  await ayse.put('/mood', { day, level: 4 });

  expect(await ayse.get('/today')).toMatchObject({
    day,
    doses: [{ title: 'Dose of Ayşe', day }],
    myMood: { level: 4 },
  });

  const tomorrow = addDays(day, 1);
  const his = await john.get('/today');
  expect(his).toMatchObject({ day: tomorrow, myMood: null });
  // Only what the module promised to show.
  expect(his.doses).toEqual([{ title: 'Dose of John', day: tomorrow }]);
});

test('a part that cannot be read is no empty part: nobody may think there was nothing to take', async () => {
  const { ayse } = await kit.family({ members: { ayse: 'owner' } });
  broken = true;
  await ayse.get('/today').fails('internal');
  broken = false;
  expect(kit.errors()).toMatchObject([{ message: 'a request failed' }]);
});

test('another family does not exist', async () => {
  const { ayse } = await kit.family({ members: { ayse: 'owner' } });
  const { kemal } = await kit.family({ name: 'Demir', members: { kemal: 'owner' } });
  await kemal.user.get(`/families/${ayse.familyId}/today`).fails('not_found');
});
