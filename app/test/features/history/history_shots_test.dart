import 'dart:async';

import 'package:flutter/widgets.dart' show Scrollable;

import '../../support/app.dart';
import 'days.dart';

void main() {
  shotGroup('history', columns: 6);
  const path = '/member/mehmet/history';

  Finder day(TestApp app, String word) =>
      find.text(FbFormat(app.look.language).sentence(word));
  Future<void> openYesterday(WidgetTester tester, TestApp app) =>
      tester.tap(day(app, app.l10n.coreYesterday));

  shotScreen(
    'history',
    'yesterday',
    path,
    prepare: (app) =>
        teachDays(app, 'mehmet', [mehmetToday().json, mehmetYesterday().json]),
    act: openYesterday,
  );

  shotScreen(
    'history',
    'today',
    path,
    looks: const [Look.tr, Look.trDark, Look.en],
    prepare: (app) =>
        teachDays(app, 'mehmet', [mehmetToday().json, mehmetYesterday().json]),
  );

  shotScreen(
    'history',
    'empty',
    path,
    prepare: (app) =>
        teachDays(app, 'mehmet', [mehmetToday().json, emptyDay(yesterday)]),
    act: openYesterday,
  );

  const few = [Look.tr, Look.trDark, Look.en];

  void bothDays(TestApp app) =>
      teachDays(app, 'mehmet', [mehmetToday().json, mehmetYesterday().json]);

  shotScreen(
    'history',
    'other_stay',
    path,
    looks: few,
    prepare: bothDays,
    act: (tester, app) async {
      await openYesterday(tester, app);
      await tester.settle();
      await tester.tap(find.text(app.l10n.corePlaceHome).first);
    },
  );

  shotScreen(
    'history',
    'way',
    path,
    looks: const [Look.tr, Look.trDark],
    prepare: bothDays,
    act: (tester, app) async {
      await openYesterday(tester, app);
      await tester.settle();
      final way = find.textContaining(
        FbFormat(app.look.language).distance(1200),
      );
      await tester.reach(way);
      await tester.tap(way);
    },
  );

  shotScreen(
    'history',
    'two_ways',
    path,
    looks: const [Look.tr, Look.trHuge],
    prepare: (app) =>
        teachDays(app, 'mehmet', [mehmetToday().json, onFootAndByFerry().json]),
    act: openYesterday,
  );

  shotScreen(
    'history',
    'pulled',
    path,
    looks: const [Look.tr, Look.trHuge],
    prepare: bothDays,
    act: (tester, app) async {
      await openYesterday(tester, app);
      await tester.settle();
      await tester.drag(find.byType(FbTitle), const Offset(0, -350));
    },
  );

  shotScreen(
    'history',
    'long_stay',
    path,
    looks: const [Look.tr, Look.trHuge],
    prepare: bothDays,
    act: (tester, app) async {
      await openYesterday(tester, app);
      await tester.settle();
      await tester.drag(find.byType(FbTitle), const Offset(0, -350));
      await tester.settle();
      await Scrollable.ensureVisible(
        tester.element(find.text(app.l10n.corePlaceWork)),
        alignment: 0.6,
      );
    },
  );

  shotScreen(
    'history',
    'mine',
    '/member/ayse/history',
    looks: few,
    prepare: (app) => teachDays(app, 'ayse', [
      (Recorded(todayDay)
            ..stay('00:00', '08:10', at: homeAt, place: homePlace)
            ..move('08:10', '08:52', 6900, 'vehicle', toWork)
            ..stay('08:52', '09:41', at: workAt, place: workPlace))
          .json,
    ]),
  );

  shotScreen(
    'history',
    'long_name',
    '/member/uroma/history',
    looks: const [Look.tr, Look.trLarge, Look.trHuge],
    prepare: (app) {
      app.server.answer('GET $familyPath', familyJson(who: largeFamily));
      teachDays(app, 'uroma', [mehmetToday().json]);
    },
  );

  shotScreen(
    'history',
    'first_day',
    path,
    looks: const [Look.tr],
    prepare: (app) =>
        teachDays(app, 'mehmet', [mehmetToday(availableFrom: todayDay).json]),
  );

  shotScreen(
    'history',
    'loading',
    path,
    looks: const [Look.tr, Look.trDark],
    prepare: (app) => app.server.on(
      'GET $familyPath/members/mehmet/history',
      (_) => Completer<Object?>().future,
    ),
  );

  shotScreen(
    'history',
    'offline',
    path,
    looks: few,
    prepare: (app) => app.server.on(
      'GET $familyPath/members/mehmet/history',
      (_) => throw const LostAnswer(),
    ),
  );

  shotScreen(
    'history',
    'error',
    path,
    looks: few,
    prepare: (app) => app.server.on(
      'GET $familyPath/members/mehmet/history',
      (_) => throw FakeError(
        500,
        'internal',
        message: app.look.language == FbLanguage.tr
            ? 'Bizde bir şey ters gitti.'
            : 'Something went wrong on our side.',
      ),
    ),
  );
}
