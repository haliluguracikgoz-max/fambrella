import type { z } from 'zod';
import type { FbModule } from '../core/ctx.ts';
import type { App } from '../core/http.ts';

export interface Route {
  method: string;
  /** For example `/v1/families/:fid/places/:id`. */
  url: string;
  /** The names in the address: `['fid', 'id']`. */
  params: string[];
  query?: z.ZodType;
  body?: z.ZodType;
}

/** Every route below `/v1` as the modules tell it to Fastify, by its name: `GET /v1/families/:fid/places`. */
export interface Listener {
  /** For `createKit({ modules: [listener.module] })`. */
  module: FbModule;
  routes: ReadonlyMap<string, Route>;
}

export function listenForRoutes(): Listener {
  const routes = new Map<string, Route>();
  return {
    routes,
    module: {
      name: 'listener',
      async register(app) {
        app.addHook('onRoute', ({ method: methods, url: address, schema = {} }) => {
          const url = address.replace(/\/$/, '');
          const params = [...url.matchAll(/:(\w+)/g)].map(([, name = '']) => name);
          const { body, querystring: query } = schema as { body?: z.ZodType; querystring?: z.ZodType };
          for (const method of [methods].flat()) {
            routes.set(`${method} ${url}`, { method, url, params, body, query });
          }
        });
      },
    },
  };
}

/** Where nobody is signed in. A test must be told of every new one, so that none is open by mistake. */
export const PUBLIC = [
  'POST /v1/auth/otp',
  'POST /v1/auth/verify',
  'POST /v1/auth/refresh',
  'POST /v1/auth/logout',
  'POST /v1/auth/delete',
  'GET /v1/invites/:code',
];

/** Only while somebody develops. A server that runs for people does not have them. */
export const FOR_DEVELOPMENT = [
  'GET /v1/dev/mail',
  'GET /v1/dev/clock',
  'POST /v1/dev/clock',
  'POST /v1/dev/licence',
];

/** Every address of the running server with its methods, also what does not come from a module: `GET /health`. */
export function addressesOf(app: App): string[] {
  const found: string[] = [];
  const path: string[] = [];
  for (const line of app.printRoutes({ commonPrefix: false }).split('\n')) {
    const [, indent = '', piece = '', methods = ''] =
      /^((?:[│ ] {3})*)[├└]── (\S+) \((.+)\)$/.exec(line) ?? [];
    if (piece === '') continue;
    path.length = indent.length / 4;
    path.push(piece);
    for (const method of methods.split(', ')) found.push(`${method} ${path.join('').replace(/\/$/, '')}`);
  }
  return found;
}
