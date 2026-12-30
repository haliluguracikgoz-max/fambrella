import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { databaseAge } from '../../db/schema/index.ts';
import type { Db } from '../db.ts';
import type { Logger } from '../log.ts';
import type { FileStore } from '../media/files.ts';
import type { Clock } from '../time.ts';

/** How far a database had come, and when. */
const Step = z.object({ step: z.int(), at: z.coerce.date() });
export type Step = z.output<typeof Step>;

/**
 * Notices that the database is an old one, because a backup was put back. The database counts its steps, one every
 * minute, and writes each into the file store as well, which has no backups. Nothing but an old copy can be behind it.
 */
export interface Age {
  /** Compares, and takes the next step if all is well. */
  check(): Promise<void>;
  /** What the last `check` has seen. Then nobody may use this server until `scripts/restored.ts` has run. */
  isOld(): boolean;
  /** Both sides. For the script, which must not go on when the file store does not answer. */
  read(): Promise<{ here: Step | null; there: Step | null }>;
  /** This database is the one that counts from now on. A server that still runs with another one will notice it. */
  lead(): Promise<void>;
}

const NAME = 'system/step';
/** So far ahead that a server with another database cannot catch up before it looks. */
const LEAD = 1000;

export function createAge(ctx: { db: Db; files: FileStore; clock: Clock; log: Logger }): Age {
  const { db, files, clock, log } = ctx;
  let isBehind = false;

  const read: Age['read'] = async () => {
    // First the file store: whatever stands there was in the database before.
    const bytes = await files.read(NAME);
    const there = bytes && Step.parse(JSON.parse(bytes.toString()));
    const [here = null] = await db.select().from(databaseAge);
    return { here, there };
  };

  const go = async (from: number, by: number): Promise<void> => {
    const at = clock.now();
    const [row] = await db
      .insert(databaseAge)
      .values({ id: 1, step: from + by, at })
      .onConflictDoUpdate({
        target: databaseAge.id,
        set: { step: sql`greatest(${databaseAge.step}, ${from}::int) + ${by}::int`, at },
      })
      .returning({ step: databaseAge.step, at: databaseAge.at });
    await files.write(NAME, Buffer.from(JSON.stringify(row)), 'application/json');
  };

  return {
    read,
    isOld: () => isBehind,

    async check() {
      try {
        const { here, there } = await read();
        // A new and empty database next to files that were there before is no old one.
        isBehind = here !== null && there !== null && here.step < there.step;
        if (here && !there) log.error({}, 'these files know nothing of this database');
        if (!isBehind) return await go(here?.step ?? there?.step ?? 0, 1);
        const missing = { from: here?.at, until: there?.at };
        log.error(
          missing,
          'an old database was put back: nobody is let in until scripts/restored.ts has run',
        );
      } catch (error) {
        // A server that stays away because of its files would be worse than one that finds out a minute later.
        log.warn({ err: error }, 'nobody knows whether this database is an old one');
      }
    },

    async lead() {
      const { here, there } = await read();
      await go(Math.max(here?.step ?? 0, there?.step ?? 0), LEAD);
      isBehind = false;
    },
  };
}
