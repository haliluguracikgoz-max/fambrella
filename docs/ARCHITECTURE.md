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

- **User session** (screens): 30-minute access token (JWT) and a rotating refresh token. The previous one works until the new one was used once, so that a lost answer signs nobody out. It does not run out by itself: somebody who has not opened the app for a year must not meet a sign-in page in an emergency. Used by Dart only.
- **Device token** (background): long, random, stored hashed on the server, tied to one device and one user, revocable, valid only for `/v1/device/*`. Used by native code only, so background work never races with the screens over refresh tokens.
- **Each ends for itself.** Only a 401 with our own error body ends the user session; any other answer, such as the host's 404 page during a restart or the page of a hotel Wi-Fi, counts as no connection. When it has ended, the app asks for a new code, but link, siren, SOS and reminders go on: the native side stops only when the person signs out on this phone or the server refuses the device token.

A user belongs to one or more families through a *member* record. Almost everything hangs on the member, except location points, device state and the health of the phone, which belong to the user's device. With several devices the *main* one counts for position, battery, phone-off, unreachable and inactivity; alerts go to all of them.

## How a message reaches a phone

We use no outside push service. Every signed-in phone keeps **one permanent connection** to our server, the *link*: a WebSocket held by the single foreground service of `fb_core`. Railway leaves WebSockets open without a time limit, also when idle.

`ctx.notify(...)` stores one *envelope* per device (see `docs/api/device.md`) and sends it over the link at once. The phone confirms it, drops duplicates by id, shows it and handles its buttons in native code; Dart only hears about it if the app is open. What a phone has not confirmed waits on the server and is delivered in order when it comes back: emergencies first, expired ones never, and of several with the same tag only the newest.

**Staying connected.** The server sends the keep-alive, so that a sleeping phone is woken by the network and not by its own clock. The phone finds the longest interval each network allows (4 to 8 minutes) and notices by an alarm when the server has gone quiet. It reconnects at once when the network changes, the screen turns on, the phone moves, starts or is updated, and at the latest every 15 minutes. Permission to run without battery limits is therefore part of setting up the app and the first line of "Koruma durumu".

**What rings.** Every envelope with `priority: 'critical'` sounds and fills the screen, whatever its type. Everything else obeys the phone.

**Being honest about it.** The server always knows whether a phone answers right now. A person counts as reached when their main device rings or when they answer on any device. A confirmation alone is not enough: a phone in a drawer confirms too. Whoever calls for help knows within 2 s of the server having it that the first phone rings. A siren or an SOS that does not ring within 10 seconds is shown as "ulaşılamıyor" to the person who needs to know, and the phone in danger sends an SMS to family members who could not be reached.

**No alarm ends with nobody.** When "Yardım lazım", step 3 of a question or the alert of a safety timer has reached none of its people after 20 seconds, or none of them is in the family any more, it goes one circle further: chosen people, close contacts, whole family. When the phone has seen nobody for long, a question stays without an answer or somebody is not where they wanted to be, the people who care for them come before the children: close contacts, then admins and caregivers, and the whole family only 5 minutes later.

**iOS later.** Apple does not let an app keep such a connection. There our server will talk directly to Apple's own push service with the same envelopes; still no Firebase.

## Server structure

```
server/src/
  main.ts           starts everything and stops it in the right order
  app.ts            puts the modules, both WebSockets, `/health` and the errors together
  core/             what every module uses, through `ctx`
  db/schema/        the tables, one file per feature
  modules/<name>/   index.ts (the module), routes.ts, shapes.ts (zod), the rules, *.test.ts
  i18n/<lang>/      the texts, one file per module
  testing/          families with phones and a clock, for the tests
```

A module registers everything it needs and never reaches into another module's tables. It uses the bus or an exported service function instead.

```ts
export interface FbModule {
  name: string;
  register(app: App, ctx: Ctx): void | Promise<void>;
}
```

| In `ctx` | What it decides or does |
|---|---|
| `db`, `afterCommit`, `reading`, `background`, `neighbour`, `bus`, `jobs`, `cleanup`, `limits`, `clock`, `log`, `env`, `t` | The ground. Inside `db.transaction` everything belongs to the transaction, also events, jobs and messages: nothing is told that was not stored. `reading` is for pages that are put together from many places: what several of them ask goes to the database once. `neighbour` is the other server while a new version starts. `t` writes in the reader's language and time zone |
| `access` | Who is a member, what a role may do, who hears first |
| `shares`, `grants`, `positions`, `live` | Who sees whom, exactly or as a circle; for a while because of an SOS or a trip; where somebody is and was; how often a phone reports |
| `emergencies`, `alarms` | Who is in an SOS and who may know of it; who was reached, and who is told next |
| `accounts`, `consents`, `privacy`, `licence` | Signing out, leaving, deleting; what may be stored about health; export; who may use the app, and what happens when they no longer may |
| `phones`, `presence`, `deviceConfig` | What a phone last said, how a person is, what a phone has to know |
| `notify`, `tellPerson`, `actions`, `link`, `mailer` | A message to members or to one person, its buttons, the connection to the phones, e-mail |
| `ws`, `feed`, `today`, `media` | Open screens, Akış, Bugün, pictures and voice |

The signatures are in `server/src/core/ctx.ts` and in the file of each service, examples in `server/README.md`.

- **Jobs** live in one table, picked up every 2 seconds with `FOR UPDATE SKIP LOCKED`, run at least once, so handlers must be safe to repeat. After a start nobody is judged silent for 20 minutes, so that an outage of ours does not report every phone as unreachable; deadlines set by people run at once.
- **Visibility** is decided in one place: `access.locationView(viewer, subject, at)` returns `precise`, `approximate` or `none` for now or for an earlier moment, from the switches of both and what is open for a while. Locations, feed, places, history, trips and the summary all ask it. Arrivals, departures and the names of places need `precise`. `core/visibility.test.ts` compares what the server shows with the rules, on days made of everything that can happen.
- **A position is stored only when somebody may see it** or a request for live positions runs, for example for an SOS. Otherwise it is nobody's business, not even the database's.
- **Who may know of an SOS** is decided there too, because a silent one can leave out a member of the family (`docs/api/features.md` "Silent SOS"). Everything that could betray it asks first: envelopes, e-mail, live messages, feed, presence, summary, positions, history and the answers to sirens and questions. The rule: whatever a left-out person can already see in the list or the calendar itself also brings its usual feed line and message, because a missing one is the trace; whatever is held back is held back everywhere, with no trace that something is missing. `modules/sos/silentSosTraces.test.ts` compares every address a left-out person can read with a family in which the phone is really lost. **Every other device of the person** counts as left out too, because it may be in the wrong hands, and what it did not show it never shows: `core/asking.ts` knows which device asks, and `visibleTo` can name a part of somebody's devices (`core/readers.ts`), so whoever reads it uses `emergencies.eyes`, and whoever writes it `emergencies.readers`. `silentSosOtherDevice.test.ts` compares everything such a device can fetch or hear with a day on which the phone is switched off, and `silentSosLeaving.test.ts` does so for both when somebody leaves the family meanwhile or is taken out of it.
- **Known limits of the silent SOS**: when the whole family is deleted while one runs, the export made on another device of the person still names that family until the SOS is over, because it stays that long. And a phone on which somebody has secretly signed in with the person's code is the main one, as the newest sign-in counts until the person has chosen. When the person then calls from their own phone, those who are left out read that the main phone has lost its connection, although one of them holds it and it is online. All screens agree, so it proves nothing, but it is odd. The remedy is that nobody can stay signed in in secret, not one more exception here.
- **Approximate** points are computed on the server from a fixed grid of about 1.5 km with a secret offset per person located. Everybody who sees this person approximately gets the same circle: with one offset per viewer, two of them could lay their circles over each other. The precise point never leaves the server for these viewers.
- **One server process.** Connections are held in memory. Only while a new version starts there are two for a moment.

### When a new version starts

We deploy several times a day, and somebody may be calling for help in just that moment. Railway starts the new version, asks `/health`, sends everything new to it, and stops the old one about 5 seconds later (5.0 and 5.4 s in its log). During that time each of the two holds some of the phones.

**A phone is without connection once, for about 1.2 seconds** (1.6 s the slowest of 1,200 virtual ones; one of these seconds the phone waits by itself, and a mobile network adds its own time to connect). Before 30 December 2026 it was 10 seconds for half of them and up to 20. An app that is open loses its connection for as long.

- **Both talk to each other** (`core/neighbour.ts`) through `NOTIFY` of the database: something waits for these phones, this session is over, this is news for an open app. Only while both are there; whoever is alone says nothing. A server that has said nothing for 10 seconds counts as gone.
- **The old one hands its phones over** one after the other within 6 seconds, each in a moment in which no call is waiting for its answer and no emergency for its confirmation. It closes with 1012 and without `bye`, because after `bye: restart` a phone stays away for up to 20 seconds. That is said only when nobody is there to take over, and to those who are left after 6 seconds: 250 phones a second are what a new server can greet beside everything else, so from 1500 phones on the rest comes back like after any restart.
- **Nothing is cut off.** The old one goes on answering until the last phone is gone and every request has its answer. Then it finishes its jobs and says good-bye. It has 13 seconds for all this, and Railway leaves it 15.
- **Every job has one owner.** What the old one has begun the new one leaves alone until the old one is gone; what it has not begun, the new one does. A job whose server died comes back by itself after a minute, or as soon as the other server notices.
- **Nobody reads that a phone is off because of us.** `link.reachable` counts a phone that was heard a moment ago while its connection may be with the other server or on the way back. Whether others must be asked for help is decided by `link.answers`, without this kindness.

`tool/sim/handover.mjs` measures it with two servers on one database and somebody who calls for help every half second (`docs/TESTING.md`), and `core/neighbour.test.ts` tells the stories.

### When the database is away

For a second while it restarts, for a minute when something is wrong, or without a word because its machine is gone. The server goes on, because every phone hangs on it, and nothing that a phone has said is lost.

- **Phones stay connected.** What one says over the link is tried again every two seconds for five minutes; a call gets a 500 and the phone repeats it. An SOS is stored together with its alarms or not at all, so nobody hears it twice and nobody counts as reached who was not. The person sees after 8 seconds that the server does not answer, and the phone sends its SMS.
- **What was to happen happens afterwards.** Jobs that broke off run as soon as it is back. A listener of the bus that could not do its work is told again, so it must not mind hearing the same twice.
- **Nobody is judged by our silence.** After more than a minute without a database it is as after a start of the server: for 20 minutes no phone counts as unreachable or switched off and nobody as too quiet, and for 5 minutes no dose as missed.
- **It is noticed.** `/health` says no when nothing got through for five minutes, and Railway starts the server anew. A server that starts without a database says no at once, waits, and begins when it is there. A connection that is silent for more than a minute is given up, because no query may take so long.
- **Jobs that look after somebody are never given up** (`endless`): the watch over a silent phone, over inactivity, over doses, and what a backup must not undo. All others are after eight tries in four and a half hours.

`core/broken.test.ts` breaks the connection at the worst moments, `core/together.test.ts` lets two things go wrong at once, and `tool/sim/test/broken.test.mjs` does it to the real server.

## App structure

```
app/lib/
  core/      api, live connection, cache, outbox, l10n, router, theme, ui (shared widgets), native (bridges), map
  domain/    session, family, member, presence: models and providers every feature may use
  features/<name>/   data (dto, repository), state (providers), ui (screens, widgets), routes.dart
```

- Reads go through a cache that keeps the last answer, so every screen opens offline with its age shown. Writes that must not be lost (messages, doses, check-ins, list items) go through the outbox with a client-made id, and the server treats a repeated id as the same request. Never through the outbox: "Yardım lazım", a safety timer, a trip, a siren, a question. They are sent now, or the screen says at once that it did not work.
- A write may wait in the outbox for weeks, without internet or until somebody has a licence again. So whatever says how things are *now* has an age (`lasts` in `Outbox.add`), after which it is not sent by itself any more: a message 24 hours, then it stands in the chat as "Gönderilemedi" and the person sends it anew (its recording is uploaded anew too, the server lets go of one that no message came for) or deletes it; "İyiyim" 24 hours, a dose 7 days, a mood 6 days, then they go without a word, because the server would not take them either; "Geliyorum" one hour, then the button is back, because somebody in danger must not wait for a person who said so long ago. The screen says that something has arrived only when it has, never because nothing waits any more. No age for what stays true (lists, calendar, settings, deleting and reading a message) and for what the server itself knows to be over (a timer, a siren, having seen an SOS).
- The live connection only says *what changed*; providers refresh themselves. Positions, chat messages and typing carry their data.

## Security and privacy

- TLS everywhere, tokens in the Android Keystore, database reachable only inside Railway.
- Codes and tokens are stored hashed. Sign-in codes: 10 minutes, 5 tries, per-address and per-IP limits, same answer whether or not the address is known. When too many ask, what is left of the day's mails is for people with an account (`modules/auth/newcomers.ts`, `docs/api/core.md`).
- Positions carry the list of members allowed to see them at the time they were recorded, so neither history nor the current position ever shows a time when sharing was off. Feed entries carry such a list too.
- Signing out, removing a device and deleting the account end the access token and all connections at once. Leaving a family does the same for everything of that family. The app learns of it at once, also when somebody else has decided it, and then keeps nothing of that family: no saved answer, no picture, no map, no unsent write except an answer to an SOS. Cards that are already in the notification bar stay until they are swiped away.
- Retention: positions 30 days, also the last known one, voice messages 90 days, feed 90 days, an SOS with its way 90 days after it began, sirens 30 days, notifications 90 days. What only the server needs: messages to phones two days after they expired, what a phone may repeat (calls, pressed buttons) 30 days, signed-out devices 90 days, expired codes within the hour (`core/retention.ts`; a module cleans up what it stores itself).
  A licence stays when the account is deleted, under an id that says nothing about the address, until a year after it ended.
- The log never contains names, positions, messages, health data, tokens or e-mail addresses, also not inside the text of an error (`core/log.ts`).

### A backup that is put back

It would undo what people have done to protect themselves. So the database counts a step every minute and writes it into the bucket as well: a server whose database is behind its bucket answers everything but `/health` with 503 until `scripts/restored.ts` has run. The script deletes again what was deleted, takes out again who has left, ends what ran, and closes the rest: nobody sees anybody until each person has chosen it again. What must not come back leaves a **marker** in the bucket, an empty file named after a moment and random ids (`ctx.markers`, `core/restored/`). A new way to take something away from somebody else needs one as well, and a new kind of job needs a line in `restore.ts`; without it the code does not compile. How it is done stands in `server/README.md`.

### Secrets

- `SECRET` signs links, buttons and codes. When it has leaked it is changed: open links and buttons end, nobody is signed out.
- `LICENCE_SECRET` turns an e-mail address into the id of its licence. **It never changes**, and **a copy is kept outside Railway**. Every account keeps its id as well, so without the secret the licences of all accounts go on. But whoever deletes the account and comes back would not find what they have paid for, and would begin a second trial.

## The licence

Everybody who signs in has a licence of their own: seven days with everything, then a subscription or a single year. `core/licence.ts` says how it stands, `modules/licence` asks RevenueCat, `core/gate.ts` lists what can still be called when it has ended. That list is asked in one place for HTTP and for calls over the link, so a new route is closed by itself; `core/gate.test.ts` calls them all.

"Ended" and "off" are two things. **Ended** comes from dates and closes routes to the second. **Off** is written down (`offSince`, on every `Member`) and is what the family and the phone see: no position, no reminders, no questions. It waits until nothing that others rely on runs any more, see `ctx.licence.whileRunning`. A module that starts something by itself for or about a person looks at `member.offSince`; core does it for messages, alarms, sharing, positions, presence and the configuration of the phone.

## Environments

| | API | Database |
|---|---|---|
| development | `http://localhost:8787` (`http://10.0.2.2:8787` from the emulator) | local PostgreSQL started by `node tool/pg.mjs`, port 54329 |
| tests | in process | a fresh database per test file on the same local server |
| production | Railway `api` | Railway PostgreSQL |

With `APP_ENV=development` mails are kept in memory instead of being sent when no Resend key is set, and `/v1/dev/*` offers what tests need: read these mails, move the clock, set a licence (`docs/api/core.md` "Development only"). Codes and addresses are not logged in any environment. Production refuses to start in that mode.
