import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/features/protection/data/link_days.dart';

import '../../support/app.dart';

/// Wednesday, 30 December, 09:41.
void main() {
  DateTime at(int day, int hour, [int minute = 0]) =>
      DateTime(2026, 12, day, hour, minute);

  /// Oldest first, as one tells it.
  LinkDays read(List<(DateTime, String, String?)> story, {DateTime? now}) =>
      LinkDays.read([
        for (final (at, event, detail) in story.reversed)
          LinkDiaryEntry(at: at, event: event, detail: detail),
      ], now: now ?? at(30, 9, 41));

  List<String> told(LinkDays days) => [
    for (final day in days.days)
      '${day.day.day}: ${day.drops} x, ${day.away.inMinutes} min',
  ];

  test('a phone that was always connected', () {
    final days = read([(at(27, 8), 'connected', 'wifi, 240 s')]);
    expect(told(days), [
      '30: 0 x, 0 min',
      '29: 0 x, 0 min',
      '28: 0 x, 0 min',
      '27: 0 x, 0 min',
    ]);
    expect(days.drops, 0);
    expect(days.worst, isNull);
  });

  test('seven days at most, and none of which the diary knows nothing', () {
    expect(read([(at(1, 8), 'connected', null)]).days, hasLength(7));
    expect(read([(at(30, 9), 'connected', null)]).days, hasLength(1));
    expect(read([]).days, hasLength(1));
  });

  test('from one network to the next takes a moment, which nobody counts', () {
    final days = read([
      (at(29, 8), 'connected', null),
      (at(29, 9), 'dropped', 'network'),
      (at(29, 9, 1), 'connected', null),
    ]);
    expect(days.drops, 0);
  });

  test('how often, how long, and the worst day', () {
    final days = read([
      (at(27, 8), 'connected', null),
      (at(27, 10), 'dropped', 'no network'),
      (at(27, 10, 4), 'connected', null),
      (at(29, 2), 'dropped', 'silent, after 900 s'),
      (at(29, 2, 5), 'failed', null),
      (at(29, 2, 25), 'connected', null),
      (at(29, 4), 'dropped', null),
      (at(29, 4, 10), 'connected', null),
    ]);
    expect(told(days), [
      '30: 0 x, 0 min',
      '29: 2 x, 35 min',
      '28: 0 x, 0 min',
      '27: 1 x, 4 min',
    ]);
    expect(days.drops, 3);
    expect(days.longest, const Duration(minutes: 25));
    expect(days.worst?.day, at(29, 0));
  });

  test('over midnight it is one time, and both days say so', () {
    final days = read([
      (at(28, 8), 'connected', null),
      (at(28, 23, 30), 'dropped', null),
      (at(29, 1), 'connected', null),
    ]);
    expect(told(days), [
      '30: 0 x, 0 min',
      '29: 1 x, 60 min',
      '28: 1 x, 30 min',
    ]);
    expect(days.drops, 1);
    expect(days.longest, const Duration(minutes: 90));
  });

  test('still gone', () {
    final days = read([
      (at(30, 8), 'connected', null),
      (at(30, 9, 11), 'dropped', 'no network'),
    ]);
    expect(told(days), ['30: 1 x, 30 min']);
  });

  test('a phone that had ended the app writes how long only afterwards', () {
    final days = read([
      (at(29, 8), 'connected', null),
      (at(29, 14), 'gap', '45 min'),
      (at(29, 14, 1), 'connected', null),
    ]);
    expect(told(days), ['30: 0 x, 0 min', '29: 1 x, 46 min']);
  });

  test('while the person had stopped the protection nothing was missing', () {
    final days = read([
      (at(29, 8), 'connected', null),
      (at(29, 9), 'paused', null),
      (at(29, 9), 'dropped', 'bye: paused'),
      (at(29, 12), 'pause interrupted', null),
      (at(29, 12), 'connected', null),
      (at(29, 13), 'pause goes on', null),
      (at(29, 13), 'dropped', null),
      (at(29, 18), 'resumed', null),
      (at(29, 18), 'connected', null),
    ]);
    expect(days.drops, 0);
  });

  test('on the day when the clocks change', () {
    // In Türkiye they never do. There the day before counts 24 hours like any other.
    final days = read([
      (DateTime(2026, 3, 28, 8), 'connected', null),
    ], now: DateTime(2026, 3, 30, 9));
    expect(days.days.map((one) => one.day.day), [30, 29, 28]);
    expect(days.days.map((one) => one.day.hour), everyElement(0));
  });
}
