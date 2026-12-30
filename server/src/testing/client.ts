import type { InjectOptions, LightMyRequestResponse as Response } from 'fastify';
import type { ErrorCode } from '../core/errors.ts';
import type { App } from '../core/http.ts';

// Tests read answers freely; the server has already checked them against its schemas.
// oxlint-disable-next-line typescript/no-explicit-any
export type Json = any;

export interface Failure {
  code: ErrorCode;
  message: string;
  details: Json;
}

/** `await` it for the answer. A request that fails also fails the test, unless it was expected with `fails`. */
export interface Call extends PromiseLike<Json> {
  /** `await stranger.get('/').fails('not_found')` */
  fails(code: ErrorCode): Promise<Failure>;
  /** Status, headers and body as they are. */
  raw(): Promise<Response>;
}

export interface Client {
  get(path: string, query?: Record<string, string | number | undefined>): Call;
  post(path: string, body?: unknown): Call;
  put(path: string, body?: unknown): Call;
  patch(path: string, body?: unknown): Call;
  delete(path: string, body?: unknown): Call;
}

const read = (response: Response): Json => {
  if (response.body === '') return undefined;
  return String(response.headers['content-type']).includes('json')
    ? JSON.parse(response.body)
    : response.rawPayload;
};

export function createClient(
  app: () => App,
  base: string,
  headers: () => Promise<Record<string, string>>,
  settle: () => Promise<void>,
): Client {
  const call = (
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    rest: InjectOptions,
  ): Call => {
    const url = path === '/' ? base : base + path;
    const send = async () => {
      const response = await app().inject({ method, url, headers: await headers(), ...rest });
      await settle();
      return response;
    };
    const answer = async () => {
      const response = await send();
      if (response.statusCode >= 400) {
        throw new Error(`${method} ${url} answered ${response.statusCode}: ${response.body}`);
      }
      return read(response);
    };
    return {
      // oxlint-disable-next-line unicorn/no-thenable -- so that a call can simply be awaited
      then: (resolve, reject) => answer().then(resolve, reject),
      raw: send,
      async fails(code) {
        const response = await send();
        const body = read(response);
        if (body?.error?.code !== code) {
          throw new Error(
            `${method} ${url} should fail with ${code}, but answered ${response.statusCode}: ${response.body}`,
          );
        }
        return body.error;
      },
    };
  };
  const withBody = (body: unknown): InjectOptions => (body === undefined ? {} : { payload: body as object });
  return {
    get(path, query = {}) {
      const entries = Object.entries(query).filter(([, value]) => value !== undefined);
      return call('GET', path, {
        query: Object.fromEntries(entries.map(([key, value]) => [key, String(value)])),
      });
    },
    post: (path, body) => call('POST', path, withBody(body)),
    put: (path, body) => call('PUT', path, withBody(body)),
    patch: (path, body) => call('PATCH', path, withBody(body)),
    delete: (path, body) => call('DELETE', path, withBody(body)),
  };
}
