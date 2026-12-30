# API: features

All paths start with `/v1/families/:fid`. "Self" is the member the record belongs to. Shapes may grow; whoever builds the feature keeps this file true.

## Sharing and positions
- `GET /locations` → `{ items: [{ memberId, point: LocPoint, approximate, radiusM }], hidden: [{ memberId, reason: 'me'|'them'|'no_data' }] }`
- `GET /shares` → `[{ memberId, mine: Share, theirs: { mode }, visible: boolean, locked: boolean }]`, `Share = { mode: 'precise'|'approximate'|'off', temp: { mode, until } | null }`
- `PUT /shares/:memberId` `{ mode?, temp?: {mode, until} | null }` · `PUT /shares` the same for everyone
- `GET /members/:mid/history?day=` → `{ day, points: [[tSec, lat, lng, acc]], stays: [{ from, to, lat, lng, place }], moves: [{ from, to, distanceM, motion }], availableFrom, limitedByPlan }`

## Places
- `GET/POST /places`, `PATCH/DELETE /places/:id` `Place = { id, name, kind: 'home'|'school'|'work'|'other', lat, lng, radiusM, createdBy }`
- `GET /places/alerts`, `PUT /places/:id/alerts` `[{ memberId, onArrive, onLeave }]` for the caller
- `GET /place-events?memberId=` (list)

## Trips
- `GET /trips?status=active`, `GET /trips/:id`, `POST /trips` `{ id, dest: { placeId } | { name, lat, lng }, followerIds, dueAt? }`, `POST /trips/:id/end`
- `Trip = { id, memberId, dest, followerIds, status: 'active'|'arrived'|'ended'|'late', startedAt, dueAt, etaAt, remainingM, endedAt }`

## Check-ins, inactivity, safety settings
- `POST /checkins` `{ memberIds, note? }`, `GET /checkins?state=open|recent`, `POST /checkins/:id/answer` `{ answer: 'ok'|'help', note? }`, `POST /checkins/:id/cancel`, `POST /ok` `{ note? }`
- `Checkin = { id, kind: 'ask'|'inactivity'|'trip_late', fromId, toId, askedAt, step: 1|2|3|4, nextStepAt, state: 'open'|'ok'|'help'|'cancelled'|'expired', answeredAt, note }` where step 1 asks, 2 asks louder, 3 tells close contacts, 4 tells the family
- `GET/PUT /members/:mid/safety` `{ inactivity: { enabled, hours, from, to }, escalation: { louderMin, closeMin, familyMin }, battery: { alertPct }, unreachable: { tellClose }, crash: { enabled, sensitivity }, siren: { allow: 'family'|'close'|'nobody' } }`

## Safety timer
- `GET /timers?status=active`, `POST /timers` `{ id, minutes, note, alertIds }`, `POST /timers/:id/extend` `{ minutes }`, `POST /timers/:id/done`, `POST /timers/:id/cancel`
- `Timer = { id, memberId, note, alertIds, startedAt, endsAt, graceSec, status: 'running'|'due'|'done'|'cancelled'|'alerted' }`

## Emergencies and siren
- `GET /sos?status=active|all`, `GET /sos/:id`, `POST /sos/:id/respond` `{ state: 'seen'|'coming' }`, `POST /sos/:id/end` `{ reason: 'safe'|'mistake'|'helped' }`
- `Sos = { id, memberId, kind, startedAt, endedAt, endedBy, reason, point, note, responses: [{ memberId, delivered, seenAt, comingAt }], track: [...] }`. An SOS is started by native code through `/v1/device/sos`.
- `POST /sirens` `{ id, memberIds, message }`, `GET /sirens`, `POST /sirens/:id/stop` · `Siren = { id, fromId, message, at, targets: [{ memberId, state: 'sent'|'delivered'|'ringing'|'answered'|'unreachable'|'not_allowed', at }] }`

## Medication and health card
- `GET /meds?memberId=`, `POST /meds`, `PATCH/DELETE /meds/:id`, `POST /meds/:id/restock` `{ add }`
- `Med = { id, memberId, name, dose, times: ['08:00'], days: { kind: 'daily' } | { kind: 'weekdays', list: [1..7] } | { kind: 'every', n, from }, startDate, endDate, note, stock: { left, perDose, warnDays } | null, active }`
- `GET /doses?memberId=&from=&to=` → `[{ id, medId, memberId, dueAt, state: 'due'|'taken'|'late'|'skipped'|'missed'|'upcoming', at, by }]`, `POST /doses/:id` `{ state: 'taken'|'skipped', at }`
- `GET/PUT /members/:mid/health-card` `{ bloodType, allergies: [], conditions: [], notes, birthDate, includeMeds, showOnLockScreen }`

## Chat
- `GET /conversations`, `POST /conversations` `{ memberId }`, `GET /conversations/:id/messages`, `POST /conversations/:id/messages` `{ id, kind: 'text'|'quick'|'voice', body?, voice?: { mediaId, ms, wave: number[] } }`, `POST /conversations/:id/read` `{ messageId }`, `DELETE /messages/:id`
- `GET/PUT /quick-replies` `[string]` · `POST /media` (multipart) → `{ mediaId, url }`, files are read through `GET /v1/media/:id`

## Calendar, lists, mood
- `GET /events?from=&to=` (occurrences), `GET/PATCH/DELETE /events/:id`, `POST /events` `{ id, title, kind: 'appointment'|'birthday'|'other', allDay, startsAt, endsAt, place, notes, memberIds, remindMin: [], repeat: { every: 'none'|'day'|'week'|'month'|'year', until } }`
- `GET/POST /lists`, `PATCH/DELETE /lists/:id`, `POST /lists/:id/items`, `PATCH/DELETE /lists/:id/items/:itemId`, `POST /lists/:id/clear-done` · `List = { id, kind: 'shopping'|'tasks', title, items: [{ id, text, amount, assigneeId, dueAt, doneAt, doneBy, position }] }`
- `PUT /mood` `{ day, level: 1..5, note }`, `GET /moods?from=&to=`, `GET/PUT /mood-reminder` `{ enabled, at: '20:00' }`

## Today
- `GET /today` → `{ day, doses, events, tasks, trips, timers, myMood }`
