import 'package:fambrella/app/gone_page.dart';
import 'package:flutter/material.dart' show Tooltip;

import '../support/app.dart';

/// Whatever can be tapped leads somewhere, and from there a way leads back.
void main() {
  /// The arrow, or the cross of a page that is only looked at.
  Finder wayBack(TestApp app) => find.byWidgetPredicate(
    (widget) =>
        widget is Tooltip &&
        [app.l10n.coreBack, app.l10n.coreClose].contains(widget.message),
  );

  Future<void> thereAndBack(
    WidgetTester tester,
    TestApp app,
    String row, {
    required String from,
  }) async {
    await tester.tap(find.text(row));
    await tester.settle();
    expect(app.path, isNot(from), reason: '"$row" does nothing');
    expect(find.byType(GonePage), findsNothing, reason: '"$row" leads nowhere');
    expect(wayBack(app), findsWidgets, reason: '"$row" has no way back');
    await tester.tap(wayBack(app).first);
    await tester.settle();
    expect(app.path, from, reason: '"$row" does not lead back');
  }

  testApp('every row of the menu opens a page that leads back', (
    tester,
    app,
  ) async {
    await app.open(tester, path: Links.menu);
    await tester.settle();
    final rows = [
      for (final row in tester.widgetList<FbRow>(find.byType(FbRow))) row.title,
    ];
    expect(rows, hasLength(greaterThan(8)));
    for (final row in rows) {
      await tester.ensureVisible(find.text(row));
      await tester.settle();
      await thereAndBack(tester, app, row, from: Links.menu);
    }
  });

  testApp('so does everything that Bugün can add', (tester, app) async {
    await app.open(tester, path: Links.today);
    await tester.settle();
    final things = [
      for (final module in app.read(featureModulesProvider))
        for (final add in module.today?.adds ?? const <TodayAdd>[])
          add.label(app.l10n),
    ];
    expect(things, hasLength(greaterThan(1)));
    for (final thing in things) {
      await tester.tap(find.byTooltip(app.l10n.coreAdd));
      await tester.settle();
      await thereAndBack(tester, app, thing, from: Links.today);
    }
  });
}
