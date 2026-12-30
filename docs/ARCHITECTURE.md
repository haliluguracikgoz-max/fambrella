# Architecture

## Parts

| Folder | What | Runs on |
|---|---|---|
| `server/` | API, live connection, rules, timers, push and e-mail. TypeScript, Fastify, PostgreSQL | Railway service `api` |
| `app/` | Flutter app: all screens, Android now, iOS later | phone |
| `packages/fb_core` | Native core: device credentials, background HTTP queue, push, notifications, reminders, permissions, boot | phone |
| `packages/fb_location` | Native location service, geofences, movement, battery, power-off, sign of life, crash sensors | phone |
| `packages/fb_alert` | Siren, full-screen alerts, SOS with SMS fallback, countdown, lock-screen health card, quick-settings tiles | phone |
| `packages/fb_widget` | Home-screen widgets | phone |
| `packages/fb_wear` | Phone side of the watch link | phone |
| `wear/` | Wear OS app, Kotlin and Compose | watch |
| `tiles/` | Map tiles, styles, fonts | Railway service `tiles` |
| `site/` | Website, invite page, legal texts | Railway service `web` |
| `brand/` | Logo, icons, pictures, sounds, fonts | - |
| `tool/` | Build helpers, local database, family simulator | this PC |

**Why Flutter with native plugins.** iOS can only be built on GitHub, so screens and rules must be proven on Android first and then reused. What must work while the app is closed (location, siren, SOS, reminders) is written natively per platform in `packages/`, each with the same Dart interface, so iOS later adds Swift files next to the Kotlin ones.

**Why the server keeps the clocks.** Escalations, safety timers, missed doses and "unreachable" must work when a phone is off, so every deadline is a job on the server. The phone additionally keeps local alarms for reminders, so those work without internet.

## The two identities

- **User session** (screens): 30-minute access token (JWT) and a rotating refresh token. Used by Dart only.
- **Device token** (background): long, random, stored hashed on the server, tied to one device and one user, revocable, valid only for `/v1/device/*`. Used by native code only, so background work never races with the screens over refresh tokens.

A user belongs to one or more families through a *member* record. Almost everything hangs on the member, except location points, device state and the health of the phone, which belong to the user's device.

## How a message reaches a phone

`ctx.notify(...)` on the server writes the notification, then sends one *envelope* (see `docs/api/device.md`) over every open path: the device's own WebSocket if connected, and FCM. The phone drops duplicates by envelope id. Native code shows it and handles its buttons; Dart only hears about it if the app is open. FCM carries only data messages, so our code runs even when the app was killed.

The device WebSocket is used while the location service is running in live mode or an emergency is active, and always when the phone has no FCM token (no Google services, or FCM is not configured). Everything therefore works in development without Firebase.

## Server structure

```
server/src/
  app.ts            builds the Fastify app from a context
  main.ts           starts it, plus the job runner
  env.ts            zod-checked environment
  core/             db, clock, bus, jobs, notify, push, mail, ws, media, access, actions, deviceConfig, i18n, errors, rate limits
  db/schema/        one file per feature
  modules/<name>/   routes.ts, service.ts, jobs.ts, *.test.ts, index.ts (exports the module)
  i18n/<lang>/<name>.json
```

A module registers everything it needs and never reaches into another module's tables. It uses the bus or an exported service function instead.

```ts
export interface FbModule {
  name: string;
  register(app: FastifyInstance, ctx: Ctx): void | Promise<void>;
}

export interface Ctx {
  env: Env; log: Logger; clock: { now(): Date };
  db: Db;                                   // drizzle over postgres
  bus: Bus;                                 // typed in-process events, see core/bus.ts
  jobs: {
    handle<K extends JobKind>(kind: K, fn: (payload: JobPayload[K]) => Promise<void>): void;
    schedule(job: { key: string; kind: JobKind; runAt: Date; payload: unknown }): Promise<void>; // same key replaces
    cancel(keyOrPrefix: string): Promise<void>;
  };
  notify(n: Notification): Promise<void>;
  actions: { handle(action: string, fn: (a: ActionCall) => Promise<ActionResult>): void; token(memberId: string, action: string, payload: unknown, ttlSec: number): Promise<string> };
  deviceConfig: { contribute(key: string, fn: (d: DeviceOwner) => Promise<unknown>): void; touch(userIds: string[]): Promise<void> }; // touch = tell phones to fetch again
  access: Access;                           // membership, roles, visibility
  grants: Grants;                           // temporary precise visibility (sos, trip, timer)
  live: { request(userId: string, r: { reason: string; until: Date; intervalSec: number }): Promise<void>; end(userId: string, reason: string): Promise<void> };
  ws: { toMembers(memberIds: string[], event: WsEvent): void };
  feed: { add(entry: FeedEntry): Promise<void> };
  media: Media; mailer: Mailer; t: Translate;
  privacy: { onExport(name: string, fn: (userId: string) => Promise<unknown>): void; onDelete(name: string, fn: (userId: string) => Promise<void>): void };
}
```

- **Jobs** live in one table, picked up every 2 seconds with `FOR UPDATE SKIP LOCKED`, run at least once, so handlers must be safe to repeat.
- **Visibility** is decided in one place: `access.locationView(viewerMember, subjectMember, now)` returns `precise`, `approximate` or `none` from the pair's shares and active grants. Locations, feed, places, history, trips and the summary all ask it.
- **Approximate** points are computed on the server from a fixed grid of about 1.5 km with a per-pair secret offset. The precise point never leaves the server for that viewer.
- One server process. Connections are held in memory; a restart only makes clients reconnect.

## App structure

```
app/lib/
  core/      api, live connection, cache, outbox, l10n, router, theme, ui (shared widgets), native (bridges), map
  domain/    session, family, member, presence: models and providers every feature may use
  features/<name>/   data (dto, repository), state (providers), ui (screens, widgets), routes.dart
```

- Reads go through a cache that keeps the last answer, so every screen opens offline with its age shown. Writes that must not be lost (messages, doses, check-ins, list items) go through the outbox with a client-made id, and the server treats a repeated id as the same request.
- The live connection only says *what changed*; providers refresh themselves. Positions, chat messages and typing carry their data.

## Security and privacy

- TLS everywhere, tokens in the Android Keystore, database reachable only inside Railway.
- Codes and tokens are stored hashed. Sign-in codes: 10 minutes, 5 tries, per-address and per-IP limits, same answer whether or not the address is known.
- Positions carry the list of members allowed to see them at the time they were recorded, so history never shows a time when sharing was off.
- Retention: positions 48 h (free) or 30 days (paid), voice messages 90 days, feed 90 days, expired codes and jobs daily.
- The log never contains positions, messages, health data, tokens or e-mail addresses.

## Environments

| | API | Database |
|---|---|---|
| development | `http://localhost:8787` (`http://10.0.2.2:8787` from the emulator) | local PostgreSQL started by `node tool/pg.mjs`, port 54329 |
| tests | in process | a fresh database per test file on the same local server |
| production | Railway `api` | Railway PostgreSQL |

With `APP_ENV=development` sign-in codes are written to the log instead of being mailed when no Resend key is set. Production refuses to start in that mode.
