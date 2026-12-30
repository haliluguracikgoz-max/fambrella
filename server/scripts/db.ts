import { mkdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { readEnv } from '../src/core/env.ts';
import * as schema from '../src/db/schema/index.ts';
import { kit, schemaSql } from './schema.ts';

/**
 * node scripts/db.ts push       brings the development database to the tables in the code. If that fails: reset
 * node scripts/db.ts reset      the same after deleting everything
 * node scripts/db.ts migration  writes the first migration again. Only until the first release!
 * node scripts/db.ts migrate    applies the migrations, before the server starts in production
 */
const folder = fileURLToPath(new URL('../drizzle', import.meta.url));
const url = new URL(readEnv({ ...process.env, APP_ENV: 'development' }).DATABASE_URL);
const name = url.pathname.slice(1);
const say = (text: string) => process.stdout.write(`${text}\n`);

async function withClient<T>(address: string, work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: address });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

const inServer = <T>(work: (client: pg.Client) => Promise<T>) =>
  withClient(Object.assign(new URL(url), { pathname: '/postgres' }).href, work);

/** The database remembers the tables it was made from, so that only the difference is applied and the data stays. */
async function push(): Promise<void> {
  await inServer(async (client) => {
    const { rowCount } = await client.query('select 1 from pg_database where datname = $1', [name]);
    if (!rowCount) await client.query(`create database "${name}"`);
  });
  await withClient(url.href, async (client) => {
    await client.query('create schema if not exists development');
    await client.query('create table if not exists development.pushed (tables jsonb not null)');
    const { rows } = await client.query<{ tables: ReturnType<typeof kit.generateDrizzleJson> }>(
      'select tables from development.pushed',
    );
    const now = kit.generateDrizzleJson(schema);
    const changes = await kit.generateMigration(rows[0]?.tables ?? kit.generateDrizzleJson({}), now);
    await client.query('begin');
    for (const change of changes) await client.query(change);
    await client.query('delete from development.pushed');
    await client.query('insert into development.pushed values ($1)', [JSON.stringify(now)]);
    await client.query('commit');
    say(`${name}: ${changes.length} changes`);
  });
}

/** The format `drizzle-orm` reads: one file of statements and a journal that lists it. */
async function migration(): Promise<void> {
  const tag = '0000_first';
  const entry = { idx: 0, version: '7', when: Date.parse('2027-01-01T00:00:00Z'), tag, breakpoints: true };
  const write = (file: string, content: unknown) =>
    writeFile(
      `${folder}/${file}`,
      typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`,
    );
  await rm(folder, { recursive: true, force: true });
  await mkdir(`${folder}/meta`, { recursive: true });
  await write(`${tag}.sql`, `${(await schemaSql()).join('\n--> statement-breakpoint\n')}\n`);
  await write('meta/_journal.json', { version: '7', dialect: 'postgresql', entries: [entry] });
  await write('meta/0000_snapshot.json', kit.generateDrizzleJson(schema));
  say('drizzle/ was written again');
}

const commands: Record<string, () => Promise<void>> = {
  push,
  async reset() {
    await inServer((client) => client.query(`drop database if exists "${name}" with (force)`));
    await push();
  },
  migration,
  async migrate() {
    await withClient(url.href, (client) => migrate(drizzle(client), { migrationsFolder: folder }));
    say('The database is up to date');
  },
};
const command = commands[process.argv[2] ?? ''];
if (!command) throw new Error(`Use one of: ${Object.keys(commands).join(', ')}`);
await command();
