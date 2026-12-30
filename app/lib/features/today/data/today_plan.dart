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
    required this.mainId,
  });

  /// What is in [fresh] was done just now and stays in its place for a moment.
  factory TodayPlan.of(
    Iterable<TodayItem> items,
    DateTime now, {
    Set<String> fresh = const {},
  }) {
    final running = items
        .where(_isRunning)
        .sortedBy<num>((item) => item.status.index);
    final rest = items.whereNot(_isRunning);
    final timed = rest
        .where((item) => item.at != null)
        .sortedBy<DateTime>((item) => item.at!);
    final untimed = rest.where((item) => item.at == null);
    final tasks = untimed.where((item) => item.onTick != null);

    final lit = running.firstOrNull ?? _next(timed, now);

    // Of what is done only one entry may stand above the lit one, otherwise what
    // matters would slide down during the day. A task without a time has no place of its
    // own any more.
    bool isOver(TodayItem item) =>
        item.status == TodayStatus.done && !fresh.contains(item.id);
    final before = lit != null && timed.contains(lit)
        ? timed.takeWhile((item) => item != lit)
        : timed.takeWhile((item) => !item.at!.isAfter(now));
    final over = [...before.where(isOver), ...tasks.where(isOver)];
    final folded = over.length > 1 || over.any((item) => item.at == null)
        ? over
        : const <TodayItem>[];

    return TodayPlan._(
      running: running,
      allDay: [...untimed.where((item) => item.onTick == null)],
      folded: folded,
      timed: [...timed.whereNot(folded.contains)],
      // In the order they came: nothing moves away under the finger that ticks it.
      tasks: [...tasks.whereNot(folded.contains)],
      litId: lit?.id,
      mainId:
          lit?.id ??
          timed
              .firstWhereOrNull((item) => item.status == TodayStatus.missed)
              ?.id,
    );
  }

  /// Questions, then trips and timers.
  final List<TodayItem> running;

  /// A birthday, a holiday.
  final List<TodayItem> allDay;

  /// Done and replaced by one line.
  final List<TodayItem> folded;

  /// In the order of the day.
  final List<TodayItem> timed;

  /// Without a time.
  final List<TodayItem> tasks;

  /// The one entry that is now, if any.
  final String? litId;

  /// Whose button is the filled one. There is never more than one: that of the lit entry,
  /// or as long as nothing is lit that of the first missed one.
  final String? mainId;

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
