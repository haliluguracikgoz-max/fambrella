import 'dart:ui' show Size;

import '../../support/app.dart';
import '../mood/mood_samples.dart';
import 'today_samples.dart';

void main() {
  void teach(
    TestApp app,
    List<TodayItem> Function(WidgetRef ref) items, {
    bool answered = false,
    DateTime? savedAt,
    ApiError? problem,
    bool isLoading = false,
  }) {
    teachMoods(app, answered: answered);
    teachToday(
      app,
      items: (_, ref) => TodayItems(
        items(ref),
        savedAt: savedAt,
        problem: problem,
        isLoading: isLoading,
      ),
      adds: [
        for (final (i, (icon, words)) in const [
          (FbIcons.calendarBlank, 'Randevu'),
          (FbIcons.checkCircle, 'Yapılacak'),
          (FbIcons.pill, 'İlaç'),
        ].indexed)
          TodayAdd(
            order: i,
            icon: icon,
            label: (_) => words,
            path: '/sample/$i',
          ),
      ],
    );
  }

  List<TodayItem> day(WidgetRef ref) => [
    dose(6, 0, TodayStatus.done),
    dose(9, 30, TodayStatus.due),
    event(
      15,
      30,
      'Diş hekimi',
      place: 'Bahariye',
      people: people(ref, ['can']),
    ),
    event(
      19,
      30,
      'Akşam yemeği',
      place: 'Kuzguncuk',
      people: people(ref, ['nermin', 'kemal', 'mehmet', 'zeynep']),
    ),
    task('Kombi servisini ara'),
    task('Mandalina ve kestane al'),
  ];

  shotGroup('today');
  shotScreen('today', 'day', Links.today, prepare: (app) => teach(app, day));
  shotScreen(
    'today',
    'nothing',
    Links.today,
    prepare: (app) => teach(app, (_) => []),
  );
  shotScreen(
    'today',
    'answered',
    Links.today,
    looks: [
      Look.tr,
      Look.trDark,
      Look.ar,
      Look.trHuge.copyWith(size: const Size(360, 1700)),
    ],
    prepare: (app) => teach(app, day, answered: true),
  );
  shotScreen(
    'today',
    'just answered',
    Links.today,
    looks: const [Look.tr, Look.de],
    prepare: (app) => teach(app, day),
    act: (tester, app) async {
      final face = find.bySemanticsLabel(app.l10n.moodLevel(level: '4'));
      await tester.ensureVisible(face);
      await tester.pump();
      await tester.tap(face);
    },
  );
  shotScreen(
    'today',
    'busy',
    Links.today,
    looks: const [Look.tr, Look.trDark, Look.ar, Look.deLarge],
    prepare: (app) => teach(
      app,
      (ref) => [
        question('Nasılsın?', from: people(ref, ['nermin'])),
        trip('Eve yolculuk'),
        birthday(
          'Nermin 71 yaşında',
          person: people(ref, ['nermin']).firstOrNull,
        ),
        dose(6, 0, TodayStatus.done, name: 'Vitamin'),
        dose(7, 0, TodayStatus.done, name: 'Demir'),
        dose(8, 30, TodayStatus.missed),
        task('Faturayı öde', at: todayAt(12)),
        event(
          15,
          30,
          'Diş hekimi ve ardından okulda çok uzun bir veli toplantısı',
          place: 'Bahariye',
          people: people(ref, ['can', 'zeynep']),
        ),
        task('Mandalina ve kestane al', isDone: true),
      ],
      answered: true,
    ),
  );
  shotScreen(
    'today',
    'offline',
    Links.today,
    looks: const [Look.tr],
    prepare: (app) => teach(app, day, savedAt: todayAt(8, 20)),
  );
  shotScreen(
    'today',
    'a part is missing',
    Links.today,
    looks: const [Look.tr],
    prepare: (app) =>
        teach(app, day, problem: const ApiError(ApiErrorCode.unknown)),
  );
  shotScreen(
    'today',
    'loading',
    Links.today,
    looks: const [Look.tr],
    prepare: (app) => teach(app, (_) => [], isLoading: true),
  );
  shotScreen(
    'today',
    'adding',
    Links.today,
    looks: const [Look.tr],
    prepare: (app) => teach(app, day),
    act: (tester, _) => tester.tap(find.byIcon(FbIcons.plus)),
  );
}
