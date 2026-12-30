import { eq, sql } from 'drizzle-orm';
import { beforeEach } from 'vitest';
import { addDays, localDay, momentOf, plus } from '../../core/time.ts';
import { members } from '../../db/schema/index.ts';
import { createKit, type Json, type TestMember } from '../../testing/kit.ts';

/** For the tests of this module: words for medicines, and a clock that every story starts anew. */

const HOME = 'Europe/Istanbul';
export const PILL = { name: 'Tansiyon ilacı', dose: '1 tablet', times: ['13:00'], days: { kind: 'daily' } };

export async function createStories() {
  const kit = await createKit();
  const present: TestMember[] = [];
  let today = localDay(kit.clock.now(), HOME);

  /** Days on the calendar and moments in Istanbul, counted from the day of the story. */
  const day = (days = 0) => addDays(today, days);
  const at = (time: string, days = 0) => momentOf(day(days), time, HOME);

  // Nobody is there, nothing is planned, and it is a minute to noon on the next day.
  beforeEach(async () => {
    for (const { phone, screen } of present.splice(0)) {
      await phone.offline();
      await screen.close();
    }
    await kit.ctx.db.execute(sql`truncate families, users, jobs cascade`);
    const now = kit.clock.now();
    if (now >= at('12:00')) today = addDays(localDay(now, HOME), 1);
    await kit.clock.jump(`${(plus(at('12:00'), '-1m').getTime() - now.getTime()) / 1000}s`);
  });

  const agree = async (...people: TestMember[]) => {
    for (const { user } of people) await user.put('/me/consents/health', { version: '1', given: true });
  };
  const refuse = (person: TestMember) =>
    person.user.put('/me/consents/health', { version: '1', given: false });

  const family: typeof kit.family = async (options) => {
    const people = await kit.family(options);
    for (const person of Object.values<TestMember>(people)) {
      present.push(person);
      // All phones speak at the same time and seldom, so that a week passes quickly.
      await person.phone.online({ keepaliveSec: 900 });
    }
    kit.clear();
    return people;
  };

  return {
    kit,
    day,
    at,
    agree,
    refuse,
    family,
    /** Nermin takes medicines and has agreed. Ayşe is the owner and her close contact. */
    home: async () => {
      const people = await family({ members: { ayse: 'owner', nermin: 'elder' } });
      await agree(people.nermin);
      return people;
    },
    /** The same with Elif, who cares for her, and with two who are neither close nor caring. */
    fullHouse: async () => {
      const people = await family({
        members: { ayse: 'owner', nermin: 'elder', elif: 'caregiver', mehmet: 'adult', can: 'child' },
      });
      await agree(people.nermin);
      return people;
    },
    add: (by: TestMember, person: TestMember, more: object = {}) =>
      by.post('/meds', { ...PILL, memberId: person.id, ...more }),
    doses: async (by: TestMember, person = by, from = day(), to = from): Promise<Json[]> =>
      (await by.get('/doses', { memberId: person.id, from, to })).items,
    answer: (by: TestMember, dose: Json, state: 'taken' | 'skipped' | 'due', when = kit.clock.now()) =>
      by.post(`/doses/${dose.id}`, { state, at: when }),
    /** What rings on the phone of this person at that time, with its buttons. */
    ringing: async (
      person: TestMember,
      time: string,
      days = 0,
    ): Promise<{ reminder: Json; taken: string; skip: string }> => {
      const { reminders } = await person.phone.get('/config');
      const reminder = reminders.find((one: Json) => one.at === at(time, days).toISOString());
      if (!reminder) throw new Error(`Nothing rings at ${time}`);
      const token = (id: string) => reminder.actions.find((action: Json) => action.id === id).token;
      return { reminder, taken: token('taken'), skip: token('skip') };
    },
    leave: async (person: TestMember) => {
      const { id, familyId, userId } = person;
      await kit.ctx.db
        .update(members)
        .set({ status: 'left', leftAt: kit.clock.now() })
        .where(eq(members.id, id));
      await kit.ctx.bus.emit('member.left', { familyId, memberId: id, userId });
      await kit.settle();
    },
    cleanUp: async () => {
      await kit.ctx.cleanup.start();
      await kit.settle();
    },
  };
}

/** "13:00 taken" */
export const states = (doses: Json[]) => doses.map((dose) => `${dose.time} ${dose.state}`);
