import { createRequire } from 'node:module';
import type * as Kit from 'drizzle-kit/api';
import * as schema from '../src/db/schema/index.ts';

/** Its CommonJS build is the one that works everywhere. */
export const kit = createRequire(import.meta.url)('drizzle-kit/api') as typeof Kit;

/** The statements that create every table from nothing. */
export async function schemaSql(): Promise<string[]> {
  return kit.generateMigration(kit.generateDrizzleJson({}), kit.generateDrizzleJson(schema));
}

/**
 * Statements that a database with people in it does not survive, or that the version still running next to the new one
 * does not: during a deployment both use the same tables. Such a step is taken in two deployments, or by hand.
 */
export function unsafe(statement: string): boolean {
  if (/\bDROP (TABLE|COLUMN)\b|\bRENAME\b|\bSET NOT NULL\b|\bSET DATA TYPE\b/i.test(statement)) return true;
  return (
    /\bADD COLUMN\b/i.test(statement) && /\bNOT NULL\b/i.test(statement) && !/\bDEFAULT\b/i.test(statement)
  );
}
