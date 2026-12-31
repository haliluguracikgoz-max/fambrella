import 'dart:io';
import 'dart:typed_data';

import 'package:fambrella/core/media/media_store.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:path/path.dart' as p;

void main() {
  late Directory folder;
  late MediaStore store;
  late Future<Uint8List> Function() answer;
  final asked = <String>[];

  setUp(() {
    folder = Directory.systemTemp.createTempSync('fambrella_media');
    addTearDown(() => folder.deleteSync(recursive: true));
    asked.clear();
    answer = () async => Uint8List.fromList([1, 2, 3]);
    store = MediaStore(
      download: (url) {
        asked.add(url);
        return answer();
      },
      folder: () async => Directory(p.join(folder.path, 'media')),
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

  test('nothing is left after signing out', () async {
    final voice = await file('/v1/media/a');
    await store.clear();
    expect(voice.existsSync(), isFalse);
  });
}
