import 'dart:math' as math;

import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/shots.dart';

void main() {
  List<String> words(L10n l10n) => [
    l10n.coreTabFamily,
    l10n.coreTabMessages,
    l10n.coreTabToday,
    l10n.coreTabMenu,
  ];

  Future<List<String>> pumpBar(WidgetTester tester, Look look) async {
    late List<String> labels;
    await pumpFb(tester, (context) {
      labels = words(context.l10n);
      return Scaffold(
        bottomNavigationBar: FbTabBar(
          current: 0,
          onSelected: (_) {},
          center: FbSosTab(isCurrent: false, onTap: () {}, onHeld: () {}),
          items: [
            for (final label in labels)
              FbTabItem(
                icon: FbIcons.sun,
                activeIcon: FbIconsFill.sun,
                label: label,
              ),
          ],
        ),
      );
    }, look: look);
    return labels;
  }

  TextScaler scalerOf(WidgetTester tester, String label) => tester
      .renderObject<RenderParagraph>(
        find.descendant(
          of: find.text(label),
          matching: find.byType(RichText),
          matchRoot: true,
        ),
      )
      .textScaler;

  double sizeOf(WidgetTester tester, String label) =>
      scalerOf(tester, label).scale(13);

  group('the words of the tab bar', () {
    for (final language in FbLanguage.values) {
      for (final width in const [360.0, 320.0]) {
        testWidgets('have one size and keep apart, ${language.code} $width', (
          tester,
        ) async {
          for (final textScale in const [1.0, 1.15, 1.3, 2.0]) {
            final look = Look(
              language: language,
              textScale: textScale,
              size: Size(width, 640),
            );
            final labels = await pumpBar(tester, look);
            final where = '${language.code} $width x$textScale';

            final sizes = {for (final label in labels) sizeOf(tester, label)};
            expect(sizes, hasLength(1), reason: where);
            expect(sizes.single, greaterThanOrEqualTo(11), reason: where);
            if (width == 360 && textScale == 1) expect(sizes.single, 13);
            expect(sizes.single, lessThanOrEqualTo(13 * textScale + 0.01));

            // The circle has a place of 56, the four words share the rest.
            final place = (width - 56) / 4;
            for (final label in labels) {
              expect(
                tester.getSize(find.text(label)).width,
                lessThanOrEqualTo(place - 1.9),
                reason: '$where: $label',
              );
            }
            // They use the room they have.
            final longest = labels
                .map((label) => tester.getSize(find.text(label)).width)
                .reduce(math.max);
            if (sizes.single < 13 * textScale - 0.01) {
              expect(longest, greaterThan(place - 4), reason: where);
            }
            expectTouchable(tester);
          }
        });
      }
    }

    testWidgets('are shown large while a tab is held', (tester) async {
      final labels = await pumpBar(tester, Look.trHuge);
      final finger = await tester.startGesture(
        tester.getCenter(find.text(labels[1])),
      );
      await tester.pump(const Duration(seconds: 1));
      await tester.pump(const Duration(seconds: 1));
      final shown = find.text(labels[1]);
      expect(shown, findsNWidgets(2));
      final large = [for (var i = 0; i < 2; i++) tester.getSize(shown.at(i))]
        ..sort((a, b) => a.height.compareTo(b.height));
      expect(large.last.height, greaterThan(1.8 * large.first.height));
      await finger.up();
      await tester.pumpAndSettle(const Duration(seconds: 2));
      expect(find.text(labels[1]), findsOneWidget);
    });

    testWidgets('need no help at the usual size', (tester) async {
      final labels = await pumpBar(tester, Look.tr);
      await tester.longPress(find.text(labels[1]));
      await tester.pump(const Duration(seconds: 1));
      expect(find.text(labels[1]), findsOneWidget);
    });
  });

  group('the words below round actions', () {
    const german = ['Wie geht’s?', 'Nachricht', 'Anrufen', 'Route', 'Sirene'];

    for (final count in const [5, 4, 3, 2]) {
      testWidgets('have one size and never break, $count', (tester) async {
        for (final textScale in const [1.0, 1.15, 1.3, 2.0]) {
          await pumpFb(
            tester,
            (context) => Scaffold(
              body: FbRoundActions(
                actions: [
                  for (final label in german.take(count))
                    FbRoundAction(
                      icon: FbIcons.phone,
                      label: label,
                      onPressed: () {},
                    ),
                ],
              ),
            ),
            look: Look(language: FbLanguage.de, textScale: textScale),
          );
          final sizes = <double>{};
          for (final label in german.take(count)) {
            sizes.add(sizeOf(tester, label));
            final text = tester.renderObject<RenderParagraph>(
              find.descendant(
                of: find.text(label),
                matching: find.byType(RichText),
                matchRoot: true,
              ),
            );
            expect(
              text.getMinIntrinsicWidth(double.infinity),
              lessThanOrEqualTo(text.constraints.maxWidth),
              reason: '$label x$textScale',
            );
          }
          expect(sizes, hasLength(1), reason: 'x$textScale');
          expect(sizes.single, greaterThanOrEqualTo(13));
          expectTouchable(tester);
        }
      });
    }

    testWidgets('get rows of two when one is long', (tester) async {
      const long = ['Alles gut?', 'Nachricht', 'Anrufen', 'Wegbeschreibung'];
      await pumpFb(
        tester,
        (context) => Scaffold(
          body: FbRoundActions(
            actions: [
              for (final label in long)
                FbRoundAction(
                  icon: FbIcons.phone,
                  label: label,
                  onPressed: () {},
                ),
            ],
          ),
        ),
      );
      double top(String label) => tester.getTopLeft(find.text(label)).dy;
      expect(top(long[0]), top(long[1]));
      expect(top(long[2]), greaterThan(top(long[0])));
      expect(top(long[2]), top(long[3]));
      expectWholeWords(tester);
      expectTouchable(tester);
    });
  });

  group('choices of which one is active', () {
    Future<void> pump(
      WidgetTester tester,
      List<String> labels, {
      double textScale = 1,
      ValueChanged<int>? onChanged,
    }) => pumpFb(
      tester,
      (context) => Scaffold(
        body: Padding(
          padding: FbSpace.page,
          child: Column(
            children: [
              FbSegments<int>(
                options: {for (final (i, label) in labels.indexed) i: label},
                value: 0,
                onChanged: onChanged ?? (_) {},
              ),
            ],
          ),
        ),
      ),
      look: Look(textScale: textScale),
    );

    testWidgets('stand side by side while their words fit', (tester) async {
      for (final textScale in [1.0, 2.0]) {
        await pump(tester, ['Tam', 'Yaklaşık', 'Kapalı'], textScale: textScale);
        final rects = [
          for (final label in ['Tam', 'Yaklaşık', 'Kapalı'])
            tester.getRect(find.text(label)),
        ];
        expect(rects[0].right, lessThan(rects[1].left));
        expect(rects[0].center.dy, closeTo(rects[1].center.dy, 0.6));
        expect(rects[1].center.dy, closeTo(rects[2].center.dy, 0.6));
        expectWholeWords(tester);
      }
    });

    testWidgets('go below each other before a word gets small', (tester) async {
      const long = ['Genau', 'Ungefähr', 'Ausgeschaltet'];
      for (final textScale in [1.0, 2.0]) {
        final chosen = <int>[];
        await pump(tester, long, textScale: textScale, onChanged: chosen.add);
        final rects = [
          for (final label in long) tester.getRect(find.text(label)),
        ];
        expect(rects[0].bottom, lessThan(rects[1].top));
        expect(rects[1].bottom, lessThan(rects[2].top));
        expect(scalerOf(tester, long[2]).scale(15), 15 * textScale);
        await tester.tap(find.text(long[2]));
        expect(chosen, [2]);
        expectTouchable(tester);
      }
    });
  });

  testWidgets('a panel gives its words wide lines before small letters', (
    tester,
  ) async {
    const title = '„Mir geht’s gut“ ist noch nicht gesendet';
    const line =
        'Bist du bis 10:07 Uhr nicht online, bekommen Mehmet und Nermin '
        'Bescheid';
    for (final textScale in [1.0, 2.0]) {
      await pumpFb(
        tester,
        (context) => FbAlertPage(
          tone: FbAlertTone.question,
          title: title,
          line: line,
          actions: [
            for (final label in ['Mir geht’s gut', '15 Minuten länger'])
              FbButton(label, tall: true, onPressed: () {}),
          ],
        ),
        look: Look(language: FbLanguage.de, textScale: textScale),
      );
      final page = tester.getRect(find.byType(FbAlertPage));
      final first = tester.getRect(find.byType(FbButton).first);
      final texts = textsOnScreen(tester);
      for (final words in [title, line]) {
        final text = texts.singleWhere((text) => text.words == words);
        expect(text.size, greaterThanOrEqualTo(text.styleSize));
        expect(text.area.bottom, lessThan(first.top));
        // Not a narrow column in the middle.
        expect(text.area.width, greaterThan(page.width * 0.6), reason: words);
      }
      expectWholeWords(tester);
    }
  });
}
