import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, test } from 'vitest';
import { closeContacts } from '../db/schema/index.ts';
import { createKit, type TestMember } from '../testing/kit.ts';
import type { Member } from './access.ts';
import type { AlarmRound, AlarmText, PeopleThen } from './alarms.ts';
import type { FbModule } from './ctx.ts';

/** What the handler was asked for, by the name of the alarm. */
let rounds: { name: string; circle: string; to: string[]; spared: string[] }[] = [];
/** Runs inside the handler, to disturb it. */
let disturb: (round: AlarmRound) => Promise<void> | void = () => {};
let isOver = false;
let isQuiet = false;
/** Set when the person has been taken out of the family. */
let peopleThen: PeopleThen | null = null;

const alarmTest: FbModule = {
  name: 'alarm-test',
  register(_app, ctx) {
    const tell = async ({ name }: { name: string }, round: AlarmRound): Promise<AlarmText | null> => {
      const { person, receivers, spared, circle } = round;
      const names = (people: Member[]) => people.map((one) => one.displayName).toSorted();
      rounds.push({ name, circle, to: names(receivers), spared: names(spared) });
      await disturb(round);
      if (isOver) return null;
      return {
        type: 'test.note',
        priority: 'critical',
        channel: 'safety',
        title: name,
        body: person.displayName,
        tag: `alarm:${name}`,
        data: { name, quiet: isQuiet },
      };
    };
    ctx.alarms.handle('test.alarm', tell);
    ctx.alarms.handle('test.slow', tell, {
      circles: ['close', 'carers', 'family'],
      peopleThen: async () => peopleThen,
    });
  },
};

const kit = await createKit({ modules: [alarmTest] });
const { clock } = kit;

beforeEach(() => {
  rounds = [];
  disturb = () => {};
  isOver = false;
  isQuiet = false;
  peopleThen = null;
});

/** Can is a child, so his close contact is the owner. */
const home = () =>
  kit.family({
    members: { ayse: 'owner', mehmet: 'adult', zeynep: 'adult', can: 'child' },
  });
const keyOf = (person: TestMember, name: string) => `${person.familyId}:${name}`;
const raise = async (
  person: TestMember,
  name: string,
  more: { first?: TestMember[]; kind?: 'test.alarm' | 'test.slow' } = {},
) => {
  const told = await kit.ctx.alarms.raise({
    kind: more.kind ?? 'test.alarm',
    key: keyOf(person, name),
    payload: { name },
    about: await person.me(),
    ...(more.first && { first: more.first.map((one) => one.id) }),
  });
  await kit.settle();
  return told;
};
const alarms = (who: { phone: TestMember['phone'] }) => kit.pushes(who).map((push) => push.title);

describe('circles', () => {
  test('the close contacts are told first, and the family when nobody was reached after 20 seconds', async () => {
    const { ayse, mehmet, zeynep, can } = await home();
    await ayse.phone.offline();
    await raise(can, 'help');
    await clock.advance('19s');
    expect(alarms(mehmet)).toEqual([]);

    await clock.advance('1s');
    expect(alarms(mehmet)).toEqual(['help']);
    expect(alarms(zeynep)).toEqual(['help']);
    expect(alarms(can)).toEqual([]);
    expect(rounds).toEqual([
      { name: 'help', circle: 'close', to: ['Ayşe'], spared: [] },
      { name: 'help', circle: 'family', to: ['Mehmet', 'Zeynep'], spared: [] },
    ]);

    // The first one gets it all the same when the phone is back, and nobody gets it twice.
    await ayse.phone.online();
    await clock.advance('10m');
    for (const one of [ayse, mehmet, zeynep]) expect(alarms(one)).toEqual(['help']);
  });

  test('whoever was reached is enough', async () => {
    const { ayse, mehmet, can } = await home();
    await raise(can, 'help');
    await clock.advance('10m');
    expect(alarms(ayse)).toEqual(['help']);
    expect(alarms(mehmet)).toEqual([]);
    expect(rounds).toHaveLength(1);
  });

  test('chosen people come before the close contacts', async () => {
    const { ayse, mehmet, zeynep, can } = await home();
    await zeynep.phone.offline();
    await ayse.phone.offline();
    await raise(can, 'timer', { first: [zeynep, can] });
    await clock.advance('20s');
    expect(alarms(mehmet)).toEqual([]);
    await clock.advance('20s');
    expect(alarms(mehmet)).toEqual(['timer']);
    expect(rounds.map(({ circle, to }) => [circle, ...to])).toEqual([
      ['first', 'Zeynep'],
      ['close', 'Ayşe'],
      ['family', 'Mehmet'],
    ]);
  });

  test('a circle without anybody is skipped at once', async () => {
    const { ayse, mehmet, zeynep, can } = await home();
    await kit.ctx.shares.forget(zeynep.id);
    await raise(can, 'nobody chosen', { first: [] });
    expect(alarms(ayse)).toEqual(['nobody chosen']);

    await mehmet.phone.offline();
    await raise(ayse, 'of the owner', { first: [mehmet] });
    // Mehmet is also her close contact, so the next one with somebody new is the family.
    await clock.advance('20s');
    expect(alarms(zeynep)).toEqual(['of the owner']);
    expect(alarms(can)).toEqual(['of the owner']);
  });

  test('when it is over nobody else is told, and raising it again does nothing', async () => {
    const { ayse, mehmet, can } = await home();
    await ayse.phone.offline();
    await raise(can, 'stopped');
    await kit.ctx.alarms.stop('test.alarm', keyOf(can, 'stopped'));
    await raise(can, 'stopped');
    await clock.advance('1m');
    expect(alarms(mehmet)).toEqual([]);

    await raise(can, 'over');
    isOver = true;
    await clock.advance('1m');
    expect(alarms(mehmet)).toEqual([]);
  });

  test('says who was told at once, and nobody the second time', async () => {
    const { ayse, can } = await home();
    expect(await raise(can, 'told')).toEqual([ayse.id]);
    expect(await raise(can, 'told')).toEqual([]);
  });
});

describe('admins and caregivers before everybody else', () => {
  /** Kemal's close contact is Zeynep. */
  const large = async () => {
    const family = await kit.family({
      members: {
        ayse: 'owner',
        mehmet: 'admin',
        zeynep: 'adult',
        kemal: 'elder',
        elif: 'caregiver',
        can: 'child',
      },
    });
    const { kemal, zeynep } = family;
    await kit.ctx.db.insert(closeContacts).values({ memberId: kemal.id, contactId: zeynep.id, position: 1 });
    return family;
  };
  const slowly = (person: TestMember, name: string) => raise(person, name, { kind: 'test.slow' });

  test('they come after 20 seconds, and have 5 minutes before the children hear of it', async () => {
    const { ayse, mehmet, zeynep, elif, kemal, can } = await large();
    for (const one of [ayse, mehmet, zeynep, elif]) await one.phone.offline();
    await slowly(kemal, 'silent');
    await clock.advance('20s');
    await clock.advance('4m');
    expect(alarms(can)).toEqual([]);
    await clock.advance('1m');
    expect(alarms(can)).toEqual(['silent']);
    expect(rounds.map(({ circle, to }) => [circle, ...to])).toEqual([
      ['close', 'Zeynep'],
      ['carers', 'Ayşe', 'Elif', 'Mehmet'],
      ['family', 'Can'],
    ]);
  });

  test('one of them who is reached is enough', async () => {
    const { ayse, mehmet, zeynep, elif, kemal, can } = await large();
    for (const one of [ayse, mehmet, zeynep]) await one.phone.offline();
    await slowly(kemal, 'heard');
    await clock.advance('30m');
    expect(alarms(elif)).toEqual(['heard']);
    expect(alarms(can)).toEqual([]);
  });

  test('told something new with the same tag, only the new counts', async () => {
    const { zeynep, elif, kemal } = await large();
    await slowly(kemal, 'again');
    await clock.advance('1s');
    expect(await kit.ctx.alarms.reached('alarm:again', [zeynep.id, elif.id])).toEqual(new Set([zeynep.id]));
    await kit.ctx.alarms.countAnew('alarm:again', [zeynep.id]);
    expect(await kit.ctx.alarms.reached('alarm:again', [zeynep.id])).toEqual(new Set());
    await kit.ctx.alarms.stop('test.slow', keyOf(kemal, 'again'));
  });

  test('of somebody who was taken out of the family, those who were around them then', async () => {
    const { ayse, mehmet, zeynep, elif, kemal, can } = await large();
    for (const one of [ayse, zeynep]) await one.phone.offline();
    peopleThen = { close: [zeynep.id], family: [zeynep.id, ayse.id, can.id] };
    await slowly(kemal, 'then');
    await clock.advance('10m');
    expect(rounds.map(({ circle, to }) => [circle, ...to])).toEqual([
      ['close', 'Zeynep'],
      ['carers', 'Ayşe'],
      ['family', 'Can'],
    ]);
    for (const one of [mehmet, elif]) expect(alarms(one)).toEqual([]);
  });
});

describe('who counts as reached', () => {
  test('nobody whose phone cannot ring', async () => {
    const { ayse, mehmet, can } = await home();
    ayse.phone.canRing = false;
    await raise(can, 'silent phone');
    expect(alarms(ayse)).toEqual(['silent phone']);
    await clock.advance('20s');
    expect(alarms(mehmet)).toEqual(['silent phone']);
    const ids = [ayse.id, mehmet.id, can.id];
    expect(await kit.ctx.alarms.reached('alarm:silent phone', ids)).toEqual(new Set([mehmet.id]));
  });

  test('a ring counts only on the main device, an answer on every device', async () => {
    const { ayse, mehmet, can } = await home();
    const tablet = await kit.user('Ayşe', { email: ayse.email, kind: 'tablet' });
    await ayse.phone.offline();

    await raise(can, 'tablet rings');
    expect(alarms(tablet)).toEqual(['tablet rings']);
    await clock.advance('20s');
    expect(alarms(mehmet)).toEqual(['tablet rings']);

    await raise(can, 'tablet answers');
    const push = kit.pushes(tablet).at(-1);
    if (!push) throw new Error('nothing arrived');
    await tablet.phone.confirm(push, 'answered');
    await clock.advance('1m');
    expect(alarms(mehmet)).toEqual(['tablet rings']);
  });

  test('whoever got it without a sound counts only with an answer', async () => {
    const { ayse, mehmet, can } = await home();
    isQuiet = true;
    await raise(can, 'quiet');
    await clock.advance('20s');
    expect(alarms(mehmet)).toEqual(['quiet']);

    await raise(can, 'quiet, but seen');
    await kit.ctx.alarms.answered(await ayse.me(), 'alarm:quiet, but seen');
    await clock.advance('1m');
    expect(alarms(mehmet)).toEqual(['quiet']);
  });

  test('an answer takes the alarm away everywhere but where it was given, and is announced', async () => {
    const { ayse, can } = await home();
    const tablet = await kit.user('Ayşe', { email: ayse.email, kind: 'tablet' });
    const heard: unknown[] = [];
    kit.ctx.bus.on('person.reached', ({ memberId, tag, type, data }) => {
      if (tag === 'alarm:card') heard.push([memberId, type, data.name]);
    });
    await raise(can, 'card');
    expect(heard).toEqual([[ayse.id, 'test.note', 'card']]);

    await kit.ctx.alarms.answered(await ayse.me(), 'alarm:card', { except: ayse.phone.deviceId });
    await kit.settle();
    expect(heard).toHaveLength(2);
    expect(ayse.phone.received.map((push) => push.type)).toEqual(['test.note']);
    expect(tablet.phone.received.map((push) => push.type)).toEqual(['test.note', 'cancel']);
  });

  test('every envelope that reached somebody is announced, not only the first with this tag', async () => {
    const { ayse, can } = await home();
    const heard: unknown[] = [];
    kit.ctx.bus.on('person.reached', ({ tag, data }) => {
      if (tag === 'round') heard.push(data.name);
    });
    const about = can.id;
    for (const name of ['round 1', 'round 2']) {
      await kit.ctx.notify({
        type: 'test.note',
        familyId: ayse.familyId,
        to: [ayse.id],
        about,
        priority: 'critical',
        channel: 'siren',
        title: name,
        body: '',
        tag: 'round',
        data: { name },
      });
      await clock.advance('2m');
    }
    expect(heard).toEqual(['round 1', 'round 2']);
    expect(await kit.ctx.alarms.reached('round', [ayse.id])).toEqual(new Set([ayse.id]));
  });
});

describe('a server that is not there', () => {
  test('the next circle comes after a restart, and nobody hears it twice', async () => {
    const { ayse, mehmet, zeynep, can } = await home();
    await ayse.phone.offline();
    await raise(can, 'restart');
    await clock.advance('5s');
    await kit.restart();
    expect(alarms(mehmet)).toEqual([]);
    await clock.advance('15s');
    expect(alarms(mehmet)).toEqual(['restart']);
    await kit.restart();
    await clock.advance('5m');
    for (const one of [mehmet, zeynep]) expect(alarms(one)).toEqual(['restart']);
    expect(rounds).toHaveLength(2);
  });

  test('a job that comes much too late still tells the next circle, once', async () => {
    const { ayse, mehmet, can } = await home();
    await ayse.phone.offline();
    await raise(can, 'late');
    await clock.jump('3h');
    expect(alarms(mehmet)).toEqual(['late']);
    await clock.advance('5m');
    expect(alarms(mehmet)).toEqual(['late']);
  });

  test('a circle that fails half-way is told again as a whole, and nobody hears it twice', async () => {
    const { ayse, mehmet, can } = await home();
    await ayse.phone.offline();
    await raise(can, 'fails');
    let failures = 0;
    disturb = () => {
      failures += 1;
      if (failures < 3) throw new Error('not yet');
    };
    await clock.advance('20s');
    expect(alarms(mehmet)).toEqual([]);
    await clock.advance('20s');
    expect(alarms(mehmet)).toEqual(['fails']);
    expect(kit.errors()).toHaveLength(2);
  });

  test('a server that dies while it tells a circle: the new one takes over, and what the old one does counts no more', async () => {
    const { ayse, mehmet, can } = await home();
    await ayse.phone.offline();
    await raise(can, 'dies');
    let release = () => {};
    let isStuck = false;
    const stuck = new Promise<void>((resolve) => {
      release = resolve;
    });
    disturb = () => {
      if (isStuck) return;
      isStuck = true;
      return stuck;
    };
    // The old server begins with the next circle and hangs there.
    clock.set(new Date(clock.now().getTime() + 20_000));
    void kit.server.jobs.runDue();
    await expect.poll(() => isStuck).toBe(true);

    const restarted = kit.restart();
    // The row of the alarm is still locked by the old one, so the new one has to wait for it.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(alarms(mehmet)).toEqual([]);
    release();
    await restarted;
    await clock.advance('5m');
    expect(alarms(mehmet)).toEqual(['dies']);
    expect(await kit.ctx.alarms.reached('alarm:dies', [mehmet.id])).toEqual(new Set([mehmet.id]));
  });
});

describe('during a silent SOS', () => {
  /** Can is in a silent SOS from which Mehmet and Zeynep are left out. */
  const silent = async (who: TestMember, knowers: TestMember[]) => {
    await kit.ctx.emergencies.choose(await who.me(), { to: knowers.map((one) => one.id), contacts: 'all' });
    await kit.ctx.emergencies.start({
      sosId: randomUUID(),
      userId: who.userId,
      deviceId: who.phone.deviceId,
      kind: 'silent',
      at: clock.now(),
      point: null,
    });
    await kit.settle();
    kit.clear();
  };
  const raiseFor = async (person: TestMember, name: string, duringSilentSos: 'known' | 'leftOut') => {
    const about = await person.me();
    const key = keyOf(person, name);
    await kit.ctx.alarms.raise({ kind: 'test.alarm', key, payload: { name }, about, duringSilentSos });
    await kit.settle();
  };

  test('a timer that runs out is told only to those who know of the SOS', async () => {
    const { ayse, mehmet, zeynep, can } = await home();
    await silent(can, [zeynep]);
    await raiseFor(can, 'timer', 'known');
    await clock.advance('10m');
    expect(alarms(zeynep)).toEqual(['timer']);
    for (const one of [ayse, mehmet]) expect(alarms(one)).toEqual([]);
  });

  test('a question goes on for whoever was left out exactly as without an SOS', async () => {
    const { ayse, mehmet, zeynep, can } = await home();
    await silent(can, [ayse]);
    // Ayşe is the only close contact and knows of the SOS: she counts as reached, so nobody else is told.
    await raiseFor(can, 'question', 'leftOut');
    await clock.advance('10m');
    for (const one of [ayse, mehmet, zeynep]) expect(alarms(one)).toEqual([]);

    await kit.ctx.emergencies.end((await kit.ctx.emergencies.running(can.userId))?.sosId ?? '');
    await silent(can, [zeynep]);
    await ayse.phone.offline();
    await raiseFor(can, 'question 2', 'leftOut');
    await clock.advance('20s');
    expect(alarms(mehmet)).toEqual(['question 2']);
    expect(alarms(zeynep)).toEqual([]);
  });

  test('whoever knows of the SOS but cannot be reached does not end the search', async () => {
    const { ayse, mehmet, zeynep, can } = await home();
    await silent(can, [ayse]);
    await ayse.phone.offline();
    await raiseFor(can, 'question', 'leftOut');
    // The circle of Ayşe had its turn, as if she had been told.
    expect(rounds).toMatchObject([{ circle: 'close', to: [], spared: ['Ayşe'] }]);
    await clock.advance('15s');
    expect(rounds).toHaveLength(1);
    await clock.advance('5s');
    for (const one of [mehmet, zeynep]) expect(alarms(one)).toEqual(['question']);
    await ayse.phone.online();
    await clock.advance('10m');
    expect(alarms(ayse)).toEqual([]);
  });

  test('nor does it when they were told before it began', async () => {
    const { ayse, mehmet, zeynep, can } = await home();
    await ayse.phone.offline();
    await raise(can, 'before');
    await silent(can, [ayse]);
    await clock.advance('20s');
    for (const one of [mehmet, zeynep]) expect(alarms(one)).toEqual(['before']);
  });

  test('an alarm that had begun before goes on for whoever was left out', async () => {
    const { ayse, mehmet, zeynep, can } = await home();
    await ayse.phone.offline();
    await raise(can, 'before');
    await silent(can, [zeynep]);
    await clock.advance('20s');
    expect(alarms(mehmet)).toEqual(['before']);
    expect(alarms(zeynep)).toEqual([]);
  });
});
