import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createKit, type TestMember } from '../testing/kit.ts';
import type { Server } from './context.ts';
import { createNeighbour, type NeighbourServer } from './neighbour.ts';
import { plus } from './time.ts';

declare module './neighbour.ts' {
  interface NeighbourNews {
    'test.word': { word: string };
  }
}

const kit = await createKit();
const { clock } = kit;
/** Between two servers there is a real database with its own time. */
const soon = <T>(look: () => T | Promise<T>) => vi.waitFor(look, { timeout: 5000, interval: 10 });

describe('two servers on one database', () => {
  const running: NeighbourServer[] = [];
  const start = async () => {
    const { db, env, log } = kit.ctx;
    const pace = { answerMs: 300, sayMs: 50, goneMs: 300 };
    const one = createNeighbour({ db, url: env.DATABASE_URL, log }, pace);
    const heard: string[] = [];
    const gone = vi.fn<() => Promise<void>>(async () => {});
    one.on('test.word', ({ word }) => void heard.push(word));
    one.on('missed', () => void heard.push('something was missed'));
    one.onGone(gone);
    running.push(one);
    await one.start();
    return { ...one, heard, gone };
  };
  afterEach(async () => {
    for (const one of running.splice(0)) await one.stop();
  });

  test('know each other from the start, and hear what is stored', async () => {
    const old = await start();
    expect(old.isThere()).toBe(false);
    const young = await start();
    expect([old.isThere(), young.isThere()]).toEqual([true, true]);

    const { db } = kit.ctx;
    const taken = db.transaction(async () => {
      await old.tell('test.word', { word: 'taken back' });
      throw new Error('no');
    });
    await expect(taken).rejects.toThrow('no');
    await db.transaction(() => old.tell('test.word', { word: 'stored' }));
    await young.tell('test.word', { word: 'answer' });
    await soon(() => expect([young.heard, old.heard]).toEqual([['stored'], ['answer']]));
  });

  test('say when something is too long to be told', async () => {
    const old = await start();
    const young = await start();
    expect(await old.tell('test.word', { word: 'ş'.repeat(5000) })).toBe(false);
    expect(await old.tell('test.word', { word: 'short' })).toBe(true);
    await soon(() => expect(young.heard).toEqual(['short']));
  });

  test('notice when the other one leaves', async () => {
    const old = await start();
    const young = await start();
    await old.stop();
    await soon(() => expect(young.gone).toHaveBeenCalledOnce());
    expect(young.isThere()).toBe(false);
    expect(old.gone).not.toHaveBeenCalled();
  });

  test('notice when the other one falls silent', async () => {
    const young = await start();
    const word = JSON.stringify({ from: randomUUID(), type: 'here', news: {} });
    await kit.ctx.db.execute(sql`select pg_notify('servers', ${word})`);
    await soon(() => expect(young.isThere()).toBe(true));
    await soon(() => expect(young.gone).toHaveBeenCalledOnce());
    expect(young.isThere()).toBe(false);
  });

  test('look everything up when they could not listen for a while', async () => {
    const one = await start();
    await kit.ctx.db.execute(
      sql`select pg_terminate_backend(pid) from pg_stat_activity
        where datname = current_database() and query = 'listen servers'`,
    );
    // Who does not hear cannot know whether somebody is there.
    await soon(() => expect(one.isThere()).toBe(true));
    await soon(() => expect(one.heard).toEqual(['something was missed']));
    expect(one.isThere()).toBe(false);
  });
});

describe('while a new version starts', () => {
  const types = (who: TestMember) => kit.pushes(who).map(({ type }) => type);
  const at = () => clock.now().toISOString();
  const three = () => kit.family({ members: { ayse: 'owner', mehmet: 'adult', zeynep: 'child' } });
  const call = () => ({ id: randomUUID(), kind: 'sos', at: at(), point: null, note: null, smsSentTo: [] });

  let old: Server;
  let leaves = async () => {};
  const update = async () => {
    ({ old, leaves } = await kit.update());
  };
  afterEach(() => leaves());

  test('an SOS reaches the phones that still hang on the old server', async () => {
    const { ayse, mehmet, zeynep } = await three();
    await update();
    await mehmet.phone.offline();
    await mehmet.phone.online();
    await zeynep.phone.post('/sos', call());
    expect(types(mehmet)).toEqual(['sos.start']);
    await soon(() => expect(types(ayse)).toEqual(['sos.start']));
  });

  test('an SOS that came to the old server reaches the phones that are with the new one already', async () => {
    const { ayse, mehmet, zeynep } = await three();
    await update();
    await mehmet.phone.offline();
    await mehmet.phone.online();
    const { status } = await zeynep.phone.call('POST', '/device/sos', call());
    expect(status).toBe(200);
    expect(types(ayse)).toEqual(['sos.start']);
    await soon(() => expect(types(mehmet)).toEqual(['sos.start']));
  });

  test('open apps hear what happens on the other server', async () => {
    const { ayse, mehmet } = await three();
    await update();
    await kit.ctx.db.transaction(async () => {
      const data = { memberId: mehmet.id };
      kit.ctx.ws.toMembers([ayse.id], { type: 'member.changed', familyId: ayse.familyId, data });
    });
    await soon(() =>
      expect(kit.events(ayse, 'member.changed')).toMatchObject([{ data: { memberId: mehmet.id } }]),
    );
  });

  test('whoever signs out is cut off on the other server too', async () => {
    const { ayse } = await three();
    await update();
    await ayse.user.post('/auth/logout', { refreshToken: ayse.user.tokens.refreshToken });
    await soon(() => expect([ayse.phone.connected, ayse.screen.connected]).toEqual([false, false]));
    expect(ayse.phone.closeCode).toBe(4401);
  });

  test('nobody is told that a phone is off, and nobody counts on it either', async () => {
    const { ayse, mehmet } = await three();
    await update();
    const { link } = kit.ctx;
    expect((await link.reachable(mehmet.userId)).now).toBe(true);
    expect(await link.answers(mehmet.userId)).toBe(false);
    await leaves();
    expect(mehmet.phone.connected).toBe(false);
    expect((await link.reachable(mehmet.userId)).now).toBe(true);

    await ayse.phone.online();
    await soon(() => expect(kit.ctx.neighbour.isThere()).toBe(false));
    await clock.advance('30s');
    expect((await link.reachable(mehmet.userId)).now).toBe(false);
    expect(await link.answers(ayse.userId)).toBe(true);
  });

  test('phones go over in a moment in which nothing is under way', async () => {
    const { ayse, mehmet } = await three();
    await update();
    ayse.phone.vanish(); // it got the SOS perhaps, and has not said so yet
    await old.ctx.link.send([ayse.userId], {
      type: 'test.note',
      priority: 'critical',
      data: {},
      expiresAt: plus(clock.now(), '1h'),
    });
    let isOver = false;
    const end = leaves().then(() => (isOver = true));
    await soon(() => expect(mehmet.phone.connected).toBe(false));
    expect(mehmet.phone.closeCode).toBe(1012);
    // Without a "bye", after which a phone stays away for up to 20 seconds.
    expect(mehmet.phone.frames.filter(({ type }) => type === 'bye')).toEqual([]);
    expect([ayse.phone.connected, isOver]).toEqual([true, false]);
    await end;
    expect(ayse.phone.connected).toBe(false);
  });

  test('what the old server has begun is left to it until it is gone', async () => {
    let goOn = () => {};
    const stuck = new Promise<void>((resolve) => {
      goOn = resolve;
    });
    const done: string[] = [];
    kit.ctx.jobs.handle('test.slow', async () => {
      done.push('begun by the old one');
      await stuck;
    });
    await kit.ctx.jobs.schedule({
      key: 'slow',
      kind: 'test.slow',
      runAt: clock.now(),
      payload: { name: 'slow' },
    });
    await update();
    kit.ctx.jobs.handle('test.slow', async () => void done.push('begun by the new one'));
    const last = old.jobs.runDue();
    await soon(() => expect(done).toEqual(['begun by the old one']));
    await kit.settle();
    goOn();
    await last;
    await leaves();
    await clock.advance('5m');
    expect(done).toEqual(['begun by the old one']);
  });
});
