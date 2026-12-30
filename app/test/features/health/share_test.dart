import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:fambrella/core/media/file_sharing.dart';
import 'package:fambrella/features/health/ui/shared_card.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';

import '../../support/app.dart';
import 'health_samples.dart';

/// No other app takes the picture, or the phone is full.
class _Refusing implements FileSharing {
  var isFull = true;
  var hasShared = false;

  @override
  Future<void> share(
    Uint8List bytes, {
    required String name,
    required String mimeType,
  }) async {
    if (isFull) throw const FileSystemException('disk full');
    hasShared = true;
  }

  @override
  Future<void> clear() async {}
}

void main() {
  Future<void> openSheet(WidgetTester tester, TestApp app) async {
    CardServer(app);
    await app.open(tester, path: Links.health);
    await tester.settle();
    await tester.tap(find.byIcon(FbIcons.shareNetwork));
    await tester.settle();
  }

  /// A picture is made outside the time of a test.
  Future<void> share(
    WidgetTester tester,
    TestApp app, {
    required Finder until,
    required Matcher shows,
  }) async {
    await tester.tap(find.text(app.l10n.coreShare));
    for (var i = 0; i < 40 && !shows.matches(until, {}); i++) {
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 50)),
      );
      await tester.pump(const Duration(milliseconds: 50));
    }
    expect(until, shows);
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
      '+90 555 000 00 08',
      l10n.healthEnteredBy(date: '30 Aralık 2026'),
    ]) {
      expect(find.text(words), findsWidgets, reason: words);
    }
    expect(app.sharing.shared, isEmpty);
  });

  testApp(
    'keeps blood type, doses and numbers in order between Arabic words',
    look: Look.ar,
    (tester, app) async {
      await openSheet(tester, app);
      final card = find.byType(SharedCard);

      /// How far to the left the letters of [part] stand, one after the other.
      List<double> lefts(String part) {
        for (final text in tester.renderObjectList<RenderParagraph>(
          find.descendant(of: card, matching: find.byType(RichText)),
        )) {
          final start = text.text.toPlainText().indexOf(part);
          if (start < 0) continue;
          return [
            for (var i = start; i < start + part.length; i++)
              text
                  .getBoxesForSelection(
                    TextSelection(baseOffset: i, extentOffset: i + 1),
                  )
                  .single
                  .left,
          ];
        }
        fail('"$part" does not stand on the card');
      }

      for (final part in [
        'A\u00A0Rh+',
        '1 kapsül',
        '+90 555 000 00 08'.replaceAll(' ', '\u00A0'),
      ]) {
        final found = lefts(part);
        expect(found, [...found]..sort(), reason: part);
      }
    },
  );

  testApp('hands over exactly that picture', (tester, app) async {
    await openSheet(tester, app);
    await share(tester, app, until: find.byType(FbSheet), shows: findsNothing);
    final (:name, :mimeType, :bytes) = app.sharing.shared.single;
    expect(name, 'health-card.png');
    expect(mimeType, 'image/png');
    final image = await tester.runAsync(() async {
      final codec = await ui.instantiateImageCodec(bytes);
      return (await codec.getNextFrame()).image;
    });
    expect(image!.width, 1080);
    expect(image.height, greaterThan(1080));
  });

  testApp('says so when it could not be made, and tries again', (
    tester,
    app,
  ) async {
    final sharing = _Refusing();
    app.replace.add(fileSharingProvider.overrideWithValue(sharing));
    await openSheet(tester, app);
    await share(
      tester,
      app,
      until: find.text(app.l10n.healthShareFailed),
      shows: findsOneWidget,
    );
    sharing.isFull = false;
    await share(tester, app, until: find.byType(FbSheet), shows: findsNothing);
    expect(sharing.hasShared, isTrue);
  });
}
