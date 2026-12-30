import { createRequire } from 'node:module';
import type * as Kit from 'drizzle-kit/api';
import * as schema from '../src/db/schema/index.ts';

/** Its CommonJS build is the one that works everywhere. */
export const kit = createRequire(import.meta.url)('drizzle-kit/api') as typeof Kit;

/** The statements that create every table from nothing. */
export async function schemaSql(): Promise<string[]> {
  return kit.generateMigration(kit.generateDrizzleJson({}), kit.generateDrizzleJson(schema));
}
