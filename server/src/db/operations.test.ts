import { readFile } from 'node:fs/promises';
import { sql } from 'drizzle-orm';
import { expect, test } from 'vitest';
import { createKit } from '../testing/kit.ts';

// Whoever needs these questions is in a hurry, perhaps years after somebody has changed a table.

const kit = await createKit();

test('the questions to the database in docs/OPERATIONS.md fit the tables and find one phone and its messages', async () => {
  const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
  await ayse.post('/sirens', { id: crypto.randomUUID(), memberIds: [can.id], message: null });
  const text = await readFile(new URL('../../../docs/OPERATIONS.md', import.meta.url), 'utf8');
  const questions = [...text.matchAll(/```sql\n([^]*?)```/g)].map(([, question = '']) => question);
  const [phones, messages, jobs] = questions;
  if (!phones || !messages || !jobs) throw new Error('They are gone from the document');

  const ask = async (question: string, name: string, value: string) => {
    expect(question).toContain(`:'${name}'`);
    return (await kit.ctx.db.execute(sql.raw(question.replace(`:'${name}'`, `'${value}'`)))).rows;
  };
  const [phone, ...others] = await ask(phones, 'address', can.email);
  expect([phone?.revoked_at, others]).toEqual([null, []]);
  const sent = await ask(messages, 'device', String(phone?.id));
  expect(sent.map(({ type }) => type)).toContain('siren.start');
  expect((await kit.ctx.db.execute(sql.raw(jobs))).rows).toEqual([]);
});
