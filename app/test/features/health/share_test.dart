import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:fambrella/features/health/data/card_file.dart';

import '../../support/app.dart';
import 'health_samples.dart';

void main() {
  late Directory folder;

  setUp(() async {
    folder = await Directory.systemTemp.createTemp('card_file_test');
  });
  tearDown(() => folder.delete(recursive: true));

  List<String> left() => [
    for (final entry in folder.listSync(recursive: true)) entry.path,
  ];

  /// What another app has received.
  Uint8List? received;
  Exception? problem;
  setUp(() {
    received = null;
    problem = null;
  });

  CardFile cardFile() => CardFile(
    folder: () async => folder,
    share: (path) async {
      received = await File(path).readAsBytes();
      if (problem case final problem?) throw problem;
    },
  );

  group('the file', () {
    test('lies there only while it is handed over', () async {
      await cardFile().send(Uint8List.fromList([1, 2, 3]));
      expect(received, [1, 2, 3]);
      expect(left(), isEmpty);
    });

    test('is gone also when that fails', () async {
      problem = const FileSystemException('no app takes it');
      await expectLater(
        cardFile().send(Uint8List.fromList([1])),
        throwsA(isA<FileSystemException>()),
      );
      expect(left(), isEmpty);
    });

    test('is forgotten with everything the share sheet has copied', () async {
      for (final name in ['health-card', 'share_plus', 'maps']) {
        final file = File('${folder.path}/$name/card.png');
        await file.create(recursive: true);
      }
      await cardFile().forget();
      expect(left(), hasLength(2));
      expect(left().every((path) => path.contains('maps')), isTrue);
      await cardFile().forget();
    });
  });

  Future<void> openSheet(WidgetTester tester, TestApp app) async {
    app.replace.add(cardFileProvider.overrideWithValue(cardFile()));
    CardServer(app);
    await app.open(tester, path: Links.health);
    await tester.settle();
    await tester.tap(find.byIcon(FbIcons.shareNetwork));
    await tester.settle();
  }

  /// Pictures and files need real time.
  Future<void> share(
    WidgetTester tester,
    TestApp app, {
    required bool Function() until,
  }) async {
    await tester.tap(find.text(app.l10n.coreShare));
    for (var i = 0; i < 60 && !until(); i++) {
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 50)),
      );
      await tester.pump(const Duration(milliseconds: 50));
    }
    await tester.settle();
  }

  testApp('shows the picture first, with doses and numbers', (
    tester,
    app,
  ) async {
    await openSheet(tester, app);
    final l10n = app.l10n;
    for (final words in [
      l10n.healthShareWho,
      l10n.healthBornOn(date: '12 Haziran 1985'),
      'Antibiyotik, 1 kapsül\nMagnezyum, 1 tablet',
      l10n.healthEnteredBy(date: '30 Aralık 2026'),
    ]) {
      expect(find.text(words), findsOneWidget, reason: words);
    }
    expect(find.textContaining('+90 555 000 00 08'), findsWidgets);
    expect(received, isNull);
  });

  testApp('hands over exactly that picture', (tester, app) async {
    await openSheet(tester, app);
    await share(tester, app, until: () => received != null);
    expect(received!.sublist(1, 4), 'PNG'.codeUnits);
    final image = await tester.runAsync(() async {
      final codec = await ui.instantiateImageCodec(received!);
      return (await codec.getNextFrame()).image;
    });
    expect(image!.width, 1080);
    expect(image.height, greaterThan(1080));
    expect(find.byType(FbSheet), findsNothing);
  });

  testApp('says so when it could not be made', (tester, app) async {
    problem = const FileSystemException('disk full');
    await openSheet(tester, app);
    final failed = find.text(app.l10n.healthShareFailed);
    await share(tester, app, until: () => failed.evaluate().isNotEmpty);
    expect(failed, findsOneWidget);
    problem = null;
    received = null;
    await share(tester, app, until: () => received != null);
    expect(find.byType(FbSheet), findsNothing);
  });
}
