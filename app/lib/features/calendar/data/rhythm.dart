import 'dart:math' as math;

/// How often something happens again.
enum Every { none, day, week, month, year }

/// The days from [from] to [to] on which something happens, worked out from one of them,
/// the [anchor], like on the server and never from the one before: so the 31st comes
/// back after a February, and the 29th after three years. It goes in both directions.
List<DateTime> daysOf(
  Every every,
  DateTime anchor, {
  required DateTime from,
  required DateTime to,
}) {
  final months = (from.year - anchor.year) * 12 + from.month - anchor.month;
  final first = switch (every) {
    Every.none => 0,
    Every.day => daysBetween(anchor, from),
    Every.week => (daysBetween(anchor, from) / 7).floor(),
    Every.month => months,
    Every.year => (months / 12).floor(),
  };
  final days = <DateTime>[];
  for (var n = first; ; n++) {
    final day = switch (every) {
      Every.none => anchor,
      Every.day => addDays(anchor, n),
      Every.week => addDays(anchor, 7 * n),
      Every.month => _addMonths(anchor, n),
      Every.year => _addMonths(anchor, 12 * n),
    };
    if (day.isAfter(to)) return days;
    if (!day.isBefore(from)) days.add(day);
    if (every == Every.none) return days;
  }
}

/// A month that does not have this day takes its last one.
DateTime _addMonths(DateTime day, int count) {
  final last = DateTime(day.year, day.month + count + 1, 0);
  return DateTime(last.year, last.month, math.min(day.day, last.day));
}

DateTime addDays(DateTime day, int count) =>
    DateTime(day.year, day.month, day.day + count);

/// Also right when the clocks change in between.
int daysBetween(DateTime from, DateTime to) => DateTime.utc(
  to.year,
  to.month,
  to.day,
).difference(DateTime.utc(from.year, from.month, from.day)).inDays;

DateTime dayOf(DateTime time) => DateTime(time.year, time.month, time.day);
