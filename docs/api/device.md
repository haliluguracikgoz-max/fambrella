# API: device, push, watch

Used by native code with the device token. Everything here works while the app is closed. The shared rules of `core.md` hold here too: an answer with several things is `{ "items": [] }`, never a bare array.

## Calls

| Call | Body | Answer |
|---|---|---|
| `GET /device/config` | - | `DeviceConfig` |
| `POST /device/heartbeat` | `{at, timezone, battery: {pct, charging}, lastActivityAt, ringer: 'normal'\|'vibrate'\|'silent'\|'total_silence', protection: {<guard>: 'ok'\|'missing'\|'unavailable'}, configVersion}` | `{configVersion, live, envelopes}` |
| `POST /device/locations` | `{points: LocPoint[] (max 200), battery}` | `{configVersion, live, envelopes}` |
| `POST /device/geofence` | `{events: [{placeId, kind: 'enter'\|'exit', at, point}]}` | 204 |
| `POST /device/power-off` | `{at, battery}` | 204 |
| `POST /device/pause` | `{at, paused: boolean}` | 204. The person stopped or resumed the protection; before stopping, the phone asks for its own lock, if it has one. While it is stopped the phone sends nothing by itself and the link is closed, but what the person presses ("Aldım", "İyiyim") is still sent, and once a day the configuration is fetched over HTTP, because `reminders` reach only 7 days ahead. The server shows `paused`, starts no inactivity question and answers sirens and questions with not reachable. Nobody is alarmed, except that the close contacts are told at once while inactivity is on for the person, because that watch has ended. Nothing that was running ends with it: a safety timer, a trip and an open question go on as with a phone that is switched off. An SOS only interrupts it, without another call: the phone does everything an SOS needs, the server goes on showing `paused` to whoever may not know of the SOS, and when it is over the phone is stopped again |
| `POST /device/activity` | `{at, kind: 'unlock'\|'motion'\|'app'\|'answer'}` | 204 |
| `POST /device/sos` | `{id, kind: 'sos'\|'silent'\|'crash', at, point: LocPoint\|null, note: string\|null, smsSentTo: string[]}` | `{items: Sos[]}`, one for every family of the user, all with this id; sent again with the same id it only adds what is new. `smsSentTo` holds the numbers as they stood in the lists the phone got, never names. `kind: 'sos'` after `silent` makes it loud: everybody is alerted anew. Loud never becomes silent. A `crash` during a silent one changes nothing, and the phone starts no countdown meanwhile. Another id while one is still open belongs to the same emergency: the answer carries the id that was there first, everybody is alerted anew, and from then on the device that sent it last reports the position. A call repeated with an id the server knows already never moves the reporting to another device. When `items` is empty, or `responses` in all of them, there is nobody the server could tell: the phone sends the SMS at once |
| `POST /device/sos/:id/end` | `{reason: 'safe'\|'mistake'}` | 204. The phone has asked for its own lock before, if it has one. `mistake` still counts up to 10 minutes after `safe`, and whoever got the SOS is told; every other second end changes nothing |
| `POST /device/ok` | `{at}` | sends "İyiyim" to every family of the user, answers open questions and ends a safety timer that is due or alerted. While an SOS of the person is open, nobody who knows of it is told, also not by `POST /ok`: they would take it for the all-clear, and that needs the phone's own lock |
| `POST /device/checkins` | `{id, memberIds}` | asks "Nasılsın?", for the watch; `{items: Checkin[]}` |
| `POST /device/actions` | `{token, at, input?}` | `{ok: true, message?, counted?, reason?, dueAt?, at?, by?}`; `counted` and what follows only from the buttons of a dose, see [Medication](features.md); repeating is harmless and gets the first answer again; 410 `gone` when it is too late. A token only works from a device of the person it was made for |
| `POST /device/receipts` | `{items: [{id, state: 'delivered'\|'shown'\|'ringing'\|'answered'\|'failed', at}]}` | 204 |
| `GET /device/ws` | WebSocket, same header | the link, see below |
| `GET /device/envelopes` | - | `{items: Envelope[]}`, everything not confirmed yet; for the moments when the link cannot be opened. For the same reason the answers to `heartbeat` and `locations` over HTTP carry up to 20 waiting `envelopes` |

```ts
LocPoint = { at, lat, lng, accuracy, speed: number|null, heading: number|null, altitude: number|null,
             motion: 'still'|'walking'|'vehicle'|'unknown', source: 'live'|'moving'|'still'|'geofence'|'sos'|'manual', mock: boolean }
             // 'still' from a phone that is 'moving': it has stood at one spot for 75 s and goes on measuring (15 s, weak battery 30 s);
             // the server lets somebody arrive on the strength of it, so no phone says it earlier

DeviceConfig = {
  version: number, serverTime, lang,
  off: boolean,                           // the licence of the person has ended: this phone says that Fambrella is off
  alarms: boolean,                        // SOS and sirens work here, so the phone keeps the link; see "The licence has ended"
  owner: { userId, displayName, families: [{ familyId, familyName, memberId, role, simpleMode }] },
  tracking: { enabled: boolean,           // also while a trip, a safety timer or an SOS runs, even if nobody can see the person
              movingIntervalSec: 45, movingDistanceM: 75, stillHeartbeatMin: 15,
              viewerCount: number,        // people who can see the position now, also approximately or through a trip, a timer
                                          // or an SOS; a silent SOS does not change it
              live: { until, intervalSec } | null },
  geofences: [{ placeId, lat, lng, radiusM }],
  inactivity: { enabled: boolean },
  crash: { enabled: boolean, sensitivity: 'low'|'normal'|'high', countdownSec: 30 },
  battery: { alertPct: 15 },
  sos: { activeId: string|null, holdMs: 2000, serverTimeoutMs: 8000,
         smsRecipients: [{ name, phone }],         // family and emergency contacts, every number once; for review accounts only what was entered on this device
         silentSmsRecipients: [{ name, phone }] }, // for a silent SOS: the same without those the person left out
  healthCard: HealthCard | null,          // only what the person allows on the lock screen
  reminders: Reminder[],                  // the next 7 days, at most 100
  summary: Summary | null                 // for widget and watch; null when the person is in no family
}

HealthCard = { name, birthDate, bloodType, allergies: string[], conditions: string[], notes,
               medicines: [{ name, dose }], contacts: [{ name, phone, relation }] }

Reminder = { id, at, kind: 'dose'|'event'|'mood'|'timer', title, body, channel, link, tag, sound: 'none'|'soft'|'urgent', repeatEveryMin: number|null,
             repeatUntil: time|null, expiresAt, actions: Action[] }   // after repeatUntil it lies there silently with its buttons until expiresAt

Summary = {
  updatedAt, familyId, familyName, meId,
  members: [{ memberId, name, colorIndex, photoUrl, state: 'ok'|'low_battery'|'unreachable'|'off'|'paused'|'sos'|'hidden',
              off: boolean,               // Fambrella is off on their phone; then `state` is 'paused' or 'sos'
              placeName, since, lastSeenAt, battery: { pct, charging } | null, phone }],
              // placeName and since only if exactly visible; 'sos' only for those who may know of it
  question: { checkinId, fromMemberId: string|null, fromName, askedAt, okToken, helpToken } | null,
              // from: who asked first; fromMemberId is null for an automatic question
  sos: [{ sosId, memberId, name, kind, startedAt }],
  nextDose: { doseId, title, at, takenToken, tag } | null   // tag: of its reminder, which ends on the phone when the token is pressed
}
```

**Which device.** On a device that is not the main one (`docs/api/core.md` "Me"), `tracking`, `inactivity` and `crash` are off and `geofences` is empty; everything else is the same. An SOS is the exception: while it runs, the device it was started on sends the positions and gets `live` and `sos.reach`. What the person answers on one device ends it on the others: `siren.stop`, or `cancel` with the tag.

**The licence has ended** (`docs/api/core.md` "Licence"). `off: true` is what the phone, the widgets and the watch show, and never that all is well. It switches nothing by itself, the rest of the configuration does: `tracking.enabled`, `inactivity` and `crash` are off, `geofences` and `reminders` empty, `healthCard` and `summary` null. An SOS of this phone is the exception as always. The configuration changes when the licence ends, or within a minute after the last SOS, safety timer, trip or question of the person is over, and again when there is a licence. While `alarms` is true the link stays, and the phone calls for help and rings as always. It is false only where the server closes emergencies to whoever is off (`LICENCE_ALARMS=closed`) and no SOS of the person is running: then the phone gives up the link and fetches the configuration once a day and whenever the app is opened, and the lists of numbers for an SOS are empty. Any other call may answer 402 `licence_required`. The phone then fetches the configuration and drops the call; it decides nothing by the 402 itself. `config`, `heartbeat`, `receipts`, `envelopes` and `actions` never answer 402, except for a button that belongs to no alarm, for example the answer to a message.

**Which family.** The settings hang on the member, a device has only one of each. The more careful one wins: on if it is on in any family, the higher `alertPct`, the higher `sensitivity`. `healthCard` is the one with `showOnLockScreen` that was changed last, `summary` the family joined first.

**Clock.** Times from a phone that lie more than 2 minutes ahead of the server count as now. Otherwise one phone with a wrong clock would pin its person to the map.

**Calls arrive at least once.** The phone queues what must not be lost and sends it again until it has an answer, over the link or over HTTP, so every call can come twice. `ok`, `power-off` and `activity` are the same call when `at` is the same, `geofence` with `at` and `placeId`, a position with its `at`; the others carry an id or a token. Buttons (`/device/actions`) are kept for 7 days, because "Aldım" from Friday still counts on Monday with its own time, everything else for 24 hours. Only a 4xx with our error body ends a queued call. Any other answer, such as the host's own 404 page while the server restarts, is tried again. One button is different: the one with the id `help` ("Yardım lazım"). Without an answer after `serverTimeoutMs`, or when the server refuses it because the question is over, the phone starts an SOS and gives the queued button up. The id of that SOS is made from the token, so that both sides know the pair when the server had taken the button and only its answer was lost: the first 16 bytes of SHA-256 over `help:` + token, marked as a UUID of version 8 (`help-checkin-1` gives `708c72d2-29aa-8f73-bd5a-0bb46451b1d9`). The SOS takes over from the alarm of "Yardım lazım"; a "help" that arrives after its SOS raises nothing more and is answered with `{ok: true}`.

**Activity is what the person does.** An `unlock` counts only when the lock screen was really showing before and none of our own alerts had just turned the screen on. With the lock screen set to "none" Android reports an unlock at every wake-up, also for a ringing phone nobody picks up.

**Changing the configuration.** The version goes up only when something in it really changed, and once a day, because `reminders` reach only 7 days ahead. Changes that matter now (tracking, live, geofences, SOS, reminders, a question, a person's `state`) are announced with `config.changed`. When only place, battery or age in `summary` changed, the version goes up at most every 10 minutes and is not announced; the phone sees it with its next sign of life. Otherwise every step of one person would make every phone of the family fetch everything.

**Reminders.** A safety timer has two of them, for the warning 2 minutes before the end and for the end itself (`urgent`, with the tag of `timer.due`), so that both ring without internet. One stays in `reminders` until it is answered or expired. One that disappears is cancelled on the phone, with its repetitions. One that comes again under its id with other words changes what lies on the phone, without a sound. An answer to one ends every planned one with the same `tag`, also without internet.

**Pictures.** `photoUrl` of our own API must also answer to the device token, because native code loads it without a user session.

## The link

One WebSocket per signed-in phone, open day and night. There is no other push path. Text frames, one JSON object each.

```ts
// phone to server
{ type: 'hello', v: 1, network: 'wifi'|'cellular'|'other', keepaliveSec, configVersion, timezone, battery, protection }   // first frame, within 10 s
{ type: 'receipts', items: [{ id, state, at }] }
{ type: 'call', id, method, path, body }        // any call from the table above, path as written there ('/device/heartbeat'), so that one radio wake-up serves everything
{ type: 'network', network, keepaliveSec }      // conditions changed
{ type: 'pong' }                                // answer to a ping

// server to phone
{ type: 'welcome', serverTime, keepaliveSec, configVersion, live }
{ type: 'envelope', envelope: Envelope }        // first everything that waited: critical first, then by time
{ type: 'result', id, status, body }            // answer to a call
{ type: 'ping' }                                // keep-alive, only ever from the server
{ type: 'bye', reason: 'replaced'|'revoked'|'restart' }   // revoked: sign out; restart: come back after a random 0 to 20 s, because nobody else is there yet
```

- **Keep-alive.** Only the server pings, with a text frame and not with a protocol ping (HTTP libraries hide those from the app), every `keepaliveSec` (60 to 480, the phone asks, 240 to start). No pong within 20 s: the connection is dead and the phone is not reachable now. The phone checks by an alarm that a ping arrived within `keepaliveSec` + 60 s and otherwise connects again. It raises the interval step by step up to 480 while a network allows it and remembers the result per kind of network. A due sign of life travels right after a ping.
- **Confirming.** The phone writes an envelope to disk, sends the receipt `delivered` within 2 s and then shows it; after a restart of the app it shows what it had stored and not shown. Without it the server sends once more after 5 s; after 10 s it closes the connection and counts the phone as not reachable. An envelope waits on the server until it is confirmed or expired. A repeated id is confirmed again and otherwise ignored.
- **Reached.** `delivered` only says that a phone has it. For every `critical` envelope the phone also sends, within 3 s, `ringing` when the sound really plays or `failed` when it cannot (total silence, a Do Not Disturb without alarms, no permission). A person counts as reached when their main device reports `ringing` (`shown` for an envelope that is not critical) or when they answered on any device. An alert that came `quiet` counts only with an answer.
- **One connection per device.** A new one replaces the old one (`bye: replaced`). A device token that is no longer valid gets 401 when connecting and `bye: revoked` with close code 4401 on an open connection.
- **Close codes.** 1012 a new version starts. After `bye: restart` everybody comes back spread over 20 s; without a `bye` the new server is there already and has asked for this phone in its turn, so the phone connects again after a second. 1011 is an error on our side, 4400 a frame that is not understood or no `hello` within 10 s, 4401 the token is over (after `bye: revoked`), 4408 no answer to a ping or an envelope, 4409 this phone has a newer connection (after `bye: replaced`). After 4401 the phone signs out, after 4409 the newer connection goes on, after all others it connects again.
- **Newer and older.** A frame of an unknown `type` is ignored by both sides, so either may be newer. A `call` that cannot be read is answered with the result 400, otherwise the phone would send it for ever.
- **Signed out from elsewhere.** Only `bye: revoked`, or a 401 with our own error body, means that the device token is over. The phone then signs itself out without the app, because on a lost phone nobody opens it: service, alarms, credentials, cached data and cards go, and one quiet notification says that Fambrella no longer protects this phone and leads to sign-in. Any other answer, such as the sign-in page of a hotel or an error of the host, is no refusal: the phone keeps everything and tries again. An SOS of this phone that is still running goes on by SMS until it is over. While the server still needs the phone for an SOS it says nothing: the token keeps working, but the configuration names no family any more (`owner.families` is empty, `summary` null, no places and reminders) and only the messages of SOSes arrive.
- **Signed out on the phone itself during its own SOS.** For the app it is done: it forgets everything and shows sign-in. The native side keeps token, link, position and the page of a loud SOS with "Güvendeyim" until the server lets it go (`bye: revoked` or 401), so that the end cannot get lost on the way, and only then clears itself, without a notification. Android demands that the permanent notification stays; it says only that the person is signed out, for every kind of SOS. Nothing else shows that a silent one goes on. Whoever signs in there again as the same person finds the SOS and can end it; when somebody else signs in, it goes on by SMS.
- **Clock.** The phone compares `serverTime` with its own clock and corrects `at` and `expiresAt` by the difference, so that a wrong clock never makes an emergency look expired.
- **Coming back.** After 1, 2, 5, 10, 30, 60 s, then every 2 minutes while the phone is awake, each with some chance added; at once when the network, the screen, the charger or the movement state changes. A sleeping phone goes on up to 15 minutes. After a connection that stood, but for less than a minute, it is never more than 10 s, the first 20 times in a row.

## Envelope

One JSON object, at most 16 KB, delivered over the link.

```ts
Envelope = {
  v: 1, id, type, at, expiresAt,
  familyId: string|null,                          // null: about the person, for example a new sign-in
  memberId: string|null,                          // the member it is about
  priority: 'low'|'normal'|'high'|'critical',
  notify: null | {
    channel, title, body, tag, link,              // same tag replaces the earlier notification
    sound: 'none'|'soft'|'default'|'urgent'|'arrive',
    face: { name, colorIndex, photoUrl } | null,
    note?: string,                                // a small line that can be left out
    ongoing?: boolean, actions: Action[]          // at most 3
  },
  data: object
}
Action = { id, label, kind: 'server', token, input?: 'text' } | { id, label, kind: 'link', link } | { id, label, kind: 'dial', phone }
       | { id, label, kind: 'snooze', minutes }   // the phone reminds again by itself, the server does not hear about it
```

Texts arrive ready in the receiver's language. Native code shows `notify` as it is and only knows these types in particular:

| Type | Data | What the phone does |
|---|---|---|
| `siren.start` | `{sirenId, round: 1..3, fromName, message, ringSec, answerToken}` | siren at full volume, full-screen card, receipts `ringing` and `answered`. The server sends it again 2 and 4 minutes later to whoever has not answered. The receipt `answered` and the token count as the same answer |
| `siren.stop` | `{sirenId}` | stop |
| `sos.start` | `{sosId, name, phone, kind, quiet: boolean, point, place: string\|null, startedAt, alertedAt, comingToken, seenToken}` | SOS sound, full-screen card with map, call, "Geliyorum", emergency number. For `silent`: `phone` is null, no call button, first of all "arama, mesaj atma". With `quiet` there is no card, no sound, no vibration and no light: a notification with nothing but the words of `neutral: {title, body}` in the language of the receiver, on the lock screen and in the history of notifications alike, never on a watch, and a touch opens the page after unlocking; receipt `shown`. `notify` holds the true words all the same. `notify.sound` is `'default'` instead of `'none'` 3 and 10 minutes after the start, only when nobody was reached and nobody has looked: then it sounds as any message does on that phone, or does not |
| `sos.update`, `sos.end` | `{sosId, point, place: string\|null}` / `{sosId, reason, endedBy: memberId\|null, quiet?: true, neutral?}` | update or close the card; `endedBy` is null when it ran out after 12 h. `quiet` and `neutral` as in `sos.start`: "… güvende" would say as much as the alarm |
| `sos.reach` | `{sosId, reached: memberId[], seen: memberId[], coming: memberId[], comingAt: {[memberId]: time}, complete: boolean, quiet: memberId[], unreached: [{memberId, name, phone}]}` | only to the phone in danger: show who knows; for the SMS see below. `quiet`: whose phones were told without a sound, because they are close by, as of the last alarm. Good news at once, when the first phone rings and on every change, so that the person knows it within 2 s. In the first 10 s other phones may still begin to ring: until then `complete` is false and `unreached` empty. After 10 s a report comes in any case, also when nothing has changed, with `complete: true` and everybody in one of the lists. A report without `complete` counts as a complete one. A report never says less than the one before; whoever was reached stays reached. A "Geliyorum" may have waited for the internet: `comingAt` says when it was pressed, and two minutes later it is shown with its age. During a silent SOS it lists only the people who were meant to get it |
| `checkin.ask` | `{checkinId, level: 1..2, okToken, helpToken}` | level 2 uses the alarm channel and full screen |
| `timer.due` | `{timerId, okToken, graceSec, people: memberId[]}` | loud reminder until answered; `people` are told when nobody answers, the card shows their faces |
| `timer.alert` | `{timerId, memberId, name, phone, point, place, startedAt}` | to the chosen people when nobody answered: critical, with map and call. In a wider circle `point` and `place` are null |
| `config.changed` | `{version}` | fetch the configuration (a `call` over the link) |
| `live.start`, `live.end` | `{until, intervalSec}` | change the reporting pace |
| `cancel` | `{tag}` | remove a notification. The server cannot know whether an unconfirmed one was seen, so this also comes for one that the phone never had: then there is nothing to do |

**A message of somebody.** `chat.message` carries `{conversationId, messageId, unread}`, or only the first two and no `notify` when the person wants no notification. `body` is only what was said, never with a name: in the conversation of the family `title` is the name of the family and `face.name` the one who wrote, between two people both are the same. Whatever shows it puts the name there once; Android does that by itself for a conversation. `unread` counts what waits there, this message included, and `note` says in words how many more that are: it is shown only while the phone does not show them all itself.

**The end of something.** When `siren.stop` or `sos.end` carries `notify`, the core shows it like any other notification, and the plugin only takes its card and sound away.

**Critical.** Any other envelope with `priority: 'critical'` rings like an SOS and fills the screen, with a card made of `notify`; "Yardım lazım" to the close contacts is one. Everything else is an ordinary notification. Critical are only `siren.start`, `sos.start`, "Yardım lazım", `timer.alert`, and for the person's own phone `timer.due` and `checkin.ask` level 2, the latter only as `features.md` allows it. Steps 3 and 4 of an unanswered question are `high`, but step 4 is critical for the close contacts, and for the others when none of these is reached (`features.md`, "The last step wakes somebody").

**When the phone sends SMS.** To everybody in `smsRecipients` (`silentSmsRecipients` for a silent SOS): when the server has not answered after `serverTimeoutMs` or has refused, when there is nobody it could tell, when 20 s after the start no `sos.reach` has come or it names nobody as reached, and when nobody has reacted 3 minutes after the start (`seen` and `coming` empty): a phone that rings unheard is no help. If some were reached, 20 s after the start only to the `unreached` who have a number, and, when no report with `complete: true` has arrived by then, to everybody on the list but those named as reached (after 15 s without one the phone asks with `POST /device/sos`); not at all for a silent SOS, because a sent SMS stays in the message list of the phone. During a silent SOS nobody of the last report's `quiet` gets one either, also not when nobody was reached or has reacted: they are close by, and an SMS rings and says the name next to the danger. Every number once per SOS. When no SMS can go out either, the screen says plainly that nobody knows yet and offers the emergency number. During a silent SOS neither this nor the finished message appears; who knows stands only on the page from which it is ended.

**During a silent SOS** two things hold for the devices of the person:
- **The phone that called** gets only `config.changed`, `live.start`, `live.end`, `sos.reach`, `sos.end` and `cancel`, all without `notify`. Everything else waits until it is over.
- **Every other device of theirs** gets everything at once, as on any other day: a tablet that stays empty next to somebody who has just written would be a trace. But nothing makes a sound or vibrates there, not even a siren, because the person may have it with them where they are hiding. Every `notify` has `sound: 'none'` and every `data` has `quiet: true`, also for something `critical`: the card comes, but silently. The `reminders` in the configuration have `sound: 'none'`. Nothing of the SOS itself (`sos.reach`, `sos.end`, `live.*`) ever reaches such a device.

What a sender sees is what they would see without the SOS: a message has arrived when the tablet has it, and a siren counts by the main device. The person's own `summary` and `state` say nothing about the SOS on any device; only `sos.activeId` does, on the one it was started on. What the other devices show meanwhile and afterwards: `features.md`, "Silent SOS".

Notification channels: `sos`, `siren`, `checkin`, `safety`, `arrivals`, `meds`, `chat`, `calendar`, `lists`, `mood`, `family`, `service` (ongoing), `health` (lock-screen card).

## Links

`fambrella://` and `https://www.fambrella.online/…` share one path scheme: `/home`, `/member/:id` (the map with that person lit), `/member/:id/history`, `/family` (the people of the family and their protection), `/family/person/:id` (number, close contacts and settings of a person), `/sos/:id`, `/checkins/:id`, `/chat/:conversationId`, `/today`, `/meds/:id`, `/calendar/:id`, `/lists/:id`, `/places/:id`, `/trips/:id`, `/timers/:id`, `/mood`, `/protection`, `/sharing` (the ongoing notification opens it), `/devices`, `/health` (the own health card), `/consent/health`, `/licence` (the subscription), `/i/:code`. In `/calendar/:id` the id is an event, one occurrence of it (`<event>_<day>`) or a day.

Every link that the server sends ends in `?family=<familyId>` when it is about a family: of a notification, of its buttons (`kind: 'link'`), in the list of notifications and in `reminders`. The app shows that family first, then the page, because somebody may be in two and be looking at the other one. Without a family, or with one the person is not in, the family on the screen stays. `/sos/:id` works without it too: whoever has left the family is still told about an SOS they had got.

## Watch link

The watch talks only to the phone, through the Wear Data Layer. The phone side (`fb_wear`) answers without the Flutter app.

- Data item `/summary`: the `Summary` above plus `{lang, emergencyNumber, signedIn, off, alarms, mySos}`, updated whenever it changes.
- **Off.** With `off: true` nothing about the family is in it, because the licence is over; `signedIn` stays true. The watch says so, forgets the family and keeps SOS. This is not the state `off` of a member, which means that a phone is switched off; somebody else whose licence is over stays in `members` with `state: "paused"` and `off: true`, as above. `alarms: false` comes only with it (`LICENCE_ALARMS=closed`): `/sos/start` then asks the server once more, for 2.5 s at most, and is answered `ok: false` with a sentence that names the emergency number. `/ok` and `/ask` are refused while `off`; answers to the alarms of others are not.
- **A silent SOS** changes nothing in it that could be seen, see `docs/NATIVE.md` "On the home screen and the wrist". Somebody else's is only in `sos`, with `kind: 'silent'`, so that the watch offers no call.
- Messages watch → phone: `/refresh`, `/ok {touchedAt}`, `/ask {memberId, touchedAt?}`, `/answer {token, touchedAt?}`, `/sos/start {id, kind, at, ended?}`, `/sos/end {id, reason}`, `/siren/answer {token, touchedAt}`, `/open {link, touchedAt?}`. Each is answered with `/result {requestId, ok, message}`. `/ask` becomes `POST /device/checkins`.
- **A tap or not.** `/ok`, `/ask`, `/answer`, `/siren/answer` and `/open` carry `touchedAt` when the wearer touched the watch for this very message, by the clock of the watch. Only then the phone counts a sign of life, with that time and never one in the future. Nothing that a watch does by itself has it: a `seenToken`, a fetch, a tile that draws itself again. A message that is sent once more keeps its first time.
  - Without it the phone does nothing with `/ok`, `/siren/answer` and an `/answer` that says that somebody is well: an "İyiyim" that nobody pressed is worse than one that has to be pressed again. Help is never refused, nor is a `seenToken`.
  - One `touchedAt` is one press. The phone sends `/ok` with the time of the touch, so the server knows it again after a restart. One older than the last says nothing new, one older than 24 hours is dropped.
- **A medicine.** The watch says "taken" only at `ok: true` without a `message`. With a sentence it shows that alone: the phone waits for the internet, one of two medicines had been taken before, or the server did not count the press (`ok: false`) because it is too early or the dose has been taken already. It never takes a dose away by itself, the next `/summary` does.
- `/sos/end` works only on a watch with a screen lock of its own (it locks when taken off); any other says "Telefondan bitir".
- Messages phone → watch: `/alert` with the envelope for everything `critical`, for `sos.end` and `checkin.ask`, and `/alert/end {tag}`.
- `ended` in `/sos/start` names earlier calls for help that the person ended while the phone was out of reach; the phone ends those first.
- **Clock.** The watch takes its time from the phone, so the phone moves all times to its own clock before it passes them on, and moves `at` of `/sos/start` back. Only `alertedAt` stays as it is: the watch just looks whether it is the same as before.
- `WatchLink.kt` stands in `packages/fb_wear` and in `wear/`, byte for byte the same.
- Capabilities: `fambrella_phone`, `fambrella_watch`.
