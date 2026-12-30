import { expect, test } from 'vitest';
import { createPulse } from './pulse.ts';

test('a server is well while its database answered within the last minutes, and not before it has once', async () => {
  let now = 0;
  let isThere = false;
  let asked = 0;
  const isWell = createPulse(
    async () => {
      asked += 1;
      if (!isThere) throw new Error('no connection');
    },
    () => now,
  );
  expect(await isWell()).toBe(false);

  isThere = true;
  expect(await isWell()).toBe(true);
  isThere = false;
  now = 4 * 60_000;
  expect(await isWell()).toBe(true);
  now = 5 * 60_000;
  expect(await isWell()).toBe(false);
  isThere = true;
  expect(await isWell()).toBe(true);
  expect(asked).toBe(5);
});

test('a database that hangs is asked once and not again and again', async () => {
  let asked = 0;
  const isWell = createPulse(() => {
    asked += 1;
    return new Promise(() => {});
  });
  expect(await Promise.all([isWell(), isWell(), isWell()])).toEqual([false, false, false]);
  expect(asked).toBe(1);
});
