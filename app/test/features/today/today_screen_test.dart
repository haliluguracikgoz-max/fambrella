import 'package:fambrella/features/mood/ui/mood_today.dart';

import '../../support/app.dart';
import '../mood/mood_samples.dart';
import 'today_samples.dart';

void main() {
  testApp('everything in the order of the day, then the mood', (
    tester,
    app,
  ) async {
    teachMoods(app, answered: false);
    teachToday(
      app,
      items: (_, ref) => TodayItems([
        task('Kombi servisini ara'),
        event(15, 30, 'Diş hekimi', people: people(ref, ['can'])),
        birthday('Nermin 71 yaşında'),
        trip('İşe yolculuk'),
        dose(9, 30, TodayStatus.due),
        question('Nasılsın?'),
      ]),
    );
    await app.open(tester, path: Links.today);
    await tester.settle();
    final tops = [
      for (final words in const [
        '30 Aralık Çarşamba',
        'Nasılsın?',
        'İşe yolculuk',
        'Nermin 71 yaşında',
        'Antibiyotik',
        'Diş hekimi',
        'Kombi servisini ara',
      ])
        tester.getTopLeft(find.text(words)).dy,
      tester.getTopLeft(find.byType(MoodToday)).dy,
    ];
    expect(tops, orderedEquals([...tops]..sort()));
    // One thing is lit, so only one shows its buttons.
    expect(find.text('İyiyim'), findsOneWidget);
    expect(find.text('Aldım'), findsNothing);
  });

  testApp('with nothing it is a quiet day', (tester, app) async {
    teachMoods(app);
    teachToday(app);
    await app.open(tester, path: Links.today);
    await tester.settle();
    expect(find.text('Bugün sakin'), findsOneWidget);
    expect(find.byIcon(FbIcons.plus), findsNothing);
  });

  // The only one with what the real features add. A new one teaches its empty answer.
  testApp('with all features and nothing to do it is a quiet day too', (
    tester,
    app,
  ) async {
    teachMoods(app);
    for (final none in const ['meds', 'doses', 'events', 'lists']) {
      app.server.answer('GET $familyPath/$none', listToJson([]));
    }
    await app.open(tester, path: Links.today);
    await tester.settle();
    expect(
      find.text('Bugün sakin'),
      findsOneWidget,
      reason: 'Nobody has taught the server ${app.server.unanswered}',
    );
  });

  testApp('a second tap out of habit does not take the next dose', (
    tester,
    app,
  ) async {
    final taken = StateProvider((ref) => <String>{});
    teachMoods(app);
    teachToday(
      app,
      items: (_, ref) {
        final done = ref.watch(taken);
        return TodayItems([
          for (final (minute, name) in const [(0, 'Vitamin'), (15, 'Demir')])
            dose(
              9,
              minute,
              done.contains(name) ? TodayStatus.done : TodayStatus.due,
              name: name,
              onTaken: () =>
                  ref.read(taken.notifier).update((d) => {...d, name}),
            ),
        ]);
      },
    );
    await app.open(tester, path: Links.today);
    await tester.settle();
    await tester.tap(find.text('Aldım'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));
    await tester.tap(find.text('Aldım'), warnIfMissed: false);
    await tester.pump(const Duration(milliseconds: 500));
    expect(app.read(taken), {'Vitamin'});

    await tester.tap(find.text('Aldım'));
    await tester.pump();
    expect(app.read(taken), {'Vitamin', 'Demir'});
    await tester.settle();
  });

  testApp('what is done folds into one line and unfolds', (tester, app) async {
    teachMoods(app);
    teachToday(
      app,
      items: (_, _) => TodayItems([
        dose(6, 0, TodayStatus.done, name: 'Vitamin'),
        dose(8, 0, TodayStatus.done, name: 'Demir'),
        dose(9, 30, TodayStatus.due),
      ]),
    );
    await app.open(tester, path: Links.today);
    await tester.settle();
    expect(find.text('Vitamin'), findsNothing);
    await tester.tap(find.text('2 tamamlandı'));
    await tester.settle();
    expect(find.text('Vitamin'), findsOneWidget);
    await tester.tap(find.text('2 tamamlandı'));
    await tester.settle();
    expect(find.text('Vitamin'), findsNothing);
  });

  testApp('the light comes by itself when the time is near', (
    tester,
    app,
  ) async {
    teachMoods(app);
    teachToday(app, items: (_, _) => TodayItems([event(11, 0, 'Diş hekimi')]));
    await app.open(tester, path: Links.today);
    await tester.settle();
    FbTimeState state() =>
        tester.widget<FbTimeRow>(find.byType(FbTimeRow)).state;
    expect(state(), FbTimeState.open);
    await tester.pump(const Duration(minutes: 20));
    await tester.settle();
    expect(state(), FbTimeState.lit);
  });

  testApp('the plus goes straight to the only thing, otherwise it asks', (
    tester,
    app,
  ) async {
    teachMoods(app);
    final hasMeds = StateProvider((ref) => false);
    teachToday(
      app,
      adds: [
        TodayAdd(
          order: 20,
          icon: FbIcons.pill,
          label: (_) => 'İlaç',
          path: '/sample/med',
          isVisible: (ref) => ref.watch(hasMeds),
        ),
        TodayAdd(
          order: 10,
          icon: FbIcons.calendarBlank,
          label: (_) => 'Randevu',
          path: '/sample/event',
        ),
      ],
    );
    await app.open(tester, path: Links.today);
    await tester.settle();
    await tester.tap(find.byIcon(FbIcons.plus));
    await tester.settle();
    expect(app.path, '/sample/event');

    app.router.pop();
    app.read(hasMeds.notifier).state = true;
    await tester.settle();
    await tester.tap(find.byIcon(FbIcons.plus));
    await tester.settle();
    expect(
      tester.getTopLeft(find.text('Randevu')).dy,
      lessThan(tester.getTopLeft(find.text('İlaç')).dy),
    );
    await tester.tap(find.text('İlaç'));
    await tester.settle();
    expect(app.path, '/sample/med');
  });

  testApp('a missing part is never taken for a quiet day', (tester, app) async {
    var asked = 0;
    final others = StateProvider((ref) => <TodayItem>[]);
    teachMoods(app);
    teachToday(
      app,
      items: (_, ref) => TodayItems(
        ref.watch(others),
        problem: const ApiError(ApiErrorCode.unknown),
        refresh: () async => asked++,
      ),
    );
    await app.open(tester, path: Links.today);
    await tester.settle();
    expect(find.text('Bugün sakin'), findsNothing);
    await tester.tap(find.text('Tekrar dene'));
    expect(asked, 1);

    app.read(others.notifier).state = [event(15, 30, 'Diş hekimi')];
    await tester.settle();
    expect(find.text('Diş hekimi'), findsOneWidget);
    expect(find.text('Listenin bir kısmı eksik'), findsOneWidget);
    await tester.tap(find.text('Tekrar dene'));
    expect(asked, 2);
  });

  testApp('pulling down asks everybody again', (tester, app) async {
    var asked = 0;
    teachMoods(app);
    teachToday(
      app,
      items: (_, _) => TodayItems([
        event(15, 30, 'Diş hekimi'),
      ], refresh: () async => asked++),
    );
    await app.open(tester, path: Links.today);
    await tester.settle();
    await tester.fling(find.text('Diş hekimi'), const Offset(0, 400), 1200);
    await tester.settle();
    await tester.settle();
    expect(asked, 1);
  });
}
