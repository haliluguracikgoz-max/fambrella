import type { Access } from './access.ts';
import type { Actions } from './actions.ts';
import type { Background } from './background.ts';
import type { Bus } from './bus.ts';
import type { Cleanup } from './cleanup.ts';
import type { Database, Db } from './db.ts';
import type { DeviceConfigService } from './deviceConfig.ts';
import type { Env } from './env.ts';
import type { Feed } from './feed.ts';
import type { App } from './http.ts';
import type { Translate } from './i18n.ts';
import type { Jobs } from './jobs.ts';
import type { Limits } from './limits.ts';
import type { Link } from './link/index.ts';
import type { Live } from './live.ts';
import type { Logger } from './log.ts';
import type { Mailer } from './mail/index.ts';
import type { Media } from './media/index.ts';
import type { Notify } from './notify.ts';
import type { Phones } from './phones.ts';
import type { Plans } from './plan.ts';
import type { Positions } from './positions.ts';
import type { PresenceService } from './presence.ts';
import type { Privacy } from './privacy.ts';
import type { Grants, Shares } from './shares.ts';
import type { Clock } from './time.ts';
import type { Today } from './today.ts';
import type { Screens } from './ws.ts';

/** Everything a module may use. Explained with examples in `server/README.md`. */
export interface Ctx {
  env: Env;
  log: Logger;
  clock: Clock;
  /** Drizzle. Inside `db.transaction(...)` everything below belongs to the transaction too. */
  db: Db;
  afterCommit: Database['afterCommit'];
  /** For work the caller should not wait for. */
  background: Background;
  bus: Bus;
  jobs: Jobs;
  limits: Limits;
  t: Translate;

  access: Access;
  shares: Shares;
  grants: Grants;
  positions: Positions;
  live: Live;

  phones: Phones;
  presence: PresenceService;
  deviceConfig: DeviceConfigService;
  link: Link;
  actions: Actions;
  notify: Notify;

  ws: Screens;
  feed: Feed;
  today: Today;
  media: Media;
  mailer: Mailer;
  plan: Plans;
  privacy: Privacy;
  cleanup: Cleanup;
}

export interface FbModule {
  name: string;
  register(app: App, ctx: Ctx): void | Promise<void>;
}
