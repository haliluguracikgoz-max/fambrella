import { buildApp } from './app.ts';
import { createServer } from './core/context.ts';
import { readEnv } from './core/env.ts';
import { createLogger } from './core/log.ts';
import { openMailbox, openTransport } from './core/mail/transport.ts';
import { openFiles } from './core/media/files.ts';
import { createMovableClock, systemClock } from './core/time.ts';

const env = readEnv(process.env);
const log = createLogger(env.LOG_LEVEL);
// Through the log, which leaves out the values of a failed query. One forgotten promise must not cut off every phone.
process.on('unhandledRejection', (error) =>
  log.error({ err: error }, 'nobody waited for something that failed'),
);
process.on('uncaughtException', (error) => {
  log.error({ err: error }, 'stopping after an error nobody expected');
  process.exit(1);
});
const common = { env, log, steady: systemClock, files: openFiles(env) };

function inDevelopment() {
  const clock = createMovableClock();
  const { transport: mail, mails } = openMailbox(env, clock);
  return createServer({ ...common, clock, mail, dev: { setTime: (at) => clock.set(at), mails } });
}
const server =
  env.APP_ENV === 'development'
    ? inDevelopment()
    : createServer({ ...common, clock: systemClock, mail: openTransport(env) });
const { ctx, database, jobs, link, screens } = server;

const app = await buildApp(server);
await app.listen({ host: env.HOST, port: env.PORT });
await jobs.takeOver();
await ctx.cleanup.start();
jobs.start();
const ticking = setInterval(() => {
  link.tick();
  screens.tick();
}, 1000);
log.info({ port: env.PORT, env: env.APP_ENV }, 'ready');

let stopping = false;
async function stop(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  log.info({ signal, phones: link.connected(), screens: screens.connected() }, 'stopping');
  // Whatever hangs must not keep the new version waiting.
  setTimeout(() => process.exit(1), 9000).unref();
  clearInterval(ticking);
  link.shutdown();
  screens.shutdown();
  await app.close();
  await jobs.stop();
  await ctx.background.idle();
  await database.close();
  log.info({}, 'stopped');
}
process.on('SIGTERM', () => void stop('SIGTERM'));
process.on('SIGINT', () => void stop('SIGINT'));
