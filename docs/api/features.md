# API: features

All paths start with `/v1/families/:fid`. "Self" is the member the record belongs to. Lists, answers of writes and refusals follow the shared rules in `core.md`; who may see what is in the table in `docs/FEATURES.md` 21. Shapes may grow; whoever builds the feature keeps this file true.

## Sharing and positions

- `GET /locations` → `{ items: [{ memberId, point: LocPoint, approximate, radiusM }], hidden: [{ memberId, reason: 'me'|'them'|'no_data' }] }`
  - `point` is the newest one the caller was allowed to see when it was recorded. Nothing from a time when sharing was off appears later.
  - `approximate`: `point` has only `at` and the centre of the circle, `accuracy` equals `radiusM`, `speed`, `heading` and `altitude` are null, `motion` is `unknown`, `source` is `moving`. The circle is the same for everybody who sees this person approximately.
  - `source` never says `sos` to anybody else, it says `live`.
  - `reason` is `me` when both sides are off, because that is what the caller can change.
- `GET /shares` → `[{ memberId, mine: Share, theirs: { mode }, visible: boolean }]`, `Share = { mode: 'precise'|'approximate'|'off', temp: { mode, until } | null }`. `theirs.mode` is what counts right now
- `PUT /shares/:memberId` `{ mode?, temp?: {mode, until} | null }` · `PUT /shares` the same for everyone, also for those who join later (not for a caregiver). When a _child_ turns an admin's view off or to approximate, every admin gets an ordinary notification
- `GET /members/:mid/history?day=` → `{ day, points: [[tSec, lat, lng, acc]], stays: [{ from, to, lat, lng, place: { id, name, kind } | null }], moves: [{ from, to, distanceM, motion }], availableFrom, limitedByPlan }`
  - `tSec` are Unix seconds, `day` is a day in the time zone of the person located.
  - Only parts of the day that were shared exactly. An approximate part would betray the place through distances and stays, so it is a gap like any other.
  - A day the plan does not keep answers 200 with empty lists, `limitedByPlan: true` and `availableFrom`, the first day there is.

## Places

- `GET/POST /places`, `PATCH/DELETE /places/:id` `Place = { id, name, kind: 'home'|'school'|'work'|'other', lat, lng, radiusM, createdBy }`
- `GET /places/alerts` → `[{ placeId, memberId, onArrive, onLeave }]`, `PUT /places/:id/alerts` `[{ memberId, onArrive, onLeave }]`, both for the caller. A wish for somebody I may not see exactly is kept and stays quiet until I may; nothing is caught up. `GET` adds `aboutMe: [{ placeId, fromMemberId, onArrive, onLeave }]`, who hears when I come and go, shown to me on the place: nothing is hidden from the person being located
- `GET /place-events?memberId=` (paged) → `[{ id, placeId, memberId, kind: 'enter'|'exit', at }]`, only what the caller could see exactly at that moment. The same goes for `place.event` and the notification

## Trips

- `GET /trips?status=active`, `GET /trips/:id`, `POST /trips` `{ id, dest: { placeId } | { name, lat, lng }, followerIds, dueAt? }`, `POST /trips/:id/end`
- `Trip = { id, memberId, dest, followerIds, status: 'active'|'arrived'|'ended'|'late', startedAt, dueAt, etaAt, remainingM, endedAt }`. Late is 15 min after `dueAt`, or without one after the first `etaAt`. 3 h after the same moment the server ends the trip and tells traveller and followers; without either it ends 12 h after `startedAt`. `status=active` includes `late`

## Check-ins, inactivity, safety settings

- `POST /checkins` `{ id?, memberIds, note? }`, `GET /checkins?state=open|recent`, `POST /checkins/:id/answer` `{ answer: 'ok'|'help', note? }`, `POST /checkins/:id/cancel`, `POST /ok` `{ id?, note? }`
- `Checkin = { id, kind: 'ask'|'inactivity'|'trip_late', fromIds: memberId[], toId, askedAt, step: 1|2|3|4, nextStepAt, reachable: boolean, state: 'open'|'ok'|'help'|'cancelled'|'expired', answeredAt, note }` where step 1 asks, 2 asks louder, 3 tells close contacts, 4 tells the family
  - `POST /checkins` makes one per person; its `id` stands for the request. Somebody who has an open question gets no second one: the asker joins its `fromIds` (in the order they asked, empty for an automatic one), and everyone in there gets the answer.
  - `ask` ends only by an answer, `inactivity` also by any activity, `trip_late` also by arriving. When `trip_late` is not answered, step 3 tells the followers first, not the close contacts. An open one becomes `expired` 12 h after `askedAt`.
  - `cancel` takes the caller out of `fromIds`; when nobody is left there the question ends, and whoever had been told learns who ended it and that the person has not answered.
  - "Nasılsın?" must not become a siren by the back door. Level 2 rings like an alarm only when the question is automatic or somebody in `fromIds` may sound a siren on this phone (`siren.allow`); otherwise it is an ordinary notification once more. Within an hour the same person can ask this person three times, then 429.
  - "Yardım lazım" on a question that ended within the last 24 h raises the alarm like any other; an "İyiyim" there is a sign of life.
  - `reachable` is false while the main device cannot be reached; steps 3 and 4 then say "telefonuna ulaşılamıyor". No inactivity question starts while it is false; during its hours the close contacts are told "telefonuna ulaşılamıyor" instead, once.
  - "Yardım lazım" goes critically to the close contacts and to whoever asked.
  - **No alarm ends with nobody.** When "Yardım lazım", step 3 or `timer.alert` has reached none of its people after 20 s, or none of them is in the family any more, the next circle gets it: chosen people, close contacts, whole family. The wider circle reads only whose alarm it is and that nobody could be reached; position, place and note of a safety timer stay with the chosen people, and the page that starts a timer says who comes after them.
- `GET/PUT /members/:mid/safety` (GET: self, admin; PUT: self, admin for a child or an elder) `{ inactivity: { enabled, hours, from, to }, escalation: { louderMin, closeMin, familyMin }, battery: { alertPct }, unreachable: { tellClose }, crash: { enabled, sensitivity }, siren: { allow: 'family'|'close'|'nobody' } }`. `louderMin`, `closeMin` and `familyMin` all count from the first question: **5, 10, 20**. Only the time between `from` and `to` (in the person's time zone) counts towards `hours`

## Safety timer

- `GET /timers?status=active`, `POST /timers` `{ id, minutes, note, alertIds }`, `POST /timers/:id/extend` `{ minutes }`, `POST /timers/:id/done`, `POST /timers/:id/cancel`
- `Timer = { id, memberId, note, alertIds, startedAt, endsAt, graceSec, status: 'running'|'due'|'done'|'cancelled'|'alerted' }`. The alert is `timer.alert`; from then on those in `alertIds` see the exact live position and the way since `startedAt`. Before that nobody sees what the phone reports only because of the timer. `done` also ends an alerted timer and tells them; without it the alert is over after 12 h

## Emergencies and siren

- `GET /sos?status=active|all`, `GET /sos/:id`, `POST /sos/:id/respond` `{ state: 'seen'|'coming' }`, `POST /sos/:id/end` `{ reason: 'safe'|'mistake'|'helped' }` (`helped` only by an admin)
- `Sos = { id, familyId, memberId, kind, startedAt, endedAt, endedBy, reason, point: LocPoint|null, place: string|null, note: string|null, responses: [{ memberId, reached: boolean, sms: boolean, seenAt, comingAt }], track: [...] }`. An SOS is started by native code through `/v1/device/sos`. The person may end it, for a _child_ or an _elder_ also an admin, for their own family only and never a silent one; anybody else gets 403. After 12 h the server ends it with `reason: 'expired'`. Leaving the family, being removed, signing out or deleting the family does not end it: whoever got it keeps it until it is over, also when they are removed themselves (`core.md` "The end"). `reached` as defined in `device.md`, `sms`: the phone in danger sent this person an SMS. After the end `point` and `track` stay readable for those who could see them; nothing is added any more.
- `POST /sirens` `{ id, memberIds, message }`, `GET /sirens`, `POST /sirens/:id/stop` · `Siren = { id, fromId, message, at, targets: [{ memberId, state: 'sent'|'delivered'|'ringing'|'answered'|'failed'|'unreachable'|'not_allowed'|'limited', at }] }`
  - Each person is rung for themselves: an answer ends it for this person only, `stop` for everybody. With several devices the main one counts until somebody answers. `failed`: the phone has it but could not ring; `ringer` in the presence says whether it is in total silence.
  - `not_allowed`: the person does not want it from the caller, or a child rings another child. `unreachable` also for a phone whose protection is stopped. `limited`: five from this sender within an hour. If that is true of every target, the answer is 429 and nothing rings.

**Silent SOS.** The danger may be a member of the family. Everything here has to hold in every answer, live message, notification, e-mail and SMS.

- `GET/PUT /members/:mid/silent-sos` `{ to: 'family' | memberId[], contacts: 'all' | contactId[] }` (GET adds `gone: [{ name }]`, chosen people and contacts who are no longer there and still get the SMS): who gets it, and which of the emergency contacts from outside the family get the SMS. Default `family` and `all`. `to` may be empty as long as a contact is left, for somebody whose only family member is the danger. For the person alone; everybody else, admins too, always gets the same 403, whether a choice was made or not. The choice counts for the person, not for the membership: whoever is left out in one family gets it through no other one either.
- **Whoever is meant to get it** is told "arama, mesaj atma" and, with or without a choice, "bunu yalnızca listedekiler biliyor, başka kimseye söyleme", sees the exact position while it runs, and finds in `responses` only the others who are meant to get it.
- **Close by.** Whoever is within about 200 m of the person, by the last positions of both, gets it with `quiet: true` and does not count as reached. A last position counts, however old, while its phone has been heard from within 30 minutes: a phone at rest sends signs of life without a position, and otherwise nobody would be close by at home at night. This is judged anew at every alert.
- **Whoever was left out** finds no trace, not even afterwards and not as an admin: `/sos/:id` answers 404, it is missing in `GET /sos`, `sos.changed`, feed, notifications, e-mail and history, `presence.state` and `summary` never say `sos`, and there is no temporary position.
  - **From the start until it is over the phone has lost its connection for all of them:** no newer position (also not through a trip), battery, `lastSeenAt` or `protection`; `state` becomes `unreachable` after 45 minutes and the close contacts among them are told as usual, or it stays `paused`; their history of that time stays empty for good. Otherwise our own map would lead them after somebody who is getting away, and a fresh position next to "ulaşılamıyor" would betray the SOS.
  - A siren or a question of theirs finds a phone that cannot be reached (`unreachable`, `reachable: false`). For those who know of the SOS a siren says `not_allowed`.
  - Their chat messages stay on "sent" (not in `deliveredTo` or `readBy`), and the person never seems to type.
  - News about the person (battery, arrival, trip, dose, mood) does not reach them either and is not made up for later; only the answer to their own question does, "telefonuna ulaşılamıyor", because its absence would be a trace. What the person sends them on purpose, a message or an "İyiyim", arrives as always.
- A safety timer that runs out meanwhile alerts only those who are meant to get the silent SOS.
- `silentSmsRecipients` and `sos.reach` in `device.md` hold only those who are meant to get it. Which contact is really the danger's own second number is decided when the choice is made, never at the time of the SOS: as soon as somebody is left out, the server stores the contacts (also for `all`) with name and number as they are at that moment, without those who have a phone number of somebody left out; the page shows these switched off, and the person can switch them on. Later only the person changes that list. What somebody else adds, changes or deletes among the contacts, or enters as their own number, has no effect on it; otherwise whoever was left out would only have to enter the sister's number as their own, and she would get nothing. For a chosen member the number of that moment counts until that member changes it themselves.
- The person in danger gets no e-mail, and their own app shows it nowhere but on the screen from which they end it. That screen opens only inside the app, by starting "Sessiz SOS" there again, and ending asks for the phone's own lock, like the page of the choice; a second press on the tile, the shortcut or the watch shows nothing. Everything else looks as on any other day. `GET /me/export` tells everybody the same sentence about it, whether there was a choice or a silent SOS or not.
- **Made loud** (`kind: 'sos'`, same id) it goes to everybody. For those who had been left out it begins at that moment: `startedAt`, `track`, `responses` (an earlier `seenAt` or `comingAt` is given as that moment) and feed know nothing of before.
- When somebody joins, a choice stays as it is. When a chosen person leaves or is removed, their phone number stays in `silentSmsRecipients` until the person changes the choice, so that nobody can cut the help off by removing it. The choice never widens by itself. The person reads about it only on the page of the choice, never in a notification; if nobody is left, the page that starts a silent SOS says so.

## Medication and health card

- `GET /meds?memberId=`, `POST /meds`, `PATCH/DELETE /meds/:id`, `POST /meds/:id/restock` `{ add }`
- `Med = { id, memberId, name, dose, times: ['08:00'], days: { kind: 'daily' } | { kind: 'weekdays', list: [1..7] } | { kind: 'every', n, from }, startDate, endDate, note, stock: { left, perDose, warnDays } | null, active }`
- `GET /doses?memberId=&from=&to=` → `[{ id, medId, memberId, dueAt, state: 'due'|'taken'|'late'|'skipped'|'missed'|'upcoming', at, by }]`, `POST /doses/:id` `{ state: 'taken'|'skipped', at }`. `late`: taken more than 30 min after `dueAt`
- `GET/PUT /members/:mid/health-card` `{ bloodType, allergies: [], conditions: [], notes, birthDate, includeMeds, showOnLockScreen }`. On the lock screen it also has the name and the emergency contacts (`HealthCard` in `device.md`)

## Chat

- `GET /conversations`, `POST /conversations` `{ memberId }`, `PATCH /conversations/:id` `{ muted?, blocked? }`, `GET /conversations/:id/messages`, `POST /conversations/:id/messages` `{ id, kind: 'text'|'quick'|'voice', body?, voice?: { mediaId, ms, wave: number[] } }`, `POST /conversations/:id/read` `{ messageId }`, `DELETE /messages/:id`
- `Conversation = { id, kind: 'family'|'direct', memberIds, last: Message | null, unread: number, muted: boolean, blocked: boolean, writable: boolean }`, `Message = { id, conversationId, fromId, kind, body, voice, at, deletedAt, deliveredTo: memberId[], readBy: memberId[] }`
  - `deliveredTo` is set by the receipt `delivered` of the envelope or by the arrival over `/v1/ws`; every change goes out as `chat.status`.
  - `blocked` exists only in private conversations and is seen only by the one who blocked. While it is set nobody can write there: `writable` is false for both, and the other one reads the same neutral sentence as in a conversation with somebody who left. Their words do not get around it either: the `note` of a question and the `message` of a siren from somebody who is blocked are not shown.
  - A deleted message comes again as `chat.message` with `deletedAt` and without content.
  - Somebody who joins later gets only what was written afterwards. A conversation the caller is not in answers 404.
- `GET/PUT /quick-replies` `[string]` · `POST /media` (multipart) → `{ mediaId, url }`, files are read through `GET /v1/media/:id`

## Calendar, lists, mood

- `GET /events?from=&to=` (occurrences, 400 days at most), `GET/PATCH/DELETE /events/:id`, `POST /events` `{ id, title, kind: 'appointment'|'birthday'|'other', allDay, startsAt, endsAt, timezone, place, notes, memberIds, remindMin: [], tellClose, repeat: { every: 'none'|'day'|'week'|'month'|'year', until } }`; answers also have `createdBy`
  - `timezone` is the creator's unless given; repetitions keep the time on its clocks. With `allDay`, `startsAt` and `endsAt` are days (`YYYY-MM-DD`). A month without the day takes its last one.
  - An occurrence is the event with its own `startsAt` and `endsAt` and with `occurrence`, the day on which it normally begins; that is its name, also when it was moved. The event as a whole has `occurrence: null` and the times of the first one. `GET /events/:id?occurrence=<day>|next` answers one, `next` the running or next one.
  - `PATCH` and `DELETE` take `?scope=one|following|all&occurrence=<day>`; without, they mean all of them. Times in the body are those of the occurrence that is named, and with `all` the others move along. `following` makes a new event of the rest.
  - The `id` in a `PATCH` belongs to the request, so that it can be sent twice; with `following` the new event gets it.
  - Without `remindMin` an appointment gets `[1440, 60]`, all day `[1440, 0]`, counted from 09:00 where the reminded person is. Without `memberIds` the creator is reminded. Of a birthday `memberIds` says whose it is, and everybody else is reminded.
  - `tellClose`: an appointment of an elder is also announced to the elder's close contacts.
  - Whoever made it, whoever is in `memberIds`, admins and caregivers may change it.
- `GET/POST /lists`, `PATCH/DELETE /lists/:id`, `POST /lists/:id/items`, `PATCH/DELETE /lists/:id/items/:itemId`, `POST /lists/:id/clear-done` · `List = { id, kind: 'shopping'|'tasks', title, changedAt, items: [{ id, text, amount, assigneeId, dueAt, doneAt, doneBy, position, changedAt }] }`, `dueAt` is a day. A new family has one of each kind
  - Changes carry `at`, the time they were made (`DELETE` as a query): for every field the latest one counts, however late it arrives. Whoever changes what they see takes a time after its `changedAt`; without `at` it is the last word.
  - An item is written with `{ id, text, … }` and changed with `{ done, position, … }`. A change after its removal brings it back, that is how "Geri al" works. The answer is `null` when the item is off the list.
  - `clear-done` takes `itemIds`, the ticked ones the person saw. Two people who write the same get one item.
  - `GET /lists/suggestions?kind=` → `[{ text }]`, what the family usually writes. Whoever is given something is told once, a minute later, one message for each list.
- `PUT /mood` `{ day, level: 1..5, note }`, `GET /moods?from=&to=`, `GET/PUT /mood-reminder` `{ enabled, at: '20:00' }`

## Today

- `GET /today` → `{ day, doses, events, tasks, trips, timers, myMood }`
