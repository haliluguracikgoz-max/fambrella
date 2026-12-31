# Fambrella for Wear OS

The watch side of Fambrella: Kotlin, Compose for Wear OS (Material 3), a tile and a complication. It talks only to the phone app of the same person, over the Wear Data Layer. Everything both sides say is in [PROTOCOL.md](PROTOCOL.md).

## Build

A Gradle project of its own, next to the Flutter app. On this PC, from the root of the repository:

```bash
source tool/env.sh
cd wear && bash ../tool/heavy.sh gradle ./gradlew assembleDebug testDebugUnitTest
```

- Application id and signing key are those of the phone app. The Data Layer keeps differently signed apps apart without an error, so a watch that hears nothing usually has the wrong key. Release builds read the phone app's `key.properties`, or the file named by `FAMBRELLA_KEY_PROPERTIES`.
- Phone and watch share one store listing. The version codes of the watch start at 500 000 001 so that the two never meet.

## How it is built

| Folder | What is in it |
|---|---|
| `watchlink/` | `WatchLink.kt`: names and shapes of all messages. The phone side copies this file as it is |
| `wear/core/` | The app without Android: `WatchState`, the events, and a `Reducer` that turns one state into the next and says what to do. All timing rules live here and are tested here |
| `wear/phone/` | The Data Layer: sending, receiving, photos |
| `wear/platform/` | Storage, vibration, notifications, the foreground service of an SOS, alarms |
| `wear/text/` | Words for states, in the language chosen on the phone |
| `wear/ui/`, `wear/tile/`, `wear/watchface/` | What is seen |

`WatchCore` runs the reducer and carries out what it asks for. Screens never talk to the phone themselves.

There is no Firebase in here. The three class names with `com.google.firebase` in a debug build are exceptions out of Google Play services, which the Data Layer needs; release builds drop them.

## Rules that are easy to break

- **An SOS is on disk before it is sent** and is repeated until the phone answers `ok: true`, for 24 hours. The app never says "sent" before that.
- **"Yardım lazım" must not get lost either.** Without an answer from the phone it becomes an SOS, with an id that phone and server derive in the same way.
- **A silent SOS leaves no trace**: no sound, no vibration, no notification, no message and no hidden sign, not even when it fails. While it runs the watch raises no alert at all. It is followed and ended on the phone. Think of it with every new notice.
- **Nobody is told to call** somebody whose SOS is silent, in no place. `WatchState.hiding` names them.
- **Off is not signed out.** When the licence is over the phone sends `off: true` and nothing about the family. `WatchState.family` is null then, so nothing can go on saying "Herkes iyi". The SOS stays the first button and alarms of others still arrive. With `alarms: false` an SOS would reach nobody: the emergency number stands in every place of an SOS, and two fingers say so as well instead of pretending.
- **`touchedAt` is only for a finger.** To the family a touch is a sign of life. What the watch does by itself (`Refresh`, `MarkSeen`) never carries one.
- **The tile sends nothing.** The system does not promise to name a tap only once. Every button opens the app with a key that only our tile knows (`Tap`); the page sends it once, shows what became of it and closes.
- **With a sentence of the phone only that sentence is shown.** It may say "sent later", so no umbrella opens and nothing says "told" (`Notice.told`, `Alert.note`).
- **At a glance nobody calls in secret.** Tile and watch face never show a silent SOS and are not drawn anew in the second in which one begins or ends. On the page it is a quiet row.
- **"Güvende" is said by the person, never by the watch.** An SOS that is merely gone from the family's data becomes "SOS bitti", with a button to call.
- **Only a watch with a screen lock ends an SOS.** On any other the button leads to the phone.
- **Alerts are notifications of the highest importance.** Google Play allows no full-screen ones on watches, and from Android 14 on no app may light the screen of a sleeping watch. So the wrist shakes until somebody looks, and the raised arm shows the notification. While the app is open it shows the alert itself, but never under a finger that is already on the glass.
- **An alert with `quiet: true` never shows on the watch**, not even as a line in the list, because the danger may stand next to the wearer. A card from before goes without a word. The phone says it, once it is unlocked.
- **The same event has the same words on phone and watch.** `TextsTest` compares them with the texts of `packages/fb_alert`.
- **Vibration is played round by round** (`Buzzer`). One long pattern would end with the system's own shake for the notification.
- The service that holds an SOS until the phone has it is a `shortService`: the system ends it after about three minutes. From then on alarms carry on.
- `res/raw/keep.xml` keeps the capabilities in release builds. Without it phone and watch never meet.
- The ground is black, not the ink of the phone app: Google Play requires it for watch apps (WO-V13).
- A tile cannot be held, only tapped, and is touched by accident. Its SOS button therefore opens the page where the button is held, and says nothing of two seconds.
- The tile must keep its `resourcesVersion`: without one, older watches show it without pictures.
- The crown and its long press belong to the system.

## Silent SOS without looking

- **Two fingers** resting on the glass for 2 seconds, anywhere in the app.
- **A side button** held for 2 seconds while the app is open, on watches that leave one to apps.
- With the button's double press set to Fambrella in the watch's settings, the whole way is: press twice, two fingers, two seconds.

## Without a phone

Debug builds contain a pretended phone. Open "Fake phone" on the watch, or:

```bash
adb shell am broadcast -a online.fambrella.wear.FAKE \
  -n online.fambrella.app/online.fambrella.wear.fake.FakeOrder \
  --es scene siren --es lang de --el after 5000
```

`scene` is one of:

- the family: `fine`, `trouble`, `paused`, `my_pause`, `question`, `wondering`, `alone`, `member_off`
- the licence: `off`, `closed` (and an SOS would reach nobody)
- alerts: `sos`, `crash`, `silent_sos`, `silent_near`, `safe`, `expired`, `ended`, `help`, `unanswered`, `timer_over`, `siren`, `checkin`, `checkin_note`, `checkin_loud`, `checkin_auto`, `timer`
- the phone: `old`, `away`, `away_new`, `nothing`, `no_app`, `signed_out`, `offline` (takes everything and sends it later), `mute`, `refusing`, and `real` for the Data Layer itself

`lang` is one of the seven languages, `after` the milliseconds until an alert arrives.

## Pictures of every screen

```bash
./gradlew testDebugUnitTest -Pshots --tests '*PageShots*' --tests '*TileShots*'
./gradlew testDebugUnitTest -Pshots -Ponly='^home' --tests '*PageShots*'
```

They end up in `app/build/shots/<screen>-<part>/<language>-<glass>.png`: all seven languages on a small round watch, Turkish, German and Arabic on a large round and a square one, and the longest languages with large text. The run fails when a text is cut off or breaks in the middle of a word.

## Texts

`res/values/strings.xml` (English) explains every text and how much room it has. A test checks that all seven languages have the same texts, plural forms and placeholders, and that no line can break between a "not" and its verb.

## Fonts and icons

Figtree and IBM Plex Sans Arabic (OFL), Phosphor icons (MIT). The licences are in `licenses/`.
