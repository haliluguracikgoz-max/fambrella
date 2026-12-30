import type { Access } from './access.ts';
import type { Accounts } from './accounts.ts';
import type { Actions } from './actions.ts';
import type { Alarms } from './alarms.ts';
import type { Background } from './background.ts';
import type { Bus } from './bus.ts';
import type { Cleanup } from './cleanup.ts';
import type { Consents } from './consents.ts';
import type { Database, Db } from './db.ts';
import type { Dev } from './dev.ts';
import type { DeviceConfigService } from './deviceConfig.ts';
import type { Emergencies } from './emergencies.ts';
import type { Env } from './env.ts';
import type { Feed } from './feed.ts';
import type { App } from './http.ts';
import type { Translate } from './i18n.ts';
import type { Jobs } from './jobs.ts';
import type { Licences } from './licence.ts';
import type { Limits } from './limits.ts';
import type { Link } from './link/index.ts';
import type { Live } from './live.ts';
import type { Logger } from './log.ts';
import type { Mailer } from './mail/index.ts';
import type { Media } from './media/index.ts';
import type { Notify, TellPerson } from './notify.ts';
import type { Phones } from './phones.ts';
import type { Positions } from './positions.ts';
import type { PresenceService } from './presence.ts';
import type { Privacy } from './privacy.ts';
import type { Neighbour } from './neighbour.ts';
import type { Markers } from './restored/markers.ts';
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
  /** For pages put together from many places: what several of them ask goes to the database once. */
  reading: Database['reading'];
  /** For work the caller should not wait for. */
  background: Background;
  /** Another server that runs beside this one, for the moment in which a new version takes over. */
  neighbour: Neighbour;
  bus: Bus;
  jobs: Jobs;
  limits: Limits;
  t: Translate;

  access: Access;
  /** Signing out, leaving a family, deleting it or the account. */
  accounts: Accounts;
  /** Who may use the app: seven days for everybody, afterwards whoever has a subscription. */
  licence: Licences;
  consents: Consents;
  shares: Shares;
  grants: Grants;
  positions: Positions;
  live: Live;
  /** Who is in an SOS, and who may know. */
  emergencies: Emergencies;

  phones: Phones;
  presence: PresenceService;
  deviceConfig: DeviceConfigService;
  link: Link;
  actions: Actions;
  notify: Notify;
  /** For what concerns somebody themselves and not one of their families, for example a new sign-in. */
  tellPerson: TellPerson;
  /** For what must not end with nobody: who was reached, and who is told next. */
  alarms: Alarms;

  ws: Screens;
  feed: Feed;
  today: Today;
  media: Media;
  mailer: Mailer;
  privacy: Privacy;
  /** For what must not come back with a backup: whom somebody has shut out, and what they have taken back. */
  markers: Markers;
  cleanup: Cleanup;
  /** Null everywhere but in development. */
  dev: Dev | null;
}

export interface FbModule {
  name: string;
  register(app: App, ctx: Ctx): void | Promise<void>;
}
