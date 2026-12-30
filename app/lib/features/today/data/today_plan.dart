import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// The entries of all features as one list of the day: what stands where, and the one
/// thing that is lit. Without any drawing, so that the rules are easy to test.
@immutable
class TodayPlan {
  const TodayPlan._({
    required this.running,
    required this.folded,
    required this.timed,
    required this.tasks,
    required this.litId,
  });

  factory TodayPlan.of(Iterable<TodayItem> items, DateTime now) {
    final running = [
      for (final item in items)
        if (_isRunning(item)) item,
    ]..sort((a, b) => b.status.index.compareTo(a.status.index) * -1);
    final timed = [
      for (final item in items)
        if (!_isRunning(item) && item.at != null) item,
    ]..sort((a, b) => a.at!.compareTo(b.at!));
    final tasks = [
      for (final done in const [false, true])
        for (final item in items)
          if (!_isRunning(item) &&
              item.at == null &&
              (item.status == TodayStatus.done) == done)
            item,
    ];

    final lit = running.isNotEmpty ? running.first : _lit(timed, now);

    // What is done stands above only as long as it is one entry.
    final end = lit != null && lit.at != null
        ? timed.indexOf(lit)
        : timed.takeWhile((item) => !item.at!.isAfter(now)).length;
    final done = [
      for (final item in timed.take(end))
        if (item.status == TodayStatus.done) item,
    ];
    final folded = done.length > 1 ? done : const <TodayItem>[];
    return TodayPlan._(
      running: running,
      folded: folded,
      timed: [
        for (final item in timed)
          if (!folded.contains(item)) item,
      ],
      tasks: tasks,
      litId: lit?.id,
    );
  }

  /// Questions, then trips and timers.
  final List<TodayItem> running;

  /// Done earlier today and replaced by one line.
  final List<TodayItem> folded;

  /// In the order of the day.
  final List<TodayItem> timed;

  /// Without a time, open ones first.
  final List<TodayItem> tasks;

  /// The one entry that is now, if any.
  final String? litId;

  bool get isEmpty =>
      running.isEmpty && folded.isEmpty && timed.isEmpty && tasks.isEmpty;

  static bool _isRunning(TodayItem item) =>
      item.status == TodayStatus.running ||
      (item.status == TodayStatus.due && item.at == null);

  /// What is due, otherwise the next thing within the hour.
  static TodayItem? _lit(List<TodayItem> timed, DateTime now) {
    for (final item in timed) {
      if (item.status == TodayStatus.due) return item;
    }
    for (final item in timed) {
      if (item.status != TodayStatus.open) continue;
      final left = item.at!.difference(now);
      if (!left.isNegative && left <= const Duration(hours: 1)) return item;
    }
    return null;
  }
}
