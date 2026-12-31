import 'package:flutter/widgets.dart' show Scrollable;

import '../../support/app.dart';
import '../../support/below_arrow.dart';
import 'days.dart';

void main() {
  const path = '/member/mehmet/history';

  FbMap map(WidgetTester tester) => tester.widget(find.byType(FbMap));

  /// The middle of what the sheet leaves free.
  GeoPoint middle(WidgetTester tester) => map(tester).controller!.center.value!;

  /// Where the lit face stands on the map.
  GeoPoint lit(WidgetTester tester) =>
      map(tester).items.whereType<MapPerson>().single.at;

  Future<void> open(
    WidgetTester tester,
    TestApp app, {
    String path = path,
  }) async {
    teachDays(app, 'mehmet', [mehmetToday().json, mehmetYesterday().json]);
    await app.open(tester, path: path);
    await tester.pumpAndSettle();
  }

  Future<void> openYesterday(WidgetTester tester, TestApp app) async {
    await open(tester, app);
    await tester.tap(find.text('Dün'));
    await tester.pumpAndSettle();
  }

  testApp('thirty days are there for everybody, the newest first', (
    tester,
    app,
  ) async {
    await open(tester, app);
    final days = tester.widget<FbChipRow>(find.byType(FbChipRow)).children;
    expect(days, hasLength(30));
    expect(find.text('Bugün'), findsOneWidget);
    expect(find.text('Dün'), findsOneWidget);
    expect(find.text('Pzt 28'), findsOneWidget);
  });

  testApp(
    'in Arabic a day has its whole name, one letter beside a number says nothing',
    (tester, app) async {
      await open(tester, app);
      expect(find.text('الاثنين\u00A028'), findsOneWidget);
    },
    look: Look.ar,
  );

  testApp('somebody who has only just joined has no days before that', (
    tester,
    app,
  ) async {
    teachDays(app, 'mehmet', [mehmetToday(availableFrom: todayDay).json]);
    await app.open(tester, path: path);
    await tester.pumpAndSettle();
    expect(find.text('Bugün'), findsOneWidget);
    expect(find.text('Dün'), findsNothing);
  });

  testApp('another day is asked for when somebody chooses it', (
    tester,
    app,
  ) async {
    await openYesterday(tester, app);
    expect(find.text('Mehmet dün 2 yerdeydi'), findsOneWidget);
    expect(
      {
        for (final request in app.server.called(
          'GET $familyPath/members/mehmet/history',
        ))
          request.query['day'],
      },
      {'2026-12-30', '2026-12-29'},
    );
  });

  testApp('a stay that is touched is lit in the list and on the map', (
    tester,
    app,
  ) async {
    await openYesterday(tester, app);
    // Where somebody was longest is lit first.
    expect(lit(tester).distanceTo(workAt), lessThan(1));

    await tester.tap(find.text('Ev').first);
    await tester.pumpAndSettle();
    expect(lit(tester).distanceTo(homeAt), lessThan(1));
    expect(middle(tester).distanceTo(homeAt), lessThan(60));
    final rows = tester.widget<DayRows>(find.byType(DayRows));
    expect(rows.lit?.at.distanceTo(homeAt), lessThan(1));
    expect(
      tester.getCenter(find.text('18:41')).dy,
      inInclusiveRange(490, 790),
      reason: 'The row stays in sight below the days',
    );
  });

  testApp('a place that is touched on the map is lit in the list', (
    tester,
    app,
  ) async {
    await openYesterday(tester, app);
    map(tester).items
        .whereType<MapPlace>()
        .firstWhere((place) => place.name == 'Ev')
        .onTap!();
    await tester.pumpAndSettle();
    final rows = tester.widget<DayRows>(find.byType(DayRows));
    expect(rows.lit?.at.distanceTo(homeAt), lessThan(1));
    expect(lit(tester).distanceTo(homeAt), lessThan(1));
  });

  testApp('a way that is touched fills the map', (tester, app) async {
    await openYesterday(tester, app);
    await tester.tap(find.textContaining('Yürüyerek'));
    await tester.pumpAndSettle();
    final bounds = GeoBounds.of(toTheBridge);
    final at = middle(tester);
    expect(at.lat, inInclusiveRange(bounds.south, bounds.north));
    expect(at.lng, inInclusiveRange(bounds.west, bounds.east));
    expect(
      lit(tester).distanceTo(workAt),
      lessThan(1),
      reason: 'A way is no place, so the face stays where it is',
    );
  });

  testApp('of two ways without a stay between only the one touched is shown', (
    tester,
    app,
  ) async {
    teachDays(app, 'mehmet', [mehmetToday().json, onFootAndByFerry().json]);
    await app.open(tester, path: path);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Dün'));
    await tester.pumpAndSettle();
    expect(map(tester).items.whereType<MapLine>(), hasLength(1));
    expect(
      map(tester).items.whereType<MapDot>(),
      isEmpty,
      reason: 'Nothing is unknown where one way becomes the other',
    );

    Future<void> shows(String row, List<GeoPoint> way) async {
      await tester.ensureVisible(find.text(row));
      await tester.pumpAndSettle();
      await tester.tap(find.text(row));
      await tester.pumpAndSettle();
      final bounds = GeoBounds.of(way);
      final corners = (
        GeoPoint(bounds.south, bounds.west),
        GeoPoint(bounds.north, bounds.east),
      );
      final center = GeoPoint(
        (bounds.south + bounds.north) / 2,
        (bounds.west + bounds.east) / 2,
      );
      expect(
        middle(tester).distanceTo(center),
        lessThan(corners.$1.distanceTo(corners.$2) / 10),
        reason: row,
      );
    }

    await shows('Yürüyerek 1,4 km', toWork.sublist(0, 3));
    await shows('Araçla 4,6 km', toWork.sublist(2, 7));
    await shows('Yürüyerek 1 km', toWork.sublist(6));
  });

  for (final look in [Look.tr, Look.trHuge]) {
    testApp('pulled up it ends 8 below the arrow, $look', look: look, (
      tester,
      app,
    ) async {
      await openYesterday(tester, app);
      await tester.drag(find.byType(FbTitle), const Offset(0, -500));
      await tester.pumpAndSettle();
      expectBelowArrow(tester);
    });
  }

  for (final language in FbLanguage.values) {
    final look = Look(language: language, textScale: 2);
    testApp(
      'a long stay keeps its place and its time whole, $look',
      look: look,
      (tester, app) async {
        await open(tester, app);
        await tester.tap(find.byType(FbChip).at(1));
        await tester.pumpAndSettle();
        final work = find.text(app.l10n.corePlaceWork);
        await Scrollable.ensureVisible(tester.element(work), alignment: 0.5);
        await tester.pumpAndSettle();

        final time = find.text(
          FbFormat(language).duration(const Duration(hours: 8, minutes: 34)),
        );
        final area = tester.getRect(time);
        expect(area.left, greaterThanOrEqualTo(0));
        expect(area.right, lessThanOrEqualTo(look.size.width));
        expect(tester.getRect(work).overlaps(area), isFalse);
        expectWholeWords(tester);
      },
    );
  }

  testApp('an address with a moment lights what happened then', (
    tester,
    app,
  ) async {
    await open(
      tester,
      app,
      path: Links.memberHistory(
        'mehmet',
        at: todayDay.add(const Duration(hours: 9)),
      ),
    );
    expect(lit(tester).distanceTo(toWork[2]), lessThan(1));
  });

  for (final look in [Look.tr, Look.deLarge, Look.trHuge]) {
    testApp('a day without anything is said whole, $look', look: look, (
      tester,
      app,
    ) async {
      double sheet() => tester.getTopLeft(find.byType(FbHandle)).dy;

      teachDays(app, 'mehmet', [mehmetToday().json, emptyDay(yesterday)]);
      await app.open(tester, path: path);
      await tester.pumpAndSettle();
      final before = sheet();
      final padding = map(tester).padding.bottom;

      await tester.tap(find.byType(FbChip).at(1));
      await tester.pumpAndSettle();
      final words = tester.getBottomLeft(find.text(app.l10n.historyEmptyBody));
      expect(words.dy, lessThan(look.size.height - 24));
      final isLarge = look.textScale > 1;
      expect(sheet(), isLarge ? lessThan(before) : before);
      expect(
        map(tester).padding.bottom,
        isLarge ? greaterThan(padding) : padding,
      );

      await tester.tap(find.byType(FbChip).first);
      await tester.pumpAndSettle();
      expect(sheet(), closeTo(before, 1));
      expect(map(tester).padding.bottom, closeTo(padding, 1));
    });
  }

  testApp('a day that cannot be fetched can be tried again', (
    tester,
    app,
  ) async {
    app.server.on(
      'GET $familyPath/members/mehmet/history',
      (_) => throw const FakeError(500, 'internal'),
    );
    await app.open(tester, path: path);
    await tester.settle();
    teachDays(app, 'mehmet', [mehmetToday().json]);
    await tester.tap(find.text(app.l10n.coreRetry));
    await tester.pumpAndSettle();
    expect(find.byType(DayRows), findsOneWidget);
  });
}
