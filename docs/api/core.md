# API: shared rules and core

Base path `/v1`. JSON in camelCase. Times are ISO 8601 in UTC (`2026-12-30T09:00:00.000Z`), days are `YYYY-MM-DD` in the person's time zone. Ids are UUIDs.

- **Auth**: `Authorization: Bearer <accessToken>`, or `Authorization: Device <deviceToken>` for `/v1/device/*`.
- **Errors**: `{ "error": { "code": "code_expired", "message": "…", "details": {} } }`. `message` is in the caller's language and fit to show. Codes: `invalid_request` 400, `unauthorized` 401, `forbidden` 403, `not_found` 404, `conflict` 409, `gone` 410, `code_invalid` / `code_expired` / `invite_invalid` 422, `licence_required` 402 (see "Licence"), `rate_limited` 429 (with `details.retryAfterSec`), `mail_unavailable` 503, `internal` 500. While the server waits because an old database was put back, everything but `/health` answers `internal` with 503 and no link opens. For a phone that is the same as no server at all: it stays signed in and tries again, and an SOS goes out by SMS.
- **Safe to repeat**: a create request may carry its own `id`. Sending it again returns the first result.
- **Several things**: an answer with several things is always `{ "items": [] }`; a shape written as `[…]` in these documents describes the items. Long ones are paged with `?limit=50&before=<cursor>` and add `"nextBefore": null`. A PUT of a whole list takes `{ "items": [] }`. `from` and `to` are days, both included.
- **Answers of writes**: POST, PUT and PATCH answer 200 with the thing they made or changed as GET shows it, also actions such as `POST /timers/:id/extend`. DELETE and calls that leave nothing to show (`leave`, `read`, `logout`) answer 204.
- **Nobody learns what is not for them**: a family the caller is not in answers 404 for everything, and so does an id of another family. What a member may not see of another member (table in `docs/FEATURES.md` 21) answers 403 under `/members/:mid/…`, 404 for a single thing such as `GET /trips/:id`, and is missing from lists, counts, live messages, feed and notifications.

## Sign-in

| Call | Body | Answer |
|---|---|---|
| `POST /auth/otp` | `{email, lang}` | `{ newcomersFrom: Time\|null }`, also for an address nobody has an account with. A time: see "When too many ask for codes". `rate_limited` within 60 s, and after 10 codes in 24 hours for one caller and address (30 for all callers together); `mail_unavailable` when what is left of the day belongs to the mails of an SOS |
| `POST /auth/verify` | `{email, code, device: DeviceInfo, terms: '<version>'}` | `AuthResult`. `code_invalid` has `details.triesLeft`; after the fifth wrong try of a caller the code is dead for them, also the right one answers `code_expired`; after 15 wrong tries of all callers it is dead for everybody. So nobody can keep somebody else from signing in whose address they know |
| `POST /auth/refresh` | `{refreshToken}` | `{accessToken, accessExpiresAt, refreshToken}` |
| `POST /auth/logout` | `{refreshToken}` | 204, also revokes the device token |
| `POST /auth/delete` | `{email, code, families?: 'delete'}` | deletes the account without the app, for the website, after `POST /auth/otp`. 204 also when there is no such account; 409 as in `DELETE /me`, then the code stays valid and `families: 'delete'` takes the families along |

```ts
DeviceInfo  = { installId: uuid, kind: 'phone'|'tablet', platform: 'android'|'ios', model, osVersion, appVersion, lang, timezone }
AuthResult  = { accessToken, accessExpiresAt, refreshToken, deviceId, deviceToken, user: User, isNewUser: boolean }
User        = { id, email, displayName: string|null, phone: string|null, lang, timezone, avatar: Avatar, createdAt,
                consents: { terms: Consent|null, health: Consent|null } }
Consent     = { version, at }
Avatar      = { photoUrl: string|null }
```

- **When too many ask for codes.** We can send few mails in a day (100 for now), and anybody can ask for a code for any address. So addresses without an account get one only from the first 40 mails of the day, at most 20 at once and 20 more spread over the next 24 hours, 15 of them for neighbours (256 IPv4 addresses, or a /48 of IPv6) and 10 for one caller (an IPv4 address or a /64). The next 40 are kept for people with an account, 8 of them for one caller, and the last 20 for mails about an SOS, which are never held back. All of it grows with `MAIL_DAILY_LIMIT`. While there is no room for somebody new, the answer has the time from which there is again, in `newcomersFrom`, **for every address and whether or not a mail went out**: "Only people with an account get a code now. New here? From 14:30 on." The app has to say both, because neither we nor the app may say which of the two somebody is. A code counts the same whoever it is for, and the answer does not wait for the mail, so that neither counting nor the clock tells who has an account.
- **Answers get lost.** `verify` with the same code and the same `installId` answers again while the code lives. The previous refresh token works until the new one was used once. A refresh token does not run out by itself.
- **Review accounts.** Google's testers cannot read our e-mails. `REVIEW_ACCOUNTS` (`address:code`, several with commas; empty by default) names addresses under `review.fambrella.online` that get no mail and sign in with their fixed code of six digits. Such an account has a licence without an end. With a third part, `address:code:ended`, its trial is over from the first moment. The server does not start with anything else in this variable. Any number of phones may sign in at once and as often as they like. Wrong tries count for whoever makes them and not for the address, which anybody can know: after five, that caller has one more every 2 minutes, and nobody else notices. Such an account lives in a prepared family of its own: it can neither invite nor join anybody else, and nobody from outside can join it. There are two of them, one with everything and one in `ended`, so that the page that sells can be seen and used too. A second, simulated member lives in that family and does what one word in the family chat asks for, in any case of letters, 15 seconds later so that there is time to lock the phone: `siren` sounds a siren with the message "Test"; `sos` starts an SOS that ends by itself after 2 minutes; `ask` or `sor` asks "Nasılsın?"; `go` or `git` walks for 5 minutes, leaves one place and arrives at another; anything else is answered with these words.
  - The family is called "Our family": the tester is Kate (owner), the simulated member is Tom (adult). At every sign-in it is made anew as it is meant to be, whatever testers did with it, and once more at night. Only while another tester has the app open or wrote to Tom, started an SOS or saved a contact in the last 5 minutes, it is left alone, as long as Kate and Tom are in it: then just the sharing between the two is opened again. Its ids stay the same for ever.
  - Tom is a phone inside the server that uses only the public API with tokens of his own, so he can reach nobody outside his family. He lives while a tester is there, until 15 minutes after the last sign of one, and costs nothing the rest of the time. He also answers "Nasılsın?" after 8 seconds, a siren and an SOS after 10.
  - **No phone numbers.** The app sends real messages in an SOS, and all testers share one account. So a number in `PATCH /me` or in `PATCH …/members/:mid` answers 409. An emergency contact may have one, for trying the messages: it belongs to the device that entered it, is in the answers and in the device configuration of that device alone, and is deleted an hour after it was saved or an SOS from there began, and with the family. `GET /me/export` leaves it out, because every tester of the account may ask for that file. The server does not keep the numbers in `smsSentTo` of such an SOS.
  - What a tester reports is marked in the mail to us.
- **The end.** Signing out, `DELETE /me/devices/:id` and deleting the account end the access token at once (401), close `/v1/ws` and the link with 4401 and end the device token. One exception: the phone an open SOS reports from leaves the list at once, but its device token works until the SOS is over, and neither the answer nor the list says so. Otherwise somebody who holds a second device of the person could silence an SOS with it. That is also so when somebody signs out on that phone itself: it may be in the wrong hands, and "Güvendeyim" on it must still reach the server, or an adult's alarm could be ended by nobody for 12 h. Only when somebody else signs in on that phone does it end at once. All that phone still gets is what SOSes need; about the family it learns nothing more, because it may be the one that was stolen. An account that is deleted meanwhile is erased when the SOS is over. Whoever leaves a family or is removed gets 404 for all of it from that moment, hears nothing more about it on `/v1/ws`, and its waiting envelopes and unused button tokens are void. An open SOS is the exception: its envelopes and buttons keep working for whoever got it until it is over, also when they are removed or the family is deleted, and the data of a deleted family goes only then. The answer gives none of this away. Nobody loses the protection without noticing: whoever is removed, and everybody when a family is deleted, gets one last notification that an SOS no longer reaches anybody there.

## Me

`GET /me` → `{ user, memberships: [{ family: {id, name}, memberId, role }], licence: Licence, silentSosFrom: Time|null }` · `PATCH /me` `{displayName?, phone?, lang?, timezone?}` · `PUT /me/consents/:kind` `{version, given: boolean}` (`terms`, `health`) · `PUT /me/photo` (multipart `file`) · `DELETE /me/photo` · `GET /me/devices` · `PATCH /me/devices/:id` `{main: true}` · `DELETE /me/devices/:id` · `GET /me/export` · `DELETE /me` `{confirm: true}`

- `silentSosFrom`: until then this device neither shows nor changes who gets a silent SOS (`features.md`, "Silent SOS"), and the app says so without asking. Null: it does.
- `PATCH /me` answers like `GET /me` and changes only what was sent. A new name also goes to every family that still used the old one; a family that calls the person something else keeps its name. A new number counts in all families, also where another one was set before: the newest word is that of the person.
- `PUT /me/photo` (JPEG, PNG or WebP, 5 MB at most) and `PUT /me/consents/:kind` answer like `GET /me` too, `DELETE /me/photo` 204. The place where a photo was taken is removed from it, and the one before is gone at once. `terms` can only be accepted, `given: false` answers 400: without them there is no account, so whoever no longer agrees deletes it.
- `Device = { id, kind, platform, model, appVersion, signedInAt, lastSeenAt, current: boolean, main: boolean }`; `GET /me/devices` → `{ items: Device[] }`, the main one first, `PATCH` → `Device`. The *main* device is the phone signed in on last, a tablet only without a phone, or the one chosen with `PATCH` until the next sign-in. Every sign-in on another device is told at once to all devices that were signed in already: model, time, whether it is the main one now, a button that signs it out again, and the link `/devices`. **It is also told by e-mail**, whenever somebody signs in on a device where they were not signed in and the account is not new: also when no other device is signed in, because whoever got in with a stolen code may have signed them all out first. The mail says when it was and how to sign that device out. It names neither the device nor where the position comes from, because somebody else may read these mails, and it carries no link and no key. Codes for signing in go first: when two fifths of what we may send in a day are used, or half of the month, this mail waits, up to three days. When somebody chooses another main device, the person's other devices are told as well, because the one in the hand may be somebody else's. `DELETE /me/devices` signs out everywhere but on the device that asks; `DELETE /me/devices/:id` one of them. Both answer 204 also when there is nothing left to sign out.
- **Pictures.** `photoUrl` opens without signing in, because Android loads the pictures of notifications by itself, and so it opens for whoever has it, also after they have left the family: therefore for a week at most. Everything that shows a person gets a new address twice a week, and the one before works for three and a half days more. **The file behind the path `/v1/media/<id>` never changes**: whoever keeps a picture keeps it by the path and not by what follows the `?`, or every picture is loaded again twice a week.
- `DELETE /me` answers 409 with `details.families: [{ id, name }]` while the person owns a family with other members: hand it over or delete it first. The body is `{ confirm: true }`. A family without anybody else goes with the account. While an SOS of the person is open the answer is 204 as always, and the data goes when it is over. What stays, why and for how long stands in `docs/FEATURES.md` under "Across all features". A second `DELETE /me` answers 401, because the account is gone. What others were told about the person goes too, except that they left and what ends something on another phone (`sos.end`, `siren.stop`, `cancel`, `live.end`).
- `GET /me/export` answers a JSON file (`fambrella-<day>.json`, 10 times an hour): the person, their devices, families, and what each module holds about them. The addresses of the photo and of recordings in it open until `linksOpenUntil`, see "Pictures" below. It leaves out tokens, codes, the addresses of invited people and everything about a silent SOS; a sentence that is the same for everybody says so.
- A licence outlives the account, see "Licence".
- **Health data** may be stored only while `consents.health` is given; without it, writes about oneself answer 409 with `details.consent: 'health'`. What somebody else enters for a person is kept and shown to nobody but the one who entered it until the person has agreed; `given: false` deletes all of it.

## Licence

Everybody who signs in has a licence of their own: seven times 24 hours with everything, counted from the first sign-in, then something they have bought. It belongs to the e-mail address, so it is the same on every device and is still there when somebody deletes the account and comes back: there is no second trial. A family has no plan and nobody sees the licence of anybody else.

- `GET /me/licence` → `Licence`, the same object as in `GET /me`.
- `POST /me/licence/refresh` → `Licence`, after asking the store. The app calls it after a purchase and after restoring one, and believes the answer and not itself. 20 a minute. When the store does not answer, the licence is returned as we know it, so the app asks again until it reads `active`.
- `licence.changed` (over `/v1/ws`, `familyId: null`, data is the `Licence`) whenever something in it changes, also when the trial runs out.

```ts
Licence = {
  state: 'trial'|'active'|'ended',
  until: time|null,         // when the trial or the paid time ends or ended. null: never. In the past while 'active':
                            // the store still tries to collect the payment, or has not answered us
  renews: boolean,          // false after the person has cancelled, and for a single year: then 'active' ends at `until`
  kind: 'subscription'|'year'|null, // what it is that runs, or ran last. null: nothing was bought, or a licence without an end
  store: 'play'|'app'|null,
  licenceId: uuid,          // the App User ID at RevenueCat. Made from the address and says nothing about it
  alarms: boolean,          // this person can call for help and hears alarms, now. Only false where that is closed, see below
  alarmsWhenOff: boolean    // whether somebody whose app is off still can. The same for everybody, so it says nothing about anyone
}
```

**Two ways to pay the same price.** A *subscription* renews itself every year. A *single year* is bought once, any number of times, and does not: with Google a teenager can ask a parent for that one only. The store does not know when it ends, we work it out: 365 days from the purchase, or from the end of what the person still has (the free days, a year, the paid time of a subscription), so nothing paid is lost. Money that is given back takes its year with it. Whoever has both sees the one that ends later, and the subscription as long as it renews, because they are going to pay for it again. A subscription bought during the free days begins at once, which the store decides.

**Before the end** the person is told twice in the morning, on the second day before and on the last day (`licence.ending`, link `/licence`), after a trial, a single year and a subscription they have cancelled. Not between 20:00 and 10:00, and not while an SOS, a timer, a trip or a question runs, but after it.

**Nobody is locked out by mistake.** Only the server decides, a phone without a connection never locks itself. Ten minutes after the paid time of a subscription the server asks the store, and until it knows that nothing was paid the licence stays `active`: while the store tries to collect, and for three days at most when it does not answer.

**When it has ended**, everything answers 402 `licence_required` except:

| Open | Calls |
|---|---|
| always | `GET/PATCH/DELETE /me`, `/me/licence`, `/me/licence/refresh`, `/me/export`, `PUT /me/consents/:kind`, `GET /me/devices`, `DELETE /me/devices`, `DELETE /me/devices/:id`; `GET` and `DELETE /families/:fid`, `leave`, `owner`, `GET/PUT …/shares`, `PUT …/shares/:memberId`, because nobody has to pay for no longer being seen; for the phone `config`, `heartbeat`, `receipts`, `envelopes`, `actions` and the link; signing in and out, `POST /auth/delete` |
| an emergency | `POST /device/sos`, its end, `POST /device/locations`, `/me/sos`, `/me/sos/:id`, `/me/timers`, `/me/timers/:id` and its end, `…/sos/:id/respond`, `…/sos/:id/end`, who gets a silent SOS (`GET/PUT …/members/:mid/silent-sos`, `GET …/members/:mid/emergency-contacts`), `GET …/sirens`, `…/sirens/:id/stop`, `GET …/checkins/:id`, `…/checkins/:id/settle`, `GET …/timers/:id` |
| what had begun before, until it is over | the lists of questions, timers and trips, answering and taking back a question, `ok`, extending, finishing and cancelling a timer, a trip with its way and its end; for the phone `ok`, `geofence`, `activity`, `pause`, `power-off` |

The list is in `server/src/core/gate.ts`, and a test calls every route there is. In `GET /families/:fid` the `presence` of everybody else is null then.

**Off.** Something else than `ended`: the app of this person is off for themselves and for the family (`Presence.off`, `off` in the configuration of the phone). It comes with the end, but never in the middle of something others rely on: while a loud SOS of theirs or an SOS they were called to, a safety timer, a trip (also one they follow) or a question (asked by them or to them) is open, it waits, and then takes a minute at most. From then on

- the phone sends no position and reminds of nothing, and says so. The person gets one notification (`licence.ended`, link `/licence`), and every family one about them (`member.off`, link `/member/:mid`), which goes away when there is a licence again. If the person has a medicine that would still ring, whoever may see the medicines also reads in it that the reminders have stopped; theirs comes over the channel `meds`, so that a locked phone hides it like a missed dose, the others' over `safety` and without this sentence (`ctx.licence.alsoStops`);
- the others see `state: 'paused', off: true` with the last sign of life before the end, and nothing else about the phone. Nobody asks for them: no question about stillness, no missed dose, no low battery. `POST …/checkins` answers 409 when nobody else was asked, `POST …/trips` 409 when one of the followers is off;
- they see nobody and hear nothing of the family, whatever the switches say. The switches stay as they are and count again with a licence.

**Emergencies cost nothing** (`LICENCE_ALARMS=open`). Whoever is off holds SOS and is seen until it is over, hears an SOS and where the person is, a siren rings on their phone, and an alarm reaches them in its last step, with the whole family; the first steps go to those whose app is on. With `LICENCE_ALARMS=closed` none of this is there for whoever is off, and only an SOS that was running already goes on to its end. `alarmsWhenOff` says which of the two it is, also to the others, whose screens name what still gets through to somebody who is off; `alarms` is what holds for oneself.

**A longer test.** Google wants a closed test of 14 days, and only seven are free. Two settings of the server, both off, and nothing in the contract changes with them:

- `LICENCE_OPEN_UNTIL=2027-02-15`: the seven days of everybody begin on that day (0:00 UTC) and not with the first sign-in, at the hour at which the person signed in for the first time. So nobody pays before, the date in `until` is the true one from the start, the two messages before the end come when they always do, and no family is switched off at midnight and all at once. Whoever comes after that day has the usual seven days. It also opens the app again for whoever has used up their days, within an hour after the start of the server. The one account that shows the testers of the shops the page that sells (`:ended` in `REVIEW_ACCOUNTS`) is left out. A later day moves the date for everybody. An earlier one, or none, counts only for whoever comes from then on: what somebody has read in the app is not taken back. The server does not start with a day that is more than 60 days away.
- `LICENCE_TEST_PURCHASES=true`: what is bought with a test card counts for everybody. A subscription bought that way lasts half an hour and is renewed six times at most, then the free days go on. A single year would last a year; when the setting is taken away it no longer counts, and whoever had one gets seven free days from then on.

What stays when the account is deleted: this id, the dates and the purchases counted, for a year after the end.

**The shop is RevenueCat.** It knows the licence id and nothing else about anybody. The server believes no app and no call: it reads `/customers/<licenceId>/subscriptions` and `…/purchases` there, with a key that may read these two and nothing else, and counts only real purchases in production, except for the review accounts and during a test (`LICENCE_TEST_PURCHASES`). `POST /v1/hooks/revenuecat` is where RevenueCat says that something has happened to somebody. It needs both the `Authorization` value we have chosen and a signature that is at most five minutes old, answers 200 at once and asks. Every purchase of a product bought once counts as one year: there may be no other such product. Without the settings `REVENUECAT_…` (`server/.env.example`) nobody can buy, and what was paid ends when it ends.

## Families and members

| Call | Who | |
|---|---|---|
| `POST /families` `{id?, name}` | anyone but somebody of 13 to 17 | `FamilyState`; the caller becomes owner. 400 while they have no name (`PATCH /me` first). 403 with a sentence to show for whoever is a *child* in a family, or was one in the last they have left, because only adults found families. Of somebody who has never joined one we do not know it |
| `GET /families/:fid` | member | `FamilyState` |
| `PATCH /families/:fid` `{name}` | admin | `FamilyState` |
| `DELETE /families/:fid` | owner | 204 |
| `POST /families/:fid/leave` | member, owner only after handing over (409) | 204; sent again because the answer was lost it is 404, like everything of a family one is no longer in |
| `PATCH /families/:fid/members/:mid` `{displayName?, relation?, colorIndex?, phone?, simpleMode?, role?}` | self; admin for others, but `phone` only for a child, an elder or somebody without an account; `role` admin only, with two exceptions: `child` and `elder` are chosen by nobody but the person, and only by an *adult* (409), and an *elder* can go back to *adult* alone; a *child* only through an admin | `Member` |
| `DELETE /families/:fid/members/:mid` | admin | 204; for somebody who has not joined yet it takes the place and the invitation back |
| `GET /families/:fid/members/:mid/protection` | self, admin | `{ off, reportedAt, guards: { <guard>: 'ok'\|'missing'\|'unavailable' }, link: { connected, lastSeenAt } }` of the main device; with `off: true` no guards and not connected |
| `POST /families/:fid/owner` `{memberId}` | owner | hands over ownership, only to an active *admin*, *adult* or *elder*; anybody else answers 409. The old owner stays as an admin. `FamilyState`, also when the old owner sends it again |
| `PUT /families/:fid/members/:mid/close-contacts` `{memberIds}` | self; admin for a child or an elder | ordered; `Member`. With an empty list it is the owner who hears first, for the owner the first adult. When the app of that one is off, the next adult stands in for alarms, `battery.low`, `phone.off` and unreachable, and for nothing else: medicines, the health card, `mood.low` and `siren.allow: 'close'` count only the chosen ones, otherwise the owner |
| `GET/PUT …/members/:mid/emergency-contacts` `{items: [{id, name, phone, relation}]}` | self; admin and caregiver for a child or an elder; nobody else may see them | ordered, at most 10; also used for SMS. The app makes the ids |
| `POST /families/:fid/reports` `{id, kind: 'message'\|'photo'\|'member', targetId, reason: 'harassment'\|'sexual'\|'child'\|'danger'\|'other', note?}` | member | 204. For `photo` and `member`, `targetId` is the id of the member. Goes to us with the message, the recording or the photo as it was, never to an admin; nobody in the family learns of it. The mail to us holds only id, kind and reason; we read the rest with `server/scripts/reports.ts`. `child` (harm to a child) and `danger` stand first in the subject of the mail to us |

What we do after a report is nowhere said to come from one. We can take away what was reported: a message or a recording then comes again as `chat.message` without content, with `deletedAt` and `removed: true` ("Bu mesaj kaldırıldı", for its author too), a photo is null as if the person had none, but only the one that was reported. We can suspend the account, see below, or close it: that is the same as `DELETE /me`, except that a family the person owns goes to its first *admin*, *adult* or *elder* by itself (`families.ownerNow`, which names nobody), and is deleted only when there is none.

The owner cannot be removed or get another role, and nobody becomes owner by `PATCH`: 409. Phone numbers are sent and stored in international form (`+90…`), the phone helps to write them; anything else answers 400. What an admin changes for somebody else is told to that person with the admin's name and the link `/family/person/:id`.

Whoever had chosen somebody as a close contact who leaves, is removed or deletes their account is told so in any case, without a switch, and reads who hears first from now on: otherwise they would rely on that person for ever.

An account we suspend after a report can no longer write, ask, ring or invite, nor change its photo or a name that others read (403). It stays signed in, and its SOS, position, reminders and every alert meant for it go on, because a report must never take away somebody's protection. After sending, the reporter's app shows nothing of the report, and no export of the person reported mentions it: every export carries the same sentence about where to ask, whether there is a report or not. Reports are deleted 90 days after we closed them, or a year after they came.

```ts
FamilyState = { family: { id, name }, me: memberId, members: Member[] }
Member = {
  id, userId: string|null, status: 'active'|'invited', displayName, relation: string|null, role: Role, colorIndex: 0..7,
  phone: string|null,                 // the number set in this family, otherwise the person's own
  avatar: Avatar, simpleMode: boolean, joinedAt,
  closeContactIds: string[],          // the chosen ones, otherwise the owner, for the owner the first adult: health, medicines, `siren.allow: 'close'`
  alarmContactIds: string[],          // who hears an alarm, `battery.low`, `phone.off` and unreachable first: the same, or whoever stands in
  presence: Presence | null           // null for invited members, and for everybody else when the caller's licence has ended
}
Role = 'owner'|'admin'|'adult'|'elder'|'child'|'caregiver'
Presence = {
  state: 'ok'|'low_battery'|'unreachable'|'off'|'paused'|'sos', lastSeenAt,    // 'unreachable' also for somebody without a signed-in device; 'paused': protection stopped by the person; 'sos' only for those who may know of it
  off: boolean,                       // Fambrella is off on their phone ("Licence"). Then `state` is 'paused' or 'sos', never 'ok'
  battery: { pct, charging } | null, ringer: 'normal'|'vibrate'|'silent'|'total_silence'|null,
  place: { id, name, kind, since } | null      // only if the caller may see the member precisely; since: not before they could
}
```

## Invites

| Call | Who | |
|---|---|---|
| `POST /families/:fid/invites` `{id?, role?, name?, relation?, email?, guardian?, memberId?}` | admin | `Invite`; `role` is every one except *owner* and *admin*, and may be missing only with `memberId`; for *child* `guardian: true` is required (400 without): the caller says that they are the parent or guardian, and who said so and when is kept as long as the child is in the family; with `name` a member with status `invited` is prepared; with `email` the invitation is mailed; when that is not possible (503, or 429 after 10 mails of one person or 3 to one address in a day) there is no invitation either, and the same request works later. The same `id` (made on the phone) again answers the same invitation. `memberId` makes a new invitation for somebody who is prepared and still waits: an older unused one for that place ends, role and name are those of the member, and what was entered for them (relation, number, colour, close contacts) stays; 404 when there is no such member, 409 when they have joined meanwhile |
| `GET /families/:fid/invites`, `DELETE /families/:fid/invites/:id` | admin | the list also holds unused invitations that have run out, as long as the prepared member waits; 30 days after that both are deleted. Withdrawing (204) also removes the prepared member; 409 when somebody has joined with it meanwhile |
| `GET /invites/:code` | public; together with `accept` 60 an hour for each caller | `{valid: true, familyName, inviterName, role, memberName}`; used, expired, withdrawn and unknown ones all answer `{valid: false}` and nothing else |
| `POST /invites/:code/accept` `{displayName?, mode: 'precise'\|'approximate'\|'off'}` (towards everybody; for only some of them the app joins with `off` and then sends `PUT /shares/:memberId` for each one, because nobody knows a member id before joining). The message about joining says nothing about it. What a *child* answers first towards an admin counts as a change from `precise`, so the admins hear of approximate or off as they do of any later change; the app therefore sends the answer for each admin, also when it is `off` | signed in | `FamilyState`, also when the person who joined with it sends it again; 422 `invite_invalid`; 409 for somebody who is already a member, the invite stays unused. Without `displayName` it is the name from `PATCH /me`, otherwise the one the family prepared |

`Invite = { id, code, url, role, memberId, email, expiresAt, usedAt, createdBy }`. Codes are six characters from `23456789ABCDEFGHJKMNPQRSTUVWXYZ`. The code alone is the key: it works with any e-mail address. An invite ends when the person who made it leaves, is removed or is no longer an admin.

Towards the new member everybody starts with the most careful mode they have towards any other member, caregivers aside, or set for everyone (`PUT /shares`), so with `precise` if they never limited anything; towards a *caregiver* with `off`. A pause (`temp`) counts for the new member too and ends for them like for the others; what is open only for a while opens nothing to them. The notification "… aileye katıldı" says in the receiver's text whether the new member can see their position, judged by the receiver's own switch alone, as it is without a pause, with the link `/sharing`: whoever joins with `off` can switch their side on a moment later, and nobody is told about that.

## Live connection for screens

`GET /v1/ws`, first message `{ "type": "auth", "token": "<accessToken>" }`, answered by `{ "type": "ready" }`. Then the client may send `{type:'watch', familyId, on}` while the map is visible and the screen was touched within the last 5 minutes (repeat every 30 s; a tablet with the map on the kitchen wall must not drain every phone of the family), `{type:'typing', conversationId}`, `{type:'ping'}` (answered by `{ "type": "pong" }`; protocol pings work too, and the server sends one every 30 s and drops a screen that does not answer). It closes with 4401 when `auth` is missing for 10 s or refused and when the session ends, with 1012 for a new version and 1011 for an error of ours. The server sends

```ts
WsEvent = { id, type, familyId: string|null, at, data }   // null: about the person, for example a new sign-in
```

Types: `family.changed`, `member.changed`, `safety.changed`, `presence.changed {memberId, presence}`, `location.updated` (one item of `GET /locations`: `{memberId, point, approximate, radiusM}`), `share.changed`, `place.changed`, `place.event`, `trip.changed`, `timer.changed`, `checkin.changed`, `sos.changed`, `siren.changed`, `chat.message {message}`, `chat.status {conversationId, memberId, deliveredUpTo, readUpTo}` (both are times or null: what was written until then), `chat.typing {conversationId, memberId}`, `med.changed`, `calendar.changed`, `list.changed {listId}`, `mood.changed`, `feed.added {entry}`, `feed.changed` (an entry was taken back), `notification.added`, `licence.changed` (data in "Licence"). Unless data is shown it is `{ id, memberId }`: what changed and, if it belongs to a person, whose; the client fetches it. Every message goes only to those who may see the thing itself.

## Feed and notifications

- `GET /families/:fid/feed?memberId=` → `FeedEntry = { id, at, type, actorId, subjectId, data }`, already filtered for the caller, newest first by the time it happened, also when a phone could report it only later. The types are listed below. The answer also has `people: [{ id, name, colorIndex }]`: who is mentioned in these entries but has left the family.
- `GET /notifications` → `{ items: [{ id, at, familyId, type, subjectId, title, body, link, read }], nextBefore }`: what came in the last 90 days from every family the person is in, newest first, in the language they had then. `familyId` is null for what is about the person alone, `subjectId` the member it is about. `POST /notifications/read {upTo}` → 204, `upTo` is `at` of the newest one that was seen.
- `GET/PUT /families/:fid/notification-prefs` `{ arrivals, battery, moods, chat, calendar, lists, meds, family: boolean }`, all on at first. A PUT holds only what changes and answers with all of them. `arrivals` also covers trips, `battery` also phone-off and unreachable, `family` also joining, leaving and an "İyiyim" nobody asked for. SOS, sirens, questions and their answers, safety timers and a new sign-in have no choice. Reminders of one's own (`reminders`) are not affected.

### What is in the feed

Only what a family would want to read in the evening. The module that writes an entry names who may see it at that moment, and the feed shows it to them for as long as they are in the family. So an arrival stays hidden from somebody who could not see the person then, and nobody sees what happened before they joined. `data` holds names as they were, so an entry still reads right when the thing is renamed or gone. `at` is when it happened, also when a phone told of it later. `subjectId` is the person it is about, `actorId` who did it.

| Type | Data | Who sees it |
|---|---|---|
| `member.joined`, `member.left` | `{ name, role }`; removed when `actorId` is somebody else | family |
| `member.role` | `{ role }` | family |
| `place.added` | `{ placeId, name, kind }` | family |
| `place.arrived`, `place.left` | `{ placeId, name, kind }` | who could see the person exactly |
| `trip.started`, `trip.arrived`, `trip.ended` | `{ tripId, name }`, `ended` also `by: 'traveller'\|'nobody'\|'time'`; `name` is null for a point on the map without one | traveller, followers |
| `checkin.ok` | `{ checkinId, note }`; `checkinId` is null for an "İyiyim" nobody asked for | that one: family; an answer: who asked, was asked or was told |
| `checkin.help` | `{ checkinId, note }` | who asked, was asked or was told |
| `checkin.unanswered` | `{ checkinId, kind, reachable }`, written in step 3 | who asked, was asked or was told; from step 4 on the family |
| `checkin.settled` | `{ checkinId, kind, reachable }`: `actorId` says they have talked to `subjectId`, who has not answered | family, so that nobody can silence a question unnoticed |
| `sos.started` | `{ sosId, kind, place }` | family; a silent one only who was meant to get it, and never the person in danger, whose phone somebody else may be holding |
| `sos.ended` | `{ sosId, kind, reason, endedBy }` | the same |
| `siren.rung` | `{ sirenId, message, answered: boolean }`, one per person, written when it is over | sender, target |
| `timer.alerted`, `timer.done` | `{ timerId, note }`; `done` only after an alert | the person, those who were alerted |
| `phone.off`, `phone.on` | `{ pct }`; `off` 5 minutes after the last word, because a restart sends the same one, `on` only after it | family |
| `dose.missed`, `dose.late` | `{ doseId, medId, name, dueAt }` | who may see the medicines |
| `med.low` | `{ medId, name, daysLeft }` | who may see the medicines |
| `mood.set` | `{ day, level, note }`, one per day, changed in place | family |
| `event.added`, `event.changed`, `event.removed` | `{ eventId, title, kind, allDay, startsAt }` | family |
| `list.done` | `{ listId, title, count }`, when the last open item of a shopping list is ticked | family |
| `task.done` | `{ listId, itemId, text }` | family |

Never in the feed: somebody switched sharing on, off or to approximate, messages, low battery, doses taken on time, who looked at whom, changes of settings.

## Development only

Registered only with `APP_ENV=development`; anywhere else they answer 404 like every unknown address. No sign-in. For `tool/sim` and for trying things by hand.

| Call | |
|---|---|
| `GET /dev/mail?to=<address>` | `[{ at, to, kind, subject, text, code }]`, newest first, kept in memory; without `to` the mails to everybody. `kind` is `otp`, `invite`, `sos` or `report`; `code` is null unless it is a sign-in code |
| `GET /dev/clock` | `{ now }` |
| `POST /dev/clock` `{ advanceSec, away? }` or `{ to }` | `{ now }`. Moves the clock of the server and plays what lies between: the jobs that become due run one after the other, each with the clock standing at its own time, and the answer comes when all are done. With `away: true` it is as if the server had not been there meanwhile: they all run late, with the clock at the end. The link and its time limits stay on real time. `to` may lie in the past, for an empty database |
| `POST /dev/licence` `{ email, state, until?, kind? }` | 204. The licence of this address, also before its first sign-in. `trial` ends at `until`, or seven days from now; `active` without `until` never ends, with it it ends then, because nothing is renewed here, as a subscription or with `kind: 'year'` as a single year; `ended` is over now. Without the keys of RevenueCat a purchase changes nothing, so this is how one is tried out |
