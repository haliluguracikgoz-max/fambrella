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
}
