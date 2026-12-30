import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test } from 'vitest';
import { jobs as table, users } from '../db/schema/index.ts';
import { createKit } from '../testing/kit.ts';
import { createJobs } from './jobs.ts';
import { plus } from './time.ts';

const kit = await createKit();
const { ctx, clock } = kit;
const done: string[] = [];
let work: (name: string) => Promise<void> = async () => {};
ctx.jobs.handle('test.step', async ({ name }) => {
  await work(name);
  done.push(name);
});
const plan = (key: string, wait: Parameters<typeof plus>[1], name = key) =>
  ctx.jobs.schedule({ key, kind: 'test.step', runAt: plus(clock.now(), wait), payload: { name } });

afterEach(() => {
  done.length = 0;
  work = async () => {};
});

describe('jobs', () => {
  test('run when their time has come, in order and once', async () => {
    await plan('later', '20m');
    await plan('sooner', '10m');

    await clock.advance('9m');
    expect(done).toEqual([]);
    await clock.advance('2m');
    expect(done).toEqual(['sooner']);
    await clock.advance('1h');
    expect(done).toEqual(['sooner', 'later']);
  });

  test('the same key replaces the job, `ensure` keeps it', async () => {
    await plan('one', '10m', 'old');
    await plan('one', '20m', 'new');
    await ctx.jobs.ensure({ key: 'one', kind: 'test.step', runAt: clock.now(), payload: { name: 'extra' } });

    await clock.advance('1h');
    expect(done).toEqual(['new']);
  });

  test('cancelling a key cancels everything below it and nothing beside it', async () => {
    for (const key of ['trip:1', 'trip:1:late', 'trip:1:late:again', 'trip:10', 'trip:1x'])
      await plan(key, '1m');
    await ctx.jobs.cancel('trip:1');

    await clock.advance('5m');
    expect(done.sort()).toEqual(['trip:10', 'trip:1x']);
  });

  test('a job that fails leaves nothing behind and is tried again, later each time', async () => {
    const { id } = await kit.user('Can');
    const attempts: string[] = [];
    work = async () => {
      attempts.push(clock.now().toISOString().slice(11, 19));
      await ctx.db.update(users).set({ displayName: 'half done' }).where(eq(users.id, id));
      if (attempts.length < 3) throw new Error('the database went away');
      await ctx.db.update(users).set({ displayName: 'done' }).where(eq(users.id, id));
    };
    const name = async () => (await ctx.db.select().from(users).where(eq(users.id, id)))[0]?.displayName;

    const start = clock.now();
    await ctx.jobs.schedule({ key: 'x', kind: 'test.step', runAt: start, payload: { name: 'x' } });
    await kit.settle();
    expect(attempts).toHaveLength(1);
    expect(await name()).not.toBe('half done');

    await clock.advance('1m');
    expect(attempts).toHaveLength(3);
    expect(done).toEqual(['x']);
    expect(await name()).toBe('done');
    expect(kit.errors()).toMatchObject([
      { message: 'a job failed', kind: 'test.step', attempt: 1, givenUp: false },
      { message: 'a job failed', attempt: 2, givenUp: false },
    ]);
  });

  test('gives up after a day of trying, keeps the job for us to see, and says so once', async () => {
    work = async () => {
      throw new Error('never works');
    };
    await plan('hopeless', '1m');
    await clock.advance('30h');

    const errors = kit.errors();
    expect(errors).toHaveLength(8);
    expect(errors.filter((error) => error.givenUp)).toHaveLength(1);
    const [row] = await ctx.db.select().from(table).where(eq(table.key, 'hopeless'));
    expect(row).toMatchObject({ attempts: 8, lastError: 'Error' });
    expect(row?.failedAt).not.toBeNull();
  });

  test('a job belongs to the transaction it was planned in', async () => {
    await ctx.db
      .transaction(async () => {
        await plan('never', '1m');
        throw new Error('rolled back');
      })
      .catch(() => {});
    await clock.advance('5m');
    expect(done).toEqual([]);
  });

  test('a job planned by itself while it runs is not lost', async () => {
    work = async (name) => {
      if (name === 'first') await plan('again', '10m', 'second');
    };
    await plan('again', '1m', 'first');
    await clock.advance('5m');
    expect(done).toEqual(['first']);
    await clock.advance('10m');
    expect(done).toEqual(['first', 'second']);
  });

  test('two servers never run the same job', async () => {
    const other = createJobs({ database: kit.server.database, clock, log: ctx.log });
    const seen: string[] = [];
    other.handle('test.step', async ({ name }) => void seen.push(name));
    work = async (name) => void seen.push(name);
    for (let i = 0; i < 20; i += 1) await plan(`shared:${i}`, '0s');

    await Promise.all([kit.server.jobs.runDue(), other.runDue()]);
    expect(seen.sort()).toEqual(Array.from({ length: 20 }, (_, i) => `shared:${i}`).sort());
  });
});
