import { createAccess } from './access.ts';
import { createAccounts } from './accounts.ts';
import { createActions } from './actions.ts';
import { createAlarms } from './alarms.ts';
import { createBackground } from './background.ts';
import { createBus } from './bus.ts';
import { createCleanup } from './cleanup.ts';
import { createConsents } from './consents.ts';
import type { Ctx } from './ctx.ts';
import { openDatabase, type Database } from './db.ts';
import type { Dev } from './dev.ts';
import { createDeviceConfig } from './deviceConfig.ts';
import { createEmergencies } from './emergencies.ts';
import type { Env } from './env.ts';
import { createFeed } from './feed.ts';
import { createTranslate } from './i18n.ts';
import { createJobs, type JobRunner } from './jobs.ts';
import { createLimits } from './limits.ts';
import { createLicences } from './licence.ts';
import { createLink, type LinkServer } from './link/index.ts';
import { createLive } from './live.ts';
import type { Logger } from './log.ts';
import { createMailer } from './mail/index.ts';
import type { MailTransport } from './mail/transport.ts';
import type { FileStore } from './media/files.ts';
import { createMedia } from './media/index.ts';
import { createNeighbour, type NeighbourServer } from './neighbour.ts';
import { createNotify } from './notify.ts';
import { createPhones } from './phones.ts';
import { createPositions } from './positions.ts';
import { createPresence } from './presence.ts';
import { createPrivacy } from './privacy.ts';
import { createAge, type Age } from './restored/age.ts';
import { createMarkers } from './restored/markers.ts';
import { addRetention } from './retention.ts';
import { createGrants, createShares } from './shares.ts';
import type { Clock } from './time.ts';
import { createToday } from './today.ts';
import { createScreens, type ScreenServer } from './ws.ts';

export interface Parts {
  env: Env;
  log: Logger;
  clock: Clock;
  /** For what is counted in real seconds at the other end of a connection. Never moved by hand. */
  steady: Clock;
  mail: MailTransport;
  files: FileStore;
  maxConnections?: number;
  /** Only in development. */
  dev?: Pick<Dev, 'setTime' | 'mails'> | null;
}

/** The context for the modules, and the handles that only whoever runs the server needs. */
export interface Server {
  ctx: Ctx;
  database: Database;
  jobs: JobRunner;
  link: LinkServer;
  screens: ScreenServer;
  neighbour: NeighbourServer;
  age: Age;
}

/**
 * Services are made one after the other and keep `ctx`, not each other. They may only register something while they
 * are made; the others are there when the first request comes.
 */
export function createServer(parts: Parts): Server {
  const { env, log, clock, steady, mail, files, maxConnections = 20, dev = null } = parts;
  const database = openDatabase(env.DATABASE_URL, log, { maxConnections });
  const { db, afterCommit, reading } = database;
  const neighbour = createNeighbour({ db, url: env.DATABASE_URL, log });
  const jobs = createJobs({ database, clock, log, neighbour });
  const background = createBackground((error) => log.error({ err: error }, 'work in the background failed'));
  const ctx = {
    env,
    log,
    clock,
    db,
    afterCommit,
    reading,
    neighbour,
    jobs,
    background,
    bus: createBus({ database, background, log }),
    limits: createLimits(clock),
    t: createTranslate((lang, key) => log.debug({ lang, key }, 'a translation is missing')),
    today: createToday(),
    privacy: createPrivacy(),
  } as unknown as Ctx;

  const age = createAge({ db, files, clock, log });
  ctx.cleanup = createCleanup(ctx);
  ctx.markers = createMarkers(ctx, files, age);
  ctx.access = createAccess(ctx);
  ctx.accounts = createAccounts(ctx);
  ctx.licence = createLicences(ctx);
  ctx.consents = createConsents(ctx);
  ctx.shares = createShares(ctx);
  ctx.grants = createGrants(ctx);
  ctx.positions = createPositions(ctx);
  ctx.live = createLive(ctx);
  ctx.emergencies = createEmergencies(ctx);
  ctx.phones = createPhones(ctx);
  ctx.presence = createPresence(ctx);
  ctx.deviceConfig = createDeviceConfig(ctx);
  const link = createLink(ctx, steady);
  ctx.link = link;
  ctx.actions = createActions(ctx);
  const { notify, tellPerson } = createNotify(ctx);
  ctx.notify = notify;
  ctx.tellPerson = tellPerson;
  ctx.alarms = createAlarms(ctx);
  const screens = createScreens(ctx, steady);
  ctx.ws = screens;
  ctx.feed = createFeed(ctx);
  ctx.media = createMedia(ctx, files);
  ctx.mailer = createMailer(ctx, mail);
  addRetention(ctx);
  ctx.dev = dev && { ...dev, jobs, unconfirmed: () => link.unconfirmed() };
  return { ctx, database, jobs, link, screens, neighbour, age };
}
