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

  double sizeOf(WidgetTester tester, String label) => tester
      .renderObject<RenderParagraph>(
        find.descendant(
          of: find.text(label),
          matching: find.byType(RichText),
          matchRoot: true,
        ),
      )
      .textScaler
      .scale(13);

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
          expect(sizes.single, greaterThanOrEqualTo(11));
          expectTouchable(tester);
        }
      });
    }
  });
}
