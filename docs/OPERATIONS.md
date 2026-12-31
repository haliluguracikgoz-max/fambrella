# Running it

What to do when a new version goes out, when one has to go back, when data is lost, when a key has leaked, and when somebody writes to us. How the server is set up on Railway stands in [server/README.md](../server/README.md), "Deployment".

**Tried** means that GitHub does it in every `server` check, with a real PostgreSQL in Docker or with the real server on its own database. **Not tried** means that it was only read in Railway's documentation on 30 December 2026.

## Deploy

1. `bash tool/check.sh all` and `bash tool/check.sh family` are green for exactly this commit, with the newest `main` in it.
2. New columns are null or have a default, and nothing is renamed or removed: for a few seconds the old version works with the new tables, and it has to work with them again when somebody goes back.
3. Look whether the change can wait. An SOS survives a deployment (`docs/ARCHITECTURE.md`, "When a new version starts"), but every phone is without connection for a second.
4. Push to `main`. Railway builds the image, runs `scripts/migrate.ts`, starts the new version, asks `/health`, and only then stops the old one. When the migration fails or `/health` never says yes, the old version stays (*not tried* on Railway; the image that migrates, starts, answers and stops is *tried*).
5. The log of the new one says `ready`, that of the old one `stopping` with a reason and then `stopped`. Read on for ten minutes: nothing with `"level":"error"` that was not there yesterday.
6. `REVIEW_CODE=... node tool/sim/far.mjs` lives with the family of Google's testers for a while: an SOS, a siren, a question. Never while a shop is testing.

## Go back

*Not tried.* On Railway: the service, Deployments, the three dots of the last good one, Rollback. It brings back the image **and the variables** of that time, so a key that was changed since then has to be changed again. How far back one can go depends on the plan.

- The tables stay as they are. The older version works with them because of rule 2 above. Never undo a migration by hand.
- What the newer version had planned and the older one does not know (`No handler for jobs of kind …`) is tried for four and a half hours and then given up. So go forward again within that time, or look at the jobs, see below.
- Apps that are newer than the server get 404 for calls it does not know. They show that something did not work; the SOS, the siren and the link are older than any of that.
- Data that a mistake has destroyed does not come back this way. That is a backup.

## Put back a backup

Only when data is lost or wrong, never because of a mistake in the program. The steps, what the script does and what is lost all the same stand in [server/README.md](../server/README.md), "When a backup is put back". In short:

1. Make the damage stop: go back, or take away what writes the wrong data.
2. Get a **new** database next to the old one. On Railway: PostgreSQL, Backups, choose the moment, "Restore to this moment"; it makes a service `<name>-restored-<date>` and leaves the old one alone (*not tried*; it works only for moments after point-in-time recovery was switched on, and reaches back about four weeks). From a dump: `createdb new && psql new < dump` (*tried*).
3. Let `DATABASE_URL` of the API lead to the new one. Same bucket, same `SECRET`, same `LICENCE_SECRET`. The server notices by itself that this database is an old one and answers everything but `/health` with 503. For phones it is a server that is down, and an SOS goes out by SMS (*tried*).
4. `railway ssh`, `node scripts/restored.ts`, read what it says, then the same with `--yes` (*tried*).
5. Everybody signs in again and chooses anew who sees them. Whoever had deleted their account since then stays deleted, and an SOS reaches the whole family (*tried*, `tool/sim/restored.mjs`).
6. Switch point-in-time recovery on for the new database, because it does not come with it. Delete the old one only after days, and then really: it knows everything.

Once a year, and before the app is published, do steps 2 to 4 on Railway in an environment of its own **with a bucket of its own**. A backup nobody has ever put back is a hope.

## Change a key

Variables of the service on Railway; a change is staged there and becomes real with a deployment. Never write one into a file of this repository, a commit, an issue or a chat.

| Key | How | What people notice |
|---|---|---|
| `SECRET` | Set a new one with at least 32 random characters, deploy | Nobody is signed out, and an SOS that runs goes on (*tried*). Buttons in notifications that are already there, links to photos that are open and sign-in codes on their way stop working once. So not while an SOS runs |
| `LICENCE_SECRET` | **Never.** A copy lies outside Railway | See "Secrets" in `docs/ARCHITECTURE.md` |
| `RESEND_API_KEY` | Make a second one at Resend, set it, deploy, send yourself a sign-in code, delete the first | Nothing. While there is none that works nobody can sign in, everything else goes on; mails about an SOS are tried again for four and a half hours |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | `railway bucket credentials --reset` (*not tried*), set both, deploy at once | Until then no photo and no recording opens or can be sent. Alarms do not need them |
| `DATABASE_URL` | A new password in PostgreSQL and in the variable at the same time (*not tried*) | Connections that are open go on, new ones fail until the deployment: `/health` says no after five minutes |
| `REVENUECAT_KEY` | A second one there, set it, deploy, delete the first | Nothing. Whoever has paid stays switched on for three days without an answer |
| `REVENUECAT_HOOK_…` | Both together there and here | Purchases are noticed later, because the server asks by itself |

When a key has leaked, change it first and look for the reason afterwards.

## What becomes of an alarm

The links of each chain in their order, and what holds when one of them breaks. The rule for all: no alarm ends with nobody, nobody is told something that is not true, and whoever called for help sees what really happened. The stories that break them are named at the end of each line; those of `core/broken.test.ts` (the database breaks) and `core/together.test.ts` (two things at once) belong to all of them.

| Alarm | Its links | When one breaks |
|---|---|---|
| **SOS** | thumb, 2 s → record on the phone → server, one transaction with all alarms → link to every phone → it rings → "Geliyorum" | No word from the server within 8 s: SMS to the family and the contacts, and the phone goes on trying. A phone that does not ring within 20 s: SMS to it. Nobody rings, or nobody has reacted after 3 min: SMS to the contacts too. The server rings again after 1 and 3 min and sends a mail. Nothing at all gets out: the screen says that nobody knows yet. `modules/sos`, `SosDriverTest.kt` |
| **SOS, silent** | the same, but only to those who were chosen | The same without anything on the screen or a sound. Whoever is left out sees a phone without connection, also in the server's restarts. `silentSos*.test.ts` |
| **Crash** | impact while driving → 30 s → SOS | Everything on the phone up to the SOS, so it needs no server |
| **Siren** | sender → server → link → it rings → "Buradayım" | After 10 s the sender reads who did not ring and can call. Rung again after 2 and 4 min. Nothing rings after ten minutes, or once the sender has stopped it. `modules/sirens` |
| **Question** ("Nasılsın?") | asked → louder → close contacts → family | A phone without connection is called that and not silent. "Yardım lazım" that the server does not answer within 8 s becomes an SOS on the phone. `modules/checkins` |
| **Inactivity** | the phone notices a sign of life → heartbeat → 4 h without one → a question | The watch plans itself anew and is never given up. A silence that was the server's does not count. `modules/safety/watch.test.ts` |
| **Timer** | server keeps the time → 2 min of ringing on the phone → the chosen ones | The phone rings without the server, the server tells without the phone, with the last place it knows. Nobody chosen is left or reached: the next circle. `modules/timers` |
| **Late on a trip** | expected time + 15 min → a question, the followers first | An arrival without internet is told later with its own time. `modules/trips` |
| **Missed dose** | the phone reminds by itself → 30 min → close contacts | After a start or an outage of the server phones get 5 min to say what was taken. `modules/meds` |
| **Low battery, phone off** | the phone says it, off in its last second → close contacts | An off that the server heard is told after 5 min, or 20 min after a start of the server, unless the phone is back. Off without a word: unreachable after 45 min, which is told where somebody wants that or inactivity is on. `modules/safety/phone.test.ts` |
| **Arrival** | phone, or the server from a position → family | The phone keeps what it could not say, and says it with its own time. `modules/places` |

## Read the log

`railway logs`, or Observability on the website. The filters are different: `railway logs --filter "@level:error"`, on the website `level=error` (*not tried*). How long it is kept depends on the plan: 7 days on Hobby, 30 on Pro. Every line is one JSON object. It never holds a name, an address, a position or a text, so nobody can be found in it; look by the time.

| It says | It means | Do |
|---|---|---|
| `ready` | The server works | |
| `a database connection was lost`, `the connection for news of the other server broke` | The database restarted or the network broke. Everything goes on by itself | Nothing, unless it repeats for more than a few minutes. Then look at the database: memory, disk |
| `a frame could not be handled`, `a job failed`, `a bus listener failed` with a reason that speaks of the connection | The same, seen by one phone or one job. It is tried again | The same |
| the same with any other reason | A mistake of ours | Repair it today. `givenUp: true` means that this alarm, mail or reminder never comes |
| `stopping after an error nobody expected` | The server ended and Railway started it again; all phones were without connection for some seconds | Repair it now. It must never be there twice |
| `a request failed` | Somebody's app showed an error | Look at `route`; one is a mistake, many are an outage |
| `an e-mail could not be sent` | Resend refused; the reason stands beside it | The limits of the day and the month, the domain |
| `nobody new can get a code for now`, with the seconds until then; once an hour while it lasts | So many codes were asked for that the rest of the day is kept for people with an account. One or two on a good day; every day means that somebody plays with us or that we have grown | Look at Resend whether the addresses are real. If they are: the plan with more mails, and `MAIL_DAILY_LIMIT` with it. If not, nothing: nobody who has an account notices |
| `an old database was put back` | Nobody gets in | "Put back a backup", step 4 |
| `another server runs beside this one` for more than half a minute | Two servers. The setting for replicas must be 1 | Set it back |
| `LICENCE_OPEN_UNTIL is on`, `LICENCE_TEST_PURCHASES is on` | Settings for a test | Take both away before the app is published |

Railway tells about a crashed deployment by e-mail or a webhook, and about memory and disk with a monitor, which needs the Pro plan (*not tried*). **The disk of the database is the one to watch:** when it is full, nothing can be stored, and to every phone the server is down.

## Who is calling

Limits for whoever is not signed in count by the address of the caller, and that is what Railway writes into `X-Real-IP`. Nobody can choose it: **Railway replaces what a caller sends in this header** (*tried* on 31 December 2026 with the server that was live; their documentation only says that the header is there). Whoever could choose it would have as many tries at a code as they like.

To try it again, for example when something about the domain or a proxy in front of it has changed: send the same wrong code twice, with two invented addresses. It takes the account of a tester, whose wrong tries count for the caller alone, so no mail goes out and no tester notices.

```bash
for ip in 203.0.113.7 203.0.113.8; do curl -4 -s https://api.fambrella.online/v1/auth/verify -H 'content-type: application/json' -H "x-real-ip: $ip" -d '{"email":"play@review.fambrella.online","code":"000000","terms":"2027-01","device":{"installId":"5f0c1c0e-6f0b-4a53-9f5c-0d6f0f7a1b11","kind":"phone","platform":"android","model":"Test","osVersion":"16","appVersion":"1.0.0","lang":"en","timezone":"UTC"}}'; echo; done
```

`triesLeft` 4 and then 3: both counted for one caller, so the invented address did not count. The same comes out when the server does not read the header at all and takes everybody for one caller, so this is worth something only together with `CLIENT_IP_HEADER` = `x-real-ip` on the service `api`. On 31 December 2026 the variable was there (its name was looked at, not its value), and a server without it does not start. Twice 4: it was believed, and then the limits are worth nothing until `CLIENT_IP_HEADER` names something that Railway alone writes. Only from inside, over the private network, is the header taken as it comes: that is our own website, which names its visitor there.

## When somebody writes to support

**First: who is it?** The address a mail comes from proves nothing. Never say whether an address has an account, who is in a family, where anybody is or was, or what a phone did, also not to somebody who is frightened or says they are the parent. Whoever asks may be the person somebody has hidden from. Everything people may know about themselves stands in the app, on "Gizlilik ve verilerim".

Somebody in danger is told to call the emergency number of their country, before anything else.

| They write | Look at |
|---|---|
| I get no code | The log of Resend for this address: refused, or in the spam folder? Nothing at all there, and they are new: too many asked that day, and the app said from when on it works again. Ask them to wait a minute and try once, not ten times: there is a limit |
| The alarm did not come, or came late | Ask for the day, the time and whose phone. In the database: that phone, then its messages (below). `delivered_at` empty: it was off, without internet or stopped by the maker of the phone; the page "Koruma durumu" shows what to switch on. Delivered but not `ringing_at`: it did not sound, which is ours to find out. Then the log at that time |
| It says a phone is off, and it is not | `last_seen_at` and `protection` of that phone: usually the phone puts the app to sleep |
| I have paid and it is locked | RevenueCat, by the number of the purchase. Restoring the purchase in the app asks the shop again. The licence belongs to the e-mail address, not to the phone |
| Somebody harasses me, a photo or a message is bad | Ask them to report it in the app, which sends us what was written. `railway ssh`, then `node scripts/reports.ts` |
| Somebody sees where I am and should not | Everybody can end that at once by themselves, in the app: stop sharing with one person or with all, or leave the family. Nobody is asked |
| My account was suspended, and that is a mistake | `node scripts/reports.ts show <id>`, and `restore <id>` when they are right. Never say who has reported them, or that somebody has |
| Delete my account | In the app, or on the page for deleting on the website, which asks for a code. Never by hand in the database: the script and the markers would know nothing of it |

`railway connect <PostgreSQL> --read-only` opens the database (*not tried*). These questions show the state of phones and nothing about people. A test runs them, so they fit the tables:

```sql
-- The phones of one person, the newest first
select d.id, d.kind, d.model, d.os_version, d.app_version, d.signed_in_at, d.revoked_at, s.last_seen_at,
       s.unreachable_since, s.powered_off_at, s.paused, s.battery_pct, s.ringer, s.protection_at, s.protection
from users u join devices d on d.user_id = u.id left join device_state s on s.device_id = d.id
where u.email = :'address' order by d.signed_in_at desc;
```

```sql
-- What was sent to one phone, and how far it came. Kept until two days after it expired
select type, priority, created_at, delivered_at, ringing_at, shown_at, answered_at, failed_at, expires_at
from envelopes where device_id = :'device' order by number desc limit 100;
```

```sql
-- What the server could not do. Given up means that nobody tries it again
select key, kind, run_at, attempts, last_error, failed_at as given_up_at
from jobs where attempts > 1 or failed_at is not null order by run_at;
```
