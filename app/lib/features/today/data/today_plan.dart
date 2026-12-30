import 'package:collection/collection.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// The entries of all features as one list of the day: what stands where, and the one
/// thing that is lit. Without any drawing, so that the rules are easy to test.
@immutable
class TodayPlan {
  const TodayPlan._({
    required this.running,
    required this.allDay,
    required this.folded,
    required this.timed,
    required this.tasks,
    required this.litId,
  });

  factory TodayPlan.of(Iterable<TodayItem> items, DateTime now) {
    final running = items
        .where(_isRunning)
        .sortedBy<num>((item) => item.status.index);
    final rest = items.whereNot(_isRunning);
    final timed = rest
        .where((item) => item.at != null)
        .sortedBy<DateTime>((item) => item.at!);
    final untimed = rest.where((item) => item.at == null);

    final lit = running.firstOrNull ?? _next(timed, now);

    // Of what is done only one entry may stand above the lit one, otherwise what
    // matters would slide down during the day.
    final before = lit != null && timed.contains(lit)
        ? timed.takeWhile((item) => item != lit)
        : timed.takeWhile((item) => !item.at!.isAfter(now));
    final done = before.where((item) => item.status == TodayStatus.done);
    final folded = done.length > 1 ? done.toList() : const <TodayItem>[];

    return TodayPlan._(
      running: running,
      allDay: [...untimed.where((item) => item.onTick == null)],
      folded: folded,
      timed: [...timed.whereNot(folded.contains)],
      // In the order they came: nothing moves away under the finger that ticks it.
      tasks: [...untimed.where((item) => item.onTick != null)],
      litId: lit?.id,
    );
  }

  /// Questions, then trips and timers.
  final List<TodayItem> running;

  /// A birthday, a holiday.
  final List<TodayItem> allDay;

  /// Done earlier today and replaced by one line.
  final List<TodayItem> folded;

  /// In the order of the day.
  final List<TodayItem> timed;

  /// Without a time.
  final List<TodayItem> tasks;

  /// The one entry that is now, if any.
  final String? litId;

  bool get isEmpty =>
      running.isEmpty &&
      allDay.isEmpty &&
      folded.isEmpty &&
      timed.isEmpty &&
      tasks.isEmpty;

  static bool _isRunning(TodayItem item) =>
      item.status == TodayStatus.running ||
      (item.status == TodayStatus.due && item.at == null);

  /// What is due, otherwise the next thing within the hour.
  static TodayItem? _next(List<TodayItem> timed, DateTime now) =>
      timed.firstWhereOrNull((item) => item.status == TodayStatus.due) ??
      timed.firstWhereOrNull((item) {
        final left = item.at!.difference(now);
        return item.status == TodayStatus.open &&
            !left.isNegative &&
            left <= const Duration(hours: 1);
      });
}
