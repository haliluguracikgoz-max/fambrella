import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import 'events.dart';
import 'guards.dart';
import 'link.dart';
import 'session.dart';

/// The native core. See `docs/NATIVE.md`.
class FbCore {
  FbCore._();

  static final FbCore instance = FbCore._();

  static const _methods = MethodChannel('online.fambrella/core');
  static const _stream = EventChannel('online.fambrella/core/events');

  /// Everything the native side says, as one stream of small JSON objects.
  late final Stream<Map<String, dynamic>> _messages = _stream
      .receiveBroadcastStream()
      .map((e) => jsonDecode(e as String) as Map<String, dynamic>)
      .asBroadcastStream();

  /// Hands over the session. Call it after signing in and at every start of
  /// the app; with an unchanged session it does nothing.
  Future<void> configure(DeviceSession session) =>
      _methods.invokeMethod<void>('configure', session.toMap());

  /// The language of notifications, widgets and alerts.
  Future<void> setLanguage(String lang) =>
      _methods.invokeMethod<void>('setLanguage', lang);

  /// Signs this phone out natively: stops everything and deletes credentials
  /// and cached data.
  Future<void> clear() => _methods.invokeMethod<void>('clear');

  /// The server ended this phone while the app was closed, and the native side
  /// has cleared itself. Asked at the start, true until [configure].
  Future<bool> signedOutElsewhere() async =>
      await _methods.invokeMethod<bool>('signedOutElsewhere') ?? false;

  /// Stops the protection until [resume]: no connection, no location, and no
  /// siren rings. Reminders of medicines keep ringing. The family sees it.
  /// An SOS interrupts this until it is over.
  Future<void> pause() => _methods.invokeMethod<void>('pause');

  /// Starts the protection again.
  Future<void> resume() => _methods.invokeMethod<void>('resume');

  /// Whether the protection is stopped, as whoever looks at the screen may see
  /// it: false while an SOS runs, but a silent one changes nothing here. Starts
  /// with the present state.
  Stream<bool> get paused => _withCurrent(
    'paused',
    (m) => m['paused'] == true,
    () async => {'paused': await _methods.invokeMethod<bool>('paused')},
    (m) => m['paused'] == true,
  );

  /// How far the server's clock is ahead of the one on this phone, negative when
  /// it is behind. Reminders ring by the server's clock, also without internet
  /// and after a restart, so a page that counts down has to add this. Starts
  /// with what is known, zero before the first answer of a server.
  Stream<Duration> get clockAhead => _withCurrent(
    'clockAhead',
    (m) => Duration(milliseconds: m['ms'] as int),
    () async => {'ms': await _methods.invokeMethod<int>('clockAhead') ?? 0},
    (m) => Duration(milliseconds: m['ms'] as int),
  );

  /// The permanent connection. Starts with the present state.
  Stream<LinkState> get link => _withCurrent(
    'linkState',
    (m) => LinkState.fromJson(m['state'] as Map<String, dynamic>),
    () async => _object(await _methods.invokeMethod<String>('linkState')),
    LinkState.fromJson,
  );

  /// The diary of connections, drops and restarts, newest first.
  Future<List<LinkDiaryEntry>> linkDiary() async {
    final text = await _methods.invokeMethod<String>('linkDiary');
    return [
      for (final e in jsonDecode(text ?? '[]') as List<dynamic>)
        LinkDiaryEntry.fromJson(e as Map<String, dynamic>),
    ];
  }

  /// The last configuration from the server, or null before the first one.
  Future<Map<String, dynamic>?> config() async =>
      _object(await _methods.invokeMethod<String>('config'));

  /// Every new configuration. Starts with the last one if there is one.
  Stream<Map<String, dynamic>> get configs => _withCurrent(
    'config',
    (m) => m['config'] as Map<String, dynamic>,
    config,
    (m) => m,
  );

  /// Sends a sign of life and fetches the configuration if it changed.
  Future<void> syncNow() => _methods.invokeMethod<void>('syncNow');

  /// What happens while the app is open.
  Stream<FbEvent> get events =>
      _messages.map(parseEvent).where((e) => e != null).cast<FbEvent>();

  /// The link that opened the app, once; null afterwards and when the app was
  /// opened normally.
  Future<String?> takeLaunchLink() =>
      _methods.invokeMethod<String>('takeLaunchLink');

  /// Removes a notification, for example because its content was read here.
  Future<void> cancelNotification(String tag) =>
      _methods.invokeMethod<void>('cancelNotification', tag);

  /// Reminds again after some minutes, for the button "Remind me in 10 min".
  /// [id] is that of the reminder in the configuration.
  Future<void> snoozeReminder(String id, {int minutes = 10}) => _methods
      .invokeMethod<void>('snoozeReminder', {'id': id, 'minutes': minutes});

  /// Ends a reminder for good, because it was answered in the app. Also ends
  /// every planned one with the same tag, and removes its notification. Works
  /// without internet, when no new configuration can come.
  Future<void> reminderDone(String idOrTag) =>
      _methods.invokeMethod<void>('reminderDone', idOrTag);

  /// The page the app shows now, on every change of route. While the app is
  /// visible, news about the same page come only as [EnvelopeReceived] and not
  /// as a notification, except emergencies; what already lies there goes away.
  Future<void> setOpenLink(String? link) =>
      _methods.invokeMethod<void>('setOpenLink', link);

  /// Whether the open page stays unreadable in the list of recent apps, for
  /// example who gets a silent SOS. Say false when it is left; the last word
  /// counts. Before Android 13 this also stops screenshots of the page.
  Future<void> keepPrivate(bool on) =>
      _methods.invokeMethod<void>('keepPrivate', on);

  /// Whether the screen stays on while the open page is visible, for example
  /// that of a running safety timer or SOS. Say false when it is left; the last
  /// word counts. Costs battery, so only where somebody really looks.
  Future<void> keepScreenOn(bool on) =>
      _methods.invokeMethod<void>('keepScreenOn', on);

  /// What Android allows us to do right now.
  Future<Map<Guard, GuardState>> protection() async => parseProtection(
    _object(await _methods.invokeMethod<String>('protection')),
  );

  /// What [fix] will do for this guard, to explain it before.
  Future<GuardStep> nextStep(Guard guard) async =>
      GuardStep.values.asNameMap()[await _methods.invokeMethod<String>(
        'nextStep',
        guard.name,
      )] ??
      GuardStep.settings;

  /// Shows the permission dialog or the exact settings screen. Completes when
  /// the person is back.
  Future<void> fix(Guard guard) =>
      _methods.invokeMethod<void>('fix', guard.name);

  /// Shows Android's page with everything this app may do, for what is not a
  /// [Guard], such as the microphone. Completes when the person is back.
  Future<void> openAppSettings() =>
      _methods.invokeMethod<void>('openAppSettings');

  /// What Android calls the choice "all the time" for the position, so that our
  /// own text can name exactly that one before [fix] asks for
  /// [Guard.backgroundLocation]. Null before Android 11, where a dialog asks.
  Future<String?> backgroundLocationLabel() =>
      _methods.invokeMethod<String>('backgroundLocationLabel');

  /// The person is using the app right now.
  Future<void> reportActivity() =>
      _methods.invokeMethod<void>('reportActivity');

  static Map<String, dynamic>? _object(String? text) =>
      text == null ? null : jsonDecode(text) as Map<String, dynamic>;

  /// Reads one message of the event channel, or null when it is not an event.
  @visibleForTesting
  static FbEvent? parseEvent(Map<String, dynamic> m) => switch (m['kind']) {
    'envelope' => EnvelopeReceived(m['envelope'] as Map<String, dynamic>),
    'link' => LinkOpened(m['link'] as String),
    'protection' => ProtectionChanged(
      parseProtection(m['protection'] as Map<String, dynamic>?),
    ),
    'revoked' => const SessionRevoked(),
    _ => null,
  };

  /// Reads the state of the guards; unknown names are skipped.
  @visibleForTesting
  static Map<Guard, GuardState> parseProtection(Map<String, dynamic>? json) => {
    for (final guard in Guard.values)
      guard: ?GuardState.values.asNameMap()[json?[guard.name]],
  };

  /// A stream that first gives the present value and then every change. It
  /// listens before it asks, so nothing falls in between.
  Stream<T> _withCurrent<T extends Object>(
    String kind,
    T Function(Map<String, dynamic>) change,
    Future<Map<String, dynamic>?> Function() current,
    T Function(Map<String, dynamic>) parse,
  ) {
    late final StreamController<T> out;
    StreamSubscription<Map<String, dynamic>>? sub;
    var changed = false;
    out = StreamController<T>(
      onListen: () async {
        sub = _messages.where((m) => m['kind'] == kind).listen((m) {
          changed = true;
          out.add(change(m));
        }, onError: out.addError);
        try {
          final now = await current();
          if (now != null && !changed && !out.isClosed) out.add(parse(now));
        } on Object catch (e, s) {
          if (!out.isClosed) out.addError(e, s);
        }
      },
      onCancel: () => sub?.cancel(),
    );
    return out.stream;
  }
}
