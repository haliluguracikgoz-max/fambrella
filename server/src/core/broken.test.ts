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
