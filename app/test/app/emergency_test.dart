import 'package:flutter/material.dart';

import '../support/app.dart';

/// The one button of this app that has to work, on the real page and in the real app.
void main() {
  Finder bigButton() => find.descendant(
    of: find.byType(FbShelter),
    matching: find.byType(FbHoldButton),
  );

  bool isCalled(TestApp app) =>
      app.phone.alert.calls.any((call) => call.startsWith('startSos'));

  for (final look in const [Look.tr, Look.ar, Look.trHuge]) {
    testApp('holding the big button calls for help, $look', look: look, (
      tester,
      app,
    ) async {
      await app.open(tester, path: Links.emergency);
      await tester.pumpAndSettle();
      final finger = await holdDown(
        tester,
        bigButton(),
        const Duration(milliseconds: 1900),
      );
      expect(isCalled(app), isFalse);
      await tester.pump(const Duration(milliseconds: 200));
      await finger.up();
      await tester.pump(const Duration(seconds: 1));
      expect(isCalled(app), isTrue);
    });
  }

  testApp('also at its rim, where a trembling hand lands', (tester, app) async {
    await app.open(tester, path: Links.emergency);
    await tester.pumpAndSettle();
    final button = tester.getRect(bigButton());
    final finger = await tester.startGesture(
      button.center.translate(0, button.height * 0.42),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 2100));
    await finger.up();
    await tester.pump(const Duration(seconds: 1));
    expect(isCalled(app), isTrue);
  });

  testApp('letting go early calls nobody and says why', (tester, app) async {
    await app.open(tester, path: Links.emergency);
    await tester.pumpAndSettle();
    final finger = await holdDown(
      tester,
      bigButton(),
      const Duration(milliseconds: 1200),
    );
    await finger.up();
    await tester.pump(const Duration(milliseconds: 300));
    expect(isCalled(app), isFalse);
    expect(find.text(app.l10n.sosHoldLonger), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
    expect(find.text(app.l10n.sosHoldLonger), findsNothing);
  });

  testApp('the small button in the bar works from every tab', (
    tester,
    app,
  ) async {
    await app.open(tester);
    await tester.pumpAndSettle();
    final small = find.descendant(
      of: find.byType(FbTabBar),
      matching: find.byType(FbHoldButton),
    );
    // A short tap shows the page with everything about emergencies.
    await tester.tap(small);
    await tester.pumpAndSettle();
    expect(app.path, Links.emergency);
    expect(isCalled(app), isFalse);

    app.router.go(Links.menu);
    await tester.pumpAndSettle();
    final finger = await holdDown(
      tester,
      small,
      const Duration(milliseconds: 2100),
    );
    await finger.up();
    await tester.pump(const Duration(seconds: 1));
    expect(isCalled(app), isTrue);
  });
}
