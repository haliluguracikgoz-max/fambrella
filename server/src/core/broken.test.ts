import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { sql } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { stories as people } from '../modules/checkins/testing.ts';
import { stories } from '../modules/sos/testing.ts';
import { admin } from '../testing/database.ts';
import { createKit, type Json, type TestMember } from '../testing/kit.ts';
import type { Moment } from '../testing/wire.ts';
import { isAway, openDatabase } from './db.ts';
import { localDay, localTime, plus } from './time.ts';

// The database breaks at the worst moment and is back a little later. What a phone said just then it says again, as
// every phone does until it has an answer. Nobody may miss an alarm because of it, nor hear anything that is not true.

vi.setConfig({ testTimeout: 60_000 });
const kit = await createKit({ wire: true });
const { alarms, end, help, reach, received } = stories(kit);
const { at, home, meant, reads, set } = people(kit);
// Notices that the connection was gone, as in every real server.
await kit.server.neighbour.start();

afterEach(() => vi.restoreAllMocks());

/** Everybody is connected again, also whoever was cut off. */
async function reconnect(...some: TestMember[]) {
  for (const { phone } of some) if (!phone.connected) await phone.online();
}

/** The connection for news is back a second after the database, and with it whatever was missed. */
async function mend() {
  kit.wire.mend();
  await sleep(2500);
  await kit.settle();
  // What the server wrote about it is no matter here.
  kit.errors();
}

/** The database breaks when this is said, and comes back half a second later. Nobody hears what `act` answers. */
async function breaks(moment: Moment, words: string, act: () => PromiseLike<unknown>) {
  const broken = kit.wire.cutAt(moment, words);
  const done = Promise.resolve(act()).catch(() => {});
  await broken;
  await sleep(500);
  await mend();
  await done;
}

/** Nothing gets through for so many minutes. The phones stay connected, but nobody can write down that they are there. */
async function outage(minutes: number, meanwhile: () => unknown = () => {}) {
  kit.wire.cut();
  await sleep(100);
  const real = performance.now.bind(performance);
  vi.spyOn(performance, 'now').mockImplementation(() => real() + minutes * 60_000);
  kit.clock.set(plus(kit.clock.now(), `${minutes}m`));
  meanwhile();
  // What was due meanwhile is looked at before any phone has said a word. `settle` would ask them first.
  kit.wire.mend();
  await kit.server.jobs.runDue();
  await mend();
}

const MOMENTS: Moment[] = ['lost', 'unheard', 'stored'];

describe('the server', () => {
  test('goes on when a connection breaks in the middle of a transaction', async () => {
    const { db } = kit.ctx;
    const running = db.transaction(async (tx) => {
      await tx.execute(sql`select 1`);
      kit.wire.cut();
      await sleep(100);
      kit.wire.mend();
      await tx.execute(sql`select 1`);
    });
    await expect(running).rejects.toThrow('Failed query');
    await mend();
    await db.execute(sql`select 1`);
  });

  test('gets every connection back, also those that break at the first word of a transaction', async () => {
    const { db } = kit.ctx;
    const inAll = () =>
      Promise.allSettled(
        Array.from({ length: 20 }, () => db.transaction((tx) => tx.execute(sql`select pg_sleep(0.2)`))),
      );
    const states = (all: { status: string }[]) => new Set(all.map(({ status }) => status));
    // Now all 20 connections are open.
    expect(states(await inAll())).toEqual(new Set(['fulfilled']));
    kit.wire.stick();
    const waiting = inAll();
    await sleep(300);
    kit.wire.cut();
    expect(states(await waiting)).toEqual(new Set(['rejected']));
    await mend();
    expect(states(await inAll())).toEqual(new Set(['fulfilled']));
  });

  test('gives up a database that vanished without a word, and asks the one that is there now', async () => {
    const database = openDatabase(kit.wire.url, kit.ctx.log, { silentMs: 1000 });
    const works = () =>
      database.db
        .transaction((tx) => tx.execute(sql`select 1`))
        .then(
          () => 'yes',
          (error: unknown) => (isAway(error) ? 'away' : error),
        );
    expect(await works()).toBe('yes');
    kit.wire.stick();
    const asked = works();
    await sleep(500);
    kit.wire.mend();
    expect(await asked).toBe('yes');
    kit.wire.stick();
    expect(await works()).toBe('away');
    kit.wire.mend();
    expect(await works()).toBe('yes');
    await database.close();
  });

  test('keeps its phones, so an SOS right after that reaches them at once', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    kit.wire.cut();
    // Not waited for: it is heard only when the database is back.
    void ayse.phone.say({ type: 'pong' });
    await sleep(500);
    await mend();
    expect(ayse.phone.connected).toBe(true);
    await help(can);
    expect(alarms(ayse)).toHaveLength(1);
  });

  test('does a job that broke off again as soon as it can, and not a minute later', async () => {
    const { ctx, clock } = kit;
    let began = 0;
    ctx.jobs.handle('test.step', async () => {
      began += 1;
      if (began > 1) return;
      kit.wire.cut();
      await ctx.db.execute(sql`select 1`);
    });
    await ctx.jobs.schedule({ key: 'once', kind: 'test.step', runAt: clock.now(), payload: { name: '' } });
    await kit.server.jobs.runDue().catch(() => {});
    expect(began).toBe(1);
    await mend();
    expect(began).toBe(2);
  });
});

describe('an SOS', () => {
  const family = () =>
    kit.family({ members: { ayse: 'owner', mehmet: 'adult', zeynep: 'child', can: 'child' } });

  test.each(MOMENTS)('reaches everybody once when storing it ends like this: %s', async (moment) => {
    const { ayse, mehmet, zeynep, can } = await family();
    const id = randomUUID();
    await breaks(moment, 'insert into "sos_alerts"', () => help(can, { id }));
    await reconnect(ayse, mehmet, zeynep, can);
    await help(can, { id });
    expect([ayse, mehmet, zeynep].map((one) => alarms(one).length)).toEqual([1, 1, 1]);
    await kit.clock.advance('11s');
    expect(reach(can)).toMatchObject({ sosId: id, reached: [ayse.id, mehmet.id, zeynep.id], unreached: [] });
  });

  test('of two people at that moment: both are heard, also by each other', async () => {
    const { ayse, mehmet, zeynep, can } = await family();
    const [first, second] = [randomUUID(), randomUUID()];
    await breaks('lost', 'insert into "sos_alerts"', () =>
      Promise.all([help(can, { id: first }), help(mehmet, { id: second })]),
    );
    await reconnect(ayse, mehmet, zeynep, can);
    await Promise.all([help(can, { id: first }), help(mehmet, { id: second })]);
    const heard = (who: TestMember) => alarms(who).map(({ data }) => data.sosId);
    for (const one of [ayse, zeynep]) {
      expect(heard(one)).toHaveLength(2);
      expect(new Set(heard(one))).toEqual(new Set([first, second]));
    }
    expect([heard(can), heard(mehmet)]).toEqual([[second], [first]]);
  });

  test.each(MOMENTS)('that is silent betrays nobody when storing it ends like this: %s', async (moment) => {
    const { ayse, mehmet, zeynep, can } = await family();
    await meant(can, [ayse]);
    kit.clear();
    const id = randomUUID();
    await breaks(moment, 'insert into "sos_alerts"', () => help(can, { id, kind: 'silent' }));
    await reconnect(ayse, mehmet, zeynep, can);
    await help(can, { id, kind: 'silent' });
    await kit.clock.advance('2m');
    expect(alarms(ayse).length).toBeGreaterThan(0);
    expect([...received(mehmet), ...received(zeynep)]).toEqual([]);
  });

  test('says who was reached, also when that was heard in the last moment, and never who was not', async () => {
    const { ayse, mehmet, zeynep, can } = await family();
    mehmet.phone.canRing = false;
    await breaks('stored', 'insert into "sos_alerts"', () => help(can));
    await reconnect(ayse, mehmet, zeynep, can);
    await kit.clock.advance('11s');
    expect(reach(can)).toMatchObject({
      reached: [ayse.id, zeynep.id],
      unreached: [{ memberId: mehmet.id }],
    });
  });

  test.each(MOMENTS)('that is over is over for everybody, and once: %s', async (moment) => {
    const { ayse, mehmet, zeynep, can } = await family();
    const { id } = await help(can);
    await breaks(moment, '"ended_at"', () => end(can, id));
    await reconnect(ayse, mehmet, zeynep, can);
    await end(can, id);
    for (const one of [ayse, mehmet, zeynep]) {
      expect(received(one).filter(({ type }) => type === 'sos.end')).toHaveLength(1);
    }
  });
});

test('the disk of the database is full: nobody is told that an SOS was heard, and it arrives when there is room', async () => {
  const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
  const name = new URL(kit.wire.url).pathname.slice(1);
  /** It answers and stores nothing. That can be switched on for one database, for every connection from now on. */
  const isFull = async (full: boolean) => {
    const change = `set default_transaction_read_only = ${full ? 'on' : 'off'}`;
    await admin((client) => client.query(`alter database "${name}" ${change}`));
    kit.wire.cut();
    await sleep(100);
    kit.wire.mend();
  };
  const id = randomUUID();
  await isFull(true);
  try {
    const { statusCode } = await kit.app.inject({
      method: 'POST',
      url: '/v1/device/sos',
      headers: { authorization: `Device ${can.user.tokens.deviceToken}` },
      payload: { id, kind: 'sos', at: kit.clock.now(), point: null, note: null, smsSentTo: [] },
    });
    // For the phone that is a server that is down: it sends the SMS and goes on trying.
    expect(statusCode).toBe(500);
    expect([...received(ayse), ...received(can)]).toEqual([]);
  } finally {
    await isFull(false);
  }
  await mend();
  await reconnect(ayse, can);
  await help(can, { id });
  expect(alarms(ayse)).toHaveLength(1);
});

test('the database falls silent without a word: an SOS waits for it and arrives once', async () => {
  const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
  const id = randomUUID();
  kit.wire.stick();
  const calls = [help(can, { id }), help(can, { id })];
  await sleep(2000);
  await mend();
  await Promise.all(calls);
  expect(alarms(ayse)).toHaveLength(1);
});

test.each(MOMENTS)('a siren rings once when storing it ends like this: %s', async (moment) => {
  const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
  const siren = { id: randomUUID(), memberIds: [can.id], message: 'Beni ara' };
  await breaks(moment, 'insert into "sirens"', () => ayse.post('/sirens', siren));
  await reconnect(ayse, can);
  await ayse.post('/sirens', siren);
  expect(kit.pushes(can, 'siren.start')).toHaveLength(1);
});

describe('what a phone says once', () => {
  test('that it is switched off reaches the close contact', async () => {
    const { nermin, kemal } = await home();
    const battery = { pct: 40, charging: false };
    await nermin.phone.beat({ battery });
    kit.clear();
    const moment = kit.clock.now().toISOString();
    await breaks('stored', 'power-off:', () => nermin.phone.post('/power-off', { at: moment, battery }));
    await nermin.phone.post('/power-off', { at: moment, battery });
    await nermin.phone.offline();
    await kit.clock.advance('10m');
    expect(reads(kemal)).toEqual(['Nermin: telefonu kapandı | Pil %40']);
  });

  test('that somebody has arrived reaches the family', async () => {
    const { ayse, can } = await home();
    const point = { lat: 40.99, lng: 29.04 };
    const { id: placeId } = await ayse.post('/places', {
      name: 'Okul',
      kind: 'school',
      ...point,
      radiusM: 150,
    });
    await ayse.put(`/places/${placeId}/alerts`, {
      items: [{ memberId: can.id, onArrive: true, onLeave: true }],
    });
    await can.phone.at({ lat: 40.98, lng: 29.04 });
    await kit.clock.advance('4m');
    kit.clear();
    const events = [{ placeId, kind: 'enter', at: kit.clock.now(), point: null }];
    await breaks('stored', 'geofence:', () => can.phone.post('/geofence', { events }));
    await can.phone.post('/geofence', { events });
    await reconnect(ayse, can);
    await kit.clock.advance('3m');
    expect(kit.pushes(ayse, 'place.event').map(({ title }) => title)).toEqual(['Can okula vardı']);
  });
});

describe('a phone that is lost', () => {
  const told = async () => {
    const all = await home();
    await set(all.nermin, all.nermin, { unreachable: { tellClose: true } });
    kit.clear();
    return all;
  };

  test('is missed, although nobody could be told at that moment', async () => {
    const { nermin, kemal } = await told();
    await nermin.phone.offline();
    await kit.clock.advance('44m');
    await breaks('stored', '"unreachable_since" = ', () => kit.clock.advance('2m'));
    await kit.clock.advance('10m');
    expect(reads(kemal)).toHaveLength(1);
  });

  test('and came back while the database broke is missed the next time as well', async () => {
    const { nermin, kemal } = await told();
    await nermin.phone.offline();
    await kit.clock.advance('46m');
    expect(reads(kemal)).toHaveLength(1);
    await breaks('stored', '"unreachable_since"', () => nermin.phone.online());
    await reconnect(nermin);
    await kit.clock.advance('1m');
    kit.clear();
    await nermin.phone.offline();
    await kit.clock.advance('46m');
    expect(reads(kemal)).toHaveLength(1);
  });

  test('is not one that nobody could hear during a long outage', async () => {
    const { nermin, kemal } = await told();
    await outage(50);
    expect(reads(kemal)).toEqual([]);
    // What is true is told all the same.
    await nermin.phone.offline();
    await kit.clock.advance('46m');
    expect(reads(kemal)).toHaveLength(1);
  });
});

test('a dose that was taken during a long outage is not missed: the phone could not say so', async () => {
  const { nermin, kemal } = await home();
  await nermin.user.put('/me/consents/health', { version: '1', given: true });
  const due = plus(kit.clock.now(), '10m');
  const day = localDay(due, 'Europe/Istanbul');
  await nermin.post('/meds', {
    memberId: nermin.id,
    name: 'Tansiyon ilacı',
    dose: '1 tablet',
    times: [localTime(due, 'Europe/Istanbul')],
    days: { kind: 'daily' },
  });
  const doses = async (): Promise<Json[]> =>
    (await nermin.get('/doses', { memberId: nermin.id, from: day, to: day })).items;
  const [dose] = await doses();
  kit.clear();
  await outage(50);
  await nermin.post(`/doses/${dose?.id}`, { state: 'taken', at: plus(due, '2m') });
  await kit.clock.advance('1h');
  expect((await doses()).map(({ state }) => state)).toEqual(['taken']);
  expect(reads(kemal)).toEqual([]);
});

test('a timer that ran out during an outage rings on the phone first, and then the chosen one hears of it', async () => {
  const { ayse, mehmet } = await home();
  await ayse.post('/timers', { id: randomUUID(), minutes: 30, alertIds: [mehmet.id] });
  await kit.clock.to(at('09:25'));
  kit.clear();
  await outage(20);
  await reconnect(ayse, mehmet);
  expect(kit.pushes(ayse)).toHaveLength(1);
  expect(kit.pushes(mehmet)).toEqual([]);
  await kit.clock.advance('3m');
  expect(kit.pushes(mehmet)).toHaveLength(1);
});

test('a question that nobody answered goes on after an outage: first louder, then to the close contact', async () => {
  const { ayse, nermin, kemal } = await home();
  await ayse.post('/checkins', { id: randomUUID(), memberIds: [nermin.id] });
  kit.clear();
  await outage(60);
  await reconnect(ayse, nermin, kemal);
  expect(kit.pushes(kemal)).toEqual([]);
  // Two minutes for an answer that was only waiting for us.
  await kit.clock.advance('3m');
  expect(kit.pushes(nermin)).toHaveLength(1);
  expect(kit.pushes(kemal)).toEqual([]);
  await kit.clock.advance('6m');
  expect(kit.pushes(kemal)).toHaveLength(1);
});
