import { sql } from 'drizzle-orm';
import { expect, test } from 'vitest';
import { createKit } from '../testing/kit.ts';
import { describeError } from './log.ts';

const { ctx } = await createKit();
const EMAIL = 'ayse@example.com';

/** What the log says about work that fails. */
const failing = async (work: () => unknown): Promise<string> => {
  try {
    await work();
  } catch (error) {
    return JSON.stringify(describeError(error));
  }
  throw new Error('It did not fail');
};

test('what somebody has entered stays out of the log when the database refuses it', async () => {
  const ofWrongForm = await failing(() => ctx.db.execute(sql`select ${EMAIL}::text::uuid`));
  expect(ofWrongForm).toContain('22P02');
  const twice = await failing(() =>
    ctx.db.execute(sql`insert into jobs (key, kind, payload, run_at) select ${EMAIL}, 'x', '{}', now()
      from generate_series(1, 2)`),
  );
  expect(twice).toContain('23505');
  for (const line of [ofWrongForm, twice]) expect(line).not.toContain(EMAIL);
});

test('and when it is not the text we expected', async () => {
  const line = await failing(() => JSON.parse(`${EMAIL} is no JSON`));
  expect(line).toContain('SyntaxError');
  expect(line).not.toContain('ayse');
  expect(await failing(() => Promise.reject(new Error('The bucket is gone')))).toContain(
    'The bucket is gone',
  );
});
