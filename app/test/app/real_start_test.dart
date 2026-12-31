import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:clock/clock.dart';
import 'package:fambrella/app/start.dart';
import 'package:fambrella/core/api/cache_store.dart';
import 'package:fambrella/core/config.dart';
import 'package:fambrella/core/live/live_connection.dart';
import 'package:fambrella/core/media/file_sharing.dart';
import 'package:fambrella/core/server_clock.dart';
import 'package:fambrella/core/storage/settings_store.dart';
import 'package:fambrella/domain/session/device_info.dart';
import 'package:fambrella/domain/session/session_store.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider_platform_interface/path_provider_platform_interface.dart';
import 'package:share_plus_platform_interface/share_plus_platform_interface.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

import '../support/app.dart';
import '../support/wire.dart';

/// All other tests put stand-ins where the app meets the world. Here it is put together
/// as `main` does it: its own database in a file, its own files, its own calls and its
/// own live connection over a real network. Only what Android does is answered here.
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  sqfliteFfiInit();
  databaseFactory = databaseFactoryFfi;

  late Directory disk;
  late FakeServer server;
  late Wire wire;
  late _Sharing sharing;
  final running = <ProviderContainer>[];

  /// The app is started, on the phone as it was left.
  Future<ProviderContainer> start() async {
    final container = ProviderContainer(
      overrides: [
        ...await prepareApp(
          AppConfig(
            apiBase: wire.address,
            mapBase: wire.address,
            siteBase: wire.address,
          ),
          ServerClock(FakeCore()),
        ),
        networkProvider.overrideWith((ref) => Stream.value(true)),
        fbCoreProvider.overrideWithValue(FakeCore()),
        fbAlertProvider.overrideWithValue(FakeAlert()),
        fbLocationProvider.overrideWithValue(FakeLocation()),
      ],
    );
    running.add(container);
    return container;
  }

  /// Android ends the app without a word.
  void kill(ProviderContainer app) {
    running.remove(app);
    app.dispose();
  }

  setUp(() async {
    disk = Directory.systemTemp.createTempSync('fambrella');
    await databaseFactory.setDatabasesPath(p.join(disk.path, 'databases'));
    PathProviderPlatform.instance = _Folders(disk.path);
    SharePlatform.instance = sharing = _Sharing();
    FlutterSecureStorage.setMockInitialValues({
      'session': jsonEncode(
        SavedSession.fromJson({
          ...sessionJson(),
          'accessExpiresAt': timeToJson(
            clock.now().add(const Duration(minutes: 30)),
          ),
        }).toJson(),
      ),
    });
    wire = await Wire.open(server = FakeServer());
  });

  tearDown(() async {
    running
      ..forEach((app) => app.dispose())
      ..clear();
    await wire.cut();
    await databaseFactory.deleteDatabase(
      p.join(disk.path, 'databases', 'fambrella.db'),
    );
    // Windows lets go of a file a moment later.
    for (var i = 0; disk.existsSync() && i < 20; i++) {
      try {
        disk.deleteSync(recursive: true);
      } on FileSystemException {
        await Future<void>.delayed(const Duration(milliseconds: 100));
      }
    }
  });

  test(
    'signed in, it reads the family and keeps it for the next start',
    () async {
      var app = await start();
      expect(app.read(userProvider)!.id, 'user-ayse');
      // What the opening screen does as long as nobody knows the families.
      expect((app.read(sessionProvider) as SignedIn).memberships, isNull);
      await app.read(sessionProvider.notifier).reload();
      var family = await _read(app, familyProvider);
      expect(family.value.members, hasLength(everybody.length));
      expect(server.called('GET $familyPath').single.token, 'access');

      kill(app);
      await wire.cut();
      app = await start();
      family = await _read(app, familyProvider, isOffline: true);
      expect(family.value.members, hasLength(everybody.length));
    },
  );

  test('the live connection comes up, tells, and comes back', () async {
    final app = await start();
    final live = app.read(liveProvider);
    final told = <LiveEvent>[];
    live.events.listen(told.add);
    live.start();
    await _until(() => live.status.value == LiveStatus.ready);
    server.emit('mood.changed', {'id': 'mood', 'memberId': 'mehmet'});
    await _until(() => told.isNotEmpty);
    expect(told.single.data, {'id': 'mood', 'memberId': 'mehmet'});
    expect(told.single.familyId, familyId);

    await wire.cut();
    await _until(() => live.status.value == LiveStatus.waiting);
    await wire.restore();
    live.retryNow();
    await _until(() => live.status.value == LiveStatus.ready);
    live.stop();
  });

  test('what was written without internet survives a restart and goes out '
      'once', () async {
    await wire.cut();
    var app = await start();
    for (final text in ['Süt', 'Ekmek']) {
      await app
          .read(outboxProvider)
          .add(
            queue: 'lists/shopping',
            method: 'POST',
            path: '$familyPath/lists/shopping/items',
            body: {'id': text == 'Süt' ? 'milk' : 'bread', 'text': text},
            lasts: const Duration(days: 30),
          );
    }
    // Android ends it only after it has tried in vain.
    await _until(() => app.read(outboxProvider).items.first.attempts > 0);
    kill(app);

    await wire.restore();
    server.answer('POST $familyPath/lists/shopping/items', null);
    app = await start();
    final outbox = app.read(outboxProvider);
    await outbox.load();
    await _until(() => outbox.items.isEmpty);
    final sent = server.called('POST $familyPath/lists/shopping/items');
    expect(
      [for (final one in sent) (one.body! as Json)['text']],
      ['Süt', 'Ekmek'],
    );
    kill(app);

    app = await start();
    await app.read(outboxProvider).load();
    expect(app.read(outboxProvider).items, isEmpty);
  });

  test('a recording arrives as it was on the phone', () async {
    final sound = Uint8List.fromList(
      List.generate(70000, (i) => (i * 31 + i ~/ 256) % 256),
    );
    final file = File(p.join(disk.path, 'voice.m4a'))..writeAsBytesSync(sound);
    server.answer('POST $familyPath/media', {
      'mediaId': 'voice',
      'url': '${wire.address}/v1/media/voice',
    });
    final app = await start();
    final parts = <double>[];
    final answer = await app
        .read(apiProvider)
        .upload('$familyPath/media', file, onProgress: parts.add);
    expect((answer! as Json)['mediaId'], 'voice');
    expect(wire.files.single, sound);
    expect(parts.last, 1);
  });

  test('a photo is fetched once and is there without internet', () async {
    final photo = Uint8List.fromList(List.generate(5000, (i) => i % 251));
    server.answer('GET /media/photo', photo);
    var app = await start();
    // As the server writes the address of a photo.
    final address =
        '${wire.address}/v1/media/photo?until=1800000000000&key=signed';
    final first = await _soon(app.read(mediaProvider).file(address));
    expect(first.readAsBytesSync(), photo);

    kill(app);
    await wire.cut();
    app = await start();
    final again = await _soon(app.read(mediaProvider).file(address));
    expect(again.readAsBytesSync(), photo);
    expect(server.called('GET /media/photo'), hasLength(1));
  });

  test('an old token is renewed once, and the new one is kept', () async {
    var isOld = true;
    server
      ..on('GET /me/devices', (request) {
        if (request.token == 'access') {
          throw const FakeError(401, 'unauthorized');
        }
        return devicesJson();
      })
      ..on('POST /auth/refresh', (_) {
        expect(isOld, isTrue);
        isOld = false;
        return {
          'accessToken': 'newer',
          'accessExpiresAt': timeToJson(
            clock.now().add(const Duration(minutes: 30)),
          ),
          'refreshToken': 'next',
        };
      });
    var app = await start();
    final api = app.read(apiProvider);
    await Future.wait([api.get('/me/devices'), api.get('/me/devices')]);
    expect(server.called('POST /auth/refresh'), hasLength(1));

    kill(app);
    app = await start();
    await app.read(apiProvider).get('/me/devices');
    expect(server.requests.last.token, 'newer');
  });

  test('says what went wrong as the screens expect it', () async {
    final app = await start();
    final api = app.read(apiProvider);
    server.on(
      'GET $familyPath/places',
      (_) => throw const FakeError(
        402,
        'licence_required',
        message: 'Aboneliğin bitti',
      ),
    );
    await expectLater(
      api.get('$familyPath/places'),
      throwsA(
        isA<ApiError>()
            .having((e) => e.code, 'code', ApiErrorCode.licenceRequired)
            .having((e) => e.message, 'message', 'Aboneliğin bitti'),
      ),
    );
    await wire.cut();
    await expectLater(
      api.get('$familyPath/places'),
      throwsA(
        isA<ApiError>().having((e) => e.code, 'code', ApiErrorCode.offline),
      ),
    );
  });

  test('a phone tells the server what it is', () async {
    _answerPhone();
    server.on('POST /auth/verify', (_) => sessionJson());
    FlutterSecureStorage.setMockInitialValues({});
    var app = await start();
    expect(app.read(userProvider), isNull);
    await app
        .read(sessionProvider.notifier)
        .signIn(email: 'ayse@example.com', code: '482913');
    final first = _device(server);
    expect(first, containsPair('model', 'Google Pixel 9'));
    expect(first, containsPair('timezone', 'Europe/Istanbul'));

    // The same phone, also after a restart.
    kill(app);
    app = await start();
    final again = await app.read(deviceInfoProvider.future);
    expect(again['installId'], first['installId']);
  });

  test('a file is handed over and nothing of it stays', () async {
    final app = await start();
    final bytes = Uint8List.fromList(utf8.encode('Yılmaz ailesi'));
    await app
        .read(fileSharingProvider)
        .share(bytes, name: 'Fambrella.pdf', mimeType: 'application/pdf');
    expect(sharing.name, 'Fambrella.pdf');
    expect(sharing.bytes, bytes);
    expect(File(sharing.path!).existsSync(), isFalse);
  });

  test('signing out leaves nothing of the person on the phone', () async {
    server
      ..answer('GET /media/photo', Uint8List.fromList([1, 2, 3]))
      // It cannot take the milk now, so the milk still waits on the phone.
      ..on(
        'POST $familyPath/lists/shopping/items',
        (_) => throw const FakePage(502),
      );
    var app = await start();
    await app.read(sessionProvider.notifier).reload();
    await _read(app, familyProvider);
    await app.read(settingsStoreProvider).set('user.note', 'mine');
    await app.read(settingsStoreProvider).set('app.language', 'tr');
    final photo = await _soon(
      app.read(mediaProvider).file('${wire.address}/v1/media/photo'),
    );
    await app
        .read(outboxProvider)
        .add(
          queue: 'lists/shopping',
          method: 'POST',
          path: '$familyPath/lists/shopping/items',
          body: {'id': 'milk', 'text': 'Süt'},
        );
    await app.read(sessionProvider.notifier).signOut();
    expect(server.called('POST /auth/logout'), hasLength(1));
    kill(app);

    app = await start();
    expect(app.read(userProvider), isNull);
    expect(photo.existsSync(), isFalse);
    expect(app.read(settingsStoreProvider)['user.note'], isNull);
    expect(app.read(settingsStoreProvider)['app.language'], 'tr');
    final db = await openDatabase('fambrella.db');
    for (final table in ['cache', 'outbox']) {
      expect(await db.query(table), isEmpty, reason: table);
    }
  });

  test('starts with a database that is broken', () async {
    Directory(p.join(disk.path, 'databases')).createSync();
    File(
      p.join(disk.path, 'databases', 'fambrella.db'),
    ).writeAsStringSync('This is no database. ' * 400);
    final app = await start();
    await app.read(cacheStoreProvider).write('key', {'a': 1}, clock.now());
    expect((await app.read(cacheStoreProvider).read('key'))!.json, {'a': 1});
  });
}

Json _device(FakeServer server) =>
    (server.called('POST /auth/verify').single.body! as Json)['device'] as Json;

/// What was saved comes first, and then what the server says or that there is none.
Future<Cached<T>> _read<T>(
  ProviderContainer app,
  CachedProvider<T> provider, {
  bool isOffline = false,
}) async {
  final listening = app.listen(provider, (_, _) {});
  try {
    await _until(
      () => listening.read().valueOrNull?.isOffline == isOffline,
      listening.read,
    );
    return listening.read().requireValue;
  } finally {
    listening.close();
  }
}

/// Whoever waits for ever fails, and says where.
Future<T> _soon<T>(Future<T> work) => work.timeout(const Duration(seconds: 10));

Future<void> _until(bool Function() isSo, [Object? Function()? now]) async {
  final watch = Stopwatch()..start();
  while (!isSo()) {
    if (watch.elapsed.inSeconds >= 10) {
      fail('It never came to that: ${now?.call()}');
    }
    await Future<void>.delayed(const Duration(milliseconds: 10));
  }
}

void _answerPhone() {
  PackageInfo.setMockInitialValues(
    appName: 'Fambrella',
    packageName: 'online.fambrella',
    version: '1.0.0',
    buildNumber: '1',
    buildSignature: '',
  );
  final messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  void answer(String channel, Json answer) {
    final methods = MethodChannel(channel);
    messenger.setMockMethodCallHandler(methods, (_) async => answer);
    addTearDown(() => messenger.setMockMethodCallHandler(methods, null));
  }

  answer('flutter_timezone', {'identifier': 'Europe/Istanbul'});
  answer('dev.fluttercommunity.plus/device_info', {
    'version': {
      'codename': 'REL',
      'incremental': '1',
      'release': '16',
      'sdkInt': 36,
    },
    'manufacturer': 'Google',
    'model': 'Pixel 9',
    for (final name in [
      'board',
      'bootloader',
      'brand',
      'device',
      'display',
      'fingerprint',
      'hardware',
      'host',
      'id',
      'product',
      'name',
      'tags',
      'type',
    ])
      name: '',
    for (final number in [
      'time',
      'freeDiskSize',
      'totalDiskSize',
      'physicalRamSize',
      'availableRamSize',
    ])
      number: 0,
    'isPhysicalDevice': true,
    'isLowRamDevice': false,
  });
}

class _Folders extends PathProviderPlatform {
  _Folders(this.root);

  final String root;

  @override
  Future<String?> getTemporaryPath() async => root;

  @override
  Future<String?> getApplicationCachePath() async => p.join(root, 'cache');
}

/// Looks at the file while it is there, like the share sheet of a phone.
class _Sharing extends SharePlatform {
  String? path;
  String? name;
  Uint8List? bytes;

  @override
  Future<ShareResult> share(ShareParams params) async {
    final file = params.files!.single;
    path = file.path;
    name = p.basename(file.path);
    bytes = await file.readAsBytes();
    return const ShareResult('', ShareResultStatus.success);
  }
}
