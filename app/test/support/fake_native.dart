import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/modules/my_photo.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The phone of a test or picture. Everything works until somebody says otherwise.
class FakePhone {
  /// What the person takes or picks when the app asks for a photo.
  Uint8List? photo;

  final core = FakeCore();
  final location = FakeLocation();
  final alert = FakeAlert();
  final widget = FakeWidget();
  final wear = FakeWear();

  List<Override> get overrides => [
    fbCoreProvider.overrideWithValue(core),
    fbLocationProvider.overrideWithValue(location),
    fbAlertProvider.overrideWithValue(alert),
    fbWidgetProvider.overrideWithValue(widget),
    fbWearProvider.overrideWithValue(wear),
    photoSourceProvider.overrideWithValue(({required camera}) async => photo),
  ];
}

/// A plugin may get new methods. Then only the test that uses them has to change.
mixin _Unknown {
  @override
  dynamic noSuchMethod(Invocation invocation) => throw UnimplementedError(
    'Teach $runtimeType the method ${invocation.memberName}',
  );
}

/// Gives the present value first and then every change, like the real plugins.
class _Current<T> {
  _Current(this.value);

  T value;
  final _changes = StreamController<T>.broadcast();

  void set(T next) {
    value = next;
    _changes.add(next);
  }

  Stream<T> get stream => Stream<T>.multi((out) {
    out.add(value);
    final sub = _changes.stream.listen(out.add);
    out.onCancel = sub.cancel;
  });
}

/// A phone where everything works, until a test or a picture says otherwise.
class FakeCore with _Unknown implements FbCore {
  FakeCore({Map<Guard, GuardState>? guards, LinkState? link})
    : guards = {
        for (final guard in Guard.values) guard: GuardState.ok,
        ...?guards,
      },
      _link = _Current(link ?? LinkState(connected: true, since: clock.now()));

  final Map<Guard, GuardState> guards;
  final _Current<LinkState> _link;
  final _paused = _Current(false);
  final _clockAhead = _Current(Duration.zero);
  final _events = StreamController<FbEvent>.broadcast();
  final _configs = StreamController<Map<String, dynamic>>.broadcast();

  DeviceSession? session;
  String? language;
  String? launchLink;

  /// The server has ended this phone, and the native side has cleared itself.
  bool isEndedElsewhere = false;
  Map<String, dynamic>? lastConfig;
  List<LinkDiaryEntry> diary = [];

  /// Names of the calls so far, newest last.
  final calls = <String>[];

  void setLink(LinkState state) => _link.set(state);

  /// What the native side knows of the server's clock. See also `TestApp.phoneIsOffBy`.
  void setClockAhead(Duration by) => _clockAhead.set(by);
  void emit(FbEvent event) => _events.add(event);

  /// A phone on which nobody has allowed [missing] so far.
  void lacks(Iterable<Guard> missing) {
    for (final guard in missing) {
      guards[guard] = GuardState.missing;
    }
  }

  /// The person says no to Android's question.
  Set<Guard> refuses = {};

  void setGuard(Guard guard, GuardState state) {
    guards[guard] = state;
    emit(ProtectionChanged({...guards}));
  }

  @override
  Future<void> configure(DeviceSession session) async {
    calls.add('configure');
    this.session = session;
    isEndedElsewhere = false;
    language = session.lang;
  }

  @override
  Stream<LinkState> get link => _link.stream;

  @override
  Stream<Duration> get clockAhead => _clockAhead.stream;

  @override
  Future<List<LinkDiaryEntry>> linkDiary() async => diary;

  @override
  Future<void> setLanguage(String lang) async {
    calls.add('setLanguage $lang');
    language = lang;
  }

  /// What happens while the phone still clears itself, which may take a while.
  Future<void> Function()? whileClearing;

  @override
  Future<void> clear() async {
    calls.add('clear');
    await whileClearing?.call();
    session = null;
  }

  @override
  Future<bool> signedOutElsewhere() async => isEndedElsewhere;

  @override
  Future<Map<String, dynamic>?> config() async => lastConfig;

  @override
  Stream<Map<String, dynamic>> get configs => _configs.stream;

  @override
  Future<void> syncNow() async => calls.add('syncNow');

  @override
  Stream<FbEvent> get events => _events.stream;

  @override
  Future<String?> takeLaunchLink() async {
    final link = launchLink;
    launchLink = null;
    return link;
  }

  @override
  Future<void> cancelNotification(String tag) async =>
      calls.add('cancelNotification $tag');

  /// The page the app shows, as far as the phone knows.
  String? openLink;

  @override
  Future<void> setOpenLink(String? link) async => openLink = link;

  /// The open page stays out of the list of recent apps.
  bool isPrivate = false;

  @override
  Future<void> keepPrivate(bool on) async => isPrivate = on;

  /// The screen stays on while the open page is visible.
  bool isScreenKeptOn = false;

  @override
  Future<void> keepScreenOn(bool on) async => isScreenKeptOn = on;

  @override
  Future<void> snoozeReminder(String id, {int minutes = 10}) async =>
      calls.add('snoozeReminder $id $minutes');

  @override
  Future<void> reminderDone(String idOrTag) async =>
      calls.add('reminderDone $idOrTag');

  @override
  Future<Map<Guard, GuardState>> protection() async => {...guards};

  /// Where [fix] leads, when it is not a dialog.
  final steps = <Guard, GuardStep>{};

  @override
  Future<GuardStep> nextStep(Guard guard) async =>
      guards[guard] == GuardState.missing
      ? steps[guard] ?? GuardStep.dialog
      : GuardStep.none;

  @override
  Future<void> fix(Guard guard) async {
    calls.add('fix ${guard.name}');
    if (!refuses.contains(guard)) setGuard(guard, GuardState.ok);
  }

  @override
  Future<void> openAppSettings() async => calls.add('openAppSettings');

  @override
  Future<void> reportActivity() async => calls.add('reportActivity');

  @override
  Future<void> pause() async {
    calls.add('pause');
    _paused.set(true);
  }

  @override
  Future<void> resume() async {
    calls.add('resume');
    _paused.set(false);
  }

  @override
  Stream<bool> get paused => _paused.stream;

  @override
  Future<String?> backgroundLocationLabel() async =>
      language == 'en' ? 'Allow all the time' : 'Her zaman izin ver';
}

class FakeLocation with _Unknown implements FbLocation {
  FakeLocation({
    this.position,
    TrackingState state = const TrackingState(TrackingMode.still),
  }) : _state = _Current(state);

  LocPoint? position;
  final _Current<TrackingState> _state;

  void setState(TrackingState state) => _state.set(state);

  @override
  Future<void> refresh() async {}

  @override
  Future<LocPoint?> current({
    Duration timeout = const Duration(seconds: 10),
  }) async => position;

  @override
  Stream<TrackingState> get state => _state.stream;
}

class FakeAlert with _Unknown implements FbAlert {
  final _sos = _Current<SosProgress?>(null);
  final calls = <String>[];
  int _count = 0;

  /// What becomes of the question for the phone's own lock.
  OwnerCheck owner = OwnerCheck.ok;

  void setSos(SosProgress? progress) => _sos.set(progress);

  /// Whether the phone keeps the cards of others away, as far as the app has said so.
  bool? isHelpInFront;

  @override
  Future<void> sosPage({required bool isOpen}) async => isHelpInFront = isOpen;

  @override
  Future<String> startSos({required SosKind kind, String? note}) async {
    calls.add('startSos ${kind.name}');
    final id = 'sos-${++_count}';
    _sos.set(
      SosProgress(
        id: id,
        kind: kind,
        stage: SosStage.sending,
        startedAt: clock.now(),
      ),
    );
    return id;
  }

  @override
  Future<void> endSos(String id, {required bool mistake}) async {
    calls.add('endSos $id ${mistake ? 'mistake' : 'safe'}');
    // The phone shows for a moment that it is over, and then nothing.
    if (_sos.value case final now? when now.id == id) {
      _sos.set(SosProgress(id: id, kind: now.kind, stage: SosStage.ended));
    }
  }

  @override
  Future<OwnerCheck> confirmOwner() async {
    calls.add('confirmOwner');
    return owner;
  }

  @override
  Stream<SosProgress?> get sos => _sos.stream;

  @override
  Future<void> testSiren({
    Duration length = const Duration(seconds: 3),
  }) async => calls.add('testSiren');

  @override
  Future<void> stopSound() async => calls.add('stopSound');

  @override
  Future<String> emergencyNumber() async => '112';

  @override
  Future<void> dialEmergency() async => calls.add('dialEmergency');

  @override
  Future<void> startCrashCountdown({bool drill = false}) async =>
      calls.add('startCrashCountdown${drill ? ' drill' : ''}');
}

class FakeWidget with _Unknown implements FbWidget {
  int refreshed = 0;

  @override
  Future<void> refresh() async => refreshed++;
}

class FakeWear with _Unknown implements FbWear {
  FakeWear([this.watch = WatchState.none]);

  WatchState watch;

  @override
  Future<WatchState> state() async => watch;
}
