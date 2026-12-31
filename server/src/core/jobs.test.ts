import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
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
ctx.jobs.handle(
  'test.watch',
  async ({ name }) => {
    await work(name);
    done.push(name);
  },
  { endless: true },
);
const plan = (key: string, wait: Parameters<typeof plus>[1], name = key) =>
  ctx.jobs.schedule({ key, kind: 'test.step', runAt: plus(clock.now(), wait), payload: { name } });

/** Holds a handler until the test lets it go on. */
function gate() {
  let release = () => {};
  const stuck = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { stuck, release: () => release() };
}

afterEach(() => {
  done.length = 0;
  work = async () => {};
});

/** Waits for a mail service that never answers. */
const answer = gate();
let hanging = 0;
ctx.jobs.handle(
  'test.waits',
  async () => {
    hanging += 1;
    await answer.stuck;
  },
  { transaction: false },
);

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

  test('one that looks after somebody is never given up, and goes on once its mistake is repaired', async () => {
    work = async () => {
      throw new Error('a mistake of ours');
    };
    const job = (runAt: Date) =>
      ({ key: 'watch', kind: 'test.watch', runAt, payload: { name: 'watch' } }) as const;
    await ctx.jobs.schedule(job(clock.now()));
    await clock.advance('30h');
    expect(kit.errors().filter((error) => error.givenUp)).toEqual([]);

    work = async () => {};
    await clock.advance('15m');
    expect(done).toEqual(['watch']);
  });

  test('`ensure` begins again what was given up', async () => {
    work = async () => {
      throw new Error('a mistake of ours');
    };
    await plan('hourly', '1m');
    await clock.advance('30h');
    kit.errors();

    work = async () => {};
    await ctx.jobs.ensure({
      key: 'hourly',
      kind: 'test.step',
      runAt: clock.now(),
      payload: { name: 'hourly' },
    });
    await kit.settle();
    expect(done).toEqual(['hourly']);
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
    const other = createJobs({
      database: kit.server.database,
      clock,
      log: ctx.log,
      neighbour: ctx.neighbour,
    });
    const seen: string[] = [];
    other.handle('test.step', async ({ name }) => void seen.push(name));
    work = async (name) => void seen.push(name);
    for (let i = 0; i < 20; i += 1) await plan(`shared:${i}`, '0s');

    await Promise.all([kit.server.jobs.runDue(), other.runDue()]);
    expect(seen.sort()).toEqual(Array.from({ length: 20 }, (_, i) => `shared:${i}`).sort());
  });

  test('those of a kind can be run at once, whenever they were to run, and it is said when one fails', async () => {
    ctx.jobs.handle('test.other', async ({ name }) => {
      await work(name);
      done.push(name);
    });
    const planOther = (name: string, wait: Parameters<typeof plus>[1]) =>
      ctx.jobs.schedule({ key: name, kind: 'test.other', runAt: plus(clock.now(), wait), payload: { name } });
    await plan('untouched', '1h');
    await planOther('today', '1h');
    await planOther('someday', '300d');
    expect(await kit.server.jobs.runNow(['test.other'])).toBe(true);
    expect(done).toEqual(['someday', 'today']);

    await planOther('broken', '1h');
    work = async () => Promise.reject(new Error('no'));
    expect(await kit.server.jobs.runNow(['test.other'])).toBe(false);
    kit.errors();
    // At once again, and not only when it would be tried again anyway.
    work = async () => {};
    expect(await kit.server.jobs.runNow(['test.other'])).toBe(true);
    expect(done).toEqual(['someday', 'today', 'broken']);
    await ctx.jobs.cancel('untouched');
  });

  test('those that wait for somebody else, a mail service that hangs, take no place from an alarm', async () => {
    for (let i = 0; i < 30; i += 1) {
      const key = `slow:${i}`;
      await ctx.jobs.schedule({ key, kind: 'test.waits', runAt: clock.now(), payload: { name: key } });
    }
    kit.server.jobs.start();
    try {
      await expect.poll(() => hanging, { timeout: 10_000 }).toBeGreaterThan(3);
      await plan('alarm', '0s');
      await expect.poll(() => done, { timeout: 10_000 }).toEqual(['alarm']);
      expect(hanging).toBe(4);
    } finally {
      await ctx.jobs.cancel('slow');
      answer.release();
      await kit.server.jobs.stop();
    }
  });

  test('no more are taken than asked for, however small PostgreSQL believes the table to be', async () => {
    const more = ['one', 'two', 'three', 'four', 'five', 'six'];
    await ctx.db.delete(table);
    await plan('zero', '0s');
    await ctx.db.execute(sql`analyze ${table}`);
    for (const key of more) await plan(key, '0s');

    // What is taken and not run stays away for a minute, and the test clock would creep towards it.
    expect(await kit.server.jobs.runDue()).toBe(1 + more.length);
    expect(done.toSorted()).toEqual(['zero', ...more].toSorted());
  });

  test('what a dead server had begun is taken over at once, and what it does after that counts no more', async () => {
    const { id } = await kit.user('Can');
    const rename = async (name: string) => {
      await ctx.db.update(users).set({ displayName: name }).where(eq(users.id, id));
    };
    const dying = createJobs({
      database: kit.server.database,
      clock,
      log: ctx.log,
      neighbour: ctx.neighbour,
    });
    const { stuck, release } = gate();
    let began = 0;
    dying.handle('test.step', async () => {
      began += 1;
      await stuck;
      await rename('by the dead one');
    });
    await plan('orphan', '0s');
    const last = dying.runDue();
    await expect.poll(() => began).toBe(1);
    work = async () => rename('by the new one');
    await kit.server.jobs.runDue();
    expect(done).toEqual([]);

    await kit.server.jobs.takeOver();
    await kit.server.jobs.runDue();
    expect(done).toEqual(['orphan']);
    release();
    await last;
    const [person] = await ctx.db.select().from(users).where(eq(users.id, id));
    expect(person?.displayName).toBe('by the new one');
  });

  test('one that is cancelled or planned anew while it runs leaves nothing behind', async () => {
    const { id } = await kit.user('Can');
    const changes = [() => ctx.jobs.cancel('trip'), () => plan('trip:late', '1h', 'anew')];
    for (const change of changes) {
      const { stuck, release } = gate();
      let hasBegun = false;
      work = async (name) => {
        if (name === 'anew') return;
        hasBegun = true;
        await stuck;
        await ctx.db.update(users).set({ displayName: 'too late' }).where(eq(users.id, id));
      };
      await plan('trip:late', '0s');
      const running = kit.server.jobs.runDue();
      await expect.poll(() => hasBegun).toBe(true);
      await change();
      release();
      await running;
      const [person] = await ctx.db.select().from(users).where(eq(users.id, id));
      expect(person?.displayName).not.toBe('too late');
    }
    done.length = 0;
    await clock.advance('1h');
    expect(done).toEqual(['anew']);
  });

  test('one that plans itself for later does not push aside what was planned or cancelled meanwhile', async () => {
    const { id } = await kit.user('Can');
    const story = async (meanwhile: () => Promise<void>) => {
      const { stuck, release } = gate();
      let hasBegun = false;
      work = async (name) => {
        if (name !== 'first') return;
        hasBegun = true;
        await stuck;
        await ctx.db.update(users).set({ displayName: 'too late' }).where(eq(users.id, id));
        await plan('look', '30m', 'by itself');
      };
      await plan('look', '0s', 'first');
      const running = kit.server.jobs.runDue();
      await expect.poll(() => hasBegun).toBe(true);
      await meanwhile();
      release();
      await running;
      await clock.advance('1h');
      const [person] = await ctx.db.select().from(users).where(eq(users.id, id));
      expect(person?.displayName).not.toBe('too late');
      return done.splice(0);
    };

    expect(await story(() => plan('look', '1m', 'sooner'))).toEqual(['sooner']);
    expect(await story(() => ctx.jobs.cancel('look'))).toEqual([]);
  });

  test('one can be planned again by what comes after it', async () => {
    work = async (name) => {
      if (name === 'first') await ctx.afterCommit(() => plan('round', '10m', 'second'));
    };
    await plan('round', '0s', 'first');
    await clock.advance('1h');
    expect(done).toEqual(['first', 'second']);
  });

  test('one that keeps itself alive with `ensure` is there again afterwards', async () => {
    work = async (name) => {
      if (name !== 'first') return;
      await ctx.jobs.ensure({
        key: 'round',
        kind: 'test.step',
        runAt: plus(clock.now(), '10m'),
        payload: { name: 'second' },
      });
    };
    await plan('round', '0s', 'first');
    await clock.advance('1h');
    expect(done).toEqual(['first', 'second']);
  });

  test('one that was taken and never run comes back by itself after a minute', async () => {
    await plan('forgotten', '0s');
    // A server that took it and was gone in the same moment, and nobody knows that it is gone.
    await ctx.db
      .update(table)
      .set({ claim: randomUUID(), claimedUntil: plus(clock.now(), '1m'), attempts: 1 });
    await clock.advance('59s');
    expect(done).toEqual([]);
    await clock.advance('1s');
    expect(done).toEqual(['forgotten']);
  });

  test('one that takes longer than its lease is not started a second time by the same server', async () => {
    const { stuck, release } = gate();
    let began = 0;
    work = async () => {
      began += 1;
      await stuck;
    };
    await plan('slow', '0s');
    const first = kit.server.jobs.runDue();
    await expect.poll(() => began).toBe(1);
    clock.set(plus(clock.now(), '10m'));
    await kit.server.jobs.runDue();
    release();
    await first;
    expect(began).toBe(1);
    expect(done).toEqual(['slow']);
  });
});
