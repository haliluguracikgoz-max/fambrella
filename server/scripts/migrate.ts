import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { readEnv } from '../src/core/env.ts';

/**
 * Brings the database of the server to the tables in `drizzle/`. Production runs it before every start; when nothing
 * is new it does nothing.
 */
const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url));
const client = new pg.Client({ connectionString: readEnv(process.env).DATABASE_URL });
await client.connect();
try {
  const db = drizzle(client);
  // The other half of `migrate` only looks at how many there are.
  const known = readMigrationFiles({ migrationsFolder }).map(({ hash }) => hash);
  const { rows } = await db.execute<{ there: boolean }>(
    sql`select to_regclass('drizzle.__drizzle_migrations') is not null as there`,
  );
  const applied = rows[0]?.there
    ? await db.execute<{ hash: string }>(
        sql`select hash from drizzle.__drizzle_migrations order by created_at`,
      )
    : { rows: [] };
  if (applied.rows.some(({ hash }, index) => hash !== known[index])) {
    throw new Error(
      'This database was made from other migrations than these. Before the first release, when nothing in it counts: ' +
        'drop schema public cascade; create schema public; drop schema drizzle cascade; and deploy again.',
    );
  }
  await migrate(db, { migrationsFolder });
  process.stdout.write(`The database is up to date, ${known.length - applied.rows.length} new\n`);
} finally {
  await client.end();
}
