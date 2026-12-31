import 'dart:async';

import 'package:fambrella/features/calendar/ui/month_view.dart';
import 'package:flutter/material.dart';

import '../../support/app.dart';
import 'calendar_samples.dart';

void main() {
  shotGroup('calendar', columns: 6);

  const twoLooks = [Look.tr, Look.trDark];
  Finder day(int number) => find.descendant(
    of: find.byType(MonthView),
    matching: find.text('$number'),
  );
  Future<void> tap(WidgetTester tester, Finder finder) async {
    await tester.reach(finder);
    await tester.tap(finder);
    await tester.settle();
  }

  /// As much as a keyboard takes.
  void showKeyboard(WidgetTester tester) {
    tester.view.viewInsets = const FakeViewPadding(bottom: 2 * 290);
    addTearDown(tester.view.resetViewInsets);
  }

  Future<void> writeDentist(WidgetTester tester, TestApp app) async {
    await tester.enterText(
      find.byType(TextField).first,
      app.look.language == FbLanguage.en ? 'Dental check-up' : 'Diş kontrolü',
    );
    await tester.enterText(find.byType(TextField).at(1), 'Bahariye');
    FocusManager.instance.primaryFocus?.unfocus();
    await tester.pump();
    await tap(tester, find.bySemanticsLabel('Can'));
  }

  // The day, the marks and the words of the lead designer's pictures.
  shotScreen(
    'calendar',
    'month',
    '/calendar',
    prepare: teachCalendar,
    act: (tester, app) => tap(tester, day(31)),
  );
  shotScreen(
    'calendar',
    'event',
    '/calendar/new?day=2027-01-06',
    prepare: teachCalendar,
    act: writeDentist,
  );

  shotScreen(
    'calendar',
    'today',
    '/calendar',
    looks: twoLooks,
    prepare: teachCalendar,
  );
  shotScreen(
    'calendar',
    'next month',
    '/calendar',
    looks: const [Look.tr, Look.en, Look.ar],
    prepare: teachCalendar,
    act: (tester, app) =>
        tap(tester, find.bySemanticsLabel(app.l10n.coreNextMonth)),
  );
  shotScreen(
    'calendar',
    'next days',
    '/calendar/2026-12-31',
    looks: const [Look.tr, Look.trDark, Look.trHuge],
    prepare: teachCalendar,
    act: (tester, app) =>
        tester.drag(find.byType(MonthView), const Offset(0, -600)),
  );
  shotScreen(
    'calendar',
    'new',
    '/calendar/new',
    looks: const [Look.tr, Look.trDark, Look.ar],
    prepare: teachCalendar,
    act: (tester, app) async => showKeyboard(tester),
  );
  shotScreen(
    'calendar',
    'birthday',
    '/calendar/new',
    looks: const [Look.tr, Look.en],
    prepare: teachCalendar,
    act: (tester, app) async {
      await tester.enterText(
        find.byType(TextField).first,
        app.look.language == FbLanguage.en
            ? 'Zeynep’s birthday'
            : 'Zeynep’in doğum günü',
      );
      FocusManager.instance.primaryFocus?.unfocus();
    },
  );
  shotScreen(
    'calendar',
    'of an elder',
    '/calendar/blood_2026-12-31',
    looks: const [Look.tr, Look.trDark, Look.trHuge],
    prepare: teachCalendar,
  );
  shotScreen(
    'calendar',
    'app off',
    '/calendar/new?day=2027-01-06',
    prepare: (app) {
      app.server.answer('GET $familyPath', familyWithAppOff(['nermin']));
      teachCalendar(app);
    },
    act: (tester, app) async {
      await tester.enterText(
        find.byType(TextField).first,
        app.look.language == FbLanguage.en ? 'Eye doctor' : 'Göz doktoru',
      );
      FocusManager.instance.primaryFocus?.unfocus();
      await tester.pump();
      await tap(tester, find.bySemanticsLabel('Nermin'));
    },
  );
  shotScreen(
    'calendar',
    'many apps off',
    '/calendar/dinner_2026-12-31',
    looks: const [Look.tr, Look.trDark, Look.en, Look.ar, Look.trHuge],
    prepare: (app) {
      app.server.answer(
        'GET $familyPath',
        familyWithAppOff(['zeynep', 'can', 'nermin', 'kemal']),
      );
      teachCalendar(app);
    },
  );
  shotScreen(
    'calendar',
    'of others',
    '/calendar/dentist_2027-01-06',
    me: 'zeynep',
    looks: const [Look.tr, Look.trDark, Look.en],
    prepare: teachCalendar,
  );
  shotScreen(
    'calendar',
    'how long',
    '/calendar/new',
    looks: const [Look.tr, Look.trDark, Look.ar],
    prepare: teachCalendar,
    act: (tester, app) => tap(tester, find.byType(FbChip).at(2)),
  );
  shotScreen(
    'calendar',
    'reminders',
    '/calendar/new',
    looks: const [Look.tr, Look.trDark, Look.trHuge],
    prepare: teachCalendar,
    act: (tester, app) => tap(tester, find.byIcon(FbIcons.bell)),
  );
  shotScreen(
    'calendar',
    'repeating',
    '/calendar/new',
    looks: const [Look.tr, Look.trDark, Look.en],
    prepare: teachCalendar,
    act: (tester, app) async {
      await tap(tester, find.byIcon(FbIcons.repeat));
      await tap(tester, find.text(app.l10n.calendarWeekly));
    },
  );
  shotScreen(
    'calendar',
    'which ones',
    '/calendar/basketball_2026-12-26',
    looks: const [Look.tr, Look.trDark, Look.en],
    prepare: teachCalendar,
    act: (tester, app) =>
        tap(tester, find.bySemanticsLabel(app.l10n.coreDelete)),
  );
  for (final path in const ['/calendar/2026-12-31', '/calendar/party']) {
    shotScreen(
      'calendar',
      path.endsWith('party') ? 'long and many' : 'month of twelve',
      path,
      looks: const [Look.tr, Look.trHuge],
      prepare: _teachTwelve,
    );
  }
  shotScreen(
    'calendar',
    'quiet month',
    '/calendar',
    looks: const [Look.tr, Look.en],
    prepare: (app) => teachCalendar(app, times: []),
  );
  shotScreen(
    'calendar',
    'offline',
    '/calendar',
    looks: twoLooks,
    prepare: teachCalendar,
    act: (tester, app) async {
      app.setOnline(false);
      app.server.emit('calendar.changed', {'eventId': 'any'});
      await tester.pump(const Duration(seconds: 1));
    },
  );
  shotScreen(
    'calendar',
    'never seen',
    '/calendar',
    looks: const [Look.tr],
    prepare: (app) => app.setOnline(false),
  );
  shotScreen(
    'calendar',
    'loading',
    '/calendar',
    looks: twoLooks,
    prepare: (app) => app.server.on(
      'GET $familyPath/events',
      (_) => Completer<Object?>().future,
    ),
  );
  shotScreen(
    'calendar',
    'gone',
    '/calendar/gone',
    looks: const [Look.tr],
    prepare: teachCalendar,
  );
}

/// Twelve people, two of them with names that do not fit anywhere.
void _teachTwelve(TestApp app) {
  const more = {
    'selin': 'Selin',
    'burak': 'Burak',
    'hasan': 'Hasan',
    'max': 'Maximilian-Alexander',
    'uroma': 'Büyükanneannem Nermin',
  };
  final family = familyJson(who: [...everybody, 'elif']);
  (family['members']! as List).addAll(<Json>[
    for (final MapEntry(:key, :value) in more.entries)
      {...memberJson('elif'), 'id': key, 'displayName': value},
  ]);
  app.server.answer('GET $familyPath', family);
  teachCalendar(
    app,
    times: [
      eventJson(
        'party',
        'Büyükanneannemin doksan beşinci yaşını kutluyoruz',
        inDays: 1,
        hour: 18,
        minutes: 420,
        place: 'Kadıköy Belediyesi Barış Manço Kültür Merkezi',
        who: [...everybody, 'elif', ...more.keys],
      ),
      eventJson(
        'moving',
        'Taşınma',
        inDays: -1,
        days: 4,
        who: ['ayse', 'mehmet', ...more.keys],
      ),
    ],
  );
}
