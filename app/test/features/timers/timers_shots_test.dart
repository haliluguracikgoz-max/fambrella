import '../../support/app.dart';
import '../../support/timers.dart';
import '../mood/mood_samples.dart';

/// The timer as in `docs/SCREENS.md`, "f-safety": Ayşe walks home, Mehmet and Nermin are
/// told when she does not say that she is well.
void main() {
  shotGroup('timers');

  const few = [Look.tr, Look.trDark, Look.deLarge, Look.ar];
  const told = Duration(minutes: 1);

  void shot(
    String name,
    List<Json> timers, {
    String path = '/timers',
    String me = 'ayse',
    List<Look> looks = few,
    Object? family,
    void Function(TestApp app)? prepare,
    Future<void> Function(WidgetTester tester, TestApp app)? act,
  }) => shotScreen(
    'timers',
    name,
    path,
    me: me,
    looks: looks,
    prepare: (app) {
      app.server
        ..answer(
          'GET $familyPath',
          family ??
              familyJson(
                me: me,
                change: {
                  'ayse': {
                    'closeContactIds': ['mehmet', 'nermin'],
                  },
                },
              ),
        )
        ..timers(timers);
      prepare?.call(app);
    },
    act: act,
  );

  shot('start', const [], looks: Look.all);
  shot('start-alone', const [], family: familyJson(who: ['ayse']));
  shot(
    'start-app-off',
    const [],
    family: familyJson(
      change: {
        'ayse': {
          'closeContactIds': ['nermin'],
        },
        'mehmet': {'presence': presenceJson('paused', off: true)},
      },
    ),
  );
  shot(
    'start-many-off',
    const [],
    looks: [Look.tr],
    family: familyJson(
      change: {
        for (final id in ['mehmet', 'can', 'zeynep'])
          id: {'presence': presenceJson('paused', off: true)},
      },
    ),
  );
  shot(
    'start-offline',
    const [],
    act: (tester, app) async {
      app.setOnline(false);
      await tester.settle();
      final l10n = tester.element(find.byType(FbPage).last).l10n;
      await tester.tap(find.widgetWithText(FbButton, l10n.timersStart));
      await tester.settle();
    },
  );
  shot(
    'start-other',
    const [],
    act: (tester, app) async {
      final l10n = tester.element(find.byType(FbPage).last).l10n;
      final other = find.text(l10n.timersOther);
      await tester.reach(other);
      await tester.tap(other);
      await tester.settle();
    },
  );
  shot('running', [timerJson()], looks: Look.all);
  shot('running-long', [
    timerJson(
      minutes: 111,
      note: 'Belgrad Ormanı’nda koşuyorum, telefon çekmeyebilir',
      tells: ['mehmet', 'nermin', 'zeynep', 'can', 'kemal'],
    ),
  ]);
  shot(
    'running-waits',
    [timerJson()],
    act: (tester, app) async {
      app.setOnline(false);
      await tester.settle();
      final l10n = tester.element(find.byType(FbPanelPage)).l10n;
      await tester.tap(find.widgetWithText(FbButton, l10n.timersOk));
      await tester.settle();
    },
  );
  shot('due', [
    timerJson(started: const Duration(minutes: 30, seconds: 18)),
  ], looks: Look.all);
  final alerted = [
    toldJson('mehmet', told, reached: told),
    toldJson('nermin', told),
  ];
  shot('told', [
    timerJson(
      started: const Duration(minutes: 33),
      alerted: told,
      told: alerted,
    ),
  ]);
  shot('stopped', [
    timerJson(status: 'done', finished: Duration.zero, told: alerted),
  ], path: '/timers/timer');
  shot(
    'stopped-lapsed',
    [
      timerJson(
        started: const Duration(hours: 13),
        alerted: const Duration(hours: 12),
        finished: Duration.zero,
        status: 'alerted',
        told: alerted,
      ),
    ],
    path: '/timers/timer',
    looks: const [Look.tr],
  );
  shot(
    'theirs',
    [
      timerJson(
        started: const Duration(minutes: 33),
        alerted: told,
        told: alerted,
      ),
    ],
    path: '/timers/timer',
    me: 'mehmet',
    looks: Look.all,
  );
  shot(
    'theirs-ok',
    [
      timerJson(
        started: const Duration(minutes: 33),
        alerted: told,
        told: alerted,
        status: 'done',
        finished: Duration.zero,
      ),
    ],
    path: '/timers/timer',
    me: 'mehmet',
  );
  // Somebody else has taken the person out of the family: the strip leads to the timer.
  final apart = personalTimerJson(timerJson(), me: 'ayse');
  shot(
    'apart',
    const [],
    path: withoutFamily,
    prepare: (app) => app
      ..isOut()
      ..server.personalTimers([apart]),
  );
  shot(
    'apart-theirs',
    const [],
    path: '/timers/timer',
    me: 'mehmet',
    prepare: (app) => app
      ..isOut()
      ..server.personalTimers([
        personalTimerJson(
          timerJson(
            started: const Duration(minutes: 33),
            alerted: told,
            told: alerted,
          ),
          me: 'mehmet',
          point: pointJson(
            const GeoPoint(41.0, 29.0),
            when: ago(const Duration(minutes: 2)),
          ),
          place: 'Moda, Kadıköy',
        ),
      ]),
  );
  shot(
    'leaving',
    const [],
    path: Links.family,
    me: 'mehmet',
    prepare: (app) => app.server.personalTimers([
      personalTimerJson(timerJson(of: 'mehmet'), me: 'mehmet'),
    ]),
    act: (tester, app) async {
      final l10n = tester.element(find.byType(FbPage).last).l10n;
      await tester.tap(find.byTooltip(l10n.coreMore));
      await tester.settle();
      await tester.tap(find.text(l10n.familyLeave));
      await tester.settle();
    },
  );
  shot(
    'account',
    const [],
    path: '${Links.settings}/delete',
    prepare: (app) => app.server.personalTimers([apart]),
  );
  shot('home-due', [
    timerJson(started: const Duration(minutes: 31)),
  ], path: Links.home);
  shot(
    'today',
    [timerJson()],
    path: Links.today,
    prepare: (app) {
      teachMoods(app);
      for (final none in const ['meds', 'doses', 'events', 'lists']) {
        app.server.answer('GET $familyPath/$none', listToJson([]));
      }
    },
  );
}
