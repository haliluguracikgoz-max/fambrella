import multipart from '@fastify/multipart';
import { sql } from 'drizzle-orm';
import fastify, { type FastifyError } from 'fastify';
import { z } from 'zod';
import type { Server } from './core/context.ts';
import type { FbModule } from './core/ctx.ts';
import { AppError } from './core/errors.ts';
import { useZod, type App } from './core/http.ts';
import { langFromHeader } from './core/i18n.ts';
import { createPulse } from './core/pulse.ts';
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
  const { ctx, age } = server;
  const app = useZod(
    fastify({
      bodyLimit: 256 * 1024,
      exposeHeadRoutes: false,
      // Whoever still waits for an answer when the server stops gets it, and so does whoever asks at the last moment.
      forceCloseConnections: 'idle',
      return503OnClosing: false,
    }),
  );
  let isClosing = false;
  app.addHook('preClose', () => {
    isClosing = true;
  });
  app.addHook('onSend', async (_req, reply) => {
    // It would stay open for the next request, and we would wait for it.
    if (isClosing) reply.header('connection', 'close');
  });

  app.addHook('onRequest', async (_req, reply) => {
    reply.headers(HEADERS);
  });
  // The route and not the address, because addresses contain codes and ids. No network address either.
  app.addHook('onResponse', async (req, reply) => {
    const { method, routeOptions } = req;
    const { statusCode: status, elapsedTime } = reply;
    // Railway asks all the time.
    if (routeOptions.url === '/health' && status === 200) return;
    const ms = Math.round(elapsedTime);
    ctx.log.info({ method, route: routeOptions.url ?? 'unknown', status, ms }, 'request');
  });

  // A phone takes this for a server that is down: it stays signed in, asks again, and an SOS goes out by SMS.
  app.addHook('onRequest', async (req, reply) => {
    if (!age.isOld() || req.routeOptions.url === '/health') return;
    const message = ctx.t(langFromHeader(req.headers['accept-language']), 'errors.internal');
    return reply
      .code(503)
      .header('retry-after', 60)
      .send({ error: { code: 'internal', message, details: {} } });
  });

  app.setNotFoundHandler(() => {
    throw new AppError('not_found');
  });
  app.setErrorHandler<FastifyError | AppError>((error, req, reply) => {
    const problem = toAppError(error);
    const { code, details, status } = problem;
    if (code === 'internal') {
      const about = { err: error, route: req.routeOptions.url };
      // A phone that lost its network in the middle of a photo is no mistake of ours, and nobody reads the answer.
      if (req.raw.readableAborted) ctx.log.info(about, 'a request broke off');
      else ctx.log.error(about, 'a request failed');
    }
    const reader =
      (req.reader as typeof req.reader | undefined) ?? langFromHeader(req.headers['accept-language']);
    const { key, params } = problem.text ?? { key: `errors.${code}` as const };
    if (typeof details.retryAfterSec === 'number') reply.header('retry-after', details.retryAfterSec);
    return reply.code(status).send({ error: { code, message: ctx.t(reader, key, params), details } });
  });

  const isWell = createPulse(() => ctx.db.execute(sql`select 1`));
  app.get('/health', { schema: { response: { 200: z.object({ ok: z.literal(true) }) } } }, async () => {
    if (!(await isWell())) throw new AppError('internal');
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
