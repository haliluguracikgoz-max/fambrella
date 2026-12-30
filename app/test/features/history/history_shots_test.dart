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
}
