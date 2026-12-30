import { createHash } from 'node:crypto';
import type { TestProject } from 'vitest/node';
import { schemaSql } from '../../scripts/schema.ts';
import { admin } from './database.ts';

declare module 'vitest' {
  interface ProvidedContext {
    template: string;
  }
}

const OLD_TEST = 2 * 60 * 60 * 1000;

/**
 * Runs once before all tests: starts PostgreSQL and makes a template with the tables as they are in the code now. The
 * name holds a hash of the tables, so everybody on this PC can work on a different version of them at the same time.
 */
export default async function setup(project: TestProject): Promise<void> {
  const pgTool = new URL('../../../tool/pg.mjs', import.meta.url).href;
  const { start } = (await import(pgTool)) as { start: () => Promise<unknown> };
  await start();

  const statements = await schemaSql();
  const template = `fb_tpl_${createHash('sha256').update(statements.join('\n')).digest('hex').slice(0, 16)}`;
  await admin(async (client) => {
    // One at a time on this PC, the others find the finished template.
    await client.query('select pg_advisory_lock(54329)');
    const { rows } = await client.query<{ datname: string }>('select datname from pg_database');
    const names = rows.map((row) => row.datname);
    for (const name of names) {
      const madeAt = Number(/^fb_test_(\d+)_/.exec(name)?.[1] ?? Number.POSITIVE_INFINITY);
      if (madeAt < Date.now() - OLD_TEST) await client.query(`drop database if exists ${name} with (force)`);
    }
    if (names.includes(template)) return;
    const draft = `${template}_draft`;
    await client.query(`drop database if exists ${draft} with (force)`);
    await client.query(`create database ${draft}`);
    await admin((inside) => inside.query(statements.join('\n')), draft);
    await client.query(`alter database ${draft} rename to ${template}`);
  });
  project.provide('template', template);
}
