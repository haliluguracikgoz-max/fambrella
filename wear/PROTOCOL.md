# Watch link

What the phone (`packages/fb_wear`) and the watch (`wear/`) say to each other. The contract is `docs/api/device.md`, "Watch link"; this page shows one example per message and what each side promises.

All names and shapes are in one file that needs only `kotlinx-serialization-json`:
[`WatchLink.kt`](app/src/main/kotlin/online/fambrella/watchlink/WatchLink.kt). The phone side copies it **unchanged**, package name included. A test reads the examples on this page and checks them against that file, so the two cannot drift apart.

## Basics

- Both apps have the application id `online.fambrella.app` and the same signature. Otherwise the Data Layer keeps them apart without an error.
- Capabilities, in `res/values/wear.xml` of each app: the phone announces `fambrella_phone`, the watch `fambrella_watch`. No code refers to that list, so the shrinker of a release build throws it away unless `res/raw/keep.xml` names it. Both apps need that file; without it the two never find each other, and only in release builds.
- Everything is UTF-8 JSON. Times are ISO 8601 in UTC. Unknown fields are ignored, missing optional ones count as null.
- Every message from the watch carries a `requestId` (a UUID). The phone answers each with exactly one `/result` that repeats it, sent to the node the message came from.
- The watch waits **8 s** for a `/result`, then tells the person that the phone did not answer. It does not repeat the request by itself, with one exception: `/sos/start` and `/sos/end` are repeated until the phone answers `ok: true`, at once whenever the phone comes back.
- `ok: true` means: the phone has it, keeps it safe and will see it through, also after a restart. Answer as soon as it is in the phone's own outbox; do not wait for the internet. `ok: false` means it will not happen. One message is different: see "Yardım lazım" under `/answer`.
- Every message must be safe to receive twice.
- The watch takes its time from the phone. If the phone's own clock is wrong, it puts `at`, `startedAt` and `expiresAt` into that clock before it passes them on.

## Added to the contract

Kept as small as possible. The phone side must do these; the watch works without the ones marked *optional*.

| What | Why |
|---|---|
| `requestId` in every message from the watch | `/result` refers to it |
| `touchedAt` in `/ok`, `/ask`, `/answer`, `/siren/answer` and `/open` | only what a person did is a sign of life, and only a person can say "İyiyim" |
| `/summary` is the raw data of the item, not a `DataMap`, and is sent with `setUrgent()` | otherwise it can arrive half an hour late |
| `summary.signedIn` | the watch must tell "signed out" from "no data yet" |
| `summary.off`, `summary.alarms` | the licence is over: the watch must say so and never show an old "all is well" |
| `off` in a member | somebody else's licence is over; without it the watch would say that they have stopped the protection |
| `summary.mySos` | the wearer sees that the call for help went out, who got it, who saw it and who is coming |
| The wearer's own entry in `members` says `paused` while the protection is off | the phone hears nothing from the server then, so it has to write that itself |
| `/open` also takes `tel:<number>`, and a link as it stands in `notify.link` | "call from the phone", "show the map on the phone" |
| `/sos/start` with `kind: "sos"` while a silent SOS is running makes that one loud | a person who can speak again must not have to end one call for help to start another |
| `ended` in `/sos/start` | whoever calls for help again must not be taken for somebody who has already said "Güvendeyim" |
| Bridge tag `fambrella_alert` on the phone's own notifications for everything that is also sent as `/alert` | otherwise the wrist shows each alert twice |
| `setLocalOnly(true)` on the phone's own notification for an alert with `quiet: true` | Android must not bring it to the wrist with light or a shake |
| `/avatar/<memberId>` (*optional*) | photos; without it the watch shows the first letter on the member's colour |

## Data items, phone to watch

### `/summary`

The `Summary` of the device configuration plus `lang`, `emergencyNumber`, `signedIn`, `off`, `alarms` and `mySos`. Written whenever something in it changes and after every `/refresh`; `updatedAt` is the time the phone last heard from the server.

```json
{
  "updatedAt": "2026-12-30T09:12:00Z",
  "lang": "tr",
  "emergencyNumber": "112",
  "signedIn": true,
  "off": false,
  "alarms": true,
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
      "phone": "+905550000001",
      "off": false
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
      "phone": "+905550000004",
      "off": false
    },
    {
      "memberId": "m-kemal",
      "name": "Kemal",
      "colorIndex": 4,
      "state": "paused",
      "phone": "+905550000006",
      "off": true
    }
  ],
  "question": {
    "checkinId": "c-41",
    "fromMemberId": "m-ayse",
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

- **`mySos`** is the running emergency of the wearer as far as this phone knows it. A silent one is in it only when it was started on this phone or on its watch. It is written at once when the phone takes over an SOS and becomes null as soon as it has ended; the watch reads a null more than a minute after the `/result` as "over". `state` is `sending` (the server does not have it yet), `sent`, or `sms` (no internet, text messages went out). `people` holds each person once: `unreached`, `sms`, `reached`, `seen` or `coming`. It comes from `SosProgress` and `sos.reach`.
- **`sos`**: when somebody's SOS is missing here and there was no `sos.end`, the watch turns its card into "SOS bitti", with a button to call. It never says "güvende" by itself.
- **`question`** without `fromMemberId` comes from nobody in particular: Fambrella has noticed that nothing has moved for a long time. The watch then shows the umbrella instead of a face.
- **`paused`**: whoever has switched the protection off. For the wearer's own entry see "Added to the contract".
- **`off: true` in a member**: their licence is over. They stay in the family with `state: "paused"` (or `sos`), the same pale face with the pause sign, and the words are "Fambrella kapalı" instead of "Koruma kapalı". Never a word about money: that is nobody else's business. No "Nasılsın?" to them, it would not arrive; a call does. The wearer's own entry never has it, because then the whole summary is `off`.
- **Signed out**: `{"updatedAt": "…", "lang": "tr", "emergencyNumber": "112", "signedIn": false}` and nothing else. The watch then forgets the family. The same as soon as the configuration has no `summary` any more. Only `mySos` stays in it as long as an SOS of this phone is running, because that goes on by text message after signing out; without it the watch no longer shows the SOS.
- **Off**: `{"updatedAt": "…", "lang": "tr", "emergencyNumber": "112", "signedIn": true, "off": true, "alarms": true}` and nothing about the family, because the licence is over. The watch says "Fambrella kapalı" with the way to the phone, forgets the family and what it said about it, and keeps SOS. It is not the state `off` of a member, which means that a phone is switched off. The phone answers `/ok` and `/ask` with `ok: false` and that sentence; `/answer`, `/siren/answer` and `/sos/end` go on, because the alarms of others still arrive.
- **`alarms`** is false only together with `off`, and only where the server is set up that way: an SOS would reach nobody. The watch then offers a call to `emergencyNumber` in the place of SOS. The phone answers `/sos/start` after it has asked the server once more (2.5 s at most, somebody may just have paid), with `ok: false` and a sentence with the number. An SOS that runs goes on, and `alarms` only becomes false some minutes after a silent one.
- Missing fields mean `off: false` and `alarms: true`.
- A silent SOS of the wearer is never shown on the watch. See "Silent SOS" below.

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
{ "requestId": "3f0c6f0e-6a55-4c1f-8f0e-0b7c8f1d0002", "touchedAt": "2026-12-30T09:12:05Z" }
```

### `/ask`

"Nasılsın?" to one member.

```json
{ "requestId": "3f0c6f0e-6a55-4c1f-8f0e-0b7c8f1d0003", "memberId": "m-ayse", "touchedAt": "2026-12-30T09:12:05Z" }
```

### `/answer`

Any one-time token except the siren's: `okToken`, `helpToken`, `comingToken`, `seenToken`, or the one of a server button (`POST /device/actions`).

```json
{ "requestId": "3f0c6f0e-6a55-4c1f-8f0e-0b7c8f1d0004", "token": "tok-ok-41", "touchedAt": "2026-12-30T09:12:05Z" }
```

**"Yardım lazım" must not get lost.** When the watch cannot hand over a `helpToken`, hears nothing for 8 s or gets `ok: false`, it starts an SOS by itself. Its `id` is made from the token (`helpSosId` in `WatchLink.kt`), so that watch, phone and server arrive at the same one and nobody is alarmed twice. For this message, therefore, `ok: true` means more than "in the outbox": either the server has it, or the phone has started that SOS itself.

**A medicine.** `nextDose.takenToken` is "Aldım". Whoever is told too early that a tablet is taken, or is asked twice about the same one, may leave one out or take a second one. So:

- Only a real tap on a page of the watch sends it, with `touchedAt`. Never the tile, the complication or anything that draws itself.
- `ok: true` without a `message`: the server has counted it. Only then the watch may say "taken" in its own words.
- `ok: true` with a `message`: that sentence stands there alone, with nothing about "taken". Either the phone has no internet and sends it later, or one button stood for two medicines and one of them had been taken before. The watch cannot tell the two apart and need not: the sentence says it. Until the next `/summary` no button stands at this `doseId`, and no word about its state.
- `ok: false` with a `message`: it did not count. It is too early, it has been taken already, or it is no longer in the plan. The watch shows the sentence, the same one as on the phone, and leaves the dose as it is.
- No answer within 8 s, or no phone in reach: nothing was sent and nothing is kept for later. The watch says so, and the button stays.
- The watch never takes a dose away by itself and never remembers one as taken. The next `/summary` brings what is true.

### `/sos/start`

The same entry as on the phone (`FbAlert.startSos`), with this `id`. `kind` is `sos` or `silent`. Progress follows in `mySos`. `at` is when the person asked for help and can be hours ago if the phone was off; the watch gives up after 24 h.

A known `id` starts nothing new and is answered `ok: true`. So does another `id` while an SOS is running: both are the same emergency, `mySos` names the one that counts, and the watch follows that one. In both cases `kind: "sos"` makes a silent SOS loud. If the phone cannot do that yet, it starts a second, loud SOS and answers `ok: true`.

`ended` names earlier calls for help that the person has ended while the phone was out of reach. The phone ends those first, as if `/sos/end` had arrived. The field is missing when there are none.

```json
{
  "requestId": "3f0c6f0e-6a55-4c1f-8f0e-0b7c8f1d0005",
  "id": "0d7a3c52-3a51-4c43-9a0a-6f3a5b1c0007",
  "kind": "sos",
  "at": "2026-12-30T09:11:00Z",
  "ended": ["5f0e2b7a-6a1c-4f7e-8b1d-2c3d4e5f0001"]
}
```

### `/sos/end`

"Güvendeyim" (`safe`) or "Yanlışlıkla bastım" (`mistake`). An unknown `id` is answered `ok: true` and remembered: should its `/sos/start` arrive later, it starts nothing.

The watch sends it only when it has a screen lock of its own, which closes when it is taken off: otherwise anybody could end the SOS of the person whose watch they hold. Without a lock its button says "Telefondan bitir" and sends `/open` with `fambrella://sos/<id>`. It never ends a silent SOS.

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
{ "requestId": "3f0c6f0e-6a55-4c1f-8f0e-0b7c8f1d0007", "token": "tok-siren-12", "touchedAt": "2026-12-30T09:12:05Z" }
```

### `/open`

Open a screen of the app (`fambrella://…?family=<familyId>`, or a link as it came in `notify.link`, family included), or the dialler with a number (`tel:`). Android does not let a service open a screen while the phone lies in a pocket: then show a heads-up notification that opens it and answer `ok: true` with a message that says so.

```json
{ "requestId": "3f0c6f0e-6a55-4c1f-8f0e-0b7c8f1d0008", "link": "tel:+905550000001", "touchedAt": "2026-12-30T09:12:05Z" }
```

### `touchedAt`: a tap or not

Fambrella asks the family for help when somebody has not moved or touched anything for a long time. So nothing that a phone or a watch does by itself may count as a sign of life: an alert that appears or goes, a tile, a complication or a page that fetches, a reconnect, a message that is sent once more.

- `touchedAt` is the moment in which the wearer touched the glass or pressed a button for this message, by the clock of the watch. Only then it is there.
- **`/ok` and `/siren/answer` always have it, and so has every `/answer` that says that somebody is well, has taken something or is on the way.** Without it the phone does nothing with them and answers `ok: false`: an "İyiyim" that nobody pressed is worse than one that has to be pressed again.
- `/answer` with a `seenToken` never has it. That an alert lay on the glass, or that a sleeve brushed it, says nothing about the wearer. The phone passes it on and counts nothing.
- "Yardım lazım" should have it, but a call for help is never refused.
- `/ask` and `/open` do what they say in any case, and count as a sign of life only with it.
- **One `touchedAt` is one press.** A message that is sent again keeps the time of the first touch; then the phone sends it once and gives the same answer again. For a new press take a new time. One older than the last says nothing new, one older than 24 hours is dropped with `ok: false`.
- `/refresh`, `/sos/start` and `/sos/end` do not know it: they also go out by themselves, and the phone counts none of them.

**The tile.** `lastClickableId` belongs to a request of the tile, and it is not known whether Wear OS hands it over again when the tile draws itself. So nothing may be sent from `onTileRequest`. "İyiyim" on the tile is a `LaunchAction` that opens a small page of the watch: the tap that opens it is the touch. The page sends `/ok`, or the answer to the open question, with `touchedAt`, and shows whether it has arrived. It sends once for each time it is opened by a tap, not when Android builds it again, not when it comes back from the recent apps, and it closes by itself afterwards.

## Messages, phone to watch

### `/result`

`message` is in the wearer's language and is shown as it is. Leave it out when there is nothing to add: the watch has its own words for success and failure.

```json
{ "requestId": "3f0c6f0e-6a55-4c1f-8f0e-0b7c8f1d0003", "ok": false, "message": "Ayşe soru almayı kapattı." }
```

### `/alert`

The envelope exactly as it came from the server: everything `critical`, and besides that `sos.end` and `checkin.ask`. The watch vibrates and shows `notify.title` and `notify.body`. From Android 14 on no app may light the glass of a watch: there the wearer sees the alert when they raise the arm.

An envelope `id` that was dealt with is ignored, so forwarding one twice does no harm. A siren that nobody answered may ring again with the same envelope.

The phone forwards nothing that is already over. What could not be delivered because the watch was out of reach goes out as soon as it is back, if it is still open then. The phone's own notification, with the bridge tag, is posted in any case: when somebody has switched off the notifications of the watch app, the watch lets that one through instead. With `quiet: true` it is also `setLocalOnly(true)`: nothing may light up or shake the watch then, not even Android itself.

Nobody may be offered a call to somebody whose SOS is silent. The watch takes the number and every `dial` button out of all alerts about that person, whatever they are about. The phone has to do the same.

`siren.start` ends after `ringSec`:

```json
{
  "v": 1, "id": "e-101", "type": "siren.start", "familyId": "f-1", "memberId": "m-mehmet",
  "at": "2026-12-30T09:15:00Z", "expiresAt": "2026-12-30T09:25:00Z", "priority": "critical",
  "notify": {
    "channel": "siren", "title": "Mehmet sana sesleniyor", "body": "Neredesin? Hemen ara.",
    "tag": "siren:12", "link": "/member/m-mehmet?family=f-1", "sound": "urgent",
    "face": { "name": "Mehmet", "colorIndex": 5, "photoUrl": null },
    "actions": [{ "id": "answer", "label": "Buradayım", "kind": "server", "token": "tok-siren-12" }]
  },
  "data": {
    "sirenId": "12", "round": 1, "fromName": "Mehmet", "message": "Neredesin? Hemen ara.", "ringSec": 60, "answerToken": "tok-siren-12"
  }
}
```

`sos.start` stays until `sos.end`:

```json
{
  "v": 1, "id": "e-102", "type": "sos.start", "familyId": "f-1", "memberId": "m-ayse",
  "at": "2026-12-30T09:20:00Z", "expiresAt": "2026-12-30T21:20:00Z", "priority": "critical",
  "notify": {
    "channel": "sos", "title": "Ayşe yardım istiyor", "body": "Evden 1,2 km",
    "tag": "sos:s-9", "link": "/sos/s-9?family=f-1", "sound": "urgent",
    "face": { "name": "Ayşe", "colorIndex": 2, "photoUrl": null },
    "actions": [
      { "id": "coming", "label": "Geliyorum", "kind": "server", "token": "tok-coming-9" },
      { "id": "call", "label": "Ara", "kind": "dial", "phone": "+905550000001" }
    ]
  },
  "data": {
    "sosId": "s-9", "name": "Ayşe", "phone": "+905550000001", "kind": "sos", "quiet": false,
    "point": { "at": "2026-12-30T09:19:55Z", "lat": 40.98, "lng": 29.02, "accuracy": 12 }, "place": "Evden 1,2 km",
    "startedAt": "2026-12-30T09:20:00Z", "alertedAt": "2026-12-30T09:20:01Z", "comingToken": "tok-coming-9", "seenToken": "tok-seen-9"
  }
}
```

The server rings again after one and after three minutes at whoever has not reacted, with a new `id` and the same `alertedAt`. After "Geliyorum" the watch leaves those out. A later `alertedAt` is another call for help: the watch rings again in any case, because the server no longer counts on the earlier answer.

A silent one: the watch says first of all not to call and not to write, and offers no call. `quiet` means that the wearer is close by, and the danger may stand next to them: nothing of it ever shows on a watch. The phone need not send it. Should it come, as here, the watch drops it and closes the card it may have from before, without a word; the same with a `sos.end` that has `quiet`.

```json
{
  "v": 1, "id": "e-103", "type": "sos.start", "familyId": "f-1", "memberId": "m-ayse",
  "at": "2026-12-30T09:20:00Z", "expiresAt": "2026-12-30T21:20:00Z", "priority": "critical",
  "notify": {
    "channel": "sos", "title": "Arama, mesaj atma",
    "body": "Ayşe sessizce yardım istiyor. Bunu yalnızca listedekiler biliyor, başka kimseye söyleme.",
    "tag": "sos:s-10", "link": "/sos/s-10?family=f-1", "sound": "none",
    "face": { "name": "Ayşe", "colorIndex": 2, "photoUrl": null },
    "actions": [{ "id": "show", "label": "Konumu göster", "kind": "link", "link": "/sos/s-10?family=f-1" }]
  },
  "data": {
    "sosId": "s-10", "name": "Ayşe", "phone": null, "kind": "silent", "quiet": true, "point": null, "place": "Evden 1,2 km",
    "startedAt": "2026-12-30T09:20:00Z", "alertedAt": "2026-12-30T09:20:01Z", "comingToken": "tok-coming-10", "seenToken": "tok-seen-10"
  }
}
```

`sos.end` takes the place of that card. Only when the person has ended it (`reason` `safe` or `mistake`, `endedBy` the same member) is it good news that goes away by itself. In every other case, such as `expired`, the watch keeps the card, with a warning and a button to call. For the wearer's own SOS it shows a card only if there is a `notify` and somebody else has ended it, or nobody: whoever has ended their own knows it. Without a `notify` the watch only ends what it already shows: that is how a silent one ends.

```json
{
  "v": 1, "id": "e-104", "type": "sos.end", "familyId": "f-1", "memberId": "m-ayse",
  "at": "2026-12-30T09:41:00Z", "expiresAt": "2027-01-02T09:41:00Z", "priority": "high",
  "notify": {
    "channel": "sos", "title": "Ayşe güvende", "body": "SOS bitti, güvende olduğunu kendisi bildirdi.",
    "tag": "sos:s-9", "link": "/sos/s-9?family=f-1", "sound": "soft",
    "face": { "name": "Ayşe", "colorIndex": 2, "photoUrl": null }, "actions": []
  },
  "data": { "sosId": "s-9", "reason": "safe", "endedBy": "m-ayse" }
}
```

`checkin.ask`. `level` 2 is louder. Without a `face` nobody in particular asks:

```json
{
  "v": 1, "id": "e-105", "type": "checkin.ask", "familyId": "f-1", "memberId": "m-ayse",
  "at": "2026-12-30T09:10:00Z", "expiresAt": "2027-01-01T09:10:00Z", "priority": "high",
  "notify": {
    "channel": "checkin", "title": "Nasılsın?", "body": "Ayşe soruyor",
    "tag": "checkin:c-41", "link": "/checkins/c-41?family=f-1", "sound": "default",
    "face": { "name": "Ayşe", "colorIndex": 2, "photoUrl": null },
    "actions": [
      { "id": "ok", "label": "İyiyim", "kind": "server", "token": "tok-ok-41" },
      { "id": "help", "label": "Yardım lazım", "kind": "server", "token": "tok-help-41" }
    ]
  },
  "data": { "checkinId": "c-41", "level": 1, "okToken": "tok-ok-41", "helpToken": "tok-help-41" }
}
```

`timer.due`, the wearer's own safety timer, counts down `graceSec`. `people` are the members who are told when nobody answers. An action other than `ok` becomes the second button. At zero the wrist has a rest, but the alert stays for up to 12 hours or until `/alert/end`: "İyiyim" and "15 dakika daha" still count and call off the alarm.

```json
{
  "v": 1, "id": "e-106", "type": "timer.due", "familyId": "f-1", "memberId": null,
  "at": "2026-12-30T22:30:00Z", "expiresAt": "2027-01-01T22:30:00Z", "priority": "critical",
  "notify": {
    "channel": "safety", "title": "Süre doldu", "body": "“İyiyim” demezsen Mehmet ve Ayşe haber alacak.",
    "tag": "timer:t-5", "link": "/timers/t-5?family=f-1", "sound": "urgent", "face": null, "ongoing": true,
    "actions": [
      { "id": "ok", "label": "İyiyim", "kind": "server", "token": "tok-timer-5" },
      { "id": "more", "label": "15 dakika daha", "kind": "server", "token": "tok-more-5" }
    ]
  },
  "data": { "timerId": "t-5", "okToken": "tok-timer-5", "graceSec": 120, "people": ["m-mehmet", "m-ayse"] }
}
```

Everything else that is critical (`checkin.help`, `checkin.unanswered`, `timer.alert` and whatever comes later) rings like an SOS and is a card made of `notify` alone: its words, its face, and those of its `actions` that work on a watch (`server` without `input`, `link`, `dial`). If none of them calls and `data.phone` is there, the watch adds a button to call.

```json
{
  "v": 1, "id": "e-107", "type": "checkin.unanswered", "familyId": "f-1", "memberId": "m-can",
  "at": "2026-12-30T09:35:00Z", "expiresAt": "2026-12-30T21:35:00Z", "priority": "critical",
  "notify": {
    "channel": "checkin", "title": "Can hâlâ yanıt vermiyor", "body": "“İyi misin?” sorusuna 20 dakikadır yanıt yok.",
    "tag": "checkin:c-42", "link": "/checkins/c-42?family=f-1", "sound": "urgent",
    "face": { "name": "Can", "colorIndex": 6, "photoUrl": null },
    "actions": [
      { "id": "call", "label": "Ara", "kind": "dial", "phone": "+905550000004" },
      { "id": "settle", "label": "Konuştum, iyi", "kind": "server", "token": "tok-settle-42" }
    ]
  },
  "data": { "checkinId": "c-42", "memberId": "m-can" }
}
```

### `/alert/end`

The alert with this `notify.tag` is over: answered on the phone, stopped by the sender, or withdrawn. The phone also sends it when something that is not forwarded, such as `timer.over` or `checkin.over`, replaces or removes its own notification with that tag.

```json
{ "tag": "siren:12" }
```

## Silent SOS

- The watch sends `/sos/start` with `kind: "silent"` and shows, says and vibrates nothing, not even when it cannot reach the phone.
- While `mySos.kind` is `silent` the watch raises no `/alert` at all. A siren on the wrist would give the person away.
- Nothing on the watch tells that a silent SOS is out, not even to the wearer. To see how far it got and to end it, they open Fambrella on the phone and tap "Sessiz SOS" there.
- `sos.end` for the wearer's own silent SOS is forwarded like any other. The watch shows nothing and is an ordinary watch again.
- During the wearer's own silent SOS and for three minutes after it, `/summary` is what it would be without it, except for `mySos`: a stopped protection stays `paused`, with a family as old as it was, and a question that comes meanwhile is missing.
- The entry of somebody else with a silent SOS stays in `members` as it was before: state, place and times. Only `sos` names it, with `kind: "silent"`, so that nobody is offered a call. The watch must not use that for anything else that can be seen at a glance: no other order in the family, the tile or the complication, no red, no new time, and no update of tile or complication because of it.
