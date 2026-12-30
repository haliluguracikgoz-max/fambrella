import { expect, test } from 'vitest';
import { createKit } from '../testing/kit.ts';

const kit = await createKit();

test('a phone comes back once a day, because reminders reach only seven days ahead', async () => {
  const { ayse } = await kit.family({ members: { ayse: 'owner' } });
  const versionNow = async () => (await ayse.phone.beat()).configVersion;
  const first = await versionNow();
  await kit.clock.advance('23h');
  expect(await versionNow()).toBe(first);
  await kit.clock.advance('1h');
  expect(await versionNow()).toBe(first + 1);
  expect(await versionNow()).toBe(first + 1);
  await kit.clock.advance('1d');
  expect(await versionNow()).toBe(first + 2);
});
