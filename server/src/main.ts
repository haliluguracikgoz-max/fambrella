import { setTimeout as sleep } from 'node:timers/promises';
import { buildApp } from './app.ts';
import { createServer } from './core/context.ts';
import { isAway } from './core/db.ts';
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
  // Nobody listened to a connection that broke. Nothing else is broken because of it.
  if (isAway(error)) return log.error({ err: error }, 'a connection broke and nobody was told');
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
const { ctx, database, jobs, link, screens, neighbour, age } = server;

const app = await buildApp(server);
// Before the first phone can ask for anything.
await age.check();
// Nor before the server that still runs beside us knows that some of them are here from now on. While the database is
// away nobody can know, and nobody can use this server either: then it listens all the same, and `/health` says no.
const isKnown = neighbour.start();
await Promise.race([isKnown, sleep(5000)]);
await app.listen({ host: env.HOST, port: env.PORT });

const ticking: NodeJS.Timeout[] = [];
let stopping = false;
async function stop(reason: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  log.info({ reason, phones: link.connected(), screens: screens.connected() }, 'stopping');
  // Whatever hangs must not keep the new version waiting, and Railway ends us after 15 seconds anyway.
  setTimeout(() => process.exit(1), 13_000).unref();
  const lastJobs = jobs.stop();
  screens.shutdown();
  // Meanwhile everything goes on for the phones that are still here, and for requests that still come to us.
  await link.leave();
  for (const timer of ticking) clearInterval(timer);
  await app.close();
  await lastJobs;
  await ctx.background.idle();
  await neighbour.stop();
  await database.close();
  log.info({}, 'stopped');
}
process.on('SIGTERM', () => void stop('SIGTERM'));
process.on('SIGINT', () => void stop('SIGINT'));

/** Once a minute, because another database can take over while this one is in use, see `core/restored/age.ts`. */
async function lookAtAge(): Promise<void> {
  await age.check();
  if (!age.isOld()) return;
  process.exitCode = 1;
  await stop('an old database');
}

async function begin(): Promise<void> {
  await isKnown;
  if (stopping) return;
  // The first look says nothing if the database was away.
  await age.check();
  // `scripts/restored.ts` has to run in this container, so the server waits for it instead of ending.
  while (age.isOld()) {
    await sleep(10_000, undefined, { ref: false });
    if (stopping) return;
    await age.check();
  }
  if (!ctx.neighbour.isThere()) await jobs.takeOver();
  await ctx.cleanup.start();
  jobs.start();
  const tick = () => {
    for (const connections of [link, screens]) {
      try {
        connections.tick();
      } catch (error) {
        log.error({ err: error }, 'a round over the connections failed');
      }
    }
  };
  ticking.push(
    setInterval(tick, 1000),
    setInterval(() => void lookAtAge(), 60_000),
  );
  log.info({ port: env.PORT, env: env.APP_ENV }, 'ready');
}
// What the server before us had begun is its business as long as it lives.
neighbour.onGone(() => jobs.takeOver());
for (;;) {
  try {
    await begin();
    break;
  } catch (error) {
    if (stopping) break;
    if (!isAway(error)) throw error;
    // Ending would not bring it back, and whoever starts us anew may give up after some times.
    log.warn({ err: error }, 'the database went away before the server could begin');
    await sleep(1000);
  }
}
