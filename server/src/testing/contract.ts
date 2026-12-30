import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fastify from 'fastify';
import { z } from 'zod';
import type { Ctx } from '../core/ctx.ts';
import { readEnv } from '../core/env.ts';
import { ERROR_STATUS } from '../core/errors.ts';
import { useZod } from '../core/http.ts';
import type { Today } from '../core/today.ts';
import { ScreenFrame } from '../core/ws.ts';
import { modules } from '../modules/index.ts';
import { declared, type Fields, silent } from './declared.ts';

type Schema = z.core.JSONSchema.BaseSchema;

/** What one call takes and answers, as JSON Schema. What is missing here, the call does not have. */
interface Call {
  path?: Schema;
  query?: Schema;
  body?: Schema;
  /** By status. Null: an answer without a body. */
  answers: Record<string, Schema | null>;
}

/** Everything the app and the server have to agree about. The tests of the app hold their invented server to it. */
interface Contract {
  note: string;
  calls: Record<string, Call>;
  /** The codes of errors, and the status each comes with. */
  errors: Record<string, number>;
  /** What an open screen says over the live connection. */
  frames: Schema;
  /** By type, with the fields of the data: what an open screen is told, what the feed lists, what lies in the bell. */
  events: Record<string, Fields | null>;
  feed: Record<string, Fields | null>;
  notifications: Record<string, Fields | null>;
  silent: Record<string, string[]>;
}

const FILE = join(import.meta.dirname, '../../../docs/api/contract.json');

/** The pattern of these is long and says no more than their name. */
const NAMED = new Set(['uuid', 'date', 'date-time']);

/**
 * As it goes over the wire: a time is text there. Requests are decoded and answers encoded, so in both it is the input
 * of a shape that is JSON. What a shape does not name is refused here, although the server only drops it: whoever sends
 * it believes that it arrives.
 */
function wire(schema: unknown): Schema {
  const { $schema: _, ...shape } = z.toJSONSchema(schema as z.ZodType, {
    io: 'input',
    unrepresentable: 'any',
    override({ zodSchema, jsonSchema }) {
      const { def } = zodSchema._zod;
      if (def.type === 'object' && !def.catchall) jsonSchema.additionalProperties = false;
      if (NAMED.has(jsonSchema.format ?? '')) delete jsonSchema.pattern;
    },
  });
  return shape;
}

/** Stands in for whatever a module wants while it registers. No route is ever called. */
const nothing: unknown = new Proxy(() => undefined, { get: () => nothing, apply: () => undefined });

/** Asks the real modules, not a list that somebody keeps. */
async function contract(): Promise<Contract> {
  const calls: Record<string, Call> = {};
  const day: Record<string, Schema> = {};
  const app = useZod(fastify());
  app.addHook('onRoute', ({ method, url, schema }) => {
    if (typeof method !== 'string' || method === 'HEAD' || method === 'OPTIONS') return;
    const { params, querystring, body, response } = schema ?? {};
    calls[`${method} ${url.replace(/^\/v1/, '').replace(/\/$/, '')}`] = {
      ...(params ? { path: wire(params) } : {}),
      ...(querystring ? { query: wire(querystring) } : {}),
      ...(body ? { body: wire(body) } : {}),
      answers: Object.fromEntries(
        Object.entries(response ?? {}).map(([status, shape]) => [
          status,
          status === '204' ? null : wire(shape),
        ]),
      ),
    };
  });

  const known: Record<PropertyKey, unknown> = {
    env: readEnv({ APP_ENV: 'test' }),
    // As in production, the calls for trying things out stay away.
    dev: undefined,
    today: { contribute: (part, schema) => void (day[part] = wire(schema)) } satisfies Pick<
      Today,
      'contribute'
    >,
  };
  const ctx = new Proxy(known, { get: (_, key) => (key in known ? known[key] : nothing) });
  for (const module of modules) await module.register(app, ctx as unknown as Ctx);
  await app.close();

  // Its own shape knows only that there are parts, because each is described by the module it comes from.
  Object.assign(calls['GET /families/:fid/today']!.answers['200']!.properties!, day);
  return {
    note: 'Written by the server with "npm run contract". Its tests fail while this file is old.',
    calls: Object.fromEntries(Object.entries(calls).toSorted(([a], [b]) => (a < b ? -1 : 1))),
    errors: ERROR_STATUS,
    frames: wire(ScreenFrame),
    events: declared('ScreenEvents'),
    feed: declared('FeedTypes'),
    notifications: declared('NotificationTypes'),
    silent: silent(),
  };
}

export const contractFile = {
  path: FILE,
  read: () => readFileSync(FILE, 'utf8').replaceAll('\r\n', '\n'),
  fresh: async () => `${JSON.stringify(await contract(), null, 1)}\n`,
};
