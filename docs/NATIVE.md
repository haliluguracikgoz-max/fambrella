# Native plugins

Five local Flutter plugins under `packages/`. Each has the same Dart interface on every platform; Android is Kotlin now, iOS gets Swift files later. Everything that must work while the app is closed lives here, starts without Flutter, and talks to the server with the device token (`docs/api/device.md`).

- `minSdk` 26, `targetSdk` and `compileSdk` 36, Kotlin with coroutines, kotlinx.serialization, OkHttp. Package root `online.fambrella`.
- Each plugin has its own manifest with its own permissions, services and receivers. The app's manifest stays almost empty.
- Each plugin starts itself through `androidx.startup` (its `Initializer` depends on the one of `fb_core`), so it is ready after boot, after a push and after an update, without the Flutter engine.
- Native texts are in seven languages in `res/values*/strings.xml`. Always read them through `FbCore.localized(context)`, which applies the language chosen in the app.
- Pure logic (state machines, crash maths, queue rules) sits in classes without Android types and has JVM unit tests.

## fb_core

```dart
class FbCore {
  static final FbCore instance;
  Future<void> configure(DeviceSession session); // {apiBase, deviceId, deviceToken, lang}
  Stream<LinkState> get link;                    // connected since, or not and why; for "Koruma durumu" and the offline banner
  Future<void> setLanguage(String lang);
  Future<void> clear();                          // sign-out by the person: stop everything, delete credentials and cached data
  Future<Map<String, dynamic>?> config();        // last DeviceConfig
  Stream<Map<String, dynamic>> get configs;
  Future<void> syncNow();                        // sign of life, then fetch the configuration if it changed
  Stream<FbEvent> get events;                    // envelope received, notification tapped, protection changed, signed out from elsewhere
  Future<bool> signedOutElsewhere();             // the server ended this device while the app was closed; asked at the start, true until configure()
  Future<String?> takeLaunchLink();              // the link that opened the app, once
  Future<void> cancelNotification(String tag);
  Future<Map<Guard, GuardState>> protection();   // GuardState: ok, missing, unavailable
  Future<void> fix(Guard guard);                 // permission dialog, or the exact settings screen
  Future<void> openAppSettings();                // the page with everything the app may do, for what is not a guard
  Future<void> reportActivity();                 // the person has done something through a screen reader; touches and keys are noticed natively
}
enum Guard { notifications, location, backgroundLocation, exactAlarm, fullScreen, silentOverride, battery, sms, unused }
```

When our own server ends the device token (`device.md`, "Signed out from elsewhere"), the core clears itself. The app hears it as an event or asks `signedOutElsewhere()` at its start, and then deletes its own local data too and shows sign-in with the reason. A missing session alone is no such sign: when the user session is still good, the app registers the phone again.

`unused`: Android puts an app to sleep that is not opened for months and takes its permissions away, which would silence the phone of somebody who never opens it. Checked with `PackageManagerCompat.getUnusedAppRestrictionsStatus`, fixed with `IntentCompat.createManageUnusedAppRestrictionsIntent`. Required, like `battery`. `fullScreen` is checked with `canUseFullScreenIntent()`; without it every button of the card is in the heads-up notification as well. `silentOverride` is missing also while the phone is in total silence or in a Do Not Disturb that mutes alarms; `ringer` says `total_silence` for both.

For the other plugins, in Kotlin. This is the idea; the binding interface with its documentation is `FbCoreApi.kt` in `packages/fb_core`, which offers more (`live`, `awaitReady()`, `now()`, `act()`, `sendOk()`, `receipt()`, `faces`, `guards`, `device`, `ports`, `onClear`):

```kotlin
interface FbCoreApi {
    val session: StateFlow<DeviceSession?>
    val config: StateFlow<DeviceConfig?>
    val http: DeviceHttp                      // suspend get/post, JSON, 10 s timeout, never throws raw
    val queue: OutboundQueue                  // survives restarts; enqueue(path, body, key, expiresAt), retries with back-off, order kept per key; uses the link when it is open, HTTP otherwise
    val link: StateFlow<LinkState>            // the permanent connection
    val service: ServiceHost                  // the one foreground service; other plugins attach their work to it
    val storage: DeviceStorage                // small encrypted files, readable before the first unlock
    val envelopes: SharedFlow<Envelope>
    fun handle(types: Set<String>, handler: EnvelopeHandler)   // replaces the default notification for these types
    val notifier: Notifier                    // channels, show(notify), cancel(tag), service notification
    val reminders: Reminders
    fun openIntent(link: String): PendingIntent
    fun localized(context: Context): Context
    suspend fun fetchConfig(): DeviceConfig?
}
interface ServiceHost {
    fun attach(worker: ServiceWorker)         // from the plugin's Initializer
}
interface ServiceWorker {
    val id: String
    val wanted: StateFlow<Boolean>            // should it run now, usually derived from the configuration
    val serviceTypes: Int                     // for example FOREGROUND_SERVICE_TYPE_LOCATION, added while it runs
    val status: StateFlow<String?>            // its line in the ongoing notification
    suspend fun run()                         // runs until cancelled
}
val fbCore: FbCoreApi                         // FbCore.get(context)
```

The three guard states go to the server as they are (`ok`, `missing`, `unavailable`): a tablet without SMS is not a fault. A button of kind `snooze` is `reminders.snooze` and never leaves the phone.

It owns: encrypted credentials (Keystore), **the one foreground service of the app and the link to the server** (below), duplicate protection by envelope id, notification channels and buttons (`server`, `link`, `dial`), exact alarms for `reminders` (again after boot, clock and time-zone changes), receipts, guards.

### The service and the link

There is no push service of anybody else: if the link is down, a siren does not ring. Keeping it up is the most important job of this plugin. The protocol is in `docs/api/device.md` "The link".

- One foreground service, `START_STICKY`, for as long as somebody is signed in. Its own type is `specialUse` with a plain explanation (`PROPERTY_SPECIAL_USE_FGS_SUBTYPE`); while `fb_location` runs it adds `location`. It always starts as `specialUse` alone and adds `location` only when the background permission is granted or a screen of the app is visible, otherwise Android throws, also after a restart. Google may refuse `specialUse`, so the build switch `FB_SPECIAL_USE=false` must give a phone that still works: the service under `location` alone while the position is shared, otherwise a fetch over HTTP every 15 minutes. One quiet ongoing notification for everything, made of the workers' status lines.
- It needs the exemption from battery optimization: with it, the network and wake locks work in Doze and the service may be started from the background. Android names safety apps for families as an accepted reason. `Guard.battery` is therefore *required*, not a recommendation.
- It is started again by: sign-in, boot, update, time and time-zone changes, an exact alarm every 15 minutes that also works in Doze, a periodic WorkManager job as a second net, and every event that wakes any plugin (geofence, reminder, widget, tile). When Android refuses to start it, the envelopes are fetched once over HTTP instead.
- It reconnects on network changes (`NetworkCallback`), screen on, unlock, charger, movement, and when the watchdog alarm finds the server silent.
- A wake lock is taken when a frame arrives and released as soon as it is handled; after a ping that is the pong, well under 2 seconds, and never longer than 10 (12 should somebody forget to let go). The whole core shares one lock, because each call to Android waits while it shows notifications: with a lock per envelope an SOS among sixty others was confirmed after seconds (6.9 and 7.9 s on a virtual phone, debug build), now after 9 to 88 ms (six rounds, release build). Only the first one waits for Android; holding on and letting go happen on the side. A critical envelope also overtakes every frame that nobody has looked at yet, and is written to the disk first. Google lowers the visibility of apps that hold partial wake locks for 2 hours a day, and 30 seconds after each ping would already be more. The diary counts the seconds.
- **One time for all.** Reminders ring by the clock of the server (`ServerClock`), also without internet and after a restart, however wrong the clock of the phone is. `clockAhead` tells the app by how much, so that a page counts down to the moment at which the phone rings.
- **No dose twice.** Whoever is asked again about a tablet they took may take a second one, so a reminder of a dose rather stays silent; whoever hears of missed doses is the net below it. After an answer on this phone it is over, whatever an older plan says. When a new plan names fewer medicines for the same time, the notification that lies there changes its words without a sound. After a restart a dose that was due more than two minutes ago waits one minute for what the server knows (another phone may have answered it), then it rings, also without internet. A dose that was put off never rings when the next one of the same medicine is due. "Taken" on the widget or the watch ends the reminder with `nextDose.tag` at once, also without internet. Only an answer that is taken back or refused brings it back (`snooze` after `done`).
- Exact alarms use `SCHEDULE_EXACT_ALARM`, never `USE_EXACT_ALARM`. Measure on the emulator how late the watchdog alarm comes in Doze with the battery exemption, and choose the limits after that. Without the exemption Android lets an app that sleeps have only 7 such alarms an hour. So a dose, the end of a safety timer and a question use `setAlarmClock()`, which is not counted, never the watchdog, because it shows Android's alarm sign. `setAlarmClock()` needs the permission for exact alarms or the exemption as well: with neither, a reminder is planned a little early and may come late.
- **Ended in Android's list of active apps:** the whole app goes without a word, alarms and jobs still fire. When `ApplicationExitInfo` says `REASON_USER_REQUESTED`, nothing starts again silently: the envelopes are fetched once over HTTP, and one quiet notification asks "Koruma durduruldu. Yeniden açılsın mı?". A siren or an SOS that comes with such a fetch still rings. A loud SOS from this phone starts the protection again for good. A silent one only for as long as it runs, because the widgets would change with it.
- **Ended or killed during an SOS:** then the list of active apps ends nothing, because whoever holds the phone may be the one the person is afraid of. The next process goes on with the SOS and asks nothing. What it shows first comes from what was kept (`Rest`, `LockScreen`, the last `Look`), never from a default, so the lock screen is not readable for a moment either; what an SOS changes there is written to the disk at once. `KilledTest` holds this, and the step `lockscreen` reads in Android's record of events who could read each single posting. After such an end only an alarm starts the process again. So during an SOS one is always set 90 seconds ahead (`Slot.Sos`) and moved on every 45; it is due only when nobody moves it any more. Seen on the virtual phone, with the protection stopped and a silent SOS running: killed twice (connected again after 2.6 and 6.0 s) and ended in the list once (after 23 s, by an alarm of the connection that happened to be due earlier); all 16 postings were `SECRET`, and the SOS went on.
- Since Android 14 the ongoing notification can be swiped away while the phone is unlocked. It is posted again when what it says changes, not at once.
- **On the lock screen** everybody can read the ongoing notification: it says that the location is shared and with how many people, never a name. So the line of a worker (`status`) must not contain one either. Its channel has the importance DEFAULT without a sound, because lock screens leave out quiet notifications. Not there for people with the health card on the lock screen, see below under Android 16. A silent SOS changes nothing there. If the notification was not there before it, because the protection was stopped, it is `VISIBILITY_SECRET` from its first moment and stays so until the person has opened the app after the SOS.
- **What an onlooker can still see of a silent SOS.** Not everything can be hidden, and nobody may promise that it is.
  - With the protection running: Android's own location sign in the status bar, and in the pulled-down status bar the sign that the phone is set to vibrate, if it was loud before. Both come with the SOS and go when it ends. The permanent notification stays the same one with the same words, on the lock screen too, and no icon of ours is added.
  - With the protection stopped: both of these, and one more umbrella in the status bar, because Android lets no service run without a notification. Pulled down it says "Koruma kapalı", as the app and the widget do, and has no button. On the lock screen it does not appear.
  - When somebody stops the protection during it: everything looks stopped at once, but this umbrella and the location sign stay until the SOS is over, and go then. On any other day they go with the stop.
- **On the home screen and the wrist** somebody else can always be looking. `Discretion.of(core).look()` gives the widgets and the watch what may stand there. During a silent SOS and for three minutes after it that is what would stand there without it, also after a restart.
  - One's own: a stopped protection goes on looking stopped, and what is known of the family stays as old as it was. Stopped or started meanwhile, it looks so at once. A question that comes meanwhile waits. The red button stays, also where `alarms` is false.
  - Somebody else's: whoever may know of it suddenly gets a place, a time and a battery that this person does not share otherwise. Their entry stays as it was, in the same order.
  - Only this is held back. An alarm that is not silent shows at once, whoever it belongs to, also on a phone whose protection is stopped. And nothing is made up: when the memory is missing, cannot be read or is older than the 12 hours an SOS can last, there is what the server says, only without the word SOS.
  - **Times go on; none stands still and none jumps.** "45 dakikadır" goes on counting. Whose phone was heard before is still heard: from the fourth minute on their "son görülme" is the real one again, because a time that does nothing but grow for an hour is noticed sooner than an "az önce" that everybody sees there every day. For somebody who was paused, hidden or out of reach it only grows, as it always does for them. Once they have left their place it stands there no longer, and where they go is not said.
  - When the three minutes are over nothing is drawn because of that. The picture changes with the next one that is due anyway: a time that goes on, something new from the server, or the screen that is switched on.
  - The memory lies in the sealed files of the core, outside of every backup, under names that say nothing, and is gone after signing out, also when that happens during an own SOS. The log has no word about it.
- A channel can pass Do Not Disturb only if the access was granted before the channel was created. After the person grants it, the card and the alarm channel are created again under a new id.
- **Stopping.** `pause()` stops the service, the link, location and the watchdogs until `resume()`, survives restarts and is told to the server (`POST /device/pause`, over HTTP before the service ends). Local reminders keep ringing. The app asks `confirmOwner()` before it calls `pause()`. An SOS interrupts the pause without telling the server, and when it is over the phone is paused again. There are two answers for that time: `core.paused` is what a plugin works by, false during every SOS. `core.looksPaused` is what app, widgets, watch and notification show. A silent SOS changes nothing in it, and only a stop, a start or a sign-out by the person does, at once; the app gets this one as `FbCore.paused`. A paused phone is never woken by our own alarms, jobs or receivers, except for its reminders and once a day to fetch the next ones.
- **Off.** When the licence of the person has ended, the phone is off. Only the server decides that, with two fields of `/device/config`, and never the phone alone, without a connection or after a 402 `licence_required`: that only makes the core fetch the configuration, once a minute at most. A field that is missing or unreadable means that everything works.
  - `off: true`: the server sends no watchers, places, sensors, reminders and no summary any more, so all of that stops by itself. The link, the service and the signs of life stay, and SOS and sirens work as before. The permanent notification says "Fambrella bu telefonda kapalı" and opens `/licence`. What was running keeps the phone on: `off` only comes when no safety timer, trip, question or SOS of the person is open any more, except for a silent SOS.
  - `alarms: false`, only together with `off`: not even alarms work (`LICENCE_ALARMS=closed`). The core then stands still as in a pause, so `core.paused` is true, but the server is not told. It looks again when the app comes to the front, every 10 seconds while somebody looks at it, once a day, and when the phone is unlocked while the process still lives. After a purchase the app calls `syncNow()`, then nobody has to wait at all. An own SOS is never ended by it.
  - Every plugin reads both from `core.config`, and there is no other flow. **None of them may look as if somebody watched over the person while `off` is true.** `fb_location`: nothing to do beyond following `tracking.enabled`, `geofences`, `inactivity` and `crash`, and it must let go of every sensor and geofence when they go. `fb_alert`: no "İyiyim" on the shortcut, the button and the tile. With `alarms: false` an SOS starts nothing: `SosActivity` calls `core.fetchConfig()` first, because somebody may just have paid on another phone, and otherwise shows the emergency number and the way to `/licence`. `fb_widget` and `fb_wear`: "Fambrella kapalı" with the way to `/licence`, never old faces and places, and SOS stays for as long as `alarms` is true.
- **Signing out during an own SOS.** `clear()` forgets the family at once, but keeps the token, the link and the position until the SOS is over and the server has let the phone go. During that time `core.leaving` is true, and `core.isSignedIn` is false. The permanent notification says "Çıkış yapıldı", for a loud SOS and a silent one alike. Whoever asks whether somebody is signed in uses `core.isSignedIn`, not `core.session`.
- Everything the native side needs is kept in device-protected storage (`fbCore.storage`), sealed with a Keystore key, so that a phone that restarted at night can be reached by a siren or an SOS and reminds of medicine before it is unlocked for the first time. Before the first unlock the core starts our plugins itself, because Android does not; every service, receiver, tile and activity that has to work then is marked `directBootAware` in its plugin's own manifest, and nothing there touches WorkManager or ordinary preferences.
- Phones of makers that close apps on their own (Xiaomi, Huawei, Honor, Oppo, Vivo, Samsung) get their exact settings page and a check afterwards.
- It keeps a small diary of connections, drops and restarts (times and reasons only) that "Koruma durumu" can show and a tester can read.

### Notifications and alarms

- Everything goes through `core.notifier`, also what a plugin builds itself, because Android has three rules that can silence an alarm. It plays one sound a second for each app and drops the others, also that of a siren 100 ms behind a chat message. It refuses the 51st notification of an app. And since Android 16 it puts whatever has no group into a bundle, where an SOS is one line without buttons.
- So an alarm goes first, then a question, then a message. The core listens whether its alarm is really played, rings again when it is not, and tells the server `ringing` or `failed` after that and not after what Android promises. When the list is nearly full, old news make room, never an emergency. Every notification stands in a group with a heading; `core.notifier.post` sees to that, and a plugin must not set a group.
- Android drops changes beyond about five a second without a word, and gives everything a life of three days. So the core looks 1.5 seconds later whether Android has what it was given, and shows it again when it does not, four more times at most. The ongoing notification is looked after in the same way. It carries a stamp for that, and goes for good when the service ends, also when a change came in that very moment. A heading never ends by itself, because it would take what lies below it along.
- **What is quiet never leaves the phone.** On a watch without our app Android shows every notification by itself, and the wrist vibrates and lights up, whatever is silent on the phone. A bridge tag stops that only where our app is installed. So during a silent SOS on this phone, for `quiet: true` and for `sound: none` the core sets `setLocalOnly(true)`, also on the heading above it. A plugin that shows something quiet itself does the same.
- **Whoever is out of a family has none of its cards any more**, not even on the lock screen: when a family is missing in a new configuration, the core takes away everything that is about it, and a siren stops. Only somebody who still needs help (`sos.start`) stays, because the server goes on telling about that SOS and its end. Every notification from an envelope knows its family, by `familyId` or by `?family=` in its link; a plugin that builds one without an envelope has to clear up by itself.
- **An emergency never waits for ordinary work.** Android needs a while for every call about notifications, on a slow phone half a second, and after a night without internet a hundred of them come at once. They are done one after the other, and an emergency overtakes them. The same goes for the disk, where every envelope is written down before it is confirmed; what waits there is written together. Taking in envelopes, sending, and the handlers of critical envelopes have threads of their own. All other handlers may block without harm to an alarm, and yet they should not: use `withContext(Dispatchers.IO)`.

### Build switches

Google Play forbids code that is only switched off by a server, so what may have to go is left out when building. Each is one `--dart-define`, read by Dart as a constant and by Gradle from the same definition (`dart-defines` project property), so that manifest, resources and screens always agree. All are `true` by default.

- `FB_HEALTH`: medicines, health card, mood with their screens, tiles, channels and texts. Without it the lock-screen card shows only name and emergency contacts.
- `FB_SEND_SMS`: the `SEND_SMS` permission. Without it the person opens the finished message in the SMS app and sends it there.
- `FB_SPECIAL_USE`: see above.
- `FB_BILLING`: the subscription. Without it there is no purchase screen, no billing permission and no word about money anywhere, and the app never closes, whatever the server says about the licence. For tests; the build for the store has it. `RC_KEY`, the public key of RevenueCat, comes the same way and is never in the repository; a release does not build with a key of the Test Store (`test_…`).

Without `FB_HEALTH` the role *caregiver* is called "Yardımcı" (helper).

Never in any manifest: `CAMERA`, `READ_SMS`, `RECEIVE_SMS`, `READ_CONTACTS`, `READ_MEDIA_*`, `QUERY_ALL_PACKAGES`, `AD_ID`, `USE_EXACT_ALARM`, `ACTIVITY_RECOGNITION`, no `isMonitoringTool`, and nothing of the Amazon store that `purchases_flutter` brings along. Contacts and photos come from the system's pickers. `android.hardware.telephony` is `required="false"`. The merged release manifest is checked by a test.

### Rules for the other plugins

- Nothing is read from disk when the process starts: call `awaitReady()` before treating a missing session as "signed out", and never block in an initializer.
- No service of your own. Attach a `ServiceWorker`; in every receiver of your own call `core.service.wake("why")` first.
- An envelope handler returns true only when the person has been told. False, an exception or more than 10 seconds make the core show the plain notification, so that a bug never swallows an emergency.
- Plugins do not depend on each other. They meet in `core.ports.location` and `core.ports.alert`.
- Use `core.now()` for every time that is sent or compared, and `core.storage.context` for a database or preferences of your own.
- Signs of life are sent by the core. Report what the person does with `reportActivity(kind)`.
- **Only what a person did counts as use, never what appeared on the screen.** "İyi misin?" goes out as critical after five minutes, its card opens by itself above the lock screen, and until 30 December the core took that for somebody using the app: the server ended the question with "ok", and nobody was told about a person who may have been lying on the floor. What counts is a touch, a key, a click or an exploring finger of a screen reader, a button, unlocking and movement. What does not count is a screen that opens, a phone that lights up, and the app that lies open below. Every screen that a person uses passes on what arrives there to an `FbPerson`, as `MainActivity` does. Not from `onUserInteraction()`: Android calls that too when another app opens a screen on top (`Activity.performUserLeaving`). Touches on the health card do not count, because that is somebody who has found the phone. The remembered time of the last use is repeated with every sign of life; one that lies more than two minutes ahead was written down while the clock was wrong, so the core forgets it and the server does not count it.
- A screen that comes without the person of the phone, like the card of an alert and the health card, is marked with `WithoutPerson`. Then it neither starts a protection again that the person has ended, nor brings the line back to the lock screen after a silent SOS. Both need a person who opens the app.
- **A receiver for the unlocking (`USER_PRESENT`) is registered as exported.** Android's lock screen sends it, and that is an app of its own; a receiver that is not exported hears only the system itself and our own app. Nothing warns of it: the broadcast just never comes, and a JVM test cannot tell, because it sends the broadcast itself. The same is true of `SIM_STATE_CHANGED`, which comes from the telephone part. Exporting lets nobody else in, because only Android may send these. `app/test/tool/receivers_test.dart` looks for it in all sources. Seen on the virtual phone (Android 16, 30 December) in `dumpsys activity broadcasts`: before the repair Android had three receivers of ours in its list for this broadcast and gave it to none of them, afterwards to all three at each of six unlockings.
- **`USER_PRESENT` alone is no person**, see "What counts as used the phone" below. In `fb_core` it only leads to a look at the service, the connection and the licence.

## fb_location

```dart
class FbLocation {
  static final FbLocation instance;
  Future<void> refresh();                       // apply the current configuration now
  Future<LocPoint?> current({Duration timeout}); // one fresh position for the screens
  Stream<TrackingState> get state;              // off, still, moving, live, paused(reason), and whether only roughly
}
```

A worker of the service in `fb_core` with type `location`, wanted while `tracking.enabled`, while the crash detector is on (then no position leaves the phone) and during an SOS of this phone; it never starts a service of its own. Modes *still*, *moving*, *live* follow `DeviceConfig`, the sensor for significant motion, the speed of the positions and one geofence around the resting place. No step counter and no `ACTIVITY_RECOGNITION`: Google counts both as health data, and they would cost one more question. Registers `geofences`. Collects battery, ringer, unlocks and movement for the sign of life and `/device/activity`. Sends the last word on power-off and at low battery. Contains the crash detector (only while driving). Falls back to the platform `LocationManager` when Google services are missing. Its status line says that location is shared and with how many people, and opens `/sharing`. While a silent SOS runs it stays exactly as it was, whatever pace the server asks for. On a device that is not the main one the server switches `tracking` off, except for an SOS that was started there.

What nobody would expect:

- At rest it asks for nothing: no satellites, no timer. It only listens. The sensor for significant motion, the geofence around the resting place or another Wi-Fi make it look, first with Wi-Fi and masts, and with satellites when that leaves a doubt.
- With "location accuracy" of Google switched off, Google Play services accept geofences and never hear of them again. The plugin sees that Android has no network provider and does not count on them: places then come from the positions alone, and leaving is noticed by the sensor or the lost Wi-Fi.
- A phone at rest sends one position in 15 minutes, on foot one in 45 seconds or 75 metres, in a car one in about 14 seconds. What waits is sent within two minutes, at once at a departure, an arrival and while somebody looks.
- Positions leave the phone in the order in which they were recorded, geofence events and signs of life behind them, because the server reads a way only forwards. The one exception is an SOS of this phone: then the newest goes first.
- The crash detector measures 100 times a second, but only while the phone drives: 500 metres after the first position faster than 10 km/h until the car has stood for some minutes.
- Without a licence (`off`) the plugin lets go of everything by itself, whatever else the configuration says: no positions, no sensors, no geofences, no crash detector, and what was still waiting to be sent is thrown away. An own SOS is the one exception, as long as it runs. After paying, `syncNow()` brings the new configuration and everything starts again without the app being opened a second time.
- After signing out during an own SOS the position goes on until that is over. The family's places, the crash detector and every line about location end at once.
- Android shows its own sign for location while somebody watches live or an SOS runs. No app can hide it, also not during a silent SOS.

### What counts as "used the phone"

The alarm for somebody who is quiet for long rests on this, so the rule is strict: **only what a person did counts, never what appeared on the screen.** A question too many costs somebody who holds the phone one touch. An activity too many means that nobody is told about somebody who lies on the floor.

| Counts, once, for that moment | Does not count |
| --- | --- |
| The lock screen was there and is gone. Android says so (`USER_PRESENT`), and a look at the lock shows it as well | It went away while an alarm clock or a caller rang, or less than a minute after an alert of ours. On a phone without a code, or at home when it trusts its surroundings, also: within a second, or with any sound, because there every app may push it aside |
| The screen stays lit 90 seconds longer than it does by itself, without a lock screen. Whoever has none at all is seen only like this | There is any sound or a call, a screen of ours is in front, the phone is set to stay awake while charging, or its screen never goes dark |
| Steps: the phone was moved, and in the next nine seconds the accelerometer feels a walk (`Gait`) | A car, a bus, a robot that pushes the phone about, picking it up and putting it down |
| Inside the app: a touch, reported by `fb_core` and the app itself | A screen of ours that opened by itself |
| | A phone call, made or answered |

- An unlocked screen that stays lit for hours counts once. It may be a film or a map.
- The charger, a message, the screen coming on and the position never count.
- **Phone calls do not count**, because a phone may answer by itself: a setting, a hearing aid or a car does that, and it is made for people who cannot reach the phone. Android tells no app without a permission who began a call. The sound mode shows that it rang, but with the sound off it goes straight from "normal" to "in call" (measured), so a call that was made cannot be told apart either. Whoever makes one has unlocked the phone before, and that counts.
- **Somebody who shuffles, limps or walks with a frame may never be seen walking.** In the invented walks of `GaitTest` an even step is seen nearly always and a limping one in two of three tries, and there is a try at most every four minutes. The help text should tell such a person to unlock the phone once a morning and once in the afternoon, and not to walk with it.
- Nobody can tell **who** does it. A phone that somebody else took along or uses looks used.
- `USER_PRESENT` comes from the lock screen, which is an app of its own. A receiver with `RECEIVER_NOT_EXPORTED` never hears it, without any error. The same goes for whatever the telephone or Bluetooth sends. Such a receiver must be exported, and that is safe only for broadcasts that Android protects, as it does this one.
- **On a phone without a lock screen Android sends `USER_PRESENT` every time the screen lights up**, also for a message or for our own alert. So it means a person only when a lock screen was there before.

### What was measured about location

One day in thirty minutes on the virtual phone, release build of the harness, 30 December 2026: home, a walk to the baker, by car to the office, a stay, by car back home, eight minutes of it without internet (`prove.mjs day`).

| | |
| --- | --- |
| Positions sent | 43 in 21 calls, 4 geofence events, 2 signs of life |
| Leaving noticed after | 11 s on foot (16 m), 25 and 20 s by car |
| Standing at the goal noticed after | 84 to 90 s |
| Geofences of Google | 6 to 40 s after the edge |
| Without internet | nothing lost; 13 positions arrived 4 s after it came back, in order |
| Beside the truth | half of them 4 to 8 m, at most 15 m |
| Processor, the whole harness | 3 s in 30 minutes; our own wake locks 2 s; one alarm that wakes the phone |

- The same positions through the real server: both stays 3 and 5 m beside the truth, ways of 2452 and 2446 m (really 2457 and 2456), the line at most 32 m beside the road. The history shows a walk and the drive after it as one way by car.
- **How late the family hears of an arrival by car: 160 seconds after the edge of the place.** The phone knows after 90; the rest is the patience of the server with somebody who only parks.
- Google Play services put ten wake-ups in thirty minutes on our account (`NetworkLocationActivityDetection`). They belong to its geofences on a phone without a chip for that, as the virtual one is. Look for them on a real phone.
- A whole day is only simulated (`MovementTest` and its made-up phones, two ways of 25 minutes, Wi-Fi at home and at work): 204 positions, 57 requests, 66 minutes of satellites, the motion sensor wakes the phone 177 times. **Without any Wi-Fi it does so 732 times**, because nothing else tells that somebody only walks about at home.

Without a licence and signed out, debug build, the same evening (`prove.mjs off signout`):

| | |
| --- | --- |
| The licence ends (`off`) | positions, sensors and geofences are let go after 2 to 5 s; a drive of a minute sends nothing |
| An own SOS without a licence | first position after 1 s, none after it is over |
| The licence is paid | a position after 0 to 2 s, Google watches the places again |
| Signed out during an own SOS, loud or silent | first position after 2 to 4 s, then at least one every 6 s, none after it is over |
| What a silent one shows then | "Signed out", nothing else of ours; in the status bar stand Android's own location sign and the one for vibrate, because `fb_alert` turns the ringer down |

Restarted with a PIN and never opened, and then in deep sleep (`prove.mjs reboot doze`). The deep sleep was switched on by command, and a lost Wi-Fi told the virtual phone that it leaves, because it has no motion sensor:

| | Before the PIN is typed | In deep sleep |
| --- | --- | --- |
| A siren, an SOS of somebody else | shown in less than a second | shown in less than a second, and it goes on sleeping |
| Nobody can reach it for | 44 s: Android starts in 35, the line stands 9 s later, and a siren sent meanwhile is shown 1 s after that | |
| First position after the start | 11 s, from Android itself | |
| Somebody drives away | noticed after 35 s | noticed after 34 s |
| An own silent SOS | first position after 4 s | |
| Counts as "used the phone" | nothing, until the PIN is typed; that counts | |
| Google's geofences | **none**, because Google Play services do not work then. Arrivals and departures come only from moving positions, and nothing of ours can change that. 24 s after the PIN they are watched again | they tell it as always |

A phone that may not look, lying in the dark (`prove.mjs access sos`). Each time somebody then drove 450 metres with it, and it claimed no place and no crossing:

| | The server knows after | The phone says |
| --- | --- | --- |
| Location switched off | less than a second | "Bu telefonda konum kapalı" |
| Switched on again | less than a second, a position after 29 s | |
| Allowed only while the app is open | 3 s, Android ends the process for it | "Konumun yalnızca uygulama açıkken paylaşılıyor"; with the app open there are positions |
| Allowed only roughly | 3 s | "Yaklaşık konumun 3 kişiyle paylaşılıyor", a position said to be 2000 m wide (no drive here) |
| Not allowed at all | 6 s | "Konum izni yok, nerede olduğunu kimse göremiyor" |
| Allowed again | 2 s, a good position after 33 s, once the app was opened | |
| Allowed again, and nobody opens the app (`givenback`) | 235 s, a position 3 s later. Android tells no app about it, so the phone looks whenever the server is heard, every 4 minutes on Wi-Fi | "Konumun 3 kişiyle paylaşılıyor" |

A silent SOS on a phone whose position nobody may see: first position after 4 s, then one every 5 s, none after it is over, and not one word of ours changes. In the status bar the same two signs appear, for location and for vibrate.

A battery at 14 % reaches the server after 1 s and is not told again at 13 %. With Android's battery saver on, somebody who walks away is noticed after 75 s, 105 metres from home (`prove.mjs battery saver`). Somebody who switches the phone off is told to the server after 1 s (`goodbye`).

On a phone without any lock screen the light alone is nobody. Somebody who goes on touching another app is a person after 121 s (`nolock`). Played steps count as somebody who walks with the phone and as a sign of the person (`carried`); what a real pocket feels like nobody knows yet.

At rest on the table for five minutes, release build of the harness, and then the same without a licence, so that only `fb_core` works (`prove.mjs idle`):

| | With location | Only the core |
| --- | --- | --- |
| Heard from and sent to the server | one ping | one ping |
| Phone kept awake by us | 0.07 s | 0.02 s |
| Processor | 0.10 s | 0.04 s |
| Satellites | one look of 7 s, "still here" | none |

The virtual phone looks with satellites because it has no positions from Wi-Fi and masts. Nothing here can be turned into per cent of a real battery.

With Google Play services switched off (`nogoogle`) Android itself has to do: a drive is noticed after 28 to 35 s, then a position every 15 to 19 s, and standing at the goal after 78 s. The places are told by those positions only.

A drive that ends with a blow, played on the virtual accelerometer (`crash`): the detector is ready as soon as the drive is noticed, asks 23 s after the blow, and when nobody answers for 30 s the family is called 53 and 54 s after it (two tries), with a position every 5 s from then on. This shows that the way from the sensor to the family works. It says nothing about how a real crash feels to a phone.

### Not proven yet: what only a real phone can show about location

`node packages/fb_location/tool/prove.mjs` proves a day on the virtual phone. That phone has no sensor for significant motion, no positions from Wi-Fi and masts, a processor that never sleeps, and nobody ever drove with it. So nobody can say yet how soon a real phone notices that it leaves, what a day costs, or how often the crash detector is wrong.

You need two phones in the same family, with the app signed in to the test server, and a computer with `adb`. `adb logcat -d -v time -s fb_location` afterwards shows every decision ("moves", "rests", "still here"), never a position.

**1. Leaving and coming back, one hour, each phone** (first Samsung, Xiaomi, Oppo, Huawei; one of them without Google Play services)

1. Lay the phone on a table at home for 20 minutes, then put it in a pocket and walk 500 metres. The second phone sees it on its way before it is 150 metres away, two minutes at the latest.
2. Sit down somewhere for ten minutes: the map says that it stands there after one to two minutes.
3. Walk home. The arrival is announced within two minutes after the door.
4. The same by car. On its way out it is seen before the second corner, 30 seconds after the start.
5. Walk about at home for 20 minutes with the phone in a pocket: the map never shows it anywhere else, and the log has no "moves".
6. Repeat step 1 with "location accuracy" switched off, and with the battery saver of the maker on.

**2. What a day costs, two days, each phone**

1. Charge to 100 %, `adb shell dumpsys batterystats --reset`, pull out the cable. Use the phone as always, once with location sharing and once paused.
2. In the evening `adb shell dumpsys batterystats online.fambrella.app > day.txt` and the percentage in the settings of the battery. At rest less than 3 % may be ours, and there are fewer than 10 wake-ups an hour. A phone with a power monitor (Pixel 6 or later, Android Studio, *Power Profiler*) shows more in an hour than that in two days.

**3. Makers that end services, one night and one morning, each phone** (first Xiaomi, Oppo, Huawei or Honor, Vivo, Samsung)

1. Put the phone on a table in the evening, not on the charger, with nothing changed in its settings but what *Koruma durumu* has asked for. Wipe the app off the list of recent apps.
2. In the morning do not unlock it. Put it in a pocket and leave the house. The second phone sees it on its way within two minutes. If it only does after the phone was unlocked, the maker has ended the service.
3. `adb shell dumpsys activity exit-info online.fambrella.app` says when and why, and the diary in *Koruma durumu* has a `gap` at that time. Note the version of the maker's system: the next one may do it differently.
4. Do it again with "autostart" or "no restrictions" switched on. Whatever helps belongs into the help page for that maker.

**4. Where satellites do not reach, one hour, each phone**

1. Ride through a tunnel that takes more than a minute (in Istanbul the Eurasia Tunnel or Marmaray). The way may have a gap there, but no point beside the road, no stay in the tunnel, and no second departure behind it.
2. Leave the car in an underground car park for twenty minutes and drive out again. The arrival is announced from outside the car park at the latest, and the departure within two minutes of the street.
3. Spend an hour in a shopping centre. The map shows one stay. `adb shell dumpsys location` afterwards: satellites were asked for at most three minutes in that hour.
4. Take a ferry. It is a ride, and the crash detector stays quiet at the pier.

**5. Steps, one hour, each phone, inactivity switched on for its owner**

`Gait` has only ever seen invented walks and rides. The log says "somebody walks with it" or "moved, but nobody walks with it", at most every four minutes, after steps every ten.

1. Walk through the flat for ten minutes with the phone in a trouser pocket, then in a handbag, then in the hand. At least every second line has to say that somebody walks. The same with an old person who takes small steps, and with a walking frame.
2. Ride in a car, a bus and a metro for half an hour each, with the phone on the seat, in a holder and in the pocket of somebody who sits. Not one line may say it.
3. Lay the phone on a washing machine that spins, and on the floor in front of a robot that cleans. Not one line may say it.

**6. Crash detection, before anybody is promised anything**

1. Two weeks of ordinary rides by at least five people, with the phone in a holder, a pocket, a bag, on the seat: bus, car, ferry, bicycle, cobbles, speed bumps. Any alarm is a false one. Note the place of the phone and what happened.
2. Drop the phone in a standing and, as a passenger, in a driving car: on the floor, on the seat, against the door. No alarm.
3. Nobody can test a real crash. What the detector knows about those comes from published measurements and a made-up set of rides (`CrashDetectorTest`, `SituationsTest`). A share of detected crashes must not be stated anywhere.

## fb_alert

```dart
class FbAlert {
  static final FbAlert instance;
  Future<String> startSos({required SosKind kind, String? note}); // returns the id at once, works offline
  Future<void> endSos(String id, {required bool mistake});
  Stream<SosProgress?> get sos;                 // sending, sent, sms(sent, failed), seen, coming, ended
  Future<void> sosPage({required bool isOpen}); // the app shows its own SOS button to hold, or no longer does
  Future<void> testSiren({Duration length});    // so the person can hear that it works
  Future<void> stopSound();
  Future<String> emergencyNumber();             // by the country the phone is in, 112 by default
  Future<void> dialEmergency();
  Future<void> startCrashCountdown({bool drill});
  Future<OwnerCheck> confirmOwner();            // asks for the phone's own lock: ok, cancelled, noLock; before an SOS is ended, before the page of the silent SOS and before the protection is stopped
}
```

Siren and SOS sound on the alarm stream at full volume with the earlier volume restored afterwards, above silent mode and Do Not Disturb, with vibration; full-screen activity over the lock screen; quick-settings tiles for SOS, silent SOS and İyiyim; app shortcuts; SMS after `sos.serverTimeoutMs` without an answer from the server, and as `docs/api/device.md` "When the phone sends SMS" says; the crash countdown; the health card on the lock screen from `healthCard`.

It also shows every other envelope with `priority: 'critical'`, for example "Yardım lazım" or the alert of a safety timer: same sound, a full-screen card made of `notify` with its title, text, face and buttons. A `silent` SOS from somebody else has no phone number and no call button.

While a silent SOS runs on this phone, everything that makes a sound or shows itself is held back, also reminders, and the ringer is set to silent (to vibrate or volume 0 where Android does not allow more) and put back afterwards. Its SMS go to `sos.silentSmsRecipients`, never to `sos.smsRecipients`.

**The way to the own SOS is never covered.** Whoever needs help themselves in the moment when somebody else calls must get to the button. `OwnWay.kt` knows about it:

| | Alerts of others | "Kaza mı oldu?", the own timer, "İyi misin?" |
| --- | --- | --- |
| The page with the button is in front (`SosActivity`, or the page of the app that says so with `sosPage`) | lie in the notifications, no card, nothing comes down from above | come down from above, no card |
| The own loud SOS runs, or the person has gone from that page to the dialler or the SMS app (two minutes at most) | come down from above, no card | the same; while the own SOS runs nobody asks |
| Neither | the card | the card |

- In the first two rows what others send sounds at an eighth of its loudness and does not vibrate, so that a screen reader and the button that is being held are not drowned. It still sounds, and the server hears `ringing`. Afterwards it is as loud as before, and the card opens if nobody has answered.
- A finger on any screen of ours may hold a button for the own SOS (tab, big buttons). So a card waits until it is lifted, a second longer than the button has to be held at most.
- Touching the notification of the other one opens their card all the same.
- **The card of somebody else's SOS and of a siren has the way in its corner** (`SosRing`): a ring with "SOS" that opens the page with the button and starts nothing. On a locked phone the tile is no way to rely on: on the virtual phone (Android 16) quick settings opened above a card in one round and did not in another, and the home button leaves the card where it is. The own questions do not have it, "Yardım lazım" is one of their answers.
- Whoever opens the app while it rings gets the card, but only when it has not been in front yet. Otherwise nobody would get past it to the button in the app.

What nobody would expect:

- In total silence, or in a Do Not Disturb that lets no alarm through, Android neither plays the sound nor fills the screen, and no app can change that. The phone then says `failed` to the server within three seconds, and the alert lies on the lock screen as a notification. If it is heard after all while it still rings, `ringing` follows.
- **`quiet: true` alone changes only what can be noticed from afar**: no sound, no vibration, and a dark screen stays dark. Name, picture, buttons and card are as always, above the lock screen, too, once somebody has lit the screen. Everything on the other devices of somebody who has called for help in silence comes like this: a tablet that says less than usual would give them away.
- **A silent SOS that comes with `quiet: true` and `neutral` says nothing about itself**, because the danger may stand next to this helper, too (within about 200 m). No sound, no vibration, no light, nothing above the lock screen. The notification says the words in `data.neutral` (`title`, `body`; where the title is missing, the name of the app): no name, no face, no buttons, neither in its public version nor in itself, because Android's history of notifications (Settings) shows what it says itself. Every round lies on top anew, silently; it may come down from above only when the phone is unlocked and in use. A touch on it opens a page of its own (`NeutralActivity`) that may not be shown above the lock screen, so Android asks for the lock before it opens it; the page closes as soon as it is no longer in front. Nothing else ever opens it, neither the unlocking nor a siren that is over: what comes by itself (`AlertActivity`) never shows such an alert. A siren that rings meanwhile fills the locked screen as always, but does not say who else waits. Whoever holds the notification down reads the name of its channel, "Acil uyarılar". When only such helpers are left and nobody has looked after 3 and after 10 minutes, the server sends it again with `notify.sound: default`: the same words, but in the channel for messages, so it sounds as any message does on that phone, and no more. And the phone in danger writes no SMS to anybody the last `sos.reach` names in `quiet`, as long as the SOS is silent: an SMS rings and says the name.
- Whatever is quiet never leaves the phone: a silent SOS on the phones of those who are told, every envelope with `quiet: true`, and what was held back during a silent SOS on this phone. A watch with our app gets it from us. A watch without it would show the notification of Android, and buzz and light up next to whoever is the danger.
- When the part of Android that shows notifications starts anew at that very moment, it forgets our alert, and the phone rings without a card, with a dark screen or with an empty lock screen. While it rings and the card has not come, we show it again, at most five times. Seen on the virtual phone right after a restart.
- The sound comes out of the loudspeaker at full volume also when headphones are connected, and quietly out of the headphones. During a call it is only a quiet tone in the call, with vibration: a siren next to the ear can do harm. When the call is over it rings as an alarm.
- Neither the volume keys nor the power key end a siren or the countdown after a crash, only an answer does. Every other alert is silenced by the volume keys, and that is no answer.
- Where `SEND_SMS` is missing or not granted, the finished message opens in the SMS app, for one person after the other: one message to several people becomes an MMS there, and that needs internet. **What happens there nobody can tell us, so an opened message never counts as sent** (until 31 December it did: whoever went back without pressing send read "SMS gitti" and had no way to it any more). The title stays "SMS hazır", the server gets no `smsSentTo`, the button offers the next person and then everybody again, also after coming back by way of the app, and after "Güvendeyim" each of them can be told by hand. In airplane mode nothing is offered, because nothing can leave.
- Somebody who has pressed "Force stop" in the settings of Android gets no siren until they open the app again. Android then starts nothing of an app, and no app can change that.
- Android 16 (seen on 36.1) writes out only one thing on the lock screen: the most important of those that are new. Everything that has been seen is an icon in the pill below. So the notification of the health card is posted anew, without a sound, when the screen goes dark: only for people who have switched the card on, every time, and at once when a page of ours has lain above the lock screen (until 31 December it was once after every unlocking: whoever lit up the phone a second time, or had read the card, found only an icon), never while an alert of ours (SOS, siren, "Nasılsın?", safety) lies there. During an own silent SOS it goes on like this: an icon where the card lies on any other day would be a trace. Our permanent notification changes its words while the phone lies there locked, with every loss of the network, and would push the card into the pill each time: a phone that was found without a network said "No connection" and nothing of the card (seen on 31 December). So **for people who have switched the health card on, the permanent notification is not on the lock screen at all** (`VISIBILITY_SECRET`); it is in the status bar and in the list as always. The next version of Android may choose differently: look at the step `lockscreen` of `prove.mjs` again then. `HealthNotice.kt`.
- Whoever is off (see "Off") keeps SOS and silent SOS, but not "İyiyim". Where an SOS would reach nobody, the tiles can still be touched: the phone then asks the server first, for at most 2.5 seconds, because somebody may have paid on another phone. If it stays so, the dialler with the emergency number opens, and the page behind it says why.
- The emergency number is that of the network the phone is in, then of the SIM, then of the region of the phone, otherwise 112. The health card speaks the language of that country, because it is for whoever helps.

### Not proven yet: what only a real phone can show

`node packages/fb_alert/tool/prove.mjs` proves on the virtual phone (Android 16) that alerts ring as alarms at full volume above silent mode and Do Not Disturb, fill the locked screen, give the volume back, and that an SOS without internet sends its text messages. That phone has no loudspeaker, no real SIM and no maker who has changed Android. Until somebody has done the following with real phones, nobody says that a siren wakes somebody up or that a text message arrives.

You need a phone with a SIM that may send text messages, a second phone in the same family, and a third with any app that measures loudness. Write down maker, model and version of Android for every line that is not as it should be.

**1. Loud enough, 10 minutes**

1. Put the first phone on silent, its volume of alarms on the lowest step, switch the screen off and lay it face down on a table. Send a siren from the second phone.
2. One metre away the meter shows at least 70 dB, and the siren can be heard in the next room with the door closed. The phone also vibrates.
3. The same with headphones connected by cable, then by Bluetooth: the loudspeaker is as loud as before, in the headphones it is quiet.
4. The same while music plays: the music pauses and goes on after the answer.
5. After "Buradayım" the volume of alarms in the settings of the phone stands where it stood.

**2. In the middle of a call, 5 minutes**

1. Call the first phone from the third, answer, hold it to the ear and send a siren: a quiet tone and vibration, nothing that hurts, and the other side does not hear it. Hang up: now it rings loudly.
2. The same with a call over WhatsApp or another app.

**3. Text messages from a real SIM, 20 minutes**

1. In the app, enter two numbers that get text messages in an SOS. Switch Wi-Fi and mobile data off, not airplane mode. Hold the SOS button and take the time: both messages are there within 20 seconds, in one piece, with name, time, and a link that opens the map at the right place.
2. The page says "SMS gitti". Where the network reports deliveries, `adb logcat -s FbAlert` shows `message Delivered` a moment later. The page makes no difference between the two, because many networks never say it.
3. "Güvendeyim": both get the message that all is well.
4. With two SIMs, set messages to "ask every time" in the settings of the phone and repeat step 1: nothing asks, the messages go out.
5. With a SIM that has no credit or no network, the page does not say "SMS gitti". It keeps the names there with a button to call.
6. Airplane mode on: the page says so. Off: the messages go out within half a minute.
7. Restart the phone in the middle of an SOS and do not unlock it: the messages and the SOS go out all the same. With a SIM that asks for its PIN they can only go out after that.

**4. Every maker, 10 minutes for each phone** (first Samsung, Xiaomi, Oppo, Huawei or Honor, Vivo)

1. A siren on the locked phone fills the screen. Xiaomi, Oppo and Vivo have permissions of their own for that ("show on lock screen", "open windows from the background"). Without them only the notification comes; its buttons must work.
2. "Acil çağrı" on the locked phone opens the dialler for emergencies with the number in it. The virtual phone knows `com.android.phone.EmergencyDialer.DIAL`. If a phone does not, it asks for unlocking and opens the ordinary dialler; write that down.
3. The notification of the health card can be read on the lock screen without unlocking, and it came without a sound and without lighting the screen. Some makers show only its icon there, or nothing before the lock screen is pulled down.
4. The three tiles can be added, and "SOS" and "İyiyim" work on the locked phone.

**5. Older versions of Android, 15 minutes for each phone** (8, 10, 12)

Vibration, position, SIM cards, full screen and the search for the emergency dialler go other ways there than on Android 16. With the phone connected by cable: `node packages/fb_alert/tool/prove.mjs <apk of the harness> setup silent dnd sos killed tile offline tidy`. Every line should say ok.

**6. A watch without our app, 5 minutes**

1. Pair any watch that shows the notifications of the phone, without Fambrella on it, and wear it. Send a silent SOS from the second phone: the first phone shows it without a sound, the watch does nothing at all.
2. Start a silent SOS on the first phone, send it a siren, then end the SOS: the siren lies on the phone, the watch does nothing.
3. Send a siren: this one may buzz on the wrist.

## fb_widget

`Future<void> refresh()`. Widgets built from `DeviceConfig.summary`: a small SOS and a wide family widget with İyiyim and SOS, light and dark, resizable, with the age of the data.

## fb_wear

`Future<WatchState> state()` (no watch, app missing on the watch, connected). A `WearableListenerService` answers the watch as described in `docs/api/device.md` and forwards alerts. `/ask` becomes `POST /device/checkins`.

## Trying things on the emulator

`adb emu geo fix`, `adb emu sensor set acceleration`, `adb shell dumpsys battery set level 12`, `adb shell cmd connectivity airplane-mode enable`, `adb shell cmd notification set_dnd priority`, `adb shell am force-stop`, `adb reboot`. The app on the emulator reaches the local server at `http://10.0.2.2:8787`.

## Not proven yet: a phone whose processor sleeps

The processor of the virtual phone never sleeps, not even in forced Doze: `adb shell dumpsys batterystats` counts as much uptime as real time. What `packages/harness/prove.mjs` proves there is what Android's rules allow. Only a real phone can show the following. Until somebody has done it, nobody says that a siren reaches a phone that has been lying still for hours.

1. A packet from the server, a ping or a siren, wakes a sleeping processor. If not, a siren waits for the alarm that looks after the connection, at most the ping interval and 60 seconds.
2. That alarm and the reminders ring on time on such a phone.
3. A connection on which nothing but the pings happens lives through a night on a mobile network.
4. The battery saver of the maker leaves the app alone.

### Points 1 and 2: two and a quarter hours, one phone, one computer

You need a phone that nobody needs meanwhile and that has no other apps running, a cable, and a computer in the same Wi-Fi with this repository, Flutter and `adb`. The script does the measuring; you only move the phone.

1. On the phone: *Settings, About phone*, tap *Build number* seven times. Then *Developer options, USB debugging* on. Connect the cable and allow the computer. `adb devices` shows one phone.
2. On the computer, switch its own sleep off for three hours and find its address in the Wi-Fi with `ipconfig` (macOS: `ipconfig getifaddr en0`, Linux: `ip addr`), for example 192.168.1.20. When the firewall asks whether Node may be reached, allow it for the private network. The phone's browser must open `http://192.168.1.20:8798` once the script runs.
3. Build and start, with your own address (on Windows in Git Bash):
   ```bash
   (cd packages/harness && flutter build apk --debug)
   APK=packages/harness/build/app/outputs/flutter-apk/app-debug.apk
   SERVER=192.168.1.20:8798 node packages/harness/prove.mjs $APK setup field
   ```
4. When the script asks for it: pull out the cable, switch the screen off, lay the phone on a table and press Enter. Do not touch the table either, movement ends the deep sleep. After 81 minutes the phone rings for a timer, after 90, 99 and 108 for an envelope and two sirens. Leave it alone every time.
5. When it asks again, after about two hours: plug the cable in, unlock the phone and press Enter.
6. Look first at *the processor really slept*. If that line says FAIL, none of the others counts: something kept the phone awake. Try again with the phone further away from everything, or longer: `SLEEP_MIN=180`.
7. Every other line should say ok: envelope and sirens within 5 seconds, the dead line replaced within the ping interval and 90 seconds, the timer at most 5 seconds late.
8. `node packages/harness/prove.mjs $APK tidy` removes the harness. Switch USB debugging off again.

### Points 3 and 4: one night with the app itself

Do this once for each maker, above all Xiaomi, Samsung, Oppo and Huawei, with the app signed in to the test server and a second phone in the same family.

1. *Koruma durumu* shows everything in green. Switch Wi-Fi off, so that only the mobile network is left. Note the battery, do not charge, and leave the phone from evening to morning.
2. In the morning, before anybody touches it, send a siren from the second phone and stop the time until it rings.
3. Note the battery again and open the diary in *Koruma durumu* (`linkDiary()`). Every `dropped` has to be followed by `connected` within two minutes, there is no `gap` and no `alarm`, and the last `connected` names the ping interval that this network allows.

### Twenty minutes with every phone at hand

The virtual phone has shown that these work with plain Android 16. Makers change exactly these places. Cable, computer and address as above, with `SERVER=… node packages/harness/prove.mjs $APK setup <steps>`.

1. `crowd`: an SOS among sixty other envelopes is confirmed within a second, also right after the start of the app. The virtual phone ran on a computer that was busy all the time, so a real one should be faster, and an old one with 2 GB of memory is the one that counts.
2. `lockscreen`, and look at the four pictures: everybody can read the ongoing notification on the locked phone, a silent SOS changes nothing on it, and with the protection stopped a silent SOS shows nothing. Count the small icons at the bottom too: with the protection stopped, the silent SOS must not add one. Samsung and Xiaomi have a lock screen of their own. Then end the app by hand in the maker's own list of running apps during a silent SOS: the phone has to be back within 90 seconds, without a word.
3. A watch without our app, paired with the phone: during a silent SOS nothing at all appears on it, neither messages nor arrivals. On the virtual phone only the mark for it (`LOCAL_ONLY`) was seen, no watch.
4. `settings`: the page with everything the app may do opens. Some makers have replaced it.
5. The slider for alarms at the top and the phone on silent: a siren is really heard, with the ears. The virtual phone only says that a sound is playing.

### What was measured

| Phone, Android, date | Processor awake | Envelope, sirens | Dead line after | Timer late by | Night: longest gap, interval, battery |
|---|---|---|---|---|---|
| none yet | | | | | |
