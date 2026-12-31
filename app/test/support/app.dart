import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:clock/clock.dart';
import 'package:dio/dio.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fambrella/app/app.dart';
import 'package:fambrella/app/router.dart';
import 'package:fambrella/app/start.dart';
import 'package:fambrella/core/api/api_client.dart';
import 'package:fambrella/core/config.dart';
import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/core/live/live_connection.dart';
import 'package:fambrella/core/media/file_sharing.dart';
import 'package:fambrella/core/media/media_store.dart';
import 'package:fambrella/core/network.dart';
import 'package:fambrella/core/server_clock.dart';
import 'package:fambrella/core/storage/settings_store.dart';
import 'package:fambrella/domain/session/device_info.dart';
import 'package:fambrella/domain/session/session_store.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart' hide find;

import 'fake_native.dart';
import 'fake_server.dart';
import 'family.dart';
import 'fonts.dart';
import 'plain_words.dart' show find;
import 'shots.dart';

export 'package:fambrella/modules/modules.dart';
export 'package:flutter_test/flutter_test.dart' hide expect, find;

export 'checkins.dart';
export 'fake_native.dart';
export 'fake_server.dart';
export 'family.dart';
export 'plain_words.dart' show expect, find, plain;
export 'shots.dart';

/// The whole app with a server and a phone that do as they are told. Change them before
/// [open], or later to see how the app reacts.
class TestApp {
  TestApp({String? me = 'ayse', this.look = Look.tr})
    : _saved = me == null ? null : SavedSession.fromJson(sessionJson(me: me)),
      settings = SettingsStore.memory({
        'app.language': look.language.code,
        if (me != null) ...{
          'user.setup': 'done',
          // Elders are asked once whether they would like the big buttons.
          'user.simple.suggested': 'done',
          // The real button stands on the SOS tab, not the one for practice.
          'user.sosTried': 'yes',
          'user.memberships': jsonEncode(listToJson([membershipJson(me: me)])),
        },
      }) {
    if (me == null || me == 'ayse') return;
    server
      ..answer('GET /me', meJson(me: me))
      ..answer('GET $familyPath', familyJson(me: me))
      ..answer('GET $familyPath/shares', sharesJson(me: me));
  }

  final Look look;
  final server = FakeServer();
  final phone = FakePhone();
  final sharing = FakeSharing();
  final SettingsStore settings;

  /// Replaces parts of the app, for example what other features bring along:
  /// `app.replace.add(featureModulesProvider.overrideWithValue([…]))`. Before [open].
  final replace = <Override>[];
  final SavedSession? _saved;
  final _network = StreamController<bool>.broadcast();
  bool _hasNetwork = true;

  /// The time of the server.
  final _world = clock;

  /// Somebody has set the clock of the phone wrong: positive is fast. The native side finds
  /// it out from the server; say it with `phone.core.setClockAhead(-by)`.
  Duration phoneIsOffBy = Duration.zero;

  late final time = ServerClock(
    phone.core,
    phone: Clock(() => _world.now().add(phoneIsOffBy)),
  );

  late final container = ProviderContainer(overrides: _overrides);

  GoRouter get router => container.read(routerProvider);

  /// The texts on screen: `find.text(app.l10n.moodWeekTitle)`.
  L10n get l10n => FbFormat(look.language).l10n;

  /// Where the app is right now.
  String get path => router.state.uri.path;

  T read<T>(ProviderListenable<T> provider) => container.read(provider);

  /// Switches the internet of the phone off or on.
  // ignore: avoid_positional_boolean_parameters
  void setOnline(bool on) {
    server.isOffline = !on;
    _hasNetwork = on;
    _network.add(on);
  }

  /// Starts the app and goes to [path]. Fails when the app shows something else, for
  /// example because the person may not go there, unless the test says where it [leadsTo].
  Future<void> open(
    WidgetTester tester, {
    String path = Links.home,
    String? leadsTo,
    Widget Function(Widget app)? wrap,
  }) async {
    final platform = tester.platformDispatcher
      ..platformBrightnessTestValue = look.dark
          ? Brightness.dark
          : Brightness.light
      ..textScaleFactorTestValue = look.textScale
      ..alwaysUse24HourFormatTestValue = true
      ..accessibilityFeaturesTestValue = FakeAccessibilityFeatures(
        disableAnimations: look.reduceMotion,
      );
    addTearDown(platform.clearAllTestValues);
    // Words of the test font are twice as wide as ours.
    await tester.runAsync(loadAppFonts);
    unawaited(time.follow());
    const app = FambrellaApp();
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: wrap?.call(app) ?? app,
      ),
    );
    await tester.pump();
    await tester.pump();
    if (path != Links.home) {
      if (Links.isTab(path) || this.path != Links.home) {
        router.go(path);
      } else {
        unawaited(router.push(path));
      }
      await tester.pump();
    }
    if (leadsTo != null) await tester.pumpAndSettle();
    expect(
      this.path,
      leadsTo ?? Uri.parse(path).path,
      reason: 'The app went elsewhere',
    );
  }

  /// Waits for a call to the server. The time of a test stands still unless somebody
  /// pumps, so a bare `await` would wait for ever.
  Future<T> wait<T>(WidgetTester tester, Future<T> call) async {
    var isDone = false;
    unawaited(
      call.then((_) {}, onError: (_) {}).whenComplete(() => isDone = true),
    );
    for (var i = 0; !isDone; i++) {
      if (i == 300) fail('The call never came back');
      await tester.pump(const Duration(milliseconds: 20));
    }
    return call;
  }

  /// Ends everything that still runs. [testApp] and [shotScreen] do it for you.
  Future<void> close(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox());
    container.dispose();
    time.dispose();
    await _network.close();
    // What was asked in the last moment still gets its answer.
    await tester.pump(const Duration(milliseconds: 1));
  }

  /// Closes the app also after a failure, otherwise the next test would find the rest of
  /// this one and fail as well.
  Future<void> _during(
    WidgetTester tester,
    Future<void> Function() body,
  ) async {
    try {
      await withClock(time.clock, body);
    } on Object {
      try {
        await close(tester);
      } on Object {
        // The first failure is the one that matters.
      }
      rethrow;
    }
    await close(tester);
  }

  List<Override> get _overrides => [
    ...appOverrides,
    ...phone.overrides,
    appConfigProvider.overrideWithValue(
      AppConfig(
        apiBase: Uri.parse('https://api.example.com'),
        mapBase: Uri.parse('https://map.example.com'),
        siteBase: Uri.parse('https://www.fambrella.online'),
      ),
    ),
    serverClockProvider.overrideWithValue(time),
    settingsStoreProvider.overrideWithValue(settings),
    savedSessionProvider.overrideWithValue(_saved),
    sessionStoreProvider.overrideWithValue(MemorySessionStore()),
    mediaProvider.overrideWithValue(FakeMedia()),
    fileSharingProvider.overrideWithValue(sharing),
    networkProvider.overrideWith((ref) async* {
      yield _hasNetwork;
      yield* _network.stream;
    }),
    deviceInfoProvider.overrideWith(
      (ref) async => {
        'installId': 'install',
        'kind': 'phone',
        'platform': 'android',
        'model': 'Pixel',
        'osVersion': '16',
        'appVersion': '1.0.0',
        'timezone': 'Europe/Istanbul',
      },
    ),
    apiProvider.overrideWith(
      (ref) => ApiClient(
        base: ref.watch(appConfigProvider).apiBase,
        tokens: ref.watch(tokenSourceProvider),
        language: () => ref.read(languageProvider).code,
        dio: Dio()..httpClientAdapter = server,
      ),
    ),
    liveProvider.overrideWith((ref) {
      final live = LiveConnection(
        url: ref.watch(appConfigProvider).liveUrl,
        token: ({force = false}) =>
            ref.read(apiProvider).freshToken(force: force),
        open: server.open,
      );
      onNetworkBack(ref, live.retryNow);
      ref.onDispose(live.dispose);
      return live;
    }),
    ...replace,
  ];
}

extension Settle on WidgetTester {
  /// Lets answers arrive and fades end. `pumpAndSettle` waits forever for whatever keeps
  /// moving, such as a skeleton.
  Future<void> settle() async {
    for (var i = 0; i < 8; i++) {
      await pump(const Duration(milliseconds: 100));
    }
  }

  /// Scrolls until [target] can be touched. In large letters or a long language it may
  /// stand further down than the screen reaches, or not even be built yet. Does nothing
  /// when it is in sight. A list that starts at its end goes back with `by: 120`.
  ///
  /// The way is long enough for a sheet over a map, which otherwise falls back.
  Future<void> reach(Finder target, {double by = -240}) async {
    final page = find.byWidgetPredicate(
      (widget) =>
          widget is Scrollable &&
          axisDirectionToAxis(widget.axisDirection) == Axis.vertical,
    );
    final screen = Offset.zero & (view.physicalSize / view.devicePixelRatio);
    for (var i = 0; target.hitTestable().evaluate().isEmpty; i++) {
      if (i == 40) fail('Scrolling does not bring it into reach: $target');
      final around = find.ancestor(of: target, matching: page);
      final moves = around.evaluate().isEmpty ? page : around;
      // A sheet over a map goes on below the screen.
      final seen = getRect(moves.first).intersect(screen);
      await dragFrom(seen.center, Offset(0, by));
      await settle();
    }
  }
}

/// Nothing is written to the disk of the computer.
class FakeMedia implements MediaStore {
  @override
  Future<File> file(String url, {String? ending}) =>
      throw const FileSystemException('no files');

  @override
  Future<void> clear() async {}
}

/// What the app handed to other apps.
class FakeSharing implements FileSharing {
  final shared = <({String name, String mimeType, Uint8List bytes})>[];

  @override
  Future<void> share(
    Uint8List bytes, {
    required String name,
    required String mimeType,
  }) async => shared.add((name: name, mimeType: mimeType, bytes: bytes));

  @override
  Future<void> clear() async => shared.clear();
}

/// A test of the whole app: `testApp('takes a dose', (tester, app) async { … })`.
/// It is Wednesday, 09:41, and the time moves with `tester.pump(duration)`.
void testApp(
  String description,
  Future<void> Function(WidgetTester tester, TestApp app) body, {
  String? me = 'ayse',
  Look look = Look.tr,
}) => testWidgets(description, (tester) async {
  FbFormat.prepare();
  tester.view
    ..physicalSize = look.size
    ..devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final start = tester.binding.clock.now();
  final moving = Clock(
    () => shotTime.add(tester.binding.clock.now().difference(start)),
  );
  await withClock(moving, () async {
    final app = TestApp(me: me, look: look);
    await app._during(tester, () => body(tester, app));
  });
});

/// A test without a screen, for providers. It is Wednesday, 09:41, and nothing happens
/// until `time.elapse(…)`:
///
/// ```dart
/// testData('works offline', (time, app) {
///   app.setOnline(false);
///   final meds = app.container.listen(medsProvider, (_, _) {});
///   time.elapse(const Duration(seconds: 1));
///   expect(meds.read().value!.isOffline, isTrue);
/// });
/// ```
void testData(
  String description,
  void Function(FakeAsync time, TestApp app) body, {
  String? me = 'ayse',
}) => test(description, () {
  TestWidgetsFlutterBinding.ensureInitialized();
  FbFormat.prepare();
  fakeAsync((time) {
    final app = TestApp(me: me);
    body(time, app);
    app.container.dispose();
    time.flushMicrotasks();
  }, initialTime: shotTime);
});

/// Pictures of a page of the app in each of the [looks], see `shotWidget`.
///
/// [prepare] teaches the server and the phone what the page needs; [act] taps and
/// types before the picture is taken.
void shotScreen(
  String group,
  String name,
  String path, {
  String? me = 'ayse',
  List<Look> looks = Look.all,
  void Function(TestApp app)? prepare,
  Future<void> Function(WidgetTester tester, TestApp app)? act,
}) {
  for (final look in Look.wanted(looks)) {
    testWidgets('shot $group/$name $look', (tester) async {
      await withClock(Clock.fixed(shotTime), () async {
        final view = ShotView.prepare(tester, look, statusBar: true);
        final app = TestApp(me: me, look: look);
        await app._during(tester, () async {
          prepare?.call(app);
          await app.open(tester, path: path, wrap: view.wrap);
          await view.settle();
          if (act != null) {
            await act(tester, app);
            await view.settle();
          }
          await view.capture(group, '${name}_${look.name}');
        });
      });
    });
  }
}
