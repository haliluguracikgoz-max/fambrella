# API: features

All paths start with `/v1/families/:fid`. "Self" is the member the record belongs to. Lists, answers of writes and refusals follow the shared rules in `core.md`; who may see what is in the table in `docs/FEATURES.md` 21. Shapes may grow; whoever builds the feature keeps this file true.

## Sharing and positions
- `GET /locations` → `{ items: [{ memberId, point: LocPoint, approximate, radiusM }], hidden: [{ memberId, reason: 'me'|'them'|'no_data' }] }`
  - `point` is the newest one the caller was allowed to see when it was recorded. Nothing from a time when sharing was off appears later.
  - `approximate`: `point` has only `at` and the centre of the circle, `accuracy` equals `radiusM`, `speed`, `heading` and `altitude` are null, `motion` is `unknown`, `source` is `moving`. The circle is the same for everybody who sees this person approximately.
  - `source` never says `sos` to anybody else, it says `live`.
  - `reason` is `me` when both sides are off, because that is what the caller can change.
- `GET /shares` → `[{ memberId, mine: Share, theirs: { mode }, visible: boolean, locked: boolean, lockedBy: memberId|null }]`, `Share = { mode: 'precise'|'approximate'|'off', temp: { mode, until } | null }`. `theirs.mode` is what counts right now
- `PUT /shares/:memberId` `{ mode?, temp?: {mode, until} | null }` · `PUT /shares` the same for everyone, also for those who join later (not for a caregiver); 403 while `locked`
- `GET /members/:mid/history?day=` → `{ day, points: [[tSec, lat, lng, acc]], stays: [{ from, to, lat, lng, place: { id, name, kind } | null }], moves: [{ from, to, distanceM, motion }], availableFrom, limitedByPlan }`
  - `tSec` are Unix seconds, `day` is a day in the time zone of the person located.
  - Only parts of the day that were shared exactly. An approximate part would betray the place through distances and stays, so it is a gap like any other.
  - A day the plan does not keep answers 200 with empty lists, `limitedByPlan: true` and `availableFrom`, the first day there is.

## Places
- `GET/POST /places`, `PATCH/DELETE /places/:id` `Place = { id, name, kind: 'home'|'school'|'work'|'other', lat, lng, radiusM, createdBy }`
- `GET /places/alerts` → `[{ placeId, memberId, onArrive, onLeave }]`, `PUT /places/:id/alerts` `[{ memberId, onArrive, onLeave }]`, both for the caller. A wish for somebody I may not see exactly is kept and stays quiet until I may; nothing is caught up
- `GET /place-events?memberId=` (paged) → `[{ id, placeId, memberId, kind: 'enter'|'exit', at }]`, only what the caller could see exactly at that moment. The same goes for `place.event` and the notification

## Trips
- `GET /trips?status=active`, `GET /trips/:id`, `POST /trips` `{ id, dest: { placeId } | { name, lat, lng }, followerIds, dueAt? }`, `POST /trips/:id/end`
- `Trip = { id, memberId, dest, followerIds, status: 'active'|'arrived'|'ended'|'late', startedAt, dueAt, etaAt, remainingM, endedAt }`. Late is 15 min after `dueAt`, or without one after the first `etaAt`. `status=active` includes `late`

## Check-ins, inactivity, safety settings
- `POST /checkins` `{ id?, memberIds, note? }`, `GET /checkins?state=open|recent`, `POST /checkins/:id/answer` `{ answer: 'ok'|'help', note? }`, `POST /checkins/:id/cancel`, `POST /ok` `{ id?, note? }`
- `Checkin = { id, kind: 'ask'|'inactivity'|'trip_late', fromIds: memberId[], toId, askedAt, step: 1|2|3|4, nextStepAt, reachable: boolean, state: 'open'|'ok'|'help'|'cancelled'|'expired', answeredAt, note }` where step 1 asks, 2 asks louder, 3 tells close contacts, 4 tells the family
  - `POST /checkins` makes one per person; its `id` stands for the request. Somebody who has an open question gets no second one: the asker joins its `fromIds` (in the order they asked, empty for an automatic one), and everyone in there gets the answer.
  - `ask` ends only by an answer, `inactivity` also by any activity, `trip_late` also by arriving.
  - `reachable` is false while the main device cannot be reached; steps 3 and 4 then say "telefonuna ulaşılamıyor". No inactivity question starts while it is false.
  - "Yardım lazım" goes critically to the close contacts and to whoever asked.
- `GET/PUT /members/:mid/safety` `{ inactivity: { enabled, hours, from, to }, escalation: { louderMin, closeMin, familyMin }, battery: { alertPct }, unreachable: { tellClose }, crash: { enabled, sensitivity }, siren: { allow: 'family'|'close'|'nobody' } }`. `louderMin`, `closeMin` and `familyMin` all count from the first question: **5, 10, 20**. Only the time between `from` and `to` (in the person's time zone) counts towards `hours`

## Safety timer
- `GET /timers?status=active`, `POST /timers` `{ id, minutes, note, alertIds }`, `POST /timers/:id/extend` `{ minutes }`, `POST /timers/:id/done`, `POST /timers/:id/cancel`
- `Timer = { id, memberId, note, alertIds, startedAt, endsAt, graceSec, status: 'running'|'due'|'done'|'cancelled'|'alerted' }`. The alert is `timer.alert`; from then on those in `alertIds` see the exact live position. `done` also ends an alerted timer and tells them

## Emergencies and siren
- `GET /sos?status=active|all`, `GET /sos/:id`, `POST /sos/:id/respond` `{ state: 'seen'|'coming' }`, `POST /sos/:id/end` `{ reason: 'safe'|'mistake'|'helped' }`
- `Sos = { id, familyId, memberId, kind, startedAt, endedAt, endedBy, reason, point: LocPoint|null, place: string|null, note: string|null, responses: [{ memberId, delivered, seenAt, comingAt }], track: [...] }`. An SOS is started by native code through `/v1/device/sos`. The person and admins may end it, anybody else gets 403. `delivered`: at least one device has confirmed. After the end `point` and `track` stay readable for those who could see them; nothing is added any more.
- `POST /sirens` `{ id, memberIds, message }`, `GET /sirens`, `POST /sirens/:id/stop` · `Siren = { id, fromId, message, at, targets: [{ memberId, state: 'sent'|'delivered'|'ringing'|'answered'|'unreachable'|'not_allowed'|'limited', at }] }`
  - Each person is rung for themselves: an answer ends it for this person only, `stop` for everybody. With several devices the furthest one counts: `delivered` as soon as one has confirmed.
  - `not_allowed`: the person does not want it from the caller, or a child rings another child. `limited`: five from this sender within an hour. If that is true of every target, the answer is 429 and nothing rings.

**Silent SOS.** The danger may be a member of the family. Everything here has to hold in every answer, live message, notification, e-mail and SMS.

- `GET/PUT /members/:mid/silent-sos` `{ to: 'family' | memberId[], contacts: 'all' | contactId[] }`: who gets it, and which of the emergency contacts from outside the family get the SMS. Default `family` and `all`. `to` may be empty as long as a contact is left, for somebody whose only family member is the danger. For the person alone; everybody else, admins too, always gets the same 403, whether a choice was made or not.
- **Whoever is meant to get it** is told "arama, mesaj atma", sees the exact position while it runs, and finds in `responses` only the others who are meant to get it, so that nobody talks about it to the wrong person.
- **Whoever was left out** finds no trace, not even afterwards and not as an admin: `/sos/:id` answers 404, it is missing in `GET /sos`, `sos.changed`, feed, notifications, e-mail and history, `presence.state` and `summary` stay as if nothing had happened, and there is no temporary position. A siren or a question of theirs finds a phone that cannot be reached (`unreachable`, `reachable: false`); for the others a siren says `not_allowed`.
- `silentSmsRecipients` and `sos.reach` in `device.md` hold only those who are meant to get it. An emergency contact with the phone number of somebody who was left out is left out as well.
- The person in danger gets no e-mail, and their own app shows it nowhere but on the screen from which they end it.
- **Made loud** (`kind: 'sos'`, same id) it goes to everybody. For those who had been left out it begins at that moment: `startedAt`, `track` and feed know nothing of before.
- When somebody joins, a choice stays as it is. When the last chosen person leaves, it does not widen by itself; the person is asked to choose again.

## Medication and health card
- `GET /meds?memberId=`, `POST /meds`, `PATCH/DELETE /meds/:id`, `POST /meds/:id/restock` `{ add }`
- `Med = { id, memberId, name, dose, times: ['08:00'], days: { kind: 'daily' } | { kind: 'weekdays', list: [1..7] } | { kind: 'every', n, from }, startDate, endDate, note, stock: { left, perDose, warnDays } | null, active }`
- `GET /doses?memberId=&from=&to=` → `[{ id, medId, memberId, dueAt, state: 'due'|'taken'|'late'|'skipped'|'missed'|'upcoming', at, by }]`, `POST /doses/:id` `{ state: 'taken'|'skipped', at }`. `late`: taken more than 30 min after `dueAt`
- `GET/PUT /members/:mid/health-card` `{ bloodType, allergies: [], conditions: [], notes, birthDate, includeMeds, showOnLockScreen }`. On the lock screen it also has the name and the emergency contacts (`HealthCard` in `device.md`)

## Chat
- `GET /conversations`, `POST /conversations` `{ memberId }`, `PATCH /conversations/:id` `{ muted }`, `GET /conversations/:id/messages`, `POST /conversations/:id/messages` `{ id, kind: 'text'|'quick'|'voice', body?, voice?: { mediaId, ms, wave: number[] } }`, `POST /conversations/:id/read` `{ messageId }`, `DELETE /messages/:id`
- `Conversation = { id, kind: 'family'|'direct', memberIds, last: Message | null, unread: number, muted: boolean }`, `Message = { id, conversationId, fromId, kind, body, voice, at, deletedAt, deliveredTo: memberId[], readBy: memberId[] }`
  - `deliveredTo` is set by the receipt `delivered` of the envelope or by the arrival over `/v1/ws`; every change goes out as `chat.status`.
  - A deleted message comes again as `chat.message` with `deletedAt` and without content.
  - Somebody who joins later gets only what was written afterwards. A conversation the caller is not in answers 404.
- `GET/PUT /quick-replies` `[string]` · `POST /media` (multipart) → `{ mediaId, url }`, files are read through `GET /v1/media/:id`

## Calendar, lists, mood
- `GET /events?from=&to=` (occurrences), `GET/PATCH/DELETE /events/:id`, `POST /events` `{ id, title, kind: 'appointment'|'birthday'|'other', allDay, startsAt, endsAt, timezone, place, notes, memberIds, remindMin: [], repeat: { every: 'none'|'day'|'week'|'month'|'year', until } }`
  - `timezone` is the creator's unless given; repetitions keep the time on its clocks. With `allDay`, `startsAt` and `endsAt` are days (`YYYY-MM-DD`).
  - An occurrence is the event with its own `startsAt` and `endsAt` and with `occurrence`, the start it originally had. `PATCH` and `DELETE` take `?scope=one|following&occurrence=<that>`; without, they mean all of them.
  - Without `remindMin` an appointment gets `[1440, 60]`. Without `memberIds` the creator is reminded.
  - Whoever made it, whoever is in `memberIds`, admins and caregivers may change it.
- `GET/POST /lists`, `PATCH/DELETE /lists/:id`, `POST /lists/:id/items`, `PATCH/DELETE /lists/:id/items/:itemId`, `POST /lists/:id/clear-done` · `List = { id, kind: 'shopping'|'tasks', title, items: [{ id, text, amount, assigneeId, dueAt, doneAt, doneBy, position }] }`. Changes to an item carry `at`, the time they were made: for every field the latest one counts, however late it arrives
- `PUT /mood` `{ day, level: 1..5, note }`, `GET /moods?from=&to=`, `GET/PUT /mood-reminder` `{ enabled, at: '20:00' }`

## Today
- `GET /today` → `{ day, doses, events, tasks, trips, timers, myMood }`
