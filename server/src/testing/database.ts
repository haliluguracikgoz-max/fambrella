import { randomBytes } from 'node:crypto';
import pg from 'pg';

/** The local server started by `tool/pg.mjs`. */
const SERVER = process.env.TEST_DATABASE_SERVER ?? 'postgres://fambrella@127.0.0.1:54329';

export async function admin<T>(work: (client: pg.Client) => Promise<T>, database = 'postgres'): Promise<T> {
  const client = new pg.Client({ connectionString: `${SERVER}/${database}` });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** Every row, by table. */
export type Backup = Map<string, string>;

/** What a dump holds, without the tool for it, which not every computer has. */
export const takeBackup = (database: string): Promise<Backup> =>
  admin(async (client) => {
    // All tables at the same moment, although others go on writing.
    await client.query('begin isolation level repeatable read');
    const { rows } = await client.query<{ name: string }>(
      `select tablename as name from pg_tables where schemaname = 'public'`,
    );
    const backup: Backup = new Map();
    for (const { name } of rows) {
      const { rows: found } = await client.query<{ all: string }>(
        `select coalesce(jsonb_agg(t), '[]')::text as all from "${name}" t`,
      );
      backup.set(name, found[0]?.all ?? '[]');
    }
    return backup;
  }, database);

/** Into a new database, whose tables are empty. */
export const putBack = (backup: Backup, database: string): Promise<void> =>
  admin(async (client) => {
    // The tables point at each other, and this way their order does not matter.
    await client.query('set session_replication_role = replica');
    for (const [name, rows] of backup) {
      await client.query(
        `insert into "${name}" overriding system value select * from jsonb_populate_recordset(null::"${name}", $1)`,
        [rows],
      );
    }
    const { rows: counters } = await client.query<{ name: string; column: string }>(
      `select table_name as name, column_name as column from information_schema.columns
        where table_schema = 'public' and is_identity = 'YES'`,
    );
    for (const { name, column } of counters) {
      await client.query(
        `select setval(pg_get_serial_sequence('${name}', '${column}'), coalesce(max(${column}), 0) + 1) from "${name}"`,
      );
    }
  }, database);

export interface TestDatabase {
  name: string;
  url: string;
  drop(): Promise<void>;
}

/** A copy of the template that `setup.ts` prepared. Takes about a tenth of a second. */
export async function createDatabase(template: string): Promise<TestDatabase> {
  const name = `fb_test_${Date.now()}_${randomBytes(4).toString('hex')}`;
  await admin((client) => client.query(`create database ${name} template ${template}`));
  return {
    name,
    url: `${SERVER}/${name}`,
    async drop() {
      await admin((client) => client.query(`drop database if exists ${name} with (force)`));
    },
  };
}
