import { setTimeout as sleep } from 'node:timers/promises';
import { sql } from 'drizzle-orm';
import { expect, test } from 'vitest';
import { createKit } from '../testing/kit.ts';

const kit = await createKit({ wire: true });

test('the server goes on when a connection breaks in the middle of a transaction', async () => {
  const { db } = kit.ctx;
  const running = db.transaction(async (tx) => {
    await tx.execute(sql`select 1`);
    kit.wire.cut();
    await sleep(100);
    kit.wire.mend();
    await tx.execute(sql`select 1`);
  });
  await expect(running).rejects.toThrow('Failed query');
  await db.execute(sql`select 1`);
});

test('connections that break at the first word of a transaction are not lost for ever', async () => {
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
  kit.wire.mend();
  expect(states(await inAll())).toEqual(new Set(['fulfilled']));
});
