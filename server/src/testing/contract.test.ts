import { expect, test } from 'vitest';
import { contractFile } from './contract.ts';

/**
 * The tests of the app hold every request and every invented answer against `docs/api/contract.json`. Whoever changes a
 * shape here writes the file anew, and then the app says what it has to change.
 */
test('the contract with the app is what the server really takes and answers', async () => {
  const isFresh = (await contractFile.fresh()) === contractFile.read();
  expect(isFresh, 'docs/api/contract.json is old. Run "npm run contract" in server/ and commit it.').toBe(
    true,
  );
});
