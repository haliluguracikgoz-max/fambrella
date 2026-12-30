import { describe, expect, test } from 'vitest';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { stories } from './testing.ts';

/**
 * A silent SOS leaves out the danger. Whatever they can read about a question has to look as if the phone had only lost
 * its connection, also to somebody who reads the raw answers of the server. So everything here happens twice under one
 * clock: in one family Nermin calls for help without a sound and leaves Kemal out, in the other her phone is off.
 */

const kit = await createKit();
const { clock } = kit;
const { ask, close, family, last, meant, newDay, safe, sos } = stories(kit);

type Name = 'ayse' | 'mehmet' | 'nermin' | 'kemal' | 'can';

async function home(closeOnes: Name[]) {
  const people = await family({
    members: { ayse: 'owner', mehmet: 'adult', nermin: 'elder', kemal: 'elder', can: 'child' },
  });
  await close(
    people.nermin,
    closeOnes.map((name) => people[name]),
  );
  await meant(people.nermin, [people.ayse, people.mehmet]);
  return people;
}
type Home = Awaited<ReturnType<typeof home>>;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

/** No phone is heard at the moment it was told, and none that is on needs longer than three seconds. */
function heard({ memberId, at, reachedAt }: Json): Json {
  const took = reachedAt && new Date(reachedAt).getTime() - new Date(at).getTime();
  return { memberId, at, reached: took === null ? 'no' : took >= 0 && took < 3000 ? 'at once' : took };
}

/** Everything Kemal can find out, with names instead of ids. */
async function found({ kemal, ...others }: Home): Promise<Json> {
  const names = new Map(
    Object.entries({ kemal, ...others }).flatMap(([name, { id, userId }]) => [
      [id, name],
      [userId, name],
    ]),
  );
  const { items } = await kemal.get('/checkins', { state: 'recent' });
  for (const item of items) expect(await kemal.get(`/checkins/${item.id}`)).toEqual(item);
  const events = kit.events(kemal).filter(({ type }) => type !== 'presence.changed');
  const all = {
    questions: items.map((item: Json) => ({
      ...item,
      // Those who are told at one moment stand in the order of their ids, which are random.
      told: item.told
        .map(heard)
        .toSorted((a: Json, b: Json) =>
          (names.get(a.memberId) ?? '').localeCompare(names.get(b.memberId) ?? ''),
        ),
    })),
    open: (await kemal.get('/checkins')).items.length,
    feed: (await kemal.get('/feed')).items.map(({ type, at, data }: Json) => ({ type, at, data })),
    pushes: kit.pushes(kemal).map(({ title, body, notify }) => ({ title, body, tag: notify?.tag })),
    events: events.map(({ type, data }) => ({ type, data })),
  };
  return JSON.parse(JSON.stringify(all).replaceAll(UUID, (id) => names.get(id) ?? 'id'));
}

/** `calls`: in one family the SOS begins, in the other the connection ends. `ends`: both are back. */
async function twice({ closeOnes = ['kemal', 'ayse'] }: { closeOnes?: Name[] } = {}) {
  await newDay();
  const [inSos, lost] = [await home(closeOnes), await home(closeOnes)];
  const both = [inSos, lost];
  // Heard at the same moment, so that both are missed at the same moment.
  for (const { nermin } of both) await nermin.phone.beat();
  kit.clear();
  let sosId = '';
  return {
    both,
    each: async (act: (people: Home) => PromiseLike<unknown>) => {
      for (const people of both) await act(people);
    },
    calls: async () => {
      sosId = await sos(inSos.nermin, 'silent');
      await lost.nermin.phone.offline();
    },
    ends: async () => {
      await safe(inSos.nermin, sosId);
      await lost.nermin.phone.online();
      for (const { nermin } of both) await nermin.phone.beat();
    },
    /** What Kemal finds in both families, once every phone had the time to be heard. */
    compare: async (): Promise<Json> => {
      await clock.advance('5s');
      const here = await found(inSos);
      expect(here).toEqual(await found(lost));
      return here;
    },
  };
}
const told = ({ questions: [question] }: Json) =>
  question.told.map(({ memberId, reached }: Json) => `${memberId} ${reached}`);
const asks = ({ kemal, nermin }: Home) => ask(kemal, nermin);
const helps = ({ nermin }: { nermin: TestMember }) => nermin.phone.press(last(nermin), 'help');

describe('whoever is left out of a silent SOS finds what a lost connection would leave', () => {
  test('in a question that was open, until it lapses', async () => {
    const { each, calls, compare } = await twice();
    await each(asks);
    await clock.advance('6m');
    await calls();
    expect((await compare()).questions).toMatchObject([{ state: 'open', step: 2 }]);
    await clock.advance('4m');
    expect(told(await compare())).toEqual(['ayse at once', 'kemal at once']);
    await clock.advance('10m');
    expect(told(await compare())).toHaveLength(4);
    await clock.advance('40m');
    expect((await compare()).questions).toMatchObject([{ state: 'open', reachable: false }]);
    await clock.advance('11h');
    expect((await compare()).questions).toMatchObject([{ state: 'expired', endedBy: null }]);
  });

  test.for(['20s', '10m'] as const)('in a question that is asked %s later', async (later) => {
    const { each, calls, compare } = await twice();
    await calls();
    await clock.advance(later);
    await each(asks);
    await compare();
    await clock.advance('6m');
    await compare();
    await clock.advance('4m');
    expect(told(await compare())).toEqual(['ayse at once', 'kemal at once']);
    await clock.advance('10m');
    expect((await compare()).pushes).toHaveLength(2);
  });

  test.for([true, false])(
    'when only somebody who knows is close, and their phone is on: %s',
    async (isOn) => {
      const { each, calls, compare } = await twice({ closeOnes: ['ayse'] });
      if (!isOn) await each(({ ayse }) => ayse.phone.offline());
      await calls();
      await each(asks);
      await clock.advance('10m');
      expect(told(await compare())).toEqual([isOn ? 'ayse at once' : 'ayse no']);
      await clock.advance('8s');
      await compare();
      // 20 seconds without a sound from Ayşe, and everybody else is looked for.
      await clock.advance('2s');
      expect(told(await compare())).toHaveLength(isOn ? 1 : 4);
    },
  );

  test('in "Yardım lazım" that was pressed before', async () => {
    const { each, calls, compare } = await twice();
    await each(asks);
    await each(helps);
    await calls();
    expect((await compare()).questions).toMatchObject([{ state: 'help', endedBy: 'answer' }]);
    await clock.advance('1m');
    await compare();
  });

  test('and in the answer that follows when it is over', async () => {
    const { each, calls, ends, compare } = await twice();
    await each(asks);
    await calls();
    await clock.advance('12m');
    await ends();
    await compare();
    await each(({ nermin }) => nermin.phone.post('/ok', { at: clock.now() }));
    expect((await compare()).questions).toMatchObject([{ state: 'ok' }]);
  });
});

describe('the phone of somebody who knows of it', () => {
  /** What Kemal reads about the phone of Ayşe. */
  const ayseIn = async ({ kemal, ayse }: Home, id: string) =>
    (await kemal.get(`/checkins/${id}`)).told.find((one: Json) => one.memberId === ayse.id);

  test('is heard one to three seconds after the others were told, once, and stays so', async () => {
    const { both, each, calls } = await twice();
    const [people] = both as [Home, Home];
    await calls();
    await each(asks);
    const { id } = (await people.kemal.get('/checkins')).items[0];
    await clock.advance('10m');
    expect(await ayseIn(people, id)).toMatchObject({ reachedAt: null });
    kit.clear();

    await clock.advance('5s');

    const { at, reachedAt } = await ayseIn(people, id);
    const took = new Date(reachedAt).getTime() - new Date(at).getTime();
    expect(took).toBeGreaterThanOrEqual(1000);
    expect(took).toBeLessThan(3000);
    expect(kit.events(people.kemal, 'checkin.changed')).toHaveLength(1);
    expect(kit.pushes(people.ayse)).toEqual([]);
    await clock.advance('5m');
    expect(await ayseIn(people, id)).toMatchObject({ reachedAt });
  });

  test('that is off, told before the SOS or during it, is heard when it is on again', async () => {
    for (const isBefore of [true, false]) {
      const { both, each, calls } = await twice();
      const [people] = both as [Home, Home];
      await people.ayse.phone.offline();
      if (!isBefore) await calls();
      await each(asks);
      const { id } = (await people.kemal.get('/checkins')).items[0];
      await clock.advance('11m');
      if (isBefore) await calls();
      await clock.advance('5m');
      expect(await ayseIn(people, id)).toMatchObject({ reachedAt: null });
      kit.clear();

      await people.ayse.phone.online();
      await clock.advance('1m');

      expect((await ayseIn(people, id)).reachedAt).not.toBeNull();
      expect(kit.pushes(people.ayse)).toEqual([]);
    }
  });
});
