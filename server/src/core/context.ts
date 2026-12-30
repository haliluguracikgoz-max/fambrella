import { createAccess } from './access.ts';
import { createActions } from './actions.ts';
import { createBackground } from './background.ts';
import { createBus } from './bus.ts';
import { createCleanup } from './cleanup.ts';
import type { Ctx } from './ctx.ts';
import { openDatabase, type Database } from './db.ts';
import { createDeviceConfig } from './deviceConfig.ts';
import type { Env } from './env.ts';
import { createFeed } from './feed.ts';
import { createTranslate } from './i18n.ts';
import { createJobs, type JobRunner } from './jobs.ts';
import { createLimits } from './limits.ts';
import { createLink, type LinkServer } from './link/index.ts';
import { createLive } from './live.ts';
import type { Logger } from './log.ts';
import { createMailer } from './mail/index.ts';
import type { MailTransport } from './mail/transport.ts';
import type { FileStore } from './media/files.ts';
import { createMedia } from './media/index.ts';
import { createNotify } from './notify.ts';
import { createPhones } from './phones.ts';
import { createPlans } from './plan.ts';
import { createPositions } from './positions.ts';
import { createPresence } from './presence.ts';
import { createPrivacy } from './privacy.ts';
import { createGrants, createShares } from './shares.ts';
import type { Clock } from './time.ts';
import { createToday } from './today.ts';
import { createScreens, type ScreenServer } from './ws.ts';

export interface Parts {
  env: Env;
  log: Logger;
  clock: Clock;
  mail: MailTransport;
  files: FileStore;
  maxConnections?: number;
}

/** The context for the modules, and the handles that only whoever runs the server needs. */
export interface Server {
  ctx: Ctx;
  database: Database;
  jobs: JobRunner;
  link: LinkServer;
  screens: ScreenServer;
}

/**
 * Services are made one after the other and keep `ctx`, not each other. They may only register something while they
 * are made; the others are there when the first request comes.
 */
export function createServer({ env, log, clock, mail, files, maxConnections = 20 }: Parts): Server {
  const database = openDatabase(env.DATABASE_URL, log, { maxConnections });
  const { db, afterCommit } = database;
  const jobs = createJobs({ database, clock, log });
  const ctx = {
    env,
    log,
    clock,
    db,
    afterCommit,
    jobs,
    background: createBackground((error) => log.error({ err: error }, 'work in the background failed')),
    bus: createBus(database, log),
    limits: createLimits(clock),
    t: createTranslate((lang, key) => log.debug({ lang, key }, 'a translation is missing')),
    today: createToday(),
    privacy: createPrivacy(),
  } as unknown as Ctx;

  ctx.cleanup = createCleanup(ctx);
  ctx.access = createAccess(ctx);
  ctx.shares = createShares(ctx);
  ctx.grants = createGrants(ctx);
  ctx.positions = createPositions(ctx);
  ctx.live = createLive(ctx);
  ctx.phones = createPhones(ctx);
  ctx.presence = createPresence(ctx);
  ctx.deviceConfig = createDeviceConfig(ctx);
  const link = createLink(ctx);
  ctx.link = link;
  ctx.actions = createActions(ctx);
  ctx.notify = createNotify(ctx);
  const screens = createScreens(ctx);
  ctx.ws = screens;
  ctx.feed = createFeed(ctx);
  ctx.media = createMedia(ctx, files);
  ctx.mailer = createMailer(ctx, mail);
  ctx.plan = createPlans(ctx);
  return { ctx, database, jobs, link, screens };
}
