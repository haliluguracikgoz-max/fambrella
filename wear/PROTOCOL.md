# Watch link

What the phone (`packages/fb_wear`) and the watch (`wear/`) say to each other. The contract is `docs/api/device.md`, "Watch link"; this page shows one example per message and what each side promises.

All names and shapes are in one file that needs only `kotlinx-serialization-json`:
[`WatchLink.kt`](app/src/main/kotlin/online/fambrella/watchlink/WatchLink.kt). The phone side copies it **unchanged**, package name included. A test reads the examples on this page and checks them against that file, so the two cannot drift apart.

## Basics

- Both apps have the application id `online.fambrella.app` and the same signature. Otherwise the Data Layer keeps them apart without an error.
- Capabilities, in `res/values/wear.xml` of each app: the phone announces `fambrella_phone`, the watch `fambrella_watch`.
- Everything is UTF-8 JSON. Times are ISO 8601 in UTC. Unknown fields are ignored, missing optional ones count as null.
- Every message from the watch carries a `requestId` (a UUID). The phone answers each with exactly one `/result` that repeats it, sent to the node the message came from.
- The watch waits **8 s** for a `/result`, then tells the person that the phone did not answer. It does not repeat the request by itself, with one exception: `/sos/start` and `/sos/end` are repeated until the phone answers `ok: true`, at once whenever the phone comes back.
- `ok: true` means: the phone has it, keeps it safe and will see it through, also after a restart. Answer as soon as it is in the phone's own outbox; do not wait for the internet. `ok: false` means it will not happen.
- Every message must be safe to receive twice.

## Added to the contract

Kept as small as possible. The phone side must do these; the watch works without the ones marked *optional*.

| What | Why |
|---|---|
| `requestId` in every message from the watch | `/result` refers to it |
| `/summary` is the raw data of the item, not a `DataMap`, and is sent with `setUrgent()` | otherwise it can arrive half an hour late |
| `summary.signedIn` | the watch must tell "signed out" from "no data yet" |
| `summary.mySos` | the wearer sees that the call for help went out, who got it, who saw it and who is coming |
| `/open` also takes `tel:<number>` | "call from the phone" |
| `/sos/start` with the `id` of a running silent SOS and `kind: "sos"` makes that SOS loud | a person who can speak again must not have to end one call for help to start another |
| Bridge tag `fambrella_alert` on the phone's own notifications for everything that is also sent as `/alert` | otherwise the wrist shows each alert twice |
| `/avatar/<memberId>` (*optional*) | photos; without it the watch shows the first letter on the member's colour |

## Data items, phone to watch

### `/summary`

The `Summary` of the device configuration plus `lang`, `emergencyNumber`, `signedIn` and `mySos`. Written whenever something in it changes and after every `/refresh`; `updatedAt` is the time the phone last heard from the server.

```json
{
  "updatedAt": "2026-12-30T09:12:00Z",
  "lang": "tr",
  "emergencyNumber": "112",
  "signedIn": true,
  "familyId": "5b1f6c1e-0f43-4d6b-9a55-0d4f2f0f7a01",
  "familyName": "Yıldız ailesi",
  "meId": "m-zeynep",
  "members": [
    {
      "memberId": "m-ayse",
      "name": "Ayşe",
      "colorIndex": 2,
      "state": "ok",
      "placeName": "Ev",
      "since": "2026-12-30T07:05:00Z",
      "lastSeenAt": "2026-12-30T09:11:20Z",
      "battery": { "pct": 76, "charging": false },
      "phone": "+905550000001"
    },
    {
      "memberId": "m-can",
      "name": "Can",
      "colorIndex": 6,
      "state": "unreachable",
      "placeName": "Okul",
      "since": "2026-12-30T05:40:00Z",
      "lastSeenAt": "2026-12-30T08:20:00Z",
      "battery": { "pct": 9, "charging": false },
      "phone": "+905550000004"
    }
  ],
  "question": {
    "checkinId": "c-41",
    "fromName": "Ayşe",
    "askedAt": "2026-12-30T09:10:00Z",
    "okToken": "tok-ok-41",
    "helpToken": "tok-help-41"
  },
  "sos": [
    { "sosId": "s-7", "memberId": "m-zeynep", "name": "Zeynep", "kind": "sos", "startedAt": "2026-12-30T09:11:00Z" }
  ],
  "mySos": {
    "sosId": "s-7",
    "kind": "sos",
    "startedAt": "2026-12-30T09:11:00Z",
    "state": "sent",
    "people": [
      { "memberId": "m-mehmet", "name": "Mehmet", "state": "coming" },
      { "memberId": "m-ayse", "name": "Ayşe", "state": "seen" },
      { "memberId": "m-can", "name": "Can", "state": "sms" }
    ]
  },
  "nextDose": { "doseId": "d-3", "title": "Tansiyon ilacı", "at": "2026-12-30T17:00:00Z", "takenToken": "tok-dose-3" }
}
```

- **`mySos`** is the running emergency of the wearer, wherever it was started, also when it is silent. It is written at once when the phone takes over an SOS and becomes null as soon as it has ended. `state` is `sending` (the server does not have it yet), `sent`, or `sms` (no internet, text messages went out). `people` holds each person once: `unreached`, `sms`, `reached`, `seen` or `coming`. It comes from `SosProgress` and `sos.reach`.
- **Signed out**: `{"updatedAt": "…", "lang": "tr", "emergencyNumber": "112", "signedIn": false}` and nothing else. The watch then forgets the family.
- A silent SOS of the wearer is never shown on the watch by itself. See "Silent SOS" below.

### `/avatar/<memberId>` (optional)

Not JSON: a square JPEG, PNG or WebP of 96 × 96 px, at most 20 KB. Delete the item when the photo is removed.

## Messages, watch to phone

### `/refresh`

The person opened the watch app, or its data is old. Fetch the configuration, write `/summary`, then answer.

```json
{ "requestId": "3f0c6f0e-6a55-4c1f-8f0e-0b7c8f1d0001" }
```

### `/ok`

"İyiyim" to the family. Answers every open question too (`POST /device/ok`).

```json
{ "requestId": "3f0c6f0e-6a55-4c1f-8f0e-0b7c8f1d0002" }
```

### `/ask`

"Nasılsın?" to one member.

```json
{ "requestId": "3f0c6f0e-6a55-4c1f-8f0e-0b7c8f1d0003", "memberId": "m-ayse" }
```

### `/answer`

Any one-time token except the siren's: `okToken`, `helpToken`, `comingToken`, `seenToken` (`POST /device/actions`).

```json
{ "requestId": "3f0c6f0e-6a55-4c1f-8f0e-0b7c8f1d0004", "token": "tok-ok-41" }
```

### `/sos/start`

The same entry as on the phone (`FbAlert.startSos`), with this `id`. `kind` is `sos` or `silent`. Progress follows in `mySos`. `at` is when the person asked for help and can be hours ago if the phone was off; the watch gives up after 24 h.

A known `id` starts nothing new and is answered `ok: true`. One case changes something: a running silent SOS that arrives again with `kind: "sos"` becomes a loud one, with the same `id`. If the phone cannot do that yet, it starts a second, loud SOS on its own and answers `ok: true`.

```json
{
  "requestId": "3f0c6f0e-6a55-4c1f-8f0e-0b7c8f1d0005",
  "id": "0d7a3c52-3a51-4c43-9a0a-6f3a5b1c0007",
  "kind": "sos",
  "at": "2026-12-30T09:11:00Z"
}
```

### `/sos/end`

"Güvendeyim" (`safe`) or "Yanlışlıkla bastım" (`mistake`). An unknown `id` is answered `ok: true`.

```json
{
  "requestId": "3f0c6f0e-6a55-4c1f-8f0e-0b7c8f1d0006",
  "id": "0d7a3c52-3a51-4c43-9a0a-6f3a5b1c0007",
  "reason": "safe"
}
```

### `/siren/answer`

"Buradayım": stops the siren on the phone too and sends the `answerToken`.

```json
{ "requestId": "3f0c6f0e-6a55-4c1f-8f0e-0b7c8f1d0007", "token": "tok-siren-12" }
```

### `/open`

Open a screen of the app, or the dialler with a number (`tel:`). Android does not let a service open a screen while the phone lies in a pocket: then show a heads-up notification that opens it and answer `ok: true` with a message that says so.

```json
{ "requestId": "3f0c6f0e-6a55-4c1f-8f0e-0b7c8f1d0008", "link": "tel:+905550000001" }
```

## Messages, phone to watch

### `/result`

`message` is in the wearer's language and is shown as it is. Leave it out when there is nothing to add: the watch has its own words for success and failure.

```json
{ "requestId": "3f0c6f0e-6a55-4c1f-8f0e-0b7c8f1d0003", "ok": false, "message": "Ayşe soru almayı kapattı." }
```

### `/alert`

The envelope exactly as it came from the server, for five types. The watch vibrates, lights up and shows `notify.title` and `notify.body`; the buttons come from the tokens in `data`.

An envelope `id` that was dealt with is ignored, so forwarding one twice does no harm. A siren that nobody answered may ring again with the same envelope.

`siren.start` ends after `ringSec`:

```json
{
  "v": 1, "id": "e-101", "type": "siren.start", "familyId": "f-1", "memberId": "m-mehmet",
  "at": "2026-12-30T09:15:00Z", "expiresAt": "2026-12-30T09:25:00Z", "priority": "critical",
  "notify": {
    "channel": "siren", "title": "Mehmet sana ulaşmaya çalışıyor", "body": "Neredesin? Hemen ara.",
    "tag": "siren:12", "link": "/home", "sound": "urgent",
    "face": { "name": "Mehmet", "colorIndex": 5, "photoUrl": null }, "actions": []
  },
  "data": { "sirenId": "12", "fromName": "Mehmet", "message": "Neredesin? Hemen ara.", "ringSec": 60, "answerToken": "tok-siren-12" }
}
```

`sos.start` stays until `sos.end`. For `kind: "silent"` the watch offers no call and says not to call or write:

```json
{
  "v": 1, "id": "e-102", "type": "sos.start", "familyId": "f-1", "memberId": "m-ayse",
  "at": "2026-12-30T09:20:00Z", "expiresAt": "2026-12-30T21:20:00Z", "priority": "critical",
  "notify": {
    "channel": "sos", "title": "Ayşe: SOS", "body": "Moda Sahili yakınında",
    "tag": "sos:s-9", "link": "/sos/s-9", "sound": "urgent",
    "face": { "name": "Ayşe", "colorIndex": 2, "photoUrl": null }, "actions": []
  },
  "data": {
    "sosId": "s-9", "name": "Ayşe", "phone": "+905550000001", "kind": "sos",
    "point": { "at": "2026-12-30T09:19:55Z", "lat": 40.98, "lng": 29.02, "accuracy": 12 },
    "startedAt": "2026-12-30T09:20:00Z", "comingToken": "tok-coming-9", "seenToken": "tok-seen-9"
  }
}
```

`sos.end` closes that alert and is shown quietly for a moment:

```json
{
  "v": 1, "id": "e-103", "type": "sos.end", "familyId": "f-1", "memberId": "m-ayse",
  "at": "2026-12-30T09:41:00Z", "expiresAt": "2026-12-30T10:41:00Z", "priority": "high",
  "notify": {
    "channel": "sos", "title": "Ayşe güvende", "body": "SOS 09:41'de bitti.",
    "tag": "sos:s-9", "link": "/sos/s-9", "sound": "soft",
    "face": { "name": "Ayşe", "colorIndex": 2, "photoUrl": null }, "actions": []
  },
  "data": { "sosId": "s-9", "reason": "safe" }
}
```

`checkin.ask`, `level` 2 is louder:

```json
{
  "v": 1, "id": "e-104", "type": "checkin.ask", "familyId": "f-1", "memberId": "m-ayse",
  "at": "2026-12-30T09:10:00Z", "expiresAt": "2026-12-30T09:40:00Z", "priority": "high",
  "notify": {
    "channel": "checkin", "title": "Ayşe", "body": "Nasılsın?",
    "tag": "checkin:c-41", "link": "/checkins/c-41", "sound": "default",
    "face": { "name": "Ayşe", "colorIndex": 2, "photoUrl": null }, "actions": []
  },
  "data": { "checkinId": "c-41", "level": 1, "okToken": "tok-ok-41", "helpToken": "tok-help-41" }
}
```

`timer.due` counts down `graceSec`:

```json
{
  "v": 1, "id": "e-105", "type": "timer.due", "familyId": "f-1", "memberId": "m-zeynep",
  "at": "2026-12-30T22:30:00Z", "expiresAt": "2026-12-30T22:32:00Z", "priority": "critical",
  "notify": {
    "channel": "safety", "title": "Süre doldu", "body": "Eve yürüyüş",
    "tag": "timer:t-5", "link": "/timers/t-5", "sound": "urgent", "face": null, "actions": []
  },
  "data": { "timerId": "t-5", "okToken": "tok-timer-5", "graceSec": 120 }
}
```

### `/alert/end`

The alert with this `notify.tag` is over: answered on the phone, stopped by the sender, or withdrawn.

```json
{ "tag": "siren:12" }
```

## Silent SOS

- The watch sends `/sos/start` with `kind: "silent"` and shows, says and vibrates nothing, not even when it cannot reach the phone.
- While `mySos.kind` is `silent` the watch raises no `/alert` at all. A siren on the wrist would give the person away.
- The only sign is one the person knows and nobody else notices: the yellow panel of the small umbrella on the "İyiyim" button moves one panel further once the phone has taken the SOS over.
- It ends on the phone, or on the watch with the quiet "Güvendeyim" at the very bottom of the SOS page.
