import 'package:fambrella/core/l10n/glue.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/shots.dart';

/// Rows with words and a value: both keep their size and their words, however long the
/// language and however large the text is.
void main() {
  /// A label and its value, as they stand in the app.
  const rows = {
    FbLanguage.de: [
      ('Verbunden', 'seit 3 Tagen'),
      ('Arbeit', '8 Std. 34 Min.'),
      ('Benachrichtigungen', 'Ausgeschaltet'),
      ('Bewegungserkennung', 'Nicht verfügbar'),
      ('Büyükanne Nermin', 'Standort ausgeblendet'),
    ],
    FbLanguage.fr: [
      ('Connecté', 'depuis 3 jours'),
      ('Travail', '8 h 34 min'),
      ('Notifications', 'Désactivées'),
      ('Position approximative', 'Personne'),
    ],
    FbLanguage.ar: [
      ('متصل', 'منذ 3 أيام'),
      ('العمل', '8 س 34 د'),
      ('الإشعارات', 'متوقفة'),
      ('الموقع التقريبي', 'لا أحد'),
    ],
  };

  Future<void> pump(
    WidgetTester tester,
    Look look,
    Widget Function(BuildContext context) row,
  ) => pumpFb(
    tester,
    (context) => Scaffold(
      body: Align(alignment: Alignment.topCenter, child: row(context)),
    ),
    look: look,
  );

  /// Two words that a translator or a date keeps on one line, and a line that is
  /// narrower than both together.
  testWidgets('what belongs together never breaks inside a word', (
    tester,
  ) async {
    const sentence = 'Sem isso os alertas continuam${noBreakSpace}funcionando.';
    final date = glueDate('10 de diciembre');
    for (final words in [sentence, date]) {
      final places = <Widget>[
        FbHead(title: 'Título', subtitle: words),
        LinkedText(words),
        FbTextField(label: words),
        FbTextField(helper: words),
        FbGroup(title: words, children: const []),
        FbProblem(words),
        FbRow(title: words, subtitle: words, note: words),
        FbBanner(
          tone: FbTone.warn,
          icon: FbIcons.bell,
          title: words,
          message: words,
        ),
      ];
      for (final place in places) {
        await pump(
          tester,
          const Look(language: FbLanguage.pt, textScale: 2),
          (context) => SizedBox(width: 250, child: place),
        );
        final last = words.split(noBreakSpace).last;
        final drawn = textsOnScreen(
          tester,
        ).where((t) => t.words.contains(last));
        expect(drawn, isNotEmpty, reason: '$place');
        expectWholeWords(tester);
      }
    }
  });

  Rect at(WidgetTester tester, String words) =>
      tester.getRect(find.text(words));

  void expectWhole(WidgetTester tester, Look look, String words, String value) {
    expectWholeWords(tester);
    expectTouchable(tester);
    for (final text in textsOnScreen(tester)) {
      if (text.words != words && text.words != value) continue;
      final wanted = text.styleSize * look.textScale;
      if (text.size > wanted - 0.01) continue;
      // Only a single word that is longer than the whole line, and only until it fits.
      final row = tester.getRect(find.byType(FbBeside));
      expect(text.words, isNot(contains(' ')), reason: '$look');
      expect(text.area.width, closeTo(row.width, 1), reason: '$look');
      expect(text.size, greaterThan(1.3 * text.styleSize), reason: '$look');
    }
    final (label, end) = (at(tester, words), at(tester, value));
    expect(label.overlaps(end), isFalse, reason: '$look: $words, $value');
    final isRtl = look.language.isRtl;
    if (end.top >= label.bottom) {
      expect(
        isRtl ? end.right : end.left,
        closeTo(isRtl ? label.right : label.left, 0.01),
        reason: '$look: below, $value begins where $words does',
      );
    } else {
      expect(
        isRtl ? end.left : end.right,
        closeTo(isRtl ? 20 : look.size.width - 20, 0.01),
        reason: '$look: $value ends at the margin',
      );
    }
  }

  for (final MapEntry(key: language, value: texts) in rows.entries) {
    for (final textScale in const [1.0, 1.3, 2.0]) {
      for (final width in const [360.0, 320.0]) {
        final look = Look(
          language: language,
          textScale: textScale,
          size: Size(width, 640),
        );
        testWidgets('a value never costs its words their room, $look', (
          tester,
        ) async {
          for (final (words, value) in texts) {
            await pump(
              tester,
              look,
              (_) => FbRow(title: words, value: value, onTap: () {}),
            );
            expectWhole(tester, look, words, value);

            await pump(
              tester,
              look,
              (_) => FbRow(title: words, trailing: Text(value)),
            );
            expectWhole(tester, look, words, value);

            if (width == 320 && textScale == 2) continue;
            await pump(
              tester,
              look,
              (_) => FbTimeRow(
                time: '09:41',
                title: words,
                value: value,
                onTap: () {},
              ),
            );
            expectWhole(tester, look, words, value);
          }
        });
      }
    }
  }

  testWidgets('a time row has its value on the first line', (tester) async {
    await pump(
      tester,
      Look.tr,
      (_) => const FbTimeRow(
        time: '09:41',
        title: 'İş',
        detail: 'Kadıköy, 6 km uzakta',
        value: '8 sa 34 dk',
      ),
    );
    expect(
      at(tester, '8 sa 34 dk').center.dy,
      closeTo(at(tester, 'İş').center.dy, 0.6),
    );
  });

  group('what stands beside words', () {
    Widget box(String name, double width, {double height = 20}) => SizedBox(
      key: ValueKey(name),
      width: width,
      height: height,
      child: GestureDetector(onTap: () => name),
    );
    Rect rect(WidgetTester tester, String name) =>
        tester.getRect(find.byKey(ValueKey(name)));

    Future<Rect> open(
      WidgetTester tester, {
      required double end,
      double? line,
      TextDirection direction = TextDirection.ltr,
    }) async {
      await tester.pumpWidget(
        Directionality(
          textDirection: direction,
          child: Align(
            alignment: Alignment.topLeft,
            child: SizedBox(
              width: 200,
              child: FbBeside(
                line: line,
                words: box('words', 100, height: 60),
                end: box('end', end),
              ),
            ),
          ),
        ),
      );
      return tester.getRect(find.byType(FbBeside));
    }

    testWidgets('stays there while both fit with their distance', (
      tester,
    ) async {
      expect((await open(tester, end: 88)).size, const Size(200, 60));
      expect(rect(tester, 'end'), const Rect.fromLTWH(112, 20, 88, 20));
      expect((await open(tester, end: 89)).size, const Size(200, 82));
      expect(rect(tester, 'end'), const Rect.fromLTWH(0, 62, 89, 20));
    });

    testWidgets('may belong to the first line', (tester) async {
      await open(tester, end: 50, line: 30);
      expect(rect(tester, 'end').top, 5);
      expect(rect(tester, 'words').top, 0);
    });

    testWidgets('is mirrored in Arabic', (tester) async {
      await open(tester, end: 50, direction: TextDirection.rtl);
      expect(rect(tester, 'words').right, 200);
      expect(rect(tester, 'end').left, 0);
      await open(tester, end: 150, direction: TextDirection.rtl);
      expect(rect(tester, 'end').right, 200);
    });

    testWidgets('tells how high it will be', (tester) async {
      for (final end in const [50.0, 150.0]) {
        final size = (await open(tester, end: end)).size;
        final box = tester.renderObject<RenderBox>(find.byType(FbBeside));
        expect(box.getMinIntrinsicHeight(200), size.height);
        expect(box.getMaxIntrinsicWidth(double.infinity), 112 + end);
        expect(box.getDryLayout(const BoxConstraints(maxWidth: 200)), size);
      }
    });

    testWidgets('may come and go', (tester) async {
      Widget row({required bool hasEnd}) => Directionality(
        textDirection: TextDirection.ltr,
        child: Center(
          child: FbBeside(
            words: box('words', 100),
            end: hasEnd ? box('end', 50) : null,
          ),
        ),
      );
      await tester.pumpWidget(row(hasEnd: true));
      expect(find.byKey(const ValueKey('end')), findsOneWidget);
      await tester.pumpWidget(row(hasEnd: false));
      expect(find.byKey(const ValueKey('end')), findsNothing);
      expect(tester.getSize(find.byType(FbBeside)), const Size(100, 20));
    });
  });
}
