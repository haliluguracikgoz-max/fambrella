import { readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { readEnv } from '../src/core/env.ts';
import * as schema from '../src/db/schema/index.ts';
import { kit, unsafe } from './schema.ts';

/**
 * node scripts/db.ts push       brings the development database to the tables in the code. If that fails: reset
 * node scripts/db.ts reset      the same after deleting everything
 * node scripts/db.ts migration  writes what the live server does not have yet into one more migration
 *
 * What it writes is applied by `migrate.ts`.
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

type Tables = ReturnType<typeof kit.generateDrizzleJson>;
interface Entry {
  idx: number;
  version: string;
  when: number;
  tag: string;
  breakpoints: boolean;
}

/**
 * How many migrations the live server has: they are never touched again. What changes the tables after them stands in
 * one more file, which is written anew each time until it is live as well. Whoever deploys raises this number.
 */
const LIVE = 2;
const A_DAY = 86_400_000;

/** The format `drizzle-orm` reads: files of statements and a journal that lists them. */
async function migration(): Promise<void> {
  const number = (idx: number) => String(idx).padStart(4, '0');
  const read = async <T>(file: string) => JSON.parse(await readFile(`${folder}/${file}`, 'utf8')) as T;
  const write = (file: string, content: unknown) =>
    writeFile(
      `${folder}/${file}`,
      typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`,
    );

  const journal = await read<{ entries: Entry[] }>('meta/_journal.json');
  const live = journal.entries.slice(0, LIVE);
  const last = live.at(-1);
  if (!last || live.length < LIVE) throw new Error(`drizzle/ has fewer than ${LIVE} migrations`);
  for (const { idx, tag } of journal.entries.slice(LIVE)) {
    await rm(`${folder}/${tag}.sql`, { force: true });
    await rm(`${folder}/meta/${number(idx)}_snapshot.json`, { force: true });
  }

  const before = await read<Tables>(`meta/${number(last.idx)}_snapshot.json`);
  const now = kit.generateDrizzleJson(schema, before.id);
  const changes = await kit.generateMigration(before, now);
  const next: Entry = { ...last, idx: LIVE, when: last.when + A_DAY, tag: `${number(LIVE)}_next` };
  if (changes.length > 0) {
    await write(`${next.tag}.sql`, `${changes.join('\n--> statement-breakpoint\n')}\n`);
    await write(`meta/${number(LIVE)}_snapshot.json`, now);
  }
  await write('meta/_journal.json', { ...journal, entries: changes.length > 0 ? [...live, next] : live });
  say(`drizzle/: ${changes.length} changes after what is live`);

  const dangers = changes.filter(unsafe);
  if (dangers.length > 0) {
    throw new Error(`The live server would fail or lose something:\n${dangers.join('\n')}`);
  }
}

const commands: Record<string, () => Promise<void>> = {
  push,
  async reset() {
    await inServer((client) => client.query(`drop database if exists "${name}" with (force)`));
    await push();
  },
  migration,
};
const command = commands[process.argv[2] ?? ''];
if (!command) throw new Error(`Use one of: ${Object.keys(commands).join(', ')}`);
await command();
