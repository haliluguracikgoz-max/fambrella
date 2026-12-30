import 'package:fambrella/features/calendar/data/rhythm.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  List<String> days(
    Every every,
    DateTime anchor, {
    required DateTime from,
    required DateTime to,
  }) => [
    for (final day in daysOf(every, anchor, from: from, to: to)) dayToJson(day),
  ];

  test('the 31st comes back after the short months', () {
    expect(
      days(
        Every.month,
        DateTime(2026, 12, 31),
        from: DateTime(2027),
        to: DateTime(2027, 5, 31),
      ),
      ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31'],
    );
  });

  test('29 February is the 28th until the next leap year', () {
    expect(
      days(
        Every.year,
        DateTime(2024, 2, 29),
        from: DateTime(2024),
        to: DateTime(2028, 12, 31),
      ),
      ['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29'],
    );
  });

  test('a week has seven days, also when the clocks change', () {
    expect(
      days(
        Every.week,
        DateTime(2027, 3, 14),
        from: DateTime(2027, 3, 20),
        to: DateTime(2027, 4, 5),
      ),
      ['2027-03-21', '2027-03-28', '2027-04-04'],
    );
    expect(
      days(
        Every.day,
        DateTime(2027, 3, 27),
        from: DateTime(2027, 3, 27),
        to: DateTime(2027, 3, 29),
      ),
      ['2027-03-27', '2027-03-28', '2027-03-29'],
    );
  });

  test('it can be followed back', () {
    expect(
      days(
        Every.week,
        DateTime(2026, 12, 30),
        from: DateTime(2026, 12),
        to: DateTime(2026, 12, 22),
      ),
      ['2026-12-02', '2026-12-09', '2026-12-16'],
    );
    expect(
      days(
        Every.month,
        DateTime(2026, 12, 31),
        from: DateTime(2026, 2),
        to: DateTime(2026, 4, 30),
      ),
      ['2026-02-28', '2026-03-31', '2026-04-30'],
    );
    expect(
      days(
        Every.year,
        DateTime(2026, 1, 5),
        from: DateTime(2024, 6),
        to: DateTime(2026, 6),
      ),
      ['2025-01-05', '2026-01-05'],
    );
  });

  test('once is once', () {
    final day = DateTime(2026, 12, 30);
    expect(
      days(Every.none, day, from: DateTime(2026, 12), to: DateTime(2027)),
      ['2026-12-30'],
    );
    expect(
      days(Every.none, day, from: DateTime(2027), to: DateTime(2028)),
      isEmpty,
    );
  });

  test('days are counted by the calendar, not by hours', () {
    expect(daysBetween(DateTime(2027, 3, 27), DateTime(2027, 3, 29)), 2);
    expect(daysBetween(DateTime(2026, 12, 30, 23), DateTime(2026, 12, 31)), 1);
    expect(daysBetween(DateTime(2027), DateTime(2026, 12, 30)), -2);
  });
}
