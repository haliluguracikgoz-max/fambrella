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

export interface TestDatabase {
  url: string;
  drop(): Promise<void>;
}

/** A copy of the template that `setup.ts` prepared. Takes about a tenth of a second. */
export async function createDatabase(template: string): Promise<TestDatabase> {
  const name = `fb_test_${Date.now()}_${randomBytes(4).toString('hex')}`;
  await admin((client) => client.query(`create database ${name} template ${template}`));
  return {
    url: `${SERVER}/${name}`,
    async drop() {
      await admin((client) => client.query(`drop database if exists ${name} with (force)`));
    },
  };
}
