import 'dart:async';

import 'package:flutter/material.dart' show TextField;

import '../../support/app.dart';
import 'meds_samples.dart';

const _nermin = '/meds/of/nermin';
const _short = [Look.tr, Look.trHuge];

void _own(TestApp app) => MedsServer(app, [
  antibiotic(),
  magnesium(),
  bloodPressure(),
  calcium(),
  heartPill(),
]);

void _nerminMissed(TestApp app) => MedsServer(
  app,
  [antibiotic(), bloodPressure(left: 5), calcium()],
  went: const {
    'pressure': {'-1 21:00': 'missed', '0 09:00': 'missed'},
  },
);

Future<void> _tap(WidgetTester tester, Finder what) async {
  await tester.ensureVisible(what);
  await tester.pump();
  await tester.tap(what);
  await tester.settle();
}

void main() {
  shotGroup('meds');

  // One's own page.
  shotScreen('meds', 'due', '/meds', prepare: _own);
  shotScreen(
    'meds',
    'missed',
    '/meds',
    prepare: (app) => MedsServer(
      app,
      [antibiotic(), thyroid(), magnesium(), bloodPressure()],
      went: const {
        'thyroid': {'0 07:00': 'missed', '-2 07:00': 'missed'},
        'antibiotic': {'0 09:30': 'taken'},
        'pressure': {'0 09:00': 'missed'},
      },
    ),
  );
  shotScreen(
    'meds',
    'several',
    '/meds',
    looks: const [Look.tr, Look.en],
    prepare: (app) => MedsServer(app, [
      antibiotic(),
      medJson('vitamin', name: 'D vitamini', dose: '3 damla'),
      medJson('iron', name: 'Demir ilacı', dose: '1 tablet', left: 3),
    ]),
  );
  shotScreen(
    'meds',
    'several opened',
    '/meds',
    prepare: (app) => MedsServer(app, [
      antibiotic(),
      medJson('vitamin', name: 'D vitamini', dose: '3 damla'),
    ]),
    act: (tester, app) async {
      await _tap(tester, find.byType(FbTimeRow));
      await _tap(tester, find.text(app.l10n.medsTook).last);
    },
  );
  shotScreen(
    'meds',
    'answered',
    '/meds',
    looks: const [Look.tr, Look.trDark, Look.en],
    prepare: _own,
    act: (tester, app) => _tap(tester, find.text(app.l10n.medsTook)),
  );
  shotScreen(
    'meds',
    'done',
    '/meds',
    looks: const [Look.tr],
    prepare: (app) => MedsServer(app, [thyroid()]),
  );
  shotScreen('meds', 'empty', '/meds', prepare: (app) => MedsServer(app, []));
  shotScreen(
    'meds',
    'only others',
    '/meds',
    looks: _short,
    prepare: (app) => MedsServer(app, [bloodPressure(), heartPill()]),
  );
  shotScreen(
    'meds',
    'loading',
    '/meds',
    looks: const [Look.tr],
    prepare: (app) {
      for (final part in ['meds', 'doses']) {
        app.server.on(
          'GET $familyPath/$part',
          (_) => Completer<Object?>().future,
        );
      }
    },
  );
  shotScreen(
    'meds',
    'offline',
    '/meds',
    looks: _short,
    prepare: (app) => app.setOnline(false),
  );

  // Somebody else.
  shotScreen('meds', 'other missed', _nermin, prepare: _nerminMissed);
  shotScreen(
    'meds',
    'other to look at',
    _nermin,
    me: 'zeynep',
    looks: const [Look.tr],
    prepare: (app) {
      app.server.answer(
        'GET $familyPath',
        familyJson(
          me: 'zeynep',
          change: {
            'nermin': {
              'closeContactIds': ['ayse', 'zeynep'],
            },
          },
        ),
      );
      _nerminMissed(app);
    },
  );
  shotScreen(
    'meds',
    'other waiting',
    _nermin,
    looks: _short,
    prepare: (app) => MedsServer(app, [
      medJson(
        'pressure',
        of: 'nermin',
        name: 'Tansiyon ilacı',
        times: ['09:00', '21:00'],
        since: 0,
        waiting: true,
      ),
    ]),
  );
  shotScreen(
    'meds',
    'other empty',
    _nermin,
    looks: _short,
    prepare: (app) => MedsServer(app, []),
  );
  shotScreen(
    'meds',
    'long words',
    '/meds',
    looks: const [Look.tr, Look.ar, Look.trHuge],
    prepare: (app) => MedsServer(app, [
      medJson(
        'long',
        name: 'Asetilsalisilik asit 100 mg enterik kaplı (uzun süreli)',
        dose: '2 enterik kaplı tablet',
        note: 'kahvaltıdan yarım saat sonra, bol suyla',
        times: ['09:30', '12:00', '15:00', '18:00', '21:00', '23:30'],
        left: 4,
        perDose: 2,
      ),
      medJson('mg', name: 'Parol 500 mg', times: ['22:00'], left: 0),
    ]),
  );

  // The page a medicine is added on.
  shotScreen('meds', 'add', '/meds/add', prepare: _own);
  Future<void> fill(WidgetTester tester, TestApp app) async {
    await tester.enterText(find.byType(TextField), 'Kolesterol ilacı');
    await tester.settle();
    await _tap(tester, find.textContaining('21:00'));
    await _tap(tester, find.text(app.l10n.medsBoxAsk));
    await tester.enterText(find.byType(TextField).last, '30');
    await tester.settle();
    await _tap(tester, find.text(app.l10n.coreDone));
  }

  shotScreen(
    'meds',
    'add filled in',
    '/meds/add?for=nermin',
    prepare: (app) => MedsServer(app, [bloodPressure(), calcium()]),
    act: fill,
  );
  shotScreen(
    'meds',
    'amount',
    '/meds/add',
    prepare: _own,
    act: (tester, app) => _tap(tester, find.byIcon(FbIcons.pill)),
  );
  shotScreen(
    'meds',
    'days',
    '/meds/add',
    prepare: _own,
    act: (tester, app) async {
      await _tap(tester, find.byIcon(FbIcons.calendarBlank));
      await _tap(tester, find.text(app.l10n.medsCertainDays));
    },
  );
  shotScreen(
    'meds',
    'days every few',
    '/meds/add',
    looks: _short,
    prepare: _own,
    act: (tester, app) async {
      await _tap(tester, find.byIcon(FbIcons.calendarBlank));
      await _tap(tester, find.text(app.l10n.medsEveryFewDays));
    },
  );
  shotScreen(
    'meds',
    'box',
    '/meds/add',
    looks: const [Look.tr, Look.trDark, Look.ar],
    prepare: _own,
    act: (tester, app) => _tap(tester, find.byIcon(FbIcons.package)),
  );
  shotScreen('meds', 'change', '/meds/antibiotic/edit', prepare: _own);
  shotScreen(
    'meds',
    'new box',
    '/meds/antibiotic/edit',
    prepare: _own,
    act: (tester, app) => _tap(tester, find.byIcon(FbIcons.package)),
  );

  // Who hears of a missed dose when Fambrella is off on some phones.
  final off = {'presence': presenceJson('paused', off: true)};
  void Function(TestApp) having(Map<String, Json> change) => (app) {
    app.server.answer('GET $familyPath', familyJson(change: change));
    MedsServer(
      app,
      [antibiotic(), magnesium(), bloodPressure(), calcium()],
      went: const {
        'pressure': {'0 09:00': 'missed'},
      },
    );
  };
  final contactOff = having({
    'nermin': {
      'closeContactIds': ['mehmet'],
    },
    'mehmet': off,
  });
  final onlyChildren = having({
    'mehmet': {'role': 'adult', ...off},
    'kemal': off,
  });
  final nobody = having({
    for (final id in everybody)
      if (id != 'ayse') id: off,
  });
  shotScreen(
    'meds',
    'change contact off',
    '/meds/pressure/edit',
    prepare: contactOff,
  );
  shotScreen(
    'meds',
    'change only family',
    '/meds/antibiotic/edit',
    prepare: onlyChildren,
  );
  shotScreen('meds', 'change nobody', '/meds/antibiotic/edit', prepare: nobody);
  shotScreen('meds', 'nobody', '/meds', prepare: nobody);
  shotScreen(
    'meds',
    'other app off',
    _nermin,
    prepare: having({'nermin': off}),
  );
  shotScreen(
    'meds',
    'change app off',
    '/meds/pressure/edit',
    prepare: having({'nermin': off}),
  );
  shotScreen(
    'meds',
    'others app off',
    '/meds',
    looks: _short,
    prepare: having({'nermin': off}),
  );

  // The week.
  void week(TestApp app) => MedsServer(
    app,
    [
      bloodPressure(),
      calcium()
        ..['days'] = {
          'kind': 'weekdays',
          'list': [1, 3, 5],
        },
    ],
    went: const {
      'pressure': {
        '-1 21:00': 'missed',
        '-3 21:00': 'skipped',
        '-4 09:00': 'late',
        '-9 21:00': 'missed',
      },
    },
  );
  shotScreen('meds', 'week', '/meds/week/nermin', prepare: week);
  shotScreen(
    'meds',
    'week all taken',
    '/meds/week/ayse',
    looks: const [Look.tr, Look.en],
    prepare: _own,
  );
  shotScreen(
    'meds',
    'week before',
    '/meds/week/nermin',
    looks: const [Look.tr, Look.en, Look.ar],
    prepare: week,
    act: (tester, app) async {
      final isRtl = app.look == Look.ar;
      await tester.fling(
        find.byType(FbData<Object>),
        Offset(isRtl ? -300 : 300, 0),
        1200,
      );
      await tester.settle();
    },
  );
  shotScreen(
    'meds',
    'dose',
    '/meds/week/nermin',
    prepare: week,
    act: (tester, app) => _tap(tester, find.text(app.l10n.medsMissed)),
  );
  shotScreen(
    'meds',
    'dose fell away',
    '/meds/week/nermin',
    prepare: (app) => MedsServer(
      app,
      [bloodPressure()],
      went: const {
        'pressure': {'-1 21:00': 'fallen'},
      },
    ),
    act: (tester, app) async {
      await _tap(tester, find.text(app.l10n.medsSkipped));
      expect(find.text(app.l10n.medsFellAway), findsOneWidget);
    },
  );
}
