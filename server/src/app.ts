import multipart from '@fastify/multipart';
import { sql } from 'drizzle-orm';
import fastify, { type FastifyError } from 'fastify';
import { z } from 'zod';
import type { Server } from './core/context.ts';
import type { FbModule } from './core/ctx.ts';
import { AppError } from './core/errors.ts';
import { useZod, type App } from './core/http.ts';
import { langFromHeader } from './core/i18n.ts';
import { registerSockets } from './core/sockets.ts';
import { modules as allModules } from './modules/index.ts';

const HEADERS = {
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'cross-origin-resource-policy': 'same-site',
  'referrer-policy': 'no-referrer',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
};

/** Errors of Fastify itself, such as broken JSON, become ours. Anything else is our own mistake. */
function toAppError(error: FastifyError | AppError): AppError {
  if (error instanceof AppError) return error;
  const { statusCode = 500 } = error;
  return new AppError(statusCode >= 400 && statusCode < 500 ? 'invalid_request' : 'internal');
}

export async function buildApp(server: Server, modules: FbModule[] = allModules): Promise<App> {
  const { ctx } = server;
  const app = useZod(
    fastify({ bodyLimit: 256 * 1024, forceCloseConnections: true, exposeHeadRoutes: false }),
  );

  app.addHook('onRequest', async (_req, reply) => {
    reply.headers(HEADERS);
  });
  // The route and not the address, because addresses contain codes and ids. No network address either.
  app.addHook('onResponse', async (req, reply) => {
    const { method, routeOptions } = req;
    const ms = Math.round(reply.elapsedTime);
    ctx.log.info({ method, route: routeOptions.url ?? 'unknown', status: reply.statusCode, ms }, 'request');
  });

  app.setNotFoundHandler(() => {
    throw new AppError('not_found');
  });
  app.setErrorHandler<FastifyError | AppError>((error, req, reply) => {
    const problem = toAppError(error);
    const { code, details, status } = problem;
    if (code === 'internal') ctx.log.error({ err: error, route: req.routeOptions.url }, 'a request failed');
    const reader =
      (req.reader as typeof req.reader | undefined) ?? langFromHeader(req.headers['accept-language']);
    const { key, params } = problem.text ?? { key: `errors.${code}` as const };
    if (typeof details.retryAfterSec === 'number') reply.header('retry-after', details.retryAfterSec);
    return reply.code(status).send({ error: { code, message: ctx.t(reader, key, params), details } });
  });

  app.get('/health', { schema: { response: { 200: z.object({ ok: z.literal(true) }) } } }, async () => {
    await ctx.db.execute(sql`select 1`);
    return { ok: true as const };
  });

  await app.register(multipart, {
    limits: { files: 1, fields: 5, fileSize: 8 * 1024 * 1024 },
    throwFileSizeLimit: true,
  });
  await registerSockets(app, server);
  for (const module of modules) await module.register(app, ctx);
  await app.ready();
  return app;
}
