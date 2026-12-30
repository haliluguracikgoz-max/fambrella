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
  Future<void> configure(DeviceSession session); // {apiBase, deviceId, deviceToken, lang, firebase: {projectId, appId, apiKey, senderId}?}
  Future<void> setLanguage(String lang);
  Future<void> clear();                          // sign-out: stop everything, delete credentials and cached data
  Future<Map<String, dynamic>?> config();        // last DeviceConfig
  Stream<Map<String, dynamic>> get configs;
  Future<void> syncNow();                        // sign of life, then fetch the configuration if it changed
  Stream<FbEvent> get events;                    // envelope received, notification tapped, protection changed
  Future<String?> takeLaunchLink();              // the link that opened the app, once
  Future<void> cancelNotification(String tag);
  Future<Map<Guard, GuardState>> protection();   // GuardState: ok, missing, unavailable
  Future<void> fix(Guard guard);                 // permission dialog, or the exact settings screen
  Future<void> reportActivity();                 // the person is using the app
}
enum Guard { notifications, location, backgroundLocation, exactAlarm, fullScreen, silentOverride, battery, motion, sms }
```

For the other plugins, in Kotlin:

```kotlin
interface FbCoreApi {
    val session: StateFlow<DeviceSession?>
    val config: StateFlow<DeviceConfig?>
    val http: DeviceHttp                      // suspend get/post, JSON, 10 s timeout, never throws raw
    val queue: OutboundQueue                  // survives restarts; enqueue(path, body, key, expiresAt), retries with back-off, order kept per key
    val envelopes: SharedFlow<Envelope>
    fun handle(types: Set<String>, handler: EnvelopeHandler)   // replaces the default notification for these types
    val notifier: Notifier                    // channels, show(notify), cancel(tag), service notification
    val reminders: Reminders
    fun openIntent(link: String): PendingIntent
    fun localized(context: Context): Context
    suspend fun fetchConfig(): DeviceConfig?
    fun keepLive(reason: String, on: Boolean) // holds the device WebSocket open
}
val fbCore: FbCoreApi                         // FbCore.get(context)
```

It owns: encrypted credentials (Keystore), the FCM service started from the given options without a `google-services.json`, the device WebSocket, duplicate protection by envelope id, notification channels and buttons (`server`, `link`, `dial`), exact alarms for `reminders` (again after boot, clock and time-zone changes), receipts, guards, a 15-minute sign of life through WorkManager when the location service is not running.

## fb_location

```dart
class FbLocation {
  static final FbLocation instance;
  Future<void> refresh();                       // apply the current configuration now
  Future<LocPoint?> current({Duration timeout}); // one fresh position for the screens
  Stream<TrackingState> get state;              // off, still, moving, live, paused(reason)
}
```

Foreground service of type `location`, started only when `tracking.enabled`. Modes *still*, *moving*, *live* follow `DeviceConfig`, activity recognition and significant motion. Registers `geofences`. Collects battery, ringer, unlocks, steps and movement for the sign of life and `/device/activity`. Sends the last word on power-off and at low battery. Contains the crash detector (only while driving). Falls back to the platform `LocationManager` when Google services are missing. Its notification says that location is shared and with how many people.

## fb_alert

```dart
class FbAlert {
  static final FbAlert instance;
  Future<String> startSos({required SosKind kind, String? note}); // returns the id at once, works offline
  Future<void> endSos(String id, {required bool mistake});
  Stream<SosProgress?> get sos;                 // sending, sent, sms(sent, failed), seen, coming, ended
  Future<void> testSiren({Duration length});    // so the person can hear that it works
  Future<void> stopSound();
  Future<String> emergencyNumber();             // by the country the phone is in, 112 by default
  Future<void> dialEmergency();
  Future<void> startCrashCountdown({bool drill});
}
```

Siren and SOS sound on the alarm stream at full volume with the earlier volume restored afterwards, above silent mode and Do Not Disturb, with vibration; full-screen activity over the lock screen; quick-settings tiles for SOS and İyiyim; app shortcuts; SMS fallback after `sos.serverTimeoutMs`; the crash countdown; the health card on the lock screen from `healthCard`.

## fb_widget

`Future<void> refresh()`. Widgets built from `DeviceConfig.summary`: a small SOS and a wide family widget with İyiyim and SOS, light and dark, resizable, with the age of the data.

## fb_wear

`Future<WatchState> state()` (no watch, app missing on the watch, connected). A `WearableListenerService` answers the watch as described in `docs/api/device.md` and forwards alerts.

## Trying things on the emulator

`adb emu geo fix`, `adb emu sensor set acceleration`, `adb shell dumpsys battery set level 12`, `adb shell cmd connectivity airplane-mode enable`, `adb shell cmd notification set_dnd priority`, `adb shell am force-stop`, `adb reboot`. The app on the emulator reaches the local server at `http://10.0.2.2:8787`.
