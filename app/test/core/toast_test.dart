import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/shots.dart';

void main() {
  Future<void> delete(WidgetTester tester, {double above = 0}) async {
    await pumpFb(
      tester,
      (_) => FbPage(
        body: Builder(
          builder: (context) => FbButton(
            'Sil',
            onPressed: () => showFbToast(
              context,
              'Silindi',
              actionLabel: 'Geri al',
              onAction: () {},
              above: above,
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Sil'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('Silindi'), findsOneWidget);
  }

  Future<void> wait(WidgetTester tester, int seconds) async {
    for (var i = 0; i < seconds; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
  }

  testWidgets('a message with a button goes away by itself', (tester) async {
    await delete(tester);
    await wait(tester, 4);
    expect(find.text('Silindi'), findsOneWidget);
    await wait(tester, 4);
    expect(find.text('Silindi'), findsNothing);
  });

  testWidgets('with a screen reader it stays until it is touched', (
    tester,
  ) async {
    tester.platformDispatcher.accessibilityFeaturesTestValue =
        const FakeAccessibilityFeatures(accessibleNavigation: true);
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    await delete(tester);
    await wait(tester, 20);
    await tester.tap(find.text('Geri al'));
    await wait(tester, 1);
    expect(find.text('Silindi'), findsNothing);
  });

  testWidgets('leaves room for what is needed below it', (tester) async {
    await delete(tester);
    final usual = tester.getBottomLeft(find.text('Silindi')).dy;
    await delete(tester, above: 80);
    expect(tester.getBottomLeft(find.text('Silindi')).dy, usual - 80);
  });

  group('the button', () {
    Future<void> show(
      WidgetTester tester, {
      Look look = Look.tr,
      String words = 'Silindi',
      VoidCallback? onAction,
    }) async {
      await pumpFb(
        tester,
        (_) => FbPage(
          body: Builder(
            builder: (context) => FbButton(
              'Sil',
              onPressed: () => showFbToast(
                context,
                words,
                actionLabel: 'Geri al',
                onAction: onAction,
              ),
            ),
          ),
        ),
        look: look,
      );
      await tester.tap(find.text('Sil'));
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
    }

    Rect boxOf(WidgetTester tester, String text) =>
        tester.getRect(find.text(text));

    testWidgets('stands beside the words, on a bar of 48', (tester) async {
      await show(tester);
      final words = boxOf(tester, 'Silindi');
      final button = boxOf(tester, 'Geri al');
      expect(button.center.dy, moreOrLessEquals(words.center.dy, epsilon: 1));
      expect(words.left, 36);
      expect(button.right, 360 - 36);
      final bar = find.ancestor(
        of: find.text('Silindi'),
        matching: find.byType(OverflowBar),
      );
      expect(tester.getSize(bar).height, 48);
    });

    testWidgets('begins at the left in Arabic', (tester) async {
      await show(tester, look: Look.ar);
      expect(boxOf(tester, 'Silindi').right, 360 - 36);
      expect(boxOf(tester, 'Geri al').left, 36);
    });

    testWidgets('goes below the words when they need the line', (tester) async {
      const words = 'Bu ilaç bütün günlerden ve bütün saatlerden silindi';
      await show(tester, look: Look.trHuge, words: words);
      final long = boxOf(tester, words);
      final button = boxOf(tester, 'Geri al');
      expect(button.top, greaterThan(long.bottom));
      expect(button.left, long.left);
    });

    testWidgets('does it once, however often it is touched', (tester) async {
      var times = 0;
      await show(tester, onAction: () => times++);
      await tester.tap(find.text('Geri al'));
      await tester.pump(const Duration(milliseconds: 20));
      await tester.tap(find.text('Geri al'), warnIfMissed: false);
      await tester.pumpAndSettle();
      expect(times, 1);
      expect(find.text('Silindi'), findsNothing);
    });
  });
}
