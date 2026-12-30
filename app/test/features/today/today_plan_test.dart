import 'package:fambrella/features/today/data/today_plan.dart';

import '../../support/app.dart';
import 'today_samples.dart';

void main() {
  final now = todayAt(9, 41);
  List<String> ids(List<TodayItem> items) => [
    for (final item in items) item.title,
  ];

  test('with everything: questions, trips, birthdays, the day, tasks', () {
    final plan = TodayPlan.of([
      task('Kombi servisini ara'),
      event(19, 30, 'Akşam yemeği'),
      trip('İşe yolculuk'),
      dose(9, 30, TodayStatus.due),
      birthday('Nermin'),
      event(11, 30, 'Diş hekimi'),
      question('Nasılsın?'),
      dose(6, 0, TodayStatus.done, name: 'Vitamin'),
      task('Mandalina al', isDone: true),
      task('Fatura öde'),
    ], now);

    expect(ids(plan.running), ['Nasılsın?', 'İşe yolculuk']);
    expect(ids(plan.allDay), ['Nermin']);
    expect(ids(plan.folded), ['Vitamin', 'Mandalina al']);
    expect(ids(plan.timed), ['Antibiyotik', 'Diş hekimi', 'Akşam yemeği']);
    expect(ids(plan.tasks), ['Kombi servisini ara', 'Fatura öde']);
    expect(plan.litId, 'question');
  });

  test('with nothing', () {
    final plan = TodayPlan.of(const [], now);
    expect(plan.timed, isEmpty);
    expect(plan.litId, isNull);
    expect(plan.mainId, isNull);
  });

  group('exactly one thing is lit', () {
    test('a question before a trip before a dose', () {
      final all = [
        dose(9, 30, TodayStatus.due),
        trip('İşe yolculuk'),
        question('Nasılsın?'),
      ];
      expect(TodayPlan.of(all, now).litId, 'question');
      expect(TodayPlan.of(all.take(2), now).litId, 'trip');
      expect(TodayPlan.of(all.take(1), now).litId, all.first.id);
    });

    test('of two doses that are due the earlier one', () {
      final plan = TodayPlan.of([
        dose(9, 40, TodayStatus.due, name: 'B'),
        dose(9, 0, TodayStatus.due, name: 'A'),
      ], now);
      expect(plan.litId, 'dose-A-9:0');
    });

    test('without them the next thing within the hour', () {
      String? lit(int hour, int minute) =>
          TodayPlan.of([event(hour, minute, 'Diş hekimi')], now).litId;
      expect(lit(9, 41), isNotNull);
      expect(lit(10, 41), isNotNull);
      expect(lit(10, 42), isNull);
      expect(lit(9, 40), isNull);
    });

    test('never what is over, missed or lasts all day', () {
      final plan = TodayPlan.of([
        dose(9, 0, TodayStatus.missed),
        dose(10, 0, TodayStatus.done),
        birthday('Nermin'),
        task('Fatura öde'),
      ], now);
      expect(plan.litId, isNull);
    });
  });

  test(
    'one button is filled: of what is lit, otherwise of what was missed',
    () {
      final missed = [
        dose(8, 0, TodayStatus.missed, name: 'A'),
        dose(9, 0, TodayStatus.missed, name: 'B'),
      ];
      expect(TodayPlan.of(missed, now).mainId, 'dose-A-8:0');
      expect(
        TodayPlan.of([...missed, question('Nasılsın?')], now).mainId,
        'question',
      );
    },
  );

  group('what is done', () {
    test('stands above the lit one as long as it is one', () {
      final plan = TodayPlan.of([
        dose(6, 0, TodayStatus.done),
        dose(9, 30, TodayStatus.due),
      ], now);
      expect(plan.folded, isEmpty);
      expect(plan.timed, hasLength(2));
    });

    test('folds from the second on, what comes later stays', () {
      final plan = TodayPlan.of([
        dose(6, 0, TodayStatus.done, name: 'A'),
        dose(7, 0, TodayStatus.done, name: 'B'),
        dose(8, 0, TodayStatus.missed, name: 'C'),
        dose(9, 30, TodayStatus.due, name: 'D'),
        dose(12, 0, TodayStatus.done, name: 'E'),
      ], now);
      expect(ids(plan.folded), ['A', 'B']);
      // A missed dose never folds.
      expect(ids(plan.timed), ['C', 'D', 'E']);
    });

    test('has no place of its own any more when it was a task', () {
      final plan = TodayPlan.of([
        task('Fatura öde', isDone: true),
        task('Mandalina al'),
      ], now);
      expect(ids(plan.folded), ['Fatura öde']);
      expect(ids(plan.tasks), ['Mandalina al']);
    });

    test('stays where it is for a moment', () {
      final items = [
        dose(6, 0, TodayStatus.done, name: 'A'),
        dose(7, 0, TodayStatus.done, name: 'B'),
        task('Fatura öde', isDone: true),
      ];
      final plan = TodayPlan.of(items, now, fresh: {items[1].id, items[2].id});
      expect(plan.folded, isEmpty);
      expect(ids(plan.timed), ['A', 'B']);
      expect(ids(plan.tasks), ['Fatura öde']);
    });

    test('folds too when something runs or nothing is lit', () {
      final done = [
        dose(6, 0, TodayStatus.done, name: 'A'),
        dose(7, 0, TodayStatus.done, name: 'B'),
      ];
      expect(TodayPlan.of(done, now).folded, hasLength(2));
      expect(
        TodayPlan.of([...done, trip('İşe yolculuk')], now).folded,
        hasLength(2),
      );
    });
  });

  test('a read becomes entries, and says when it is old or missing', () {
    List<TodayItem> build(List<String> names) => [
      for (final name in names) task(name),
    ];
    const offline = ApiError(ApiErrorCode.offline);
    final at = todayAt(8);

    final loading = TodayItems.from(
      const AsyncLoading<Cached<List<String>>>(),
      build,
    );
    expect(loading.isLoading, isTrue);

    final fresh = TodayItems.from(
      AsyncData(Cached(const ['a', 'b'], at: at)),
      build,
    );
    expect(fresh.items, hasLength(2));
    expect(fresh.savedAt, isNull);

    final saved = TodayItems.from(
      AsyncData(Cached(const ['a'], at: at, problem: offline)),
      build,
    );
    expect(saved.items, hasLength(1));
    expect(saved.savedAt, at);

    final missing = TodayItems.from(
      const AsyncError<Cached<List<String>>>(offline, StackTrace.empty),
      build,
    );
    expect(missing.isLoading, isFalse);
    expect(missing.problem, offline);
  });
}
