# Fambrella server

One Node process with Fastify 5, zod 4 and Drizzle on PostgreSQL. Node runs the TypeScript as it is, there is no build. What the server promises to the app is in `docs/api/`; why it is built this way is in `docs/ARCHITECTURE.md`.

```sh
bash ../tool/heavy.sh node npm ci
npm run dev                                        # local PostgreSQL, tables, http://localhost:8787
bash ../tool/heavy.sh node npm test                # or: npx vitest run src/modules/mood
bash ../tool/check.sh server                       # types, lint, formatting, all tests on GitHub: before every merge
npm run contract                                   # docs/api/contract.json, after a change of a schema; the app is tested against it
npm run format                                     # repairs what can be repaired
```

The tests start PostgreSQL themselves. Settings are listed in `.env.example`; development needs none.

## Your module

`src/modules/<name>/`, `src/db/schema/<name>.ts` and `src/i18n/*/<name>.json` are yours, and the module is registered already. **You never need to edit a file that somebody else edits too.** Copy from `src/modules/mood/`, which uses nearly everything:

| File             | Content                                                                                                                                            |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shapes.ts`      | zod schemas of requests and answers. Building blocks (`Id`, `Time`, `Day`, `Items`, `pageOf`, `words`) are in `core/shapes.ts`                     |
| `routes.ts`      | addresses, each with schemas for body, query and response. A field that is not in the response schema never leaves the server                      |
| `<name>.ts`      | what happens. Functions take `ctx` and the member who asks                                                                                         |
| `types.ts`       | what you add to the shared lists: bus events, jobs, notifications, feed entries, buttons, live messages. TypeScript merges it, nothing is imported |
| `<name>.test.ts` | the story of the feature                                                                                                                           |

`familyRoutes` serves `/v1/families/:fid/…`: `req.me` is the member who asks, and anybody else has already got 404. With `{ evenAfterLeaving: true }` it also lets in whoever left while an SOS that is still open is theirs (`req.me.hasLeft`); only an SOS itself needs that. `userRoutes` is `/v1/…` with `req.user`, `deviceRoutes` is `/v1/device/…` with `req.device`. Fail with `throw new AppError('forbidden')`; the text in the reader's language is found by the code, or give your own with `{ text: { key: 'mood.dayNotOpen' } }`.

## What `ctx` does for you

| You want to                                                          | Use                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| check a right                                                        | `ctx.access.require(me, 'meds.edit', person)`                                                                                                                                                                                                                                                                                                                                                             |
| find a member by id, or 404                                          | `ctx.access.member(me, id)`, `members(me, ids)`, `family(familyId)`, `closeContacts(person)`                                                                                                                                                                                                                                                                                                              |
| know whether somebody may see where a person is                      | `ctx.access.locationView(viewer, person)` → `precise`, `approximate`, `none`                                                                                                                                                                                                                                                                                                                              |
| let somebody write, ask, ring or invite                              | first `ctx.access.requireNotSuspended(me)`. Not before an answer or an SOS                                                                                                                                                                                                                                                                                                                                |
| store something about somebody's health                              | first `ctx.consents.require(userId, 'health')`. `ctx.consents.onChange('health', …)` hears every no, and then it has to go                                                                                                                                                                                                                                                                                |
| do several things or none                                            | `ctx.db.transaction(async (tx) => …)`. Everything else called inside belongs to it, and phones, screens and listeners hear about it only after it is stored                                                                                                                                                                                                                                               |
| tell people                                                          | `ctx.notify({ type, to, title, body, tag, … })`: their language, their switches, waits for phones that are off. `once` makes repeating harmless, `priority: 'critical'` is for emergencies only                                                                                                                                                                                                           |
| tell a person, whatever family they are in                           | `ctx.tellPerson(userId, { type, title, body, tag, … })`, for example a new sign-in. Its buttons are declared in `PersonActionPayloads` and handled by `ctx.actions.handleForPerson`; `exceptDevice` leaves one device out                                                                                                                                                                                 |
| sound an alarm until somebody hears it                               | `ctx.alarms.handle(kind, async (payload, { receivers }) => notification)` once, then `ctx.alarms.raise({ kind, key, payload, about, first })`. It goes on by itself to the close contacts and then the family until a phone was really heard, also after a restart of the server; `ctx.alarms.stop(kind, key)` when it is over. `circles` in the third argument puts the admins and caregivers in between |
| know of an SOS, or whom to tell about one                            | `ctx.emergencies`, nothing else. Whoever is left out of a silent one is left out of notifications, feed and live messages by core                                                                                                                                                                                                                                                                         |
| judge somebody by the silence of their phone                         | `ctx.phones.judgeAt(due)` says when, because after a start of the server the phones need a while to come back. Deadlines people have set do not wait                                                                                                                                                                                                                                                      |
| read or change emergency contacts, or somebody's own phone number    | `ctx.emergencies.contacts(person)`, `setContacts(person, contacts, by)`, and `ownNumberChanged` when somebody changed their own number: whom a silent SOS reaches follows only what the person does                                                                                                                                                                                                       |
| put a button on it that works without the app                        | declare it in `ActionPayloads`, `ctx.actions.handle('meds.taken', …)`, then `buttons: [{ id, label, action, payload }]`                                                                                                                                                                                                                                                                                   |
| take a notification back                                             | `ctx.link.withdraw(memberIds, tag)`                                                                                                                                                                                                                                                                                                                                                                       |
| do something later                                                   | `ctx.jobs.handle(kind, fn)` once, then `ctx.jobs.schedule({ key, kind, runAt, payload })`. The same key replaces the job, `cancel('trip:<id>')` cancels all below it. A job that fails is tried again for hours, with `{ endless: true }` for ever                                                                                                                                                        |
| tell other modules                                                   | `ctx.bus.emit(…)`, `ctx.bus.on(…)`. What must not be lost is a job, not an event                                                                                                                                                                                                                                                                                                                          |
| refresh open screens                                                 | `ctx.ws.toMembers(memberIds, { type, familyId, data })`                                                                                                                                                                                                                                                                                                                                                   |
| write into "Akış"                                                    | `ctx.feed.add({ type, visibleTo, … })`, with the types and viewers of `docs/api/core.md`. With `once` it is written once, `update: true` changes it later, and `ctx.feed.remove(familyId, once)` takes it back. `at` is when it happened, if a phone could tell only later                                                                                                                                |
| appear in "Bugün"                                                    | `ctx.today.contribute('doses', schema, (me, day) => …)`                                                                                                                                                                                                                                                                                                                                                   |
| appear in somebody's state                                           | `ctx.presence.contribute(name, fn)`, and `ctx.presence.changed(userId)` when it changed                                                                                                                                                                                                                                                                                                                   |
| show somebody's exact position for a while                           | `ctx.grants.give({ subjectId, viewerIds, reason: 'trip:<id>', until })`, `ctx.grants.end(subjectId, reason)`                                                                                                                                                                                                                                                                                              |
| have a phone report every few seconds                                | `ctx.live.request(userId, { reason: 'trip:<id>', until, intervalSec })`, `ctx.live.end(userId, reason)`                                                                                                                                                                                                                                                                                                   |
| give phones something to keep: places, reminders, settings           | `ctx.deviceConfig.contribute(part, fn)`, and `ctx.deviceConfig.touch(userIds)` when it really changed                                                                                                                                                                                                                                                                                                     |
| handle a device call that may come twice                             | `ctx.phones.once(req.device, 'ok:<at>', async () => …)`                                                                                                                                                                                                                                                                                                                                                   |
| keep files, send mail                                                | `ctx.media`, `ctx.mailer`                                                                                                                                                                                                                                                                                                                                                                                 |
| limit attempts                                                       | `ctx.limits.take('auth.otp', key, { max: 5, per: '15m' })`. `check(…)` asks without counting, where only what goes wrong counts. For whoever is not signed in the key is `callerOf(ctx, req)`                                                                                                                                                                                                             |
| sign a device out, let somebody leave, delete a family or an account | `ctx.accounts`, nothing else, because an open SOS outlives all of it. `ctx.accounts.onLeave` runs in the same transaction, the event `member.left` after it. What has to go on for somebody who was removed is kept by `ctx.accounts.outlives`; `ctx.accounts.finishAfter(id)` says that it is over                                                                                                       |
| respect the licence                                                  | closed by itself: a new route answers 402 when the licence has ended, `core/gate.ts` lists what does not. Whatever you start without the person asking looks at `member.offSince` first; what others rely on once it runs goes into `ctx.licence.whileRunning`                                                                                                                                            |
| add to the export, delete with the account, clean up old rows        | `ctx.privacy.onExport`, `ctx.privacy.onDelete`, `ctx.cleanup.add`                                                                                                                                                                                                                                                                                                                                         |

Reasons **stack**: two trips and an SOS may ask for the same person at once. The shortest interval, the latest end and the widest view count, and ending one reason never ends what another still needs. So always name them `<module>:<id>`.

Events other modules wait for are declared in the `types.ts` of whoever sends them: `place.event`, `trip.arrived`, `trip.late`, `checkin.help`, `checkin.answered`, `timer.expired`, `sos.started`, `sos.ended`, `med.missed`, `med.taken`, `mood.set`, `chat.sent`. What core sends (positions, signs of life, power off, paused, unreachable, back again, another time zone, receipts, who was reached by an alarm, joining, leaving, sharing) is in `core/events.ts`.

## Rules

- The time is `ctx.clock.now()`, never `Date.now()`, and there are no time defaults in tables: tests move the clock. For days and times of day in somebody's time zone there are `localDay`, `momentOf` and `addDays` in `core/time.ts`.
- Nobody learns what is not for them: 404 for things of others, 403 under `/members/:mid/…` (`docs/api/core.md`). It is missing in lists, counts, live messages and feed as well.
- The log never holds names, positions, texts, tokens or addresses. Log an error object as `{ err }`; only its kind is written.
- Every text people see is in `src/i18n/<language>/<name>.json` in the ICU format, used as `'<name>.<key>'`. Write English and Turkish; the other five follow. An apostrophe directly before `{` must be doubled.
- Links in messages start with `ctx.env.WEB_URL`.

## A test

```ts
const kit = await createKit(); // a server with its own empty database; it is Monday noon, 1 March 2027, in Istanbul

test('a low mood is mentioned to the close contacts', async () => {
  const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });

  await can.put('/mood', { day: '2027-03-01', level: 1 });

  expect(kit.pushes(ayse)).toMatchObject([{ type: 'mood.low', memberId: can.id }]);
});
```

- Members are signed in, each with a phone on the link (`ayse.phone`) and an open app (`ayse.screen`). In a new family everybody sees everybody exactly; `ayse.share([can], { mode: 'off' })` changes that.
- `ayse.get('/moods', { from, to })`, `post`, `put`, `patch`, `delete` go to the family, `ayse.user.get('/me')` to the person, `ayse.phone.post('/heartbeat', …)` to the device calls. A failing request fails the test unless you expect it: `.fails('not_found')`.
- `kit.pushes(ayse)` is what her phone shows (its links are without `?family=<id>`, which core adds to every one), `kit.events(ayse)` what her open app heard, `kit.mails(ayse.email)` her mail. `kit.clear()` forgets it all.
- `ayse.phone.press(push, 'ok')` presses a button, `.offline()` and `.online()` are flight mode, `.vanish()` is a network that dies without a word, `.at({ lat, lng })` a position, `.travel('Europe/London')` a journey that the server hears of with the next `.beat()`.
- `await kit.clock.advance('30m')` moves the time, and everything that is due on the way happens at its moment.
- `joinLater`, `leave` and `silentSos` in `src/testing/later.ts` are somebody who joins or leaves in the middle of a test, and a silent SOS that some of them must not notice.
- `kit.user('Can', { email: can.email, kind: 'tablet' })` is one more device of the same person. The phone signed in on last is the one that counts for positions, state and alarms.
- `ayse.phone.canRing = false` is a phone that cannot sound an alarm; it says so, and the next one is asked.
- `await kit.restart()` kills the server in the middle of whatever it was doing and starts a new one on the same data. Write `kit.ctx` after that, not a `ctx` you took before.
- `createKit({ wire: true })` puts a wire between the server and its database: `kit.wire.cut()` and `mend()`, `stick()` for a machine that is gone without a word, and `cutAt('stored', 'insert into "sirens"')` breaks right after that transaction. While it is broken nothing settles, so do not wait for a request then. `core/broken.test.ts` shows how.
- `const { old, leaves } = await kit.update()` starts a new version while the old one still runs: `kit.ctx` and all requests are with the new one, the phones that are connected stay with `old` until `await leaves()`. What one tells the other goes through the real database, so wait for it with `vi.waitFor`.
- `kit.ctx` calls a service directly. An error in the log fails the test unless you fetch it with `kit.errors()`.
- `createKit({ modules: [mine] })` adds something that only this test needs; all modules are there anyway. With `env: { APP_ENV: 'development' }` there is a `kit.ctx.dev`.

A new route also goes into the table in `src/testing/calls.ts`: what it takes, and who in the family may call it. `src/core/closed.test.ts` fails until it is there, and then tries it as everybody else: without a key, from another family, as the wrong member, after leaving and after signing out.

Always try what must _not_ happen: another family, a role without the right, sharing switched off, the same request twice, the phone off, somebody who is left out of a silent SOS.

## Tables

Edit `src/db/schema/<name>.ts`. Tests build their database from the code, `npm run dev` and `npm run db:push` change the one for development and keep its data (`db:reset` starts over). **Leave `drizzle/` alone**: it is written with `npm run db:migration` when branches are merged. `scripts/migrate.ts` applies it before a new version starts.

There is a live database since 30 December 2026, so tables only grow. The migrations it has are never touched again (`LIVE` in `scripts/db.ts`); everything after them stands in one file, `000N_next.sql`, which is written anew until it is live as well. A new column is empty (`null`) or has a default, because there are rows already. Nothing is dropped, renamed or given another type in one step: the old version still runs beside the new one for a moment. First a version that no longer uses it, with the next one it goes. `db:migration` refuses such statements.

## Deployment

Railway builds the `Dockerfile` in this folder and runs one service from it. `scripts/image.sh` does the same on GitHub with every check: build, migrate, start, answer, stop. The settings are kept in the service, not in a file:

| Setting            | Value                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------- |
| Root directory     | `/server`, and `/server/**` as the paths that start a new deployment                  |
| Pre-deploy command | `node scripts/migrate.ts`                                                             |
| Start command      | none, it is in the image. Not through `npm`, which keeps the signal to stop to itself |
| Health check       | `/health`. Railway goes on asking and starts a server anew that is no longer well     |
| Restart policy     | always                                                                                |
| Replicas           | 1, never more: limits, the links of the phones and open screens are kept in memory    |
| Memory             | about 75 MB in the image, for a moment 330 MB while it starts                         |

Of the variables in `.env.example` those marked with `*` are needed, and these are different from development:

| Variable                              | Value        | Otherwise                                                                                |
| ------------------------------------- | ------------ | ---------------------------------------------------------------------------------------- |
| `APP_ENV`                             | `production` | the same: the image takes itself for production unless this says something else          |
| `HOST`                                | `::`         | the website does not reach the server where the private network has only IPv6            |
| `CLIENT_IP_HEADER`                    | `x-real-ip`  | the server does not start: all callers would share one limit                             |
| `RAILWAY_DEPLOYMENT_DRAINING_SECONDS` | `15`         | the old version is killed at once. It takes up to 13 seconds to finish what it has begun |

When the database is away the server goes on: phones and screens that ask get a 500, and it works again a moment after the database does. `/health` says no only after five minutes of it, so that a short outage does not cut off every phone as well. It also starts without one and waits for it. An error nobody expected ends one request, one connection or one job, and stands in the log with its reason. Only what nobody caught anywhere ends the server, because then nothing can be trusted any more; Railway starts it anew.

Two are only for a test with people from outside, and the server says at every start when one of them is on: `LICENCE_OPEN_UNTIL` and `LICENCE_TEST_PURCHASES`, see "A longer test" in `docs/api/core.md`. Take both away on the day the app is published.

One is enough for a long time. `bash tool/check.sh load` measures it on GitHub: 5,000 phones that only hold their connection need 17.5 KB each and 1.5 % of a processor, and all of them are back 20 seconds after a restart.

For a moment the old version runs next to the new one, so a migration must leave tables that both can use. The old one hands its phones over, and each is without connection for about a second; "When a new version starts" in `docs/ARCHITECTURE.md` says how. Whatever a service keeps in memory about somebody the other server must hear of too: `ctx.neighbour`.

Reports are read in the running container: `railway ssh`, then `node scripts/reports.ts`. The same script removes a message, a recording or a photo, suspends an account or closes it. Without `--yes` it only says what would happen, and who could be in danger because of it.

### When a backup is put back

A backup knows everything as it was. It brings back **what people have taken away since then**: accounts they have deleted, members who have left or were removed and would see the family again, positions somebody no longer shares, whom a silent SOS must not reach. For somebody who has just left a violent partner that is a danger. So nobody gets in before a script has run, and the server notices by itself that it is needed: the database counts a step every minute and writes it into the bucket as well, which has no backups. Nothing but an old database is behind its bucket.

1. Put it back as a new database next to the old one, never over it, and as late a moment as possible. With point-in-time recovery Railway does both.
2. Let the server use the new database, with the **same bucket** and the same `SECRET` and `LICENCE_SECRET`. It writes `an old database was put back` into its log and answers everything except `/health` with 503. For the phones that is a server that is down: they stay as they are, and an SOS goes out by SMS. A server that still runs with the other database stops by itself once the script has run.
3. `railway ssh`, then `node scripts/restored.ts`. It says from when the database is and what is missing, and changes nothing. If a later moment can be had, go back to 1: what is lost is lost for good.
4. `node scripts/restored.ts --yes`. The server begins within ten seconds. If the script stops in the middle, the server goes on waiting; run it again.

What the script does, without a word to anybody (`src/core/restored/`):

- Every SOS, trip, siren and question of that time ends, because nobody can know whether they are over. A phone that is still in an SOS notices that it is signed out and sends its SMS. A safety timer whose time is not up goes on.
- What people have taken back since then is taken back again: deleted accounts, whom we have suspended, who has left or was removed, roles and the owner, whom somebody has left out of their silent SOS, the consent for health data. For each of these an empty file lies in the bucket for 35 days, longer than any backup. Its name holds the moment and random ids.
- Nobody sees anybody until each person has chosen it again, all invitations end, and everybody has to sign in. Then one message tells them why, and leads to the pages where they choose.
- The shop is asked again what everybody has bought, two accounts a second.
- Photos and recordings that came later belong to nobody any more. They are deleted within the hour.

What it cannot know comes back as it was, or is gone. Who is told first, emergency contacts, blocked conversations and names are as they were at that time. Reports to us since then are gone, and our mails say only that there were some. Whoever has joined a family since then needs a new invitation; whoever has signed up since then does it again. If a family was handed over to somebody the backup does not know, its longest admin owns it. Also not noticed is a backup that is younger than the last step, so at most a minute old, unless somebody has left or deleted something in that minute.

For the same reason every environment has a bucket of its own: with two databases the one that is behind lets nobody in.

The whole way was tried on one PC, with a base backup, an archive and a recovery to a moment, but not yet on Railway.

If the bucket is lost as well, the server cannot notice anything and lets everybody in; it only writes `these files know nothing of this database` into its log. So set the pre-deploy command for this one deployment to `sh -c "node scripts/migrate.ts && node scripts/restored.ts --without-files --yes"`. Then everything in the list happens except the second point. Never run it so on a database that is in use: it does not ask.
