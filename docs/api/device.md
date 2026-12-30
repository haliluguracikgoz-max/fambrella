# API: device, push, watch

Used by native code with the device token. Everything here works while the app is closed.

## Calls

| Call | Body | Answer |
|---|---|---|
| `PUT /device/push-token` | `{provider: 'fcm'|'apns', token}` | 204 |
| `GET /device/config` | - | `DeviceConfig` |
| `POST /device/heartbeat` | `{at, battery: {pct, charging}, lastActivityAt, ringer, protection: {<guard>: boolean}, configVersion}` | `{configVersion, live}` |
| `POST /device/locations` | `{points: LocPoint[] (max 200), battery}` | `{configVersion, live}` |
| `POST /device/geofence` | `{events: [{placeId, kind: 'enter'|'exit', at, point}]}` | 204 |
| `POST /device/power-off` | `{at, battery}` | 204 |
| `POST /device/activity` | `{at, kind: 'unlock'|'steps'|'motion'|'app'|'answer'}` | 204 |
| `POST /device/sos` | `{id, kind: 'sos'|'silent'|'crash', at, point, note, smsSentTo: string[]}` | `Sos` in every family of the user |
| `POST /device/sos/:id/end` | `{reason: 'safe'|'mistake'}` | 204 |
| `POST /device/ok` | `{at}` | sends "İyiyim", answers open questions |
| `POST /device/actions` | `{token, at, input?}` | `{ok: true, message?}`; repeating is harmless |
| `POST /device/receipts` | `{items: [{id, state: 'delivered'|'shown'|'ringing'|'answered'|'failed', at}]}` | 204 |
| `GET /device/ws` | WebSocket, same header | receives envelopes, sends receipts |

```ts
LocPoint = { at, lat, lng, accuracy, speed: number|null, heading: number|null, altitude: number|null,
             motion: 'still'|'walking'|'running'|'cycling'|'vehicle'|'unknown', source: 'live'|'moving'|'still'|'geofence'|'sos'|'manual', mock: boolean }

DeviceConfig = {
  version: number, serverTime, lang,
  owner: { userId, displayName, families: [{ familyId, familyName, memberId, role, simpleMode }] },
  tracking: { enabled: boolean, viewerCount: number, movingIntervalSec: 45, movingDistanceM: 75, stillHeartbeatMin: 15,
              live: { until, intervalSec } | null },
  geofences: [{ placeId, lat, lng, radiusM }],
  inactivity: { enabled: boolean },
  crash: { enabled: boolean, sensitivity: 'low'|'normal'|'high', countdownSec: 30 },
  battery: { alertPct: 15 },
  sos: { activeId: string|null, holdMs: 2000, serverTimeoutMs: 8000, smsRecipients: [{ name, phone }] },
  healthCard: HealthCard | null,          // only what the person allows on the lock screen
  reminders: Reminder[],                  // the next 7 days, at most 100
  summary: Summary                        // for widget and watch
}

Reminder = { id, at, kind: 'dose'|'event'|'mood'|'timer', title, body, channel, link, tag, sound: 'soft'|'urgent', repeatEveryMin: number|null, expiresAt, actions: Action[] }

Summary = {
  updatedAt, familyId, familyName, meId,
  members: [{ memberId, name, colorIndex, photoUrl, state: 'ok'|'low_battery'|'unreachable'|'off'|'sos'|'hidden',
              placeName, since, lastSeenAt, battery: { pct, charging } | null, phone }],
  question: { checkinId, fromName, askedAt, okToken, helpToken } | null,
  sos: [{ sosId, memberId, name, kind, startedAt }],
  nextDose: { doseId, title, at, takenToken } | null
}
```

## Envelope

One JSON object, at most 3.5 KB, sent over FCM as the data field `p` and over the device WebSocket as is.

```ts
Envelope = {
  v: 1, id, type, familyId, memberId, at, expiresAt,
  priority: 'low'|'normal'|'high'|'critical',
  notify: null | {
    channel, title, body, tag, link,              // same tag replaces the earlier notification
    sound: 'none'|'soft'|'default'|'urgent'|'arrive',
    face: { name, colorIndex, photoUrl } | null,
    ongoing?: boolean, actions: Action[]          // at most 3
  },
  data: object
}
Action = { id, label, kind: 'server', token, input?: 'text' } | { id, label, kind: 'link', link } | { id, label, kind: 'dial', phone }
```

Texts arrive ready in the receiver's language. Native code shows `notify` as it is and only knows these types in particular:

| Type | Data | What the phone does |
|---|---|---|
| `siren.start` | `{sirenId, fromName, message, ringSec, answerToken}` | siren at full volume, full-screen card, receipts `ringing` and `answered` |
| `siren.stop` | `{sirenId}` | stop |
| `sos.start` | `{sosId, name, phone, kind, point, startedAt, comingToken, seenToken}` | SOS sound, full-screen card with map, call, "Geliyorum", emergency number |
| `sos.update`, `sos.end` | `{sosId, point}` / `{sosId, reason}` | update or close the card |
| `checkin.ask` | `{checkinId, level: 1..2, okToken, helpToken}` | level 2 uses the alarm channel and full screen |
| `timer.due` | `{timerId, okToken, graceSec}` | loud reminder until answered |
| `config.changed` | `{version}` | fetch the configuration |
| `live.start`, `live.end` | `{until, intervalSec}` | change the reporting pace |
| `cancel` | `{tag}` | remove a notification |

Everything else is an ordinary notification.

Notification channels: `sos`, `siren`, `checkin`, `safety`, `arrivals`, `meds`, `chat`, `calendar`, `lists`, `mood`, `family`, `service` (ongoing), `health` (lock-screen card).

## Links

`fambrella://` and `https://www.fambrella.online/…` share one path scheme: `/home`, `/member/:id`, `/member/:id/history`, `/sos/:id`, `/checkins/:id`, `/chat/:conversationId`, `/today`, `/meds/:id`, `/calendar/:id`, `/lists/:id`, `/places/:id`, `/trips/:id`, `/timers/:id`, `/mood`, `/protection`, `/i/:code`.

## Watch link

The watch talks only to the phone, through the Wear Data Layer. The phone side (`fb_wear`) answers without the Flutter app.

- Data item `/summary`: the `Summary` above plus `{lang, emergencyNumber}`, updated whenever it changes.
- Messages watch → phone: `/refresh`, `/ok`, `/ask {memberId}`, `/answer {token}`, `/sos/start {id, kind, at}`, `/sos/end {id, reason}`, `/siren/answer {token}`, `/open {link}`. Each is answered with `/result {requestId, ok, message}`.
- Messages phone → watch: `/alert` with the envelope for `siren.start`, `sos.start`, `sos.end`, `checkin.ask`, `timer.due`, and `/alert/end {tag}`.
- Capabilities: `fambrella_phone`, `fambrella_watch`.
