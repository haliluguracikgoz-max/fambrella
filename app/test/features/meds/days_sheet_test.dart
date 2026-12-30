import 'package:fambrella/domain/meds/meds.dart';
import 'package:fambrella/features/meds/ui/days_sheet.dart';
import 'package:flutter/material.dart';

import '../../support/app.dart';
import 'meds_samples.dart';

void main() {
  for (final (look, rows, size) in [
    (Look.tr, 1, 40.0),
    (Look.trHuge, 2, 64.0),
  ]) {
    testApp('the days of the week in rows: $rows', look: look, (
      tester,
      app,
    ) async {
      MedsServer(app, []);
      await app.open(tester, path: '/meds');
      await tester.settle();
      MedDates? chosen;
      final context = tester.element(find.byType(Scaffold).first);
      showDaysSheet(
        context,
        dates: MedDates(const EveryDay()),
        today: DateTime(2026, 12, 30),
      ).then((dates) => chosen = dates).ignore();
      await tester.settle();
      await tester.tap(find.text(app.l10n.medsCertainDays));
      await tester.settle();

      Finder day(String name) => find
          .ancestor(of: find.text(name), matching: find.byType(FbTap))
          .first;
      final week = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
      final places = [for (final name in week) tester.getRect(day(name))];
      expect({for (final place in places) place.top}, hasLength(rows));
      for (final place in places) {
        expect(place.width, moreOrLessEquals(size));
        expect(place.left, greaterThanOrEqualTo(20));
        expect(place.right, lessThanOrEqualTo(340));
      }
      // The lower row stands below the first days of the upper one.
      if (rows == 2) expect(places[4].left, places[0].left);

      // Wednesday is today, so it is chosen already.
      await tester.tap(day('Paz'));
      await tester.pump();
      await tester.tap(find.text(app.l10n.coreDone));
      await tester.settle();
      expect((chosen!.days as ChosenWeekdays).list, {3, 7});
    });
  }
}
