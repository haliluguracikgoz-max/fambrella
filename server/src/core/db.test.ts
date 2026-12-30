import { AsyncLocalStorage } from 'node:async_hooks';
import { eq, sql } from 'drizzle-orm';
import { expect, test } from 'vitest';
import { users } from '../db/schema/index.ts';
import { createKit } from '../testing/kit.ts';

const kit = await createKit();
const { db, afterCommit, reading } = kit.ctx;

const nameOf = async (id: string) =>
  (await db.select({ name: users.displayName }).from(users).where(eq(users.id, id)))[0]?.name;
const rename = (id: string, name: string) =>
  db.update(users).set({ displayName: name }).where(eq(users.id, id));

test('two transactions that wait for each other both succeed, and their effects run once', async () => {
  const [one, two] = [await kit.user('One'), await kit.user('Two')];
  const effects: string[] = [];
  let meet = () => {};
  const both = new Promise<void>((resolve) => {
    meet = resolve;
  });
  let arrived = 0;
  const crossed = (name: string, first: string, second: string) =>
    db.transaction(async () => {
      await rename(first, name);
      await afterCommit(() => void effects.push(name));
      arrived += 1;
      if (arrived === 2) meet();
      await both;
      await rename(second, name);
    });
  await Promise.all([crossed('a', one.id, two.id), crossed('b', two.id, one.id)]);
  expect(effects.toSorted()).toEqual(['a', 'b']);
  // The one that had to begin again came last, for both people.
  expect(await nameOf(one.id)).toBe(await nameOf(two.id));
});

test('a collision is tried three times, any other error once', async () => {
  let tries = 0;
  const failing = (code: string) =>
    db.transaction(async () => {
      tries += 1;
      await db.transaction(async () => {
        await db.execute(sql.raw(`do $$ begin raise exception 'no' using errcode = '${code}'; end $$`));
      });
    });
  await expect(failing('40001')).rejects.toThrow();
  expect(tries).toBe(3);
  tries = 0;
  await expect(failing('23505')).rejects.toThrow();
  expect(tries).toBe(1);
});

test('what an inner transaction left to do is forgotten when only that one fails', async () => {
  const { id } = await kit.user('One');
  const effects: string[] = [];
  await db.transaction(async () => {
    await afterCommit(() => void effects.push('outer'));
    await db
      .transaction(async () => {
        await rename(id, 'inner');
        await afterCommit(() => void effects.push('inner'));
        throw new Error('no');
      })
      .catch(() => {});
    expect(effects).toEqual([]);
  });
  expect(effects).toEqual(['outer']);
  expect(await nameOf(id)).not.toBe('inner');
});

test('what comes first after a transaction does not wait for the rest', async () => {
  const effects: string[] = [];
  await db.transaction(async () => {
    await afterCommit(() => void effects.push('slow'));
    await db.transaction(async () => {
      await afterCommit(() => void effects.push('alarm'), { first: true });
      await afterCommit(() => void effects.push('slower'));
    });
    await afterCommit(() => void effects.push('second alarm'), { first: true });
  });
  expect(effects).toEqual(['alarm', 'second alarm', 'slow', 'slower']);
});

test('whoever only reads gets one answer to the same question, until they write something', async () => {
  const { id } = await kit.user('One');
  const elsewhere = AsyncLocalStorage.snapshot();
  await rename(id, 'One');
  await reading(async () => {
    expect(await nameOf(id)).toBe('One');
    await elsewhere(async () => await rename(id, 'Two'));
    expect(await nameOf(id)).toBe('One');

    await rename(id, 'Three');
    expect(await nameOf(id)).toBe('Three');
    await db.transaction(async () => await rename(id, 'Four'));
    expect(await nameOf(id)).toBe('Four');
  });
});

test('what was only started by whoever reads, and goes on afterwards, asks anew', async () => {
  const { id } = await kit.user('One');
  let goOn = () => {};
  const after = new Promise<void>((resolve) => {
    goOn = resolve;
  });
  const { started } = await reading(async () => {
    await nameOf(id);
    return { started: after.then(() => nameOf(id)) };
  });
  await rename(id, 'Two');
  goOn();
  expect(await started).toBe('Two');
});
