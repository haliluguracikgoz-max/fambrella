import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodeJwt } from 'jose';
import { afterAll, afterEach, inject } from 'vitest';
import { buildApp } from '../app.ts';
import type { Member } from '../core/access.ts';
import { createServer, type Server } from '../core/context.ts';
import type { Ctx, FbModule } from '../core/ctx.ts';
import { readEnv, type Env } from '../core/env.ts';
import type { App } from '../core/http.ts';
import { identifyDevice, issueAccessToken } from '../core/identity.ts';
import type { Lang } from '../core/i18n.ts';
import { describeError, type Logger } from '../core/log.ts';
import type { KeptMail } from '../core/mail/transport.ts';
import { localFiles, type FileStore } from '../core/media/files.ts';
import type { ShareChange } from '../core/sight.ts';
import type { Device, Role } from '../db/schema/index.ts';
import { openSession, personBehind } from '../modules/auth/accounts.ts';
import { createFamily, join as joinFamily } from '../modules/families/membership.ts';
import { modules as allModules } from '../modules/index.ts';
import { createClient, type Client, type Json } from './client.ts';
import { createTestClock, type TestClock } from './clock.ts';
import { createDatabase, putBack, takeBackup, type Backup } from './database.ts';
import { createPhone, type Push, type TestPhone } from './phone.ts';
import { createScreen, type ScreenMessage, type TestScreen } from './screen.ts';
import { openWire, type Wire } from './wire.ts';

export type { Push, ScreenMessage };

/** A person who is signed in on one phone. Requests go to `/v1`, for example `person.get('/me')`. */
export interface TestUser extends Client {
  id: string;
  name: string;
  email: string;
  phone: TestPhone;
  screen: TestScreen;
  /** Of the sign-in the person arrived with. */
  tokens: { accessToken: string; refreshToken: string; deviceToken: string };
  /** The header of a signed-in request, for `kit.app.inject`. */
  bearer: () => Promise<{ authorization: string }>;
}

/** The same person as a member of one family. Requests go to `/v1/families/:fid`, for example `ayse.get('/moods')`. */
export interface TestMember extends Client {
  /** The member id. */
  id: string;
  familyId: string;
  userId: string;
  name: string;
  email: string;
  user: TestUser;
  phone: TestPhone;
  screen: TestScreen;
  /** The member as the server sees them now, to call a service directly. */
  me(): Promise<Member>;
  /** Changes how this member shares with others: `await ayse.share([can], { mode: 'off' })`. */
  share(others: TestMember[], change: ShareChange): Promise<void>;
}

export interface PersonOptions {
  lang?: Lang;
  timezone?: string;
  phone?: string | null;
  /** Of somebody who already exists: they sign in on one more device. */
  email?: string;
  kind?: Device['kind'];
  /** Without it their licence has no end, so that nothing closes in the middle of a story about something else. */
  licence?: 'trial';
}
type Seat = Role | (PersonOptions & { role: Role; user?: TestUser });

export interface Kit {
  /** Of the server that is running now, see `restart`. */
  readonly ctx: Ctx;
  readonly app: App;
  readonly server: Server;
  clock: TestClock;
  /**
   * The server was killed, whatever it was doing, and a new one runs on the same database. Phones and open apps come
   * back. What a test registered in the old one is gone, unless it came with `modules`. With `env` some settings were
   * changed in between.
   */
  restart(env?: Partial<Env>): Promise<void>;
  /**
   * A new version starts while the old one still runs, as at every deployment. Requests go to the new one from now on;
   * phones and open apps that are connected stay with the old one, until it `leaves` or they come back by themselves.
   */
  update(): Promise<{ old: Server; leaves: () => Promise<void> }>;
  /** The database as it is now. */
  backup(): Promise<Backup>;
  /** The database is lost. A new server runs on this old one, with the files as they are now, and no phone comes back. */
  putBack(backup: Backup): Promise<void>;
  files: FileStore;
  /** Somebody who just signed in and is in no family: `kit.user('Ayşe')`. With `email`: one more device of a person. */
  user(name: string, options?: PersonOptions): Promise<TestUser>;
  /**
   * A family in which everybody sees everybody exactly. The first member must be the owner. The members come back
   * under the names they were given: `const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } })`.
   */
  family<const M extends Record<string, Seat>>(options: {
    name?: string;
    members: M;
  }): Promise<{ [K in keyof M]: TestMember }>;
  /** What the phone of somebody received and shows, oldest first. */
  pushes(who: { phone: TestPhone }, type?: string): Push[];
  /** What the open app of somebody was told. */
  events(who: { screen: TestScreen }, type?: string): ScreenMessage[];
  mails(email: string): KeptMail[];
  /** Forgets the pushes, events and mails so far, so that a test only sees what comes next. */
  clear(): void;
  /** Waits until the server has nothing left to do at this moment. Requests and the clock already do this. */
  settle(): Promise<void>;
  /** Errors the server logged. A test fails if there are any it did not ask for here. */
  errors(): { message: string; [field: string]: unknown }[];
  /** Everything that was logged, as text. */
  logged(): string;
  /** While set, mails cannot be sent, for this reason. */
  mailProblem: string | null;
  /** To the database, when the kit was made with one. While it is broken, nothing settles and no request ends. */
  readonly wire: Wire;
}

/** A minute before noon in Istanbul, on a Monday. When the first family is complete, it is exactly noon. */
const START = new Date('2027-03-01T08:59:00.000Z');
const NAMES: Record<string, string> = { ayse: 'Ayşe' };

export interface KitOptions {
  /** With `APP_ENV: 'development'` there is a `ctx.dev`. */
  env?: Partial<Env>;
  /** Only for this test, and before all others. */
  modules?: FbModule[];
  /** The way to the database can break. */
  wire?: boolean;
}

export async function createKit(options: KitOptions = {}): Promise<Kit> {
  let database = await createDatabase(inject('template'));
  const databases = [database];
  const wire = options.wire ? await openWire(database.url) : null;
  const env = { ...readEnv({ APP_ENV: 'test', DATABASE_URL: database.url }), ...options.env };
  const errors: { message: string }[] = [];
  const mails: KeptMail[] = [];
  const people: TestUser[] = [];

  const lines: string[] = [];
  const write = (details: unknown, message = '') => {
    const { err, ...rest } = details as Record<string, unknown>;
    const line = { ...rest, ...(err !== undefined && { error: describeError(err) }), message };
    lines.push(JSON.stringify(line));
    return line;
  };
  const log: Logger = {
    debug: write,
    info: write,
    warn: write,
    error: (details: unknown, message?: string) => void errors.push(write(details, message)),
  };
  const clock = createTestClock(START, {
    async next() {
      const moments = [await server.jobs.nextAt(), server.link.nextAt(), server.screens.nextAt()];
      const times = moments.filter((at) => at !== null).map((at) => at.getTime());
      return times.length > 0 ? new Date(Math.min(...times)) : null;
    },
    settle: () => settle(),
  });
  const files = localFiles(join(tmpdir(), 'fb-test-media', randomUUID()));
  const isDevelopment = env.APP_ENV === 'development';
  const start = async () => {
    const running = createServer({
      env: { ...env, DATABASE_URL: wire?.url ?? database.url },
      log,
      clock,
      steady: clock,
      mail: async (mail) => {
        if (kit.mailProblem) return kit.mailProblem;
        mails.push({ ...mail, at: clock.now() });
        return null;
      },
      files,
      maxConnections: 5,
      dev: isDevelopment ? { setTime: (at) => clock.set(at), mails: () => mails.toReversed() } : null,
    });
    return { server: running, app: await buildApp(running, [...(options.modules ?? []), ...allModules]) };
  };
  let { server, app } = await start();
  const killed: { server: Server; app: App }[] = [];
  /** The one before, while `update` lets both run. */
  let beside: Server | null = null;

  const settle = async () => {
    server.link.tick();
    server.screens.tick();
    do {
      await beside?.ctx.background.idle();
      await server.ctx.background.idle();
    } while ((await server.jobs.runDue()) > 0);
  };

  const hangUp = () => {
    for (const { phone, screen } of people) {
      phone.cut();
      screen.cut();
    }
    killed.push({ server, app });
  };

  const user: Kit['user'] = async (name, options = {}) => {
    const { lang = 'tr', timezone = 'Europe/Istanbul', kind = 'phone' } = options;
    const { ctx } = server;
    const plain = name.normalize('NFKD').replace(/[^\w]/g, '').toLowerCase();
    const email = options.email ?? `${plain}.${people.length + 1}@example.com`;
    const info = {
      installId: randomUUID(),
      kind,
      platform: 'android' as const,
      model: 'Pixel 9',
      osVersion: '16',
      appVersion: '1.0.0',
      lang,
      timezone,
    };
    const isNew = !people.some((person) => person.email === email);
    if (isNew && options.licence !== 'trial') await ctx.licence.grant(email);
    const { user: row } = await personBehind(ctx, email, info);
    const session = await openSession(ctx, row, info);
    // The app renews its access token when it runs out; here every request has a fresh one.
    const { sid } = decodeJwt<{ sid: string }>(session.accessToken);
    const accessToken = async () =>
      (await issueAccessToken(server.ctx, { id: sid, userId: row.id })).accessToken;
    const bearer = async () => ({ authorization: `Bearer ${await accessToken()}` });
    const byDevice = async () => ({ authorization: `Device ${session.deviceToken}` });
    const http = createClient(() => app, '/v1/device', byDevice, settle);
    const { deviceId, deviceToken: token } = session;
    const link = () => server.link;
    const identify = async () => identifyDevice(server.ctx, (await byDevice()).authorization);
    const person: TestUser = {
      ...createClient(() => app, '/v1', bearer, settle),
      id: row.id,
      name,
      email,
      phone: createPhone({ deviceId, token, timezone, identify, clock, link, http, settle }),
      screen: createScreen(() => server.screens, accessToken, settle),
      bearer,
      tokens: session,
    };
    people.push(person);
    await person.phone.online();
    await person.screen.open();
    return person;
  };

  const asMember = (person: TestUser, { id, familyId }: Member): TestMember => {
    const me = () => server.ctx.access.membership(person.id, familyId);
    return {
      ...createClient(() => app, `/v1/families/${familyId}`, person.bearer, settle),
      id,
      familyId,
      userId: person.id,
      name: person.name,
      email: person.email,
      user: person,
      phone: person.phone,
      screen: person.screen,
      me,
      async share(others, change) {
        const { ctx } = server;
        const targets = await ctx.access.members(
          { familyId },
          others.map((other) => other.id),
        );
        await ctx.shares.change(await me(), targets, change);
        await settle();
      },
    };
  };

  const kit: Kit = {
    get ctx() {
      return server.ctx;
    },
    get app() {
      return app;
    },
    get server() {
      return server;
    },
    clock,
    settle,
    async restart(changes) {
      Object.assign(env, changes);
      const online = people.filter((person) => person.phone.connected);
      const open = people.filter((person) => person.screen.connected);
      hangUp();
      ({ server, app } = await start());
      await server.jobs.takeOver();
      for (const { phone } of online) await phone.online();
      for (const { screen } of open) await screen.open();
      await settle();
    },
    async update() {
      const old = { server, app };
      ({ server, app } = await start());
      await Promise.all([old.server.neighbour.start(), server.neighbour.start()]);
      server.neighbour.onGone(() => server.jobs.takeOver());
      killed.push(old);
      beside = old.server;
      return {
        old: old.server,
        async leaves() {
          await old.server.jobs.stop();
          old.server.screens.shutdown();
          await old.server.link.leave();
          await old.server.ctx.background.idle();
          await old.server.neighbour.stop();
          beside = null;
        },
      };
    },
    backup: () => takeBackup(database.name),
    async putBack(backup) {
      hangUp();
      database = await createDatabase(inject('template'));
      databases.push(database);
      await putBack(backup, database.name);
      ({ server, app } = await start());
    },
    files,
    user,
    async family({ name = 'Yılmaz', members }) {
      const { ctx } = server;
      const seats: [string, TestMember][] = [];
      for (const [key, seat] of Object.entries<Seat>(members)) {
        const wanted = typeof seat === 'string' ? { role: seat } : seat;
        const number = seats.length + 1;
        const displayName = wanted.user?.name ?? NAMES[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
        const person = wanted.user ?? (await user(displayName, wanted));
        const phone = wanted.phone === undefined ? `+90 555 000 00 0${number}` : wanted.phone;
        const first = seats[0]?.[1];
        if (!first && wanted.role !== 'owner') throw new Error('The first member must be the owner');
        const common = { userId: person.id, displayName, phone };
        const member = first
          ? await joinFamily(ctx, {
              familyId: first.familyId,
              ...common,
              role: wanted.role,
              mode: 'precise',
            })
          : await createFamily(ctx, { name }, common);
        seats.push([key, asMember(person, member)]);
        await clock.jump('1s');
      }
      await clock.to(new Date(Math.ceil(clock.now().getTime() / 60_000) * 60_000));
      kit.clear();
      return Object.fromEntries(seats) as { [K in keyof typeof members]: TestMember };
    },
    pushes: ({ phone }, type) =>
      phone.received.filter((push) => push.notify && (type === undefined || push.type === type)),
    events: ({ screen }, type) => screen.events.filter((event) => type === undefined || event.type === type),
    mails: (email) => mails.filter((mail) => mail.to === email),
    clear() {
      mails.length = 0;
      for (const { phone, screen } of people) {
        phone.received.length = 0;
        phone.frames.length = 0;
        screen.events.length = 0;
      }
    },
    errors: () => errors.splice(0),
    logged: () => lines.join('\n'),
    mailProblem: null,
    get wire() {
      if (!wire) throw new Error('This kit was made without a wire');
      return wire;
    },
  };

  afterEach(() => {
    const unexpected = kit.errors();
    if (unexpected.length > 0)
      throw new Error(`The server logged errors: ${JSON.stringify(unexpected, null, 2)}`);
  });
  afterAll(async () => {
    for (const one of [...killed, { server, app }]) {
      await one.app.close();
      await one.server.jobs.stop();
      await one.server.ctx.background.idle();
      await one.server.neighbour.stop();
      await one.server.database.close();
    }
    wire?.close();
    for (const one of databases) await one.drop();
  });
  return kit;
}

export type { Json };
