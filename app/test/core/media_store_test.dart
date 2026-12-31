import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:fambrella/core/api/api_error.dart';
import 'package:fambrella/core/media/media_store.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:path/path.dart' as p;

const _photo = 'https://api.example.com/v1/media/b';

/// One white dot.
final _dot = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/'
  'PchI7wAAAABJRU5ErkJggg==',
);

void main() {
  late Directory folder;
  late MediaStore store;
  late Future<Uint8List> Function() answer;
  Completer<void>? back;
  final asked = <String>[];

  setUp(() {
    folder = Directory.systemTemp.createTempSync('fambrella_media');
    addTearDown(() => folder.deleteSync(recursive: true));
    asked.clear();
    back = null;
    answer = () async => Uint8List.fromList([1, 2, 3]);
    store = MediaStore(
      download: (url) {
        asked.add(url);
        return answer();
      },
      folder: () async => Directory(p.join(folder.path, 'media')),
      networkBack: () => back?.future,
    );
  });

  Future<File> file(String url, {String? ending}) =>
      store.file(url, ending: ending).timeout(const Duration(seconds: 5));

  test('a file is fetched once and then comes from the phone', () async {
    final first = await file('/v1/media/a');
    expect(first.readAsBytesSync(), [1, 2, 3]);
    expect((await file('/v1/media/a')).path, first.path);
    expect((await file('/v1/media/b')).path, isNot(first.path));
    expect(asked, ['/v1/media/a', '/v1/media/b']);
  });

  test('two who want it at the same moment wait for the same answer', () async {
    final both = await Future.wait([file('/v1/media/a'), file('/v1/media/a')]);
    expect(both.first.path, both.last.path);
    expect(asked, hasLength(1));
  });

  test('what could not be fetched is fetched the next time', () async {
    answer = () async => throw const SocketException('offline');
    await expectLater(file('/v1/media/a'), throwsA(isA<SocketException>()));
    answer = () async => Uint8List.fromList([4]);
    expect((await file('/v1/media/a')).readAsBytesSync(), [4]);
  });

  test('the name ends as the player of the phone wants it', () async {
    final voice = await file('/v1/media/a', ending: '.m4a');
    expect(p.extension(voice.path), '.m4a');
    final photo = await file('https://api.example.com/v1/media/b.jpg?key=1');
    expect(p.extension(photo.path), '.jpg');
  });

  test('a new address of the same file loads nothing again', () async {
    final first = await file('$_photo?until=1&key=x');
    expect((await file('$_photo?until=2&key=y')).path, first.path);
    expect(asked, ['$_photo?until=1&key=x']);
  });

  test(
    'an address that is too old does not stand in the way of the next one',
    () async {
      final old = Completer<Uint8List>();
      answer = () =>
          asked.last.endsWith('=1') ? old.future : Future.value(_dot);
      final first = file('$_photo?until=1');
      final second = await file('$_photo?until=2');
      old.completeError(const ApiError(ApiErrorCode.notFound));
      await expectLater(first, throwsA(isA<ApiError>()));
      expect(second.readAsBytesSync(), _dot);
    },
  );

  group('a picture', () {
    /// Whether [url] can be drawn, or what [meanwhile] does while it is awaited.
    Future<bool> shows(
      WidgetTester tester,
      String url, {
      void Function()? meanwhile,
    }) async {
      var isThere = false;
      await tester.runAsync(() async {
        final done = Completer<void>();
        MediaImage(url, store)
            .resolve(ImageConfiguration.empty)
            .addListener(
              ImageStreamListener((_, _) {
                isThere = true;
                done.complete();
              }, onError: (_, _) => done.complete()),
            );
        if (meanwhile != null) {
          await Future<void>.delayed(const Duration(milliseconds: 50));
          expect(done.isCompleted, isFalse);
          meanwhile();
        }
        await done.future.timeout(const Duration(seconds: 5));
      });
      return isThere;
    }

    testWidgets('that did not come is asked for again', (tester) async {
      answer = () async => throw const ApiError(ApiErrorCode.notFound);
      expect(await shows(tester, '$_photo?until=1'), isFalse);
      answer = () async => _dot;
      expect(await shows(tester, '$_photo?until=1'), isTrue);
      expect(asked, hasLength(2));
      // From the phone now, whatever the address says behind the file.
      expect(await shows(tester, '$_photo?until=2'), isTrue);
      expect(asked, hasLength(2));
    });

    testWidgets('comes by itself when the internet is back', (tester) async {
      back = await tester.runAsync(() async => Completer<void>());
      answer = () async => throw const ApiError.offline();
      final isThere = await shows(
        tester,
        _photo,
        meanwhile: () {
          answer = () async => _dot;
          back!.complete();
        },
      );
      expect(isThere, isTrue);
      expect(asked, hasLength(2));
    });
  });

  test('nothing is left after signing out', () async {
    final voice = await file('/v1/media/a');
    await store.clear();
    expect(voice.existsSync(), isFalse);
  });
}
