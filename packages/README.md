# Native plugins

Everything that has to work while the app is closed is in here. `docs/NATIVE.md` is the contract, `docs/api/device.md` the server's side of it. This page shows how the parts fit together and how to try them.

| Folder | What it does |
|---|---|
| `fb_core` | The one foreground service, the connection to the server, the queue for calls that must arrive, notifications, reminders, permissions. The others build on it |
| `fb_location` | Position, places, movement, crash detection |
| `fb_alert` | Siren, SOS, SMS, full-screen cards |
| `fb_widget`, `fb_wear` | Home-screen widgets, the watch |
| `harness` | An app with a button for every native function, a stand-in for the server, and the proofs below |

## How they fit together

1. Android starts the process: for the app, after a restart, for an alarm, or to bring the service back. `androidx.startup` creates `FbCore` and then each plugin. Nothing reads from disk or waits here.
2. Each plugin registers: `handle(types, …)` for the envelopes it takes over, `service.attach(worker)` for work that goes on, `ports.alert` or `ports.location` for what others need from it. Plugins never call each other directly.
3. While somebody is signed in, the core keeps the service and the connection running, and in it every worker whose `wanted` is true.
4. An envelope is written to disk, confirmed, and handed to its handler. If there is none, or if it returns false, throws or needs more than 10 seconds, the core shows the plain notification.
5. What the person presses goes into the queue. It survives restarts, and it goes out over the connection or over HTTP, whichever answers first.
6. Without the service and without a screen Android freezes the process about ten seconds after its last work, timers included. So nothing there may wait longer than a few seconds: use an alarm, a job or the queue.

| | Service and connection | Reminders | What the person presses |
|---|---|---|---|
| Signed in | run | ring | goes out at once |
| Protection stopped, or app ended in Android's list of active apps | rest | ring | goes out over HTTP |
| Off, because the subscription has ended | run, for as long as the server leaves the alarms open | none | goes out at once |
| The same during an SOS | run | ring, silently when the SOS is silent | goes out at once |
| Signed out | rest | none | nothing |

`FbCoreApi.kt` is the whole interface, one line per function. `HarnessInitializer.kt` is the shortest complete plugin.

## Try it

```bash
node packages/harness/mock-server.mjs                       # port 8788; its page http://localhost:8788 sends envelopes and misbehaves on request
cd packages/harness && flutter run                          # then press "configure"
```

Without a screen, both print their answer into `adb logcat -s HARNESS flutter fb_core`:

```bash
adb shell am start -a android.intent.action.VIEW -d fambrella://harness/configure online.fambrella.harness   # also clear, pause, resume, sync, diary, lang/en, fix/battery
adb shell am broadcast -n online.fambrella.harness/.CommandReceiver --es do ok                               # also link, guards, reminders, act, help, sos, sos-end
node packages/harness/mock-server.mjs send siren.start                                                       # "help" lists the rest
```

## Prove it

```bash
node packages/harness/prove.mjs packages/harness/build/app/outputs/flutter-apk/app-debug.apk setup kill doze reboot tidy
node packages/harness/prove.mjs steps                       # all of them
node packages/harness/check-manifest.mjs                    # no permission that Google or we ourselves forbid
```

Every step prints what it has measured, for example how long the phone could not be reached after the app was killed. The proofs have a server of their own on port 8798, so that the app itself, when it is on the same phone, does not answer in their place. `crowd` is for a release build, because a debug build is slower; steps that end the process or read files need a debug build. Run it before every release and after every change to `fb_core`. A new step is one function in `prove.mjs`. Two things to know when you write one:

- The processor of a virtual phone never sleeps, so a timer inside the process hides an alarm that comes late. The steps `watchdog` and `alarms` freeze the process, and an envelope that is not confirmed meanwhile proves that it stands still.
- "None left" proves nothing unless the same check has seen one before. What Android was given (`dumpsys notification`) is not what a person sees: read the screen, look at the picture.

What only a real phone can show is in `docs/NATIVE.md`, "Not proven yet", together with the step `field`.

## When something does not work

`fambrella://harness/diary` shows what the core has written down: when the process started and why the last one ended, connections and drops, workers, late reminders, and how long the phone was kept awake. The app shows the same list on its page "Koruma durumu". It contains times and reasons, never anything about a person.

Builds without some parts (`--dart-define=FB_HEALTH=false`, `FB_SEND_SMS`, `FB_SPECIAL_USE`) are described in `docs/NATIVE.md`, "Build switches".
